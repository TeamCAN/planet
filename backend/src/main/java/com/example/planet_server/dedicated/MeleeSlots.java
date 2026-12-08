package com.example.planet_server.dedicated;

import java.util.HashMap;
import java.util.Map;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/**
 * Standing spots around each player for melee enemies. The approach ring is where enemies attack
 * from, the waiting ring is where the rest queue; an enemy holds at most one spot in the whole room.
 * Not thread-safe: callers hold the room lock.
 */
final class MeleeSlots {
	enum Ring { APPROACH, WAITING }

	record Assignment(Ring ring, Vec3 position) {}

	/** Whether an enemy can stand on spot and walk between it and the player. */
	interface Probe { boolean standable(Vec3 player, Vec3 spot); }

	/** Elites are 1.7x wider, so they stand (and reach) this much further out than their ring. */
	static final double ELITE_EXTRA_RADIUS = 0.7;
	static final long RECHECK_MS = 400;
	static final long STUCK_RELEASE_MS = 1500;
	static final long BLOCKED_MS = 3000;
	private static final double BODY_SPACING = 1.4;
	// Hysteresis over claimRadius, so a knockback or a short sprint does not cost an enemy its spot.
	private static final double RELEASE_DISTANCE_RATIO = 1.5;
	// A waiting enemy gains this much distance advantage per second queued when a spot frees up.
	private static final double WAIT_PRIORITY_PER_SECOND = 0.5;

	private static final class Slot {
		String holder;
		boolean standable = true;
		long blockedUntil = Long.MIN_VALUE;
	}

	private static final class PlayerRings {
		Vec3 center, up, reference;
		double approachRadius, waitingRadius;
		Slot[] approach = new Slot[0], waiting = new Slot[0];
		long nextCheckAt = Long.MIN_VALUE;

		Slot[] slots(Ring ring) { return ring == Ring.APPROACH ? approach : waiting; }

		Vec3 spot(Ring ring, int index, boolean elite) {
			Slot[] slots = slots(ring);
			// The waiting ring is turned half a step so queued enemies stand in the gaps.
			double angle = 2 * Math.PI * (index + (ring == Ring.APPROACH ? 0 : 0.5)) / slots.length;
			double radius = (ring == Ring.APPROACH ? approachRadius : waitingRadius) + (elite ? ELITE_EXTRA_RADIUS : 0);
			return center.add(reference.scale(Math.cos(angle) * radius)).add(up.cross(reference).scale(Math.sin(angle) * radius));
		}
	}

	private static final class Claim {
		final String playerId;
		final boolean elite;
		final long since;
		Ring ring;
		int index;
		long stuckSince = -1;

		Claim(String playerId, boolean elite, long since) { this.playerId = playerId; this.elite = elite; this.since = since; }
	}

	private final Map<String, PlayerRings> rings = new HashMap<>();
	private final Map<String, Claim> claims = new HashMap<>();
	private double claimRadius;

	/** Once per tick, before any assign: follows the players, drops stale claims and moves waiters up. */
	void begin(Map<String, Vec3> players, Map<String, Vec3> enemies, EnemyBalance.Melee tuning, long now, Probe probe) {
		claimRadius = tuning.claimRadius();
		rings.keySet().retainAll(players.keySet());
		players.forEach((playerId, center) -> {
			PlayerRings ring = rings.computeIfAbsent(playerId, ignored -> new PlayerRings());
			ring.center = center;
			ring.up = center.normalizeOrDefault(new Vec3(0, 1, 0));
			// Carry the previous reference along the surface instead of rebuilding it from a world
			// axis, so the ring neither spins with the player nor flips where that axis would change.
			Vec3 carried = ring.reference == null ? new Vec3(0, 0, 0) : ring.reference.subtract(ring.up.scale(ring.reference.dot(ring.up)));
			ring.reference = carried.normalizeOrDefault(ring.up.cross(Math.abs(ring.up.y()) < 0.9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0))
					.normalizeOrDefault(new Vec3(1, 0, 0)));
			ring.approachRadius = tuning.slotRadius();
			ring.waitingRadius = tuning.waitRadius();
			if (ring.approach.length != tuning.slotCount() || ring.waiting.length != tuning.waitSlotCount()) {
				claims.values().removeIf(claim -> claim.playerId.equals(playerId));
				ring.approach = newSlots(tuning.slotCount());
				ring.waiting = newSlots(tuning.waitSlotCount());
				ring.nextCheckAt = Long.MIN_VALUE;
			}
		});

		claims.entrySet().removeIf(entry -> {
			Claim claim = entry.getValue();
			PlayerRings ring = rings.get(claim.playerId);
			if (ring == null) return true;
			Vec3 enemy = enemies.get(entry.getKey());
			if (enemy != null && enemy.distanceTo(ring.center) <= claimRadius * RELEASE_DISTANCE_RATIO) return false;
			ring.slots(claim.ring)[claim.index].holder = null;
			return true;
		});

		rings.forEach((playerId, ring) -> {
			if (now >= ring.nextCheckAt) {
				ring.nextCheckAt = now + RECHECK_MS;
				for (Ring kind : Ring.values()) {
					Slot[] slots = ring.slots(kind);
					for (int i = 0; i < slots.length; i++) {
						Claim holder = slots[i].holder == null ? null : claims.get(slots[i].holder);
						slots[i].standable = probe.standable(ring.center, ring.spot(kind, i, holder != null && holder.elite));
						if (!slots[i].standable && holder != null) release(slots[i].holder);
					}
				}
			}
			promote(playerId, ring, enemies, now);
		});
	}

	/** The spot enemyId should walk to, or null when it is out of claim range or every spot is taken. */
	Assignment assign(String enemyId, String playerId, Vec3 position, boolean elite, long now) {
		Claim claim = claims.get(enemyId);
		if (claim != null && !claim.playerId.equals(playerId)) {
			release(enemyId);
			claim = null;
		}
		PlayerRings ring = rings.get(playerId);
		if (ring == null) return null;
		if (claim == null) {
			if (position.distanceTo(ring.center) > claimRadius) return null;
			claim = new Claim(playerId, elite, now);
			// begin() already moved waiters into every free approach spot, so taking one here never jumps the queue.
			if (!take(enemyId, claim, ring, Ring.APPROACH, position, now) && !take(enemyId, claim, ring, Ring.WAITING, position, now)) return null;
		}
		return new Assignment(claim.ring, ring.spot(claim.ring, claim.index, claim.elite));
	}

	void release(String enemyId) {
		Claim claim = claims.remove(enemyId);
		PlayerRings ring = claim == null ? null : rings.get(claim.playerId);
		if (ring != null) ring.slots(claim.ring)[claim.index].holder = null;
	}

	/** An enemy that keeps failing to move toward its spot gives it up, and the spot rests for BLOCKED_MS. */
	void reportProgress(String enemyId, boolean stuck, long now) {
		Claim claim = claims.get(enemyId);
		if (claim == null) return;
		if (!stuck) { claim.stuckSince = -1; return; }
		if (claim.stuckSince < 0) { claim.stuckSince = now; return; }
		if (now - claim.stuckSince < STUCK_RELEASE_MS) return;
		rings.get(claim.playerId).slots(claim.ring)[claim.index].blockedUntil = now + BLOCKED_MS;
		release(enemyId);
	}

	/** The player this enemy may attack from its approach spot, or null while it waits or holds nothing. */
	String attackTarget(String enemyId) {
		Claim claim = claims.get(enemyId);
		return claim != null && claim.ring == Ring.APPROACH ? claim.playerId : null;
	}

	Ring ringOf(String enemyId) {
		Claim claim = claims.get(enemyId);
		return claim == null ? null : claim.ring;
	}

	private void promote(String playerId, PlayerRings ring, Map<String, Vec3> enemies, long now) {
		for (int i = 0; i < ring.approach.length; i++) {
			if (!isOpen(ring.approach[i], now)) continue;
			int best = -1;
			double bestScore = Double.POSITIVE_INFINITY;
			for (int w = 0; w < ring.waiting.length; w++) {
				String waiter = ring.waiting[w].holder;
				Vec3 position = waiter == null ? null : enemies.get(waiter);
				if (position == null) continue;
				Claim claim = claims.get(waiter);
				Vec3 spot = ring.spot(Ring.APPROACH, i, claim.elite);
				double score = position.distanceTo(spot) - (now - claim.since) / 1000.0 * WAIT_PRIORITY_PER_SECOND;
				if (score < bestScore && !crowdedByOthers(playerId, spot)) { best = w; bestScore = score; }
			}
			if (best < 0) continue;
			Claim claim = claims.get(ring.waiting[best].holder);
			ring.approach[i].holder = ring.waiting[best].holder;
			ring.waiting[best].holder = null;
			claim.ring = Ring.APPROACH;
			claim.index = i;
			claim.stuckSince = -1;
		}
	}

	private boolean take(String enemyId, Claim claim, PlayerRings ring, Ring kind, Vec3 position, long now) {
		Slot[] slots = ring.slots(kind);
		int best = -1;
		double bestDistance = Double.POSITIVE_INFINITY;
		for (int i = 0; i < slots.length; i++) {
			if (!isOpen(slots[i], now)) continue;
			Vec3 spot = ring.spot(kind, i, claim.elite);
			double distance = position.distanceTo(spot);
			if (distance < bestDistance && !crowdedByOthers(claim.playerId, spot)) { best = i; bestDistance = distance; }
		}
		if (best < 0) return false;
		slots[best].holder = enemyId;
		claim.ring = kind;
		claim.index = best;
		claims.put(enemyId, claim);
		return true;
	}

	private static boolean isOpen(Slot slot, long now) {
		return slot.holder == null && slot.standable && now >= slot.blockedUntil;
	}

	/** Players standing close share ground: a spot is off limits where another player or their enemy already stands. */
	private boolean crowdedByOthers(String playerId, Vec3 spot) {
		for (var entry : rings.entrySet()) {
			if (entry.getKey().equals(playerId)) continue;
			PlayerRings other = entry.getValue();
			if (spot.distanceTo(other.center) < BODY_SPACING) return true;
			for (Ring kind : Ring.values()) {
				Slot[] slots = other.slots(kind);
				for (int i = 0; i < slots.length; i++) {
					if (slots[i].holder != null
							&& spot.distanceTo(other.spot(kind, i, claims.get(slots[i].holder).elite)) < BODY_SPACING) return true;
				}
			}
		}
		return false;
	}

	private static Slot[] newSlots(int count) {
		Slot[] slots = new Slot[count];
		for (int i = 0; i < count; i++) slots[i] = new Slot();
		return slots;
	}
}
