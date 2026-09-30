package com.example.planet_server.dedicated;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.LongSupplier;
import java.util.Queue;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Component
public class DedicatedRoomRuntime {
	private static final Logger log = LoggerFactory.getLogger(DedicatedRoomRuntime.class);

	// Enemy gameplay values are server-owned. Client constants contain presentation values only.
	private static final double PLANET_RADIUS = 500;
	private static final double ENEMY_SURFACE_OFFSET = 1.2;
	private static final double ENEMY_SPAWN_MIN_RADIUS = 18;
	private static final double ENEMY_SPAWN_MAX_RADIUS = 42;
	private static final double ENEMY_SPAWN_MIN_SEPARATION = 3.2;
	private static final int ENEMY_SPAWN_MAX_ATTEMPTS = 10;
	private static final int ENEMY_INITIAL_COUNT = 12;
	private static final int ENEMY_MAX_COUNT = 16;
	private static final long ENEMY_RESPAWN_INTERVAL_MS = 2000;
	private static final double ENEMY_ELITE_CHANCE = 0.15;
	private static final double ENEMY_BASE_HP = 100;
	private static final double ENEMY_ELITE_HP_MULTIPLIER = 4;
	private static final double ENEMY_BASE_MOVE_SPEED = 3.2;
	private static final double ENEMY_ELITE_MOVE_SPEED = 2.4;
	private static final double ENEMY_MOVE_SEPARATION_RADIUS = 3.4;
	private static final double ENEMY_SEPARATION_STRENGTH = 1.35;
	private static final double ENEMY_MAX_SEPARATION_TO_CHASE_RATIO = 0.5;
	private static final double ENEMY_CONTACT_DAMAGE = 12;
	private static final long ENEMY_CONTACT_DAMAGE_INTERVAL_MS = 800;
	private static final double ENEMY_CONTACT_RADIUS = 1.35;
	private static final double HITSCAN_RIFLE_RANGE = 900;
	private static final double HITSCAN_PISTOL_RANGE = 1200;

	// Mirrors MAX_FRAME_DELTA in frontend/src/global/constants.ts: caps the simulated step so a
	// scheduler stall (GC pause, slow tick) can't fling an enemy across the map on the next tick.
	private static final double MAX_ENEMY_TICK_DELTA_SECONDS = 1.0 / 20;

	// Mirrors ITEM_PICKUP_RADIUS in frontend/src/features/items/constants.ts.
	private static final double ITEM_PICKUP_RADIUS = 3.5;
	private static final long MAX_TRANSFORM_AGE_MS = 1000;
	private static final double SNOWBALL_PUSH_OFFSET = 1.85;
	private static final double MAX_IMPACT_RADIUS = PLANET_RADIUS / 2;
	private static final double SNOWBALL_IMPACT_MARGIN = 2;
	private static final double SNOW_TRAIL_REFILL_MS = 45;
	private static final double SNOW_TRAIL_BURST = 4;
	private static final long ITEM_TTL_MS = 120000;
	private static final int MAX_ITEMS = 256;
	private static final long FIXED_ITEM_RESPAWN_MS = 15_000;
	// Mirrors snowballSettings.invulnerabilityDuration / attackerHitCooldown in
	// frontend/src/features/snowball/constants.ts. A hit makes the target briefly immune to
	// everyone (so simultaneous hits do not stack), then immune only to that same attacker for
	// longer (so one attacker cannot chain hits, but others can follow up).
	private static final long SNOWBALL_GLOBAL_INVULNERABILITY_MS = 750;
	private static final long SNOWBALL_ATTACKER_HIT_COOLDOWN_MS = 3_000;
	// A death within this window after a confirmed snowball hit is credited to that attacker.
	private static final long SNOWBALL_KILL_CREDIT_WINDOW_MS = 5_000;

	record Vec3(double x, double y, double z) {
		Vec3 normalizeOrDefault(Vec3 fallback) {
			double lengthSq = x * x + y * y + z * z;
			if (lengthSq < 1e-6) return fallback;
			double length = Math.sqrt(lengthSq);
			return new Vec3(x / length, y / length, z / length);
		}

		Vec3 scale(double s) {
			return new Vec3(x * s, y * s, z * s);
		}

		Vec3 add(Vec3 o) {
			return new Vec3(x + o.x, y + o.y, z + o.z);
		}

		Vec3 subtract(Vec3 o) {
			return new Vec3(x - o.x, y - o.y, z - o.z);
		}

		Vec3 cross(Vec3 o) {
			return new Vec3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x);
		}

		double dot(Vec3 o) {
			return x * o.x + y * o.y + z * o.z;
		}

		double lengthSq() {
			return x * x + y * y + z * z;
		}

		double distanceTo(Vec3 o) {
			double dx = x - o.x, dy = y - o.y, dz = z - o.z;
			return Math.sqrt(dx * dx + dy * dy + dz * dz);
		}

		Position toPosition() {
			return new Position(x, y, z);
		}

		static Vec3 fromPosition(Position p) {
			return new Vec3(p.x(), p.y(), p.z());
		}
	}

	public record Position(double x, double y, double z) {}

	public record Rotation(double x, double y, double z, double w) {
		static final Rotation IDENTITY = new Rotation(0, 0, 0, 1);
	}

	public record EnemySnapshot(String id, Position position, Rotation rotation,
            double hp, double maxHp, boolean isElite, double moveSpeed,
            long hitSequence, String hitWeapon, Position hitDirection) {
        public EnemySnapshot(String id, Position position, Rotation rotation,
                double hp, double maxHp, boolean isElite, double moveSpeed) {
            this(id, position, rotation, hp, maxHp, isElite, moveSpeed, 0, "RIFLE", new Position(0, 0, 1));
        }
        EnemySnapshot withPose(Position position, Rotation rotation) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, hitSequence, hitWeapon, hitDirection);
        }
        EnemySnapshot withHp(double hp) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, hitSequence, hitWeapon, hitDirection);
        }
        EnemySnapshot hit(double hp, String weapon, Position direction) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, hitSequence + 1, weapon, direction);
        }
    }

	public record ItemSnapshot(String id, String itemType, Position position, Position up, boolean active) {
		ItemSnapshot withActive(boolean active) {
			return new ItemSnapshot(id, itemType, position, up, active);
		}
	}

	public record EnemyHitEvent(String id, long hitSequence, Position position, Position direction, String weapon, boolean isElite, boolean killed) {}

	public record EnemyDeathEvent(String id, Position position, boolean isElite) {}

	public record ItemPickupResult(String itemId, String itemType) {}

	private record FixedItemPickup(String slotId, String pickedBy, long pickedAtServer) {}

	private record SnowballHitCredit(String attackerId, long at) {}

	/** killerId: on a lethal event, the last player whose snowball hit this one recently (kill feed); else null. */
	public record ContactDamageEvent(String playerId, double damage, double hp, double maxHealth, long healthRevision, String killerId) {
		public ContactDamageEvent(String playerId, double damage, double hp, double maxHealth, long healthRevision) { this(playerId, damage, hp, maxHealth, healthRevision, null); }
        public ContactDamageEvent(String playerId, double damage, double hp, double maxHealth) { this(playerId, damage, hp, maxHealth, -1); }
		public ContactDamageEvent(String playerId, double damage, double hp) { this(playerId, damage, hp, 100); }
		public ContactDamageEvent(String playerId, double damage) { this(playerId, damage, 100 - damage); }
	}

    public record ProgressionResult(PlayerProgression.Snapshot state, String result) {}
    public record SkillEvent(String id, String playerId, String skillId, Position origin, List<Position> targets, double radius) {}

	private record PlayerPosition(String playerId, Vec3 position) {}

	private static final class SnowTrailBudget {
		double tokens = SNOW_TRAIL_BURST;
		long updatedAt;

		SnowTrailBudget(long now) { updatedAt = now; }

		boolean hasToken(long now) {
			tokens = Math.min(SNOW_TRAIL_BURST, tokens + Math.max(0, now - updatedAt) / SNOW_TRAIL_REFILL_MS);
			updatedAt = now;
			return tokens >= 1;
		}
	}

	private static final class RoomState {
		boolean closed;
		final String generation = UUID.randomUUID().toString();
		final SnowWorldState snow = new SnowWorldState();
		final Map<String, SnowTrailBudget> snowTrailBudgets = new HashMap<>();
		long sequence;
		final Map<String, Long> transformAt = new ConcurrentHashMap<>();
		final Map<String, Double> playerHealth = new HashMap<>();
        final Map<String, Long> healthRevisions = new HashMap<>();
        final Map<String, PlayerProgression> progression = new HashMap<>();
        final Queue<SkillEvent> pendingSkills = new ConcurrentLinkedQueue<>();
		final Map<String, Long> playerDeathAt = new HashMap<>();
		final Map<String, CombatBudget> budgets = new ConcurrentHashMap<>();
		final Map<String, Long> itemCreatedAt = new ConcurrentHashMap<>();
		final Map<String, JsonNode> players = new ConcurrentHashMap<>();
		final Map<String, String> pendingKnockbackAcks = new HashMap<>();
		final Set<String> appliedSnowballImpacts = new HashSet<>();
		final Map<String, JsonNode> snowballs = new ConcurrentHashMap<>();
		final Map<String, Long> snowballInvulnerableUntil = new HashMap<>();
		final Set<String> snowballInvulnerabilityExpired = new HashSet<>();
		// target -> (attacker -> until). Per-attacker immunity after a confirmed snowball hit.
		final Map<String, Map<String, Long>> snowballAttackerCooldownUntil = new HashMap<>();
		// target -> last confirmed snowball attacker, for server-authoritative kill credit.
		final Map<String, SnowballHitCredit> lastSnowballHit = new HashMap<>();
		final Map<String, JsonNode> pendingPlayers = new ConcurrentHashMap<>();
		final Map<String, JsonNode> pendingSnowballs = new ConcurrentHashMap<>();
		final Map<String, JsonNode> nameTags = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowHills = new ConcurrentHashMap<>();
		final Map<String, FixedItemPickup> fixedItemPickups = new ConcurrentHashMap<>();
		final Map<String, AtomicReference<EnemySnapshot>> enemies = new ConcurrentHashMap<>();
		final Map<String, AtomicReference<ItemSnapshot>> items = new ConcurrentHashMap<>();
		final AtomicInteger nextEnemyId = new AtomicInteger();
		final AtomicInteger nextItemId = new AtomicInteger();
		volatile long nextEnemySpawnAt;
		volatile boolean enemiesInitialized;
		final AtomicBoolean enemiesDirty = new AtomicBoolean();
		final AtomicBoolean itemsDirty = new AtomicBoolean();
		final Queue<EnemyHitEvent> pendingHits = new ConcurrentLinkedQueue<>();
		final Queue<EnemyDeathEvent> pendingDeaths = new ConcurrentLinkedQueue<>();
		final Queue<ContactDamageEvent> pendingContactDamage = new ConcurrentLinkedQueue<>();
		final Map<String, Vec3> knockbacks = new HashMap<>();
        final Map<String, Long> staggerUntil = new HashMap<>();
		final Map<String, Long> contactCooldowns = new ConcurrentHashMap<>();
		volatile long lastEnemyTickAt;
	}

	private final LongSupplier clock;
	public DedicatedRoomRuntime() { this(() -> System.nanoTime() / 1_000_000); }
	DedicatedRoomRuntime(LongSupplier clock) { this.clock = clock; }
	public void createRoom(String sessionId) { rooms.computeIfAbsent(sessionId, ignored -> new RoomState()); }
	private final Map<String, RoomState> rooms = new ConcurrentHashMap<>();
    private CombatCollisionWorld terrain = CombatCollisionWorld.emberTerrain();
    void setTerrain(CombatCollisionWorld terrain) { this.terrain = terrain; }
    private CombatCollisionWorld terrain() {
        if (terrain == null) terrain = CombatCollisionWorld.emberTerrain();
        return terrain;
    }
    Vec3 groundPosition(Vec3 position, boolean elite) {
        Vec3 radial = position.normalizeOrDefault(new Vec3(0, 1, 0));
        var hit = terrain().trace(radial.scale(PLANET_RADIUS + 150), radial.scale(PLANET_RADIUS - 150));
        // Body model bottom is -1, scaled by 1.7 for elites; clearance prevents z fighting.
        return (hit == null ? radial.scale(PLANET_RADIUS) : hit.position()).add(radial.scale(elite ? 1.72 : 1.02));
    }

	public void apply(String sessionId, String playerId, DedicatedNetworkMessage message) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (room.closed) return;
			switch (message.type()) {
				case "transform" -> {
					if (vec3(message.data().get("position")) == null || vec3(message.data().get("rotation")) == null
							|| !finiteNumber(message.data().path("rotation").get("w"))) return;
					String pendingAck = room.pendingKnockbackAcks.get(playerId);
					if (pendingAck != null && !pendingAck.equals(message.data().path("knockbackAckId").asText())) return;
					if (pendingAck != null) room.pendingKnockbackAcks.remove(playerId);
					room.players.put(playerId, message.data().deepCopy());
					room.playerHealth.putIfAbsent(playerId, 100.0);
                    room.progression.computeIfAbsent(playerId, ignored -> new PlayerProgression());
					room.transformAt.put(playerId, clock.getAsLong());
					room.pendingPlayers.put(playerId, room.players.get(playerId));
				}
				case "snowballSync" -> {
					if (room.playerHealth.getOrDefault(playerId, 0.0) <= 0) return;
					var reported = message.data();
					var snapshot = reported.deepCopy();
					if (reported.path("isInvulnerable").asBoolean(false)) {
						if (!room.snowballInvulnerabilityExpired.contains(playerId)) {
							room.snowballInvulnerableUntil.putIfAbsent(playerId, clock.getAsLong() + SNOWBALL_GLOBAL_INVULNERABILITY_MS);
						}
						((com.fasterxml.jackson.databind.node.ObjectNode) snapshot).put("isInvulnerable",
								room.snowballInvulnerableUntil.getOrDefault(playerId, 0L) > clock.getAsLong());
					} else {
						if (room.snowballInvulnerableUntil.getOrDefault(playerId, 0L) > clock.getAsLong()) {
							((ObjectNode) snapshot).put("isInvulnerable", true);
						} else {
							room.snowballInvulnerableUntil.remove(playerId);
							room.snowballInvulnerabilityExpired.remove(playerId);
						}
					}
					room.snowballs.put(playerId, snapshot); room.pendingSnowballs.put(playerId, snapshot);
				}
				case "nameTagSync" -> room.nameTags.put(playerId, message.data());
				case "snowImpactHillCarveResult" -> {
					JsonNode hills = message.data() == null ? null : message.data().get("hills");
					if (hills != null && hills.isArray()) {
						for (JsonNode hill : hills) {
							JsonNode id = hill.get("id");
							if (id != null) room.snowHills.put(id.asText(), hill);
						}
					}
					JsonNode removedIds = message.data() == null ? null : message.data().get("removedHillIds");
					if (removedIds != null && removedIds.isArray()) {
						for (JsonNode id : removedIds) room.snowHills.remove(id.asText());
					}
				}
				case "snowImpactHillRemove" -> {
					JsonNode id = message.data() == null ? null : message.data().get("id");
					if (id != null) room.snowHills.remove(id.asText());
				}
				case "itemPickup" -> {
					JsonNode slotId = message.data() == null ? null : message.data().get("slotId");
					if (slotId != null) {
						room.fixedItemPickups.put(slotId.asText(),
								new FixedItemPickup(slotId.asText(), playerId, System.currentTimeMillis()));
					}
				}

				default -> { }
			}
		}
	}

	public record SnowTrailOutcome(SnowWorldState.Applied applied, String rejectionReason) {}

	public SnowWorldState.Applied applySnowTrail(String sessionId, String playerId, JsonNode data) {
		return applySnowTrailOutcome(sessionId, playerId, data).applied();
	}

	public SnowTrailOutcome applySnowTrailOutcome(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return new SnowTrailOutcome(null, "room_missing");
		synchronized (room) {
			if (room.closed) return new SnowTrailOutcome(null, "room_closed");
			JsonNode transform = room.players.get(playerId);
			if (transform == null || !"PLANET".equals(transform.path("scene").asText()))
				return new SnowTrailOutcome(null, "scene_or_transform");
			JsonNode snowball = room.snowballs.get(playerId);
			SnowWorldState.Point playerPosition = SnowWorldState.point(transform.path("position"));
			SnowWorldState.Point snowballPosition = snowball == null ? null
					: SnowWorldState.point(snowball.path("position"));
			if (snowball != null) {
				double currentRadius = snowball.path("radius").asDouble(Double.NaN);
				double requestedRadius = data == null ? Double.NaN : data.path("radius").asDouble(Double.NaN);
				if (!Double.isFinite(currentRadius) || !Double.isFinite(requestedRadius)
						|| Math.abs(currentRadius - requestedRadius) > Math.max(0.3, currentRadius * 0.1))
					return new SnowTrailOutcome(null, "radius_mismatch");
				if (snowballPosition == null || playerPosition == null)
					return new SnowTrailOutcome(null, "missing_position");
				if (snowballPosition.distance(playerPosition) > currentRadius * 2 + 20)
					return new SnowTrailOutcome(null, "player_snowball_distance");
			}
			long now = clock.getAsLong();
			String eventId = data == null ? "" : data.path("id").asText("");
			boolean duplicate = room.snow.alreadyApplied(playerId, eventId);
			SnowTrailBudget budget = room.snowTrailBudgets.computeIfAbsent(playerId, ignored -> new SnowTrailBudget(now));
			if (!duplicate && !budget.hasToken(now)) return new SnowTrailOutcome(null, "rate_limit");
			SnowWorldState.Point referencePosition = snowballPosition == null ? playerPosition : snowballPosition;
			String rejectionReason = room.snow.rejectionReason(data, referencePosition);
			if (rejectionReason != null) return new SnowTrailOutcome(null, rejectionReason);
			SnowWorldState.Applied applied = room.snow.apply(playerId, data,
					referencePosition);
			if (applied != null && !applied.duplicate()) budget.tokens -= 1;
			return new SnowTrailOutcome(applied, applied == null ? "unknown" : null);
		}
	}

	public record SnowHillApplied(String id, List<SnowWorldState.RestoreArea> areas,
			Map<Integer, Long> revisions, boolean duplicate) {}

	public SnowHillApplied applySnowImpactHill(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null) return null;
		synchronized (room) {
			if (room.closed || !"PLANET".equals(room.players.getOrDefault(playerId,
					com.fasterxml.jackson.databind.node.NullNode.getInstance()).path("scene").asText())) return null;
			String id = data.path("id").asText("");
			if (id.isBlank() || id.length() > 100) return null;
			if (room.snowHills.containsKey(id)) return new SnowHillApplied(id, List.of(), Map.of(), true);
			SnowWorldState.Point position = SnowWorldState.point(data.path("position"));
			JsonNode areaNodes = data.path("restoreAreas");
			if (position == null || position.length() < 400 || position.length() > 600
					|| !areaNodes.isArray() || areaNodes.size() != 7) return null;
			List<SnowWorldState.RestoreArea> areas = new ArrayList<>();
			for (JsonNode areaNode : areaNodes) {
				SnowWorldState.Point center = SnowWorldState.point(areaNode.path("center"));
				double radius = areaNode.path("radius").asDouble(Double.NaN);
				if (center == null || center.length() < 400 || center.length() > 600
						|| center.distance(position) > 65 || !Double.isFinite(radius)
						|| radius <= 0 || radius > 13) return null;
				areas.add(new SnowWorldState.RestoreArea(center, radius));
			}
			Map<Integer, Long> revisions = room.snow.restoreAreas(areas);
			room.snowHills.put(id, data);
			return new SnowHillApplied(id, List.copyOf(areas), revisions, false);
		}
	}

	public Map<String, Object> snowSnapshot(String sessionId, int chunkId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return Map.of();
		synchronized (room) {
			return room.closed ? Map.of() : room.snow.snapshot(chunkId);
		}
	}

	public Map<String, Object> initialSync(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return Map.of();
		synchronized (room) {
			if (room.closed) return Map.of();
			Map<String, Object> snapshot = new HashMap<>();
			snapshot.put("players", Map.copyOf(room.players));
			snapshot.put("knockbackAcks", Map.copyOf(room.pendingKnockbackAcks));
			snapshot.put("inactivePlayerIds", List.of());
			snapshot.put("snowballs", Map.copyOf(room.snowballs));
			snapshot.put("nameTags", Map.copyOf(room.nameTags));
			snapshot.put("snowImpactHills", List.copyOf(room.snowHills.values()));
			snapshot.put("snowAlgorithmVersion", SnowWorldState.ALGORITHM_VERSION);
			snapshot.put("enemies", enemySnapshots(room));
			snapshot.put("items", itemSnapshots(room));
			snapshot.put("itemPickups", fixedItemPickupSnapshot(room));
			snapshot.put("playerHealth", Map.copyOf(room.playerHealth));
			snapshot.put("healthRevisions", Map.copyOf(room.healthRevisions));
			return snapshot;
		}
	}

	private static List<EnemySnapshot> enemySnapshots(RoomState room) {
		return room.enemies.values().stream().map(AtomicReference::get).toList();
	}

	private static List<ItemSnapshot> itemSnapshots(RoomState room) {
		return room.items.values().stream().map(AtomicReference::get).toList();
	}

	// 리스폰 대기 중인 고정 슬롯만 서버 시계 기준 잔여 시간과 함께 전달
	private static Map<String, Object> fixedItemPickupSnapshot(RoomState room) {
		long now = System.currentTimeMillis();
		Map<String, Object> snapshot = new HashMap<>();
		room.fixedItemPickups.forEach((slotId, pickup) -> {
			long remaining = FIXED_ITEM_RESPAWN_MS - (now - pickup.pickedAtServer());
			if (remaining <= 0) {
				room.fixedItemPickups.remove(slotId, pickup);
				return;
			}
			snapshot.put(slotId, Map.of(
					"slotId", pickup.slotId(),
					"pickedBy", pickup.pickedBy() == null ? "" : pickup.pickedBy(),
					"remainingMs", remaining));
		});
		return snapshot;
	}

	public void tickEnemies(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (room.closed) return;
			pruneItems(room);
			room.budgets.values().forEach(budget -> budget.refill(clock.getAsLong()));
			long now = clock.getAsLong();
			List<PlayerPosition> activePlayers = collectPlayerPositions(room);
			if (activePlayers.isEmpty()) return;
			Vec3 reference = activePlayers.get(ThreadLocalRandom.current().nextInt(activePlayers.size())).position();

			if (!room.enemiesInitialized) {
				for (int i = 0; i < ENEMY_INITIAL_COUNT; i++) {
					if (spawnEnemy(room, reference)) room.enemiesDirty.set(true);
				}
				room.enemiesInitialized = true;
				room.nextEnemySpawnAt = now + ENEMY_RESPAWN_INTERVAL_MS;
				return;
			}

			if (room.enemies.size() < ENEMY_MAX_COUNT && now >= room.nextEnemySpawnAt) {
				if (spawnEnemy(room, reference)) room.enemiesDirty.set(true);
				room.nextEnemySpawnAt = now + ENEMY_RESPAWN_INTERVAL_MS;
			}
		}
	}

	public List<EnemySnapshot> drainEnemyState(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return null;
		synchronized (room) {
			if (room.closed) return null;
			if (!room.enemiesDirty.getAndSet(false)) return null;
			return enemySnapshots(room);
		}
	}

	public List<ItemSnapshot> drainItemState(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return null;
		synchronized (room) {
			if (room.closed) return null;
			if (!room.itemsDirty.getAndSet(false)) return null;
			return itemSnapshots(room);
		}
	}

    public List<EnemyHitEvent> drainEnemyHits(String sessionId) {
        RoomState room = rooms.get(sessionId);
        if (room == null) return List.of();
        synchronized (room) {
            List<EnemyHitEvent> hits = new ArrayList<>();
            EnemyHitEvent hit;
            while ((hit = room.pendingHits.poll()) != null) hits.add(hit);
            return hits;
        }
    }

	public List<EnemyDeathEvent> drainEnemyDeaths(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return List.of();
		synchronized (room) {
			if (room.closed) return List.of();
			if (room.pendingDeaths.isEmpty()) return List.of();
			List<EnemyDeathEvent> deaths = new ArrayList<>();
			EnemyDeathEvent death;
			while ((death = room.pendingDeaths.poll()) != null) deaths.add(death);
			return deaths;
		}
	}

	public List<ContactDamageEvent> drainContactDamage(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return List.of();
		synchronized (room) {
			if (room.closed) return List.of();
			if (room.pendingContactDamage.isEmpty()) return List.of();
			List<ContactDamageEvent> events = new ArrayList<>();
			ContactDamageEvent event;
			while ((event = room.pendingContactDamage.poll()) != null) events.add(event);
			return events;
		}
	}

	public void tickEnemyMovement(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (room.closed) return;
			if (room.enemies.isEmpty()) return;

			long now = clock.getAsLong();
			double deltaSeconds = computeDeltaSeconds(room, now);
			pruneContactCooldowns(room);

			List<PlayerPosition> players = collectPlayerPositions(room);
			if (players.isEmpty()) return;

			// Snapshot every enemy's position once at tick start so separation is computed against a
			// single consistent moment, not against positions other enemies are updating mid-loop.
			List<PlayerPosition> enemyPositions = room.enemies.entrySet().stream()
					.map(entry -> new PlayerPosition(entry.getKey(), Vec3.fromPosition(entry.getValue().get().position())))
					.toList();

			for (var entry : room.enemies.entrySet()) {
				String enemyId = entry.getKey();
				AtomicReference<EnemySnapshot> ref = entry.getValue();

				// The map is weakly-consistent under concurrent iteration: a hitscan on another thread
				// may have killed and removed this exact enemy since the snapshot above was taken.
				// Skip it rather than enqueue contact damage or resurrect it with a pose update.
				EnemySnapshot currentSnapshot = ref.get();
				if (currentSnapshot.hp() <= 0 || room.enemies.get(enemyId) != ref) continue;

				Vec3 position = Vec3.fromPosition(currentSnapshot.position());

				// Contact damage is independent of the chase target: every player within range of this
				// enemy takes damage on cooldown, not just the one it happens to be chasing.
				for (PlayerPosition player : players) {
					if (position.distanceTo(player.position()) <= ENEMY_CONTACT_RADIUS
							&& isContactDamageOffCooldown(room, enemyId, player.playerId(), now)) {
						room.contactCooldowns.put(contactKey(enemyId, player.playerId()), now);
                        damagePlayer(room, player.playerId(), Math.max(1, ENEMY_CONTACT_DAMAGE - progression(room, player.playerId()).stats().armor()));
					}
				}

				if (deltaSeconds <= 0) continue;

				PlayerPosition nearest = findNearestPlayer(position, players);
				if (nearest == null) continue;

				Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
				Vec3 toPlayer = nearest.position().subtract(position);
				Vec3 moveDirection = toPlayer.subtract(up.scale(toPlayer.dot(up)));

				Vec3 separation = new Vec3(0, 0, 0);
				for (PlayerPosition other : enemyPositions) {
					if (other.playerId().equals(enemyId)) continue;
					double distance = position.distanceTo(other.position());
					if (distance <= 1e-6 || distance >= ENEMY_MOVE_SEPARATION_RADIUS) continue;

					Vec3 away = position.subtract(other.position());
					away = away.subtract(up.scale(away.dot(up)));
					if (away.lengthSq() < 1e-6) continue;

					separation = separation.add(away.normalizeOrDefault(new Vec3(0, 0, 0))
							.scale((1 - distance / ENEMY_MOVE_SEPARATION_RADIUS) * ENEMY_SEPARATION_STRENGTH));
				}

				// Bound the aggregate, not each neighbor's contribution: crowd size must never
				// let separation cancel pursuit and leave a damage-free ring around the player.
				double maxSeparation = Math.sqrt(moveDirection.lengthSq()) * ENEMY_MAX_SEPARATION_TO_CHASE_RATIO;
				if (separation.lengthSq() > maxSeparation * maxSeparation) {
					separation = separation.scale(maxSeparation / Math.sqrt(separation.lengthSq()));
				}
				moveDirection = moveDirection.add(separation);
				if (moveDirection.lengthSq() < 1e-6) moveDirection = up.cross(new Vec3(1, 0, 0));

				Vec3 moveDirectionNorm = moveDirection.normalizeOrDefault(new Vec3(0, 0, 0));
				Vec3 impulse = room.knockbacks.getOrDefault(enemyId, new Vec3(0, 0, 0));
                double chaseSpeed = now < room.staggerUntil.getOrDefault(enemyId, 0L) ? 0 : currentSnapshot.moveSpeed();
                Vec3 candidatePosition = position.add(moveDirectionNorm.scale(chaseSpeed * deltaSeconds)).add(impulse.scale(deltaSeconds));
                Vec3 nextPosition = CombatStructures.move(position, groundPosition(candidatePosition, currentSnapshot.isElite()), currentSnapshot.isElite());
                Vec3 remainingImpulse = impulse.scale(Math.exp(-7 * deltaSeconds));
                if (remainingImpulse.lengthSq() < 0.01) { room.knockbacks.remove(enemyId); room.staggerUntil.remove(enemyId); }
                else room.knockbacks.put(enemyId, remainingImpulse);

				Vec3 right = up.cross(moveDirectionNorm).normalizeOrDefault(new Vec3(1, 0, 0));
				Vec3 forward = right.cross(up).normalizeOrDefault(moveDirectionNorm);
				Rotation rotation = quaternionFromBasis(right, up, forward);

				Position nextPositionRecord = nextPosition.toPosition();
				ref.updateAndGet(old -> old.hp() <= 0 ? old : old.withPose(nextPositionRecord, rotation));
				room.enemiesDirty.set(true);
			}
		}
	}

	private static double computeDeltaSeconds(RoomState room, long now) {
		long last = room.lastEnemyTickAt;
		room.lastEnemyTickAt = now;
		if (last == 0) return 0;
		double deltaSeconds = (now - last) / 1000.0;
		return Math.min(Math.max(deltaSeconds, 0), MAX_ENEMY_TICK_DELTA_SECONDS);
	}

	private static void pruneContactCooldowns(RoomState room) {
		if (room.contactCooldowns.isEmpty()) return;
		room.contactCooldowns.keySet().removeIf(key -> {
			int separator = key.indexOf('|');
			if (separator < 0) return true;
			String enemyId = key.substring(0, separator);
			String playerId = key.substring(separator + 1);
			return !room.enemies.containsKey(enemyId) || !room.players.containsKey(playerId);
		});
	}

	private static boolean isContactDamageOffCooldown(RoomState room, String enemyId, String playerId, long now) {
		Long last = room.contactCooldowns.get(contactKey(enemyId, playerId));
		return last == null || now - last >= ENEMY_CONTACT_DAMAGE_INTERVAL_MS;
	}

	private static String contactKey(String enemyId, String playerId) {
		return enemyId + "|" + playerId;
	}

	private List<PlayerPosition> collectPlayerPositions(RoomState room) {
		List<PlayerPosition> players = new ArrayList<>();
		for (var entry : room.players.entrySet()) {
			Vec3 position = lastKnownPosition(room, entry.getKey());
			if (position != null && "EMBER_PLANET".equals(entry.getValue().path("scene").asText())
					&& room.playerHealth.getOrDefault(entry.getKey(), 100.0) > 0) players.add(new PlayerPosition(entry.getKey(), position));
		}
		return players;
	}

	private static PlayerPosition findNearestPlayer(Vec3 enemyPosition, List<PlayerPosition> players) {
		PlayerPosition nearest = null;
		double nearestDistance = Double.MAX_VALUE;
		for (PlayerPosition player : players) {
			double distance = enemyPosition.distanceTo(player.position());
			if (distance < nearestDistance) {
				nearestDistance = distance;
				nearest = player;
			}
		}
		return nearest;
	}

	// Mirrors THREE.Quaternion.setFromRotationMatrix over a basis built from (right, up, forward)
	// columns, matching the client's prior local chase logic so enemy facing looks the same.
	private static Rotation quaternionFromBasis(Vec3 right, Vec3 up, Vec3 forward) {
		double m11 = right.x(), m12 = up.x(), m13 = forward.x();
		double m21 = right.y(), m22 = up.y(), m23 = forward.y();
		double m31 = right.z(), m32 = up.z(), m33 = forward.z();
		double trace = m11 + m22 + m33;
		double x, y, z, w;

		if (trace > 0) {
			double s = 0.5 / Math.sqrt(trace + 1.0);
			w = 0.25 / s;
			x = (m32 - m23) * s;
			y = (m13 - m31) * s;
			z = (m21 - m12) * s;
		} else if (m11 > m22 && m11 > m33) {
			double s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
			w = (m32 - m23) / s;
			x = 0.25 * s;
			y = (m12 + m21) / s;
			z = (m13 + m31) / s;
		} else if (m22 > m33) {
			double s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
			w = (m13 - m31) / s;
			x = (m12 + m21) / s;
			y = 0.25 * s;
			z = (m23 + m32) / s;
		} else {
			double s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
			w = (m21 - m12) / s;
			x = (m13 + m31) / s;
			y = (m23 + m32) / s;
			z = 0.25 * s;
		}

		return new Rotation(x, y, z, w);
	}

	public record HitscanResult(String shotId, String targetId, String weaponId,
			boolean accepted, double damage, double hp, boolean killed) {}
	public boolean applyWeaponFire(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null) return false;
		synchronized (room) {
			if (room.closed || requesterPosition(room, playerId) == null || room.playerHealth.getOrDefault(playerId, 100.0) <= 0) return false;
			Vec3 direction = vec3(data.get("direction"));
			if (!data.path("shotId").isTextual() || vec3(data.get("origin")) == null
					|| direction == null || direction.lengthSq() < 1e-6
					|| (data.has("muzzleOrigin") && vec3(data.get("muzzleOrigin")) == null)) return false;
            Vec3 origin = vec3(data.get("origin"));
            if (origin.subtract(requesterPosition(room, playerId)).lengthSq() > 20 * 20) return false;
            String shotId = data.path("shotId").asText("");
            CombatBudget budget = budget(room, playerId);
            if (!budget.fire(shotId, data.path("weaponId").asText(""), clock.getAsLong(), progression(room, playerId).stats().fireRateMultiplier())) return false;
            budget.setRay(shotId, origin, direction.normalizeOrDefault(new Vec3(0, 0, 1)));
            return true;
		}
	}
	private CombatBudget budget(RoomState room, String playerId) {
		return room.budgets.computeIfAbsent(playerId, ignored -> new CombatBudget(clock.getAsLong()));
	}
	public Optional<HitscanResult> applyHitscanCandidate(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null) return Optional.empty();
		synchronized (room) {
			if (room.closed || !budget(room, playerId).candidate(clock.getAsLong())) return Optional.empty();
			String id = data.path("shotId").asText("");
			String target = data.path("targetId").asText("");
			String weapon = data.path("weaponId").asText("");
			HitscanResult rejected = new HitscanResult(id, target, weapon, false, 0, 0, false);
			if (!budget(room, playerId).consume(id, weapon, clock.getAsLong())
					|| room.playerHealth.getOrDefault(playerId, 100.0) <= 0) return Optional.of(rejected);
			if ("player".equals(data.path("targetKind").asText())) {
				Vec3 targetPosition = requesterPosition(room, target);
				if (target.equals(playerId) || targetPosition == null || room.playerHealth.getOrDefault(target, 0.0) <= 0
						|| !isValidHitscanCandidate(room, playerId, new EnemySnapshot(target, targetPosition.toPosition(),
							Rotation.IDENTITY, 100, 100, false, 0), weapon, data)) return Optional.of(rejected);
				double applied = damagePlayer(room, target, "PISTOL".equals(weapon) ? 35 : 18);
				double hp = room.playerHealth.get(target);
				return Optional.of(new HitscanResult(id, target, weapon, applied > 0, applied, hp, hp == 0));
			}
			if (!"enemy".equals(data.path("targetKind").asText())) return Optional.of(rejected);
			if (!inEnemyScene(room, playerId)) return Optional.of(rejected);
			AtomicReference<EnemySnapshot> ref = room.enemies.get(target);
			if (ref == null) return Optional.of(rejected);
			EnemySnapshot previous = ref.get();
			if (previous.hp() <= 0 || !isValidHitscanCandidate(room, playerId, previous, weapon, data))
				return Optional.of(rejected);
            var stats = progression(room, playerId).stats();
			double damage = Math.min(previous.hp(), "PISTOL".equals(weapon) ? stats.pistolDamage() : stats.rifleDamage());
			if (damage <= 0) return Optional.of(rejected);
			double hp = previous.hp() - damage;
			Vec3 direction = vec3(data.get("hitDirection")).normalizeOrDefault(new Vec3(0, 0, 1));
            Vec3 up = Vec3.fromPosition(previous.position()).normalizeOrDefault(new Vec3(0, 1, 0));
            Vec3 tangent = direction.subtract(up.scale(direction.dot(up))).normalizeOrDefault(new Vec3(0, 0, 0));
            double impulseSpeed = "PISTOL".equals(weapon) ? 13 : 6;
            double knockbackMultiplier = finiteNumber(data.get("knockbackMultiplier"))
                    ? Math.max(0, Math.min(100, data.get("knockbackMultiplier").doubleValue())) : 3;
            impulseSpeed *= knockbackMultiplier;
            room.knockbacks.put(target, tangent.scale(impulseSpeed * (previous.isElite() ? 0.55 : 1)));
            room.staggerUntil.put(target, clock.getAsLong() + ("PISTOL".equals(weapon) ? 220 : 110));
            ref.set(previous.hit(hp, weapon, direction.toPosition())); room.enemiesDirty.set(true);
			boolean killed = hp == 0;
            room.pendingHits.add(new EnemyHitEvent(target, previous.hitSequence() + 1, previous.position(), direction.toPosition(), weapon, previous.isElite(), killed));
			if (killed) {
				room.enemies.remove(target); room.knockbacks.remove(target); room.staggerUntil.remove(target);
				room.pendingDeaths.add(new EnemyDeathEvent(target, previous.position(), previous.isElite()));
				spawnDrop(room, previous);
			}
			return Optional.of(new HitscanResult(id, target, weapon, true, damage, hp, killed));
		}
	}

	private double damagePlayer(RoomState room, String playerId, double damage) {
        if (progression(room, playerId).shieldUntil > clock.getAsLong()) return 0;
		double previous = room.playerHealth.getOrDefault(playerId, 0.0);
		double applied = Math.min(previous, Math.max(0, damage));
		if (applied <= 0) return 0;
		double hp = previous - applied;
		room.playerHealth.put(playerId, hp);
		if (hp == 0) {
            room.playerDeathAt.put(playerId, clock.getAsLong());
            progression(room, playerId).resetOnDeath();
			room.snowballs.remove(playerId);
			room.pendingSnowballs.remove(playerId);
        }
		room.pendingContactDamage.add(hp == 0
				? healthEvent(room, playerId, applied, takeSnowballKiller(room, playerId))
				: healthEvent(room, playerId, applied));
		return applied;
	}

	/** Self-only surrender/environmental death request; never removes session membership. */
	public void requestPlayerDeath(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
            if (!room.closed && room.playerHealth.containsKey(playerId)) {
                progression(room, playerId).shieldUntil = 0;
                damagePlayer(room, playerId, room.playerHealth.get(playerId));
            }
        }
	}

	public Optional<ContactDamageEvent> requestPlayerRespawn(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return Optional.empty();
		synchronized (room) {
			Long diedAt = room.playerDeathAt.get(playerId);
			if (room.closed) return Optional.empty();
			if (diedAt == null) {
                double max = progression(room, playerId).stats().maxHealth();
				return room.playerHealth.getOrDefault(playerId, 0.0) == max
						? Optional.of(new ContactDamageEvent(playerId, 0, max, max, room.healthRevisions.getOrDefault(playerId, 0L))) : Optional.empty();
			}
			if (clock.getAsLong() - diedAt < 1000) return Optional.empty();
			room.pendingContactDamage.removeIf(event -> event.playerId().equals(playerId));
            double max = progression(room, playerId).stats().maxHealth();
			room.playerDeathAt.remove(playerId); room.playerHealth.put(playerId, max);
			room.transformAt.remove(playerId);
			return Optional.of(healthEvent(room, playerId, 0));
		}
	}

    private PlayerProgression progression(RoomState room, String playerId) {
        return room.progression.computeIfAbsent(playerId, ignored -> new PlayerProgression());
    }

    public Optional<ProgressionResult> progressionState(String sessionId, String playerId) {
        RoomState room = rooms.get(sessionId);
        if (room == null) return Optional.empty();
        synchronized (room) {
            if (room.closed) return Optional.empty();
            return Optional.of(new ProgressionResult(progression(room, playerId).snapshot(clock.getAsLong()), "OK"));
        }
    }

    public Optional<ProgressionResult> progressionRequest(String sessionId, String playerId, String type, JsonNode data) {
        RoomState room = rooms.get(sessionId);
        if (room == null) return Optional.empty();
        synchronized (room) {
            if (room.closed) return Optional.empty();
            var progress = progression(room, playerId);
            long now = clock.getAsLong();
            String result = "OK";
            if (!progress.allowRequest(now)) result = "RATE_LIMITED";
            else if (!"progressionSyncRequest".equals(type)) {
                if (!inEnemyScene(room, playerId) || requesterPosition(room, playerId) == null
                        || room.playerHealth.getOrDefault(playerId, 0.0) <= 0) result = "NOT_ALIVE";
                else if ("progressionSelectRequest".equals(type)) {
                    double previousMax = progress.stats().maxHealth();
                    result = progress.select(data.path("offerId").asText(""), data.path("upgradeId").asText(""),
                            data.path("expectedRevision").isIntegralNumber() ? data.path("expectedRevision").asLong(-1) : -1);
                    if ("OK".equals(result)) healPlayer(room, playerId,
                            "HEAL".equals(data.path("upgradeId").asText()) ? 25 : progress.stats().maxHealth() - previousMax);
                } else if ("activeSkillRequest".equals(type)) {
                    if (!progress.activateShield(now)) result = "NOT_READY";
                    else room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "SHIELD",
                            requesterPosition(room, playerId).toPosition(), List.of(), 2));
                }
            }
            return Optional.of(new ProgressionResult(progress.snapshot(now), result));
        }
    }

    private void healPlayer(RoomState room, String playerId, double amount) {
        double hp = room.playerHealth.getOrDefault(playerId, 0.0);
        double max = progression(room, playerId).stats().maxHealth();
        if (hp <= 0 || amount <= 0 || hp >= max) return;
        double next = Math.min(max, hp + amount);
        room.playerHealth.put(playerId, next);
        // Zero damage is an absolute health update, not a negative damage/hit effect.
        room.pendingContactDamage.add(healthEvent(room, playerId, 0));
    }

    private ContactDamageEvent healthEvent(RoomState room, String playerId, double damage) {
        return healthEvent(room, playerId, damage, null);
    }

    private ContactDamageEvent healthEvent(RoomState room, String playerId, double damage, String killerId) {
        long revision = room.healthRevisions.merge(playerId, 1L, Long::sum);
        return new ContactDamageEvent(playerId, damage, room.playerHealth.getOrDefault(playerId, 0.0),
                progression(room, playerId).stats().maxHealth(), revision, killerId);
    }

    /** Consumes the victim's last snowball hit; returns the attacker if it landed recently enough. */
    private String takeSnowballKiller(RoomState room, String victimId) {
        SnowballHitCredit credit = room.lastSnowballHit.remove(victimId);
        if (credit == null || clock.getAsLong() - credit.at() > SNOWBALL_KILL_CREDIT_WINDOW_MS) return null;
        return room.players.containsKey(credit.attackerId()) ? credit.attackerId() : null;
    }

    /** Bounded work: at most two enemy scans per active player per cooldown, no catch-up bursts. */
    public void tickProgression(String sessionId) {
        RoomState room = rooms.get(sessionId);
        if (room == null) return;
        synchronized (room) {
            if (room.closed) return;
            long now = clock.getAsLong();
            for (var entry : room.progression.entrySet()) {
                String playerId = entry.getKey();
                var p = entry.getValue();
                long elapsed = p.lastTickAt < 0 ? 0 : Math.min(1000, Math.max(0, now - p.lastTickAt));
                boolean healDue = p.lastTickAt < 0 || elapsed >= 200;
                if (healDue) p.lastTickAt = now;
                Vec3 origin = lastKnownPosition(room, playerId);
                if (origin == null || !inEnemyScene(room, playerId) || room.playerHealth.getOrDefault(playerId, 0.0) <= 0) {
                    p.lastTickAt = now;
                    continue;
                }
                if (healDue) healPlayer(room, playerId, p.stats().regeneration() * elapsed / 1000.0);
                int arc = p.rank(PlayerProgression.Upgrade.ARC_BOLT);
                if (arc > 0 && now >= p.nextArcAt) {
                    p.nextArcAt = now + 1800 - 150L * (arc - 1);
                    autoAttack(room, playerId, origin, "ARC_BOLT", 18 + 2 * (arc - 1), 20 + 10 * (arc - 1), 1 + (arc - 1) / 2);
                }
                int pulse = p.rank(PlayerProgression.Upgrade.PULSE);
                if (pulse > 0 && now >= p.nextPulseAt) {
                    p.nextPulseAt = now + 4000 - 250L * (pulse - 1);
                    autoAttack(room, playerId, origin, "PULSE", 5 + .75 * (pulse - 1), 15 + 10 * (pulse - 1), ENEMY_MAX_COUNT);
                }
            }
        }
    }

    private void autoAttack(RoomState room, String playerId, Vec3 origin, String skill, double range, double damage, int count) {
        Vec3 eye = origin.add(origin.normalizeOrDefault(new Vec3(0, 1, 0)).scale(1.2));
        List<EnemySnapshot> targets = room.enemies.values().stream().map(AtomicReference::get)
                .filter(enemy -> enemy.hp() > 0 && origin.distanceTo(Vec3.fromPosition(enemy.position())) <= range)
                .sorted(java.util.Comparator.comparingDouble(enemy -> origin.distanceTo(Vec3.fromPosition(enemy.position()))))
                .filter(enemy -> {
                    Vec3 center = Vec3.fromPosition(enemy.position());
                    var hit = terrain().trace(eye, center);
                    return hit == null || hit.position().distanceTo(eye) + .3 >= center.distanceTo(eye);
                }).limit(count).toList();
        if (targets.isEmpty()) return;
        for (var enemy : targets) {
            var ref = room.enemies.get(enemy.id());
            if (ref == null || ref.get().hp() <= 0) continue;
            var previous = ref.get();
            double hp = Math.max(0, previous.hp() - damage);
            Position direction = Vec3.fromPosition(previous.position()).subtract(origin).normalizeOrDefault(new Vec3(0, 1, 0)).toPosition();
            // Existing hit particles use the firearm visual vocabulary; the separate skill event renders the attack itself.
            ref.set(previous.hit(hp, "RIFLE", direction));
            room.enemiesDirty.set(true);
            room.pendingHits.add(new EnemyHitEvent(previous.id(), previous.hitSequence() + 1, previous.position(), direction, "RIFLE", previous.isElite(), hp == 0));
            if (hp == 0) {
                room.enemies.remove(previous.id()); room.knockbacks.remove(previous.id()); room.staggerUntil.remove(previous.id());
                room.pendingDeaths.add(new EnemyDeathEvent(previous.id(), previous.position(), previous.isElite()));
                spawnDrop(room, previous);
            }
        }
        room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, skill, origin.toPosition(),
                targets.stream().map(EnemySnapshot::position).toList(), range));
    }

    public List<SkillEvent> drainSkills(String sessionId) {
        RoomState room = rooms.get(sessionId);
        if (room == null) return List.of();
        synchronized (room) {
            List<SkillEvent> events = new ArrayList<>(room.pendingSkills);
            room.pendingSkills.clear(); return events;
        }
    }

	private void spawnDrop(RoomState room, EnemySnapshot deadEnemy) {
		String itemType = deadEnemy.isElite() ? "DUMMY_DROP_ELITE" : "DUMMY_DROP";
		Position up = Vec3.fromPosition(deadEnemy.position()).normalizeOrDefault(new Vec3(0, 1, 0)).toPosition();
		String id = "item-server-" + room.nextItemId.getAndIncrement();
		room.items.put(id, new AtomicReference<>(new ItemSnapshot(id, itemType, deadEnemy.position(), up, true)));
		room.itemCreatedAt.put(id, clock.getAsLong());
		pruneItems(room); room.itemsDirty.set(true);
	}
	private void pruneItems(RoomState room) {
		long now = clock.getAsLong();
		for (var entry : room.itemCreatedAt.entrySet()) {
			if (now - entry.getValue() >= ITEM_TTL_MS) {
				room.items.remove(entry.getKey()); room.itemCreatedAt.remove(entry.getKey()); room.itemsDirty.set(true);
			}
		}
		while (room.items.size() > MAX_ITEMS) {
			String oldest = room.itemCreatedAt.entrySet().stream().min(Map.Entry.comparingByValue()).orElseThrow().getKey();
			room.items.remove(oldest); room.itemCreatedAt.remove(oldest); room.itemsDirty.set(true);
		}
	}
	private static double hitscanRange(String weaponId) {
		return switch (weaponId) {
			case "RIFLE" -> HITSCAN_RIFLE_RANGE;
			case "PISTOL" -> HITSCAN_PISTOL_RANGE;
			default -> 0;
		};
	}

	private boolean isValidHitscanCandidate(RoomState room, String shooterPlayerId,
			EnemySnapshot enemy, String weaponId, JsonNode data) {
		Vec3 shooter = requesterPosition(room, shooterPlayerId);
		if (shooter == null) return false;

		Vec3 direction = vec3(data.get("hitDirection"));
		if (direction == null) return false;
		direction = direction.normalizeOrDefault(null);
		if (direction == null) return false;

		Vec3 toEnemy = Vec3.fromPosition(enemy.position()).subtract(shooter);
		double distance = Math.sqrt(toEnemy.lengthSq());
		double range = hitscanRange(weaponId);
		if (distance <= 1e-6 || range <= 0 || distance > range) return false;

        CombatBudget.Shot shot = budget(room, shooterPlayerId).shot(data.path("shotId").asText(""));
        if (shot == null || shot.origin() == null || shot.direction() == null) return false;
        if (direction.dot(shot.direction()) < 0.999) return false;
        // Camera shoulder offset dominates at close range. Validate against the recorded
        // camera ray and a model envelope (including animation/network interpolation).
        Vec3 fromCamera = Vec3.fromPosition(enemy.position()).subtract(shot.origin());
        double alongRay = fromCamera.dot(shot.direction());
        double envelope = (enemy.isElite() ? 1.7 : 1) * 2.3;
        if (alongRay < -envelope || alongRay > range + envelope) return false;
        return fromCamera.subtract(shot.direction().scale(Math.max(0, alongRay))).lengthSq()
                <= envelope * envelope;
	}

	private static boolean finiteNumber(JsonNode node) {
		return node != null && node.isNumber() && Double.isFinite(node.doubleValue()) && Math.abs(node.doubleValue()) <= 1_000_000;
	}
	private static Vec3 vec3(JsonNode node) {
		if (node == null || !node.isObject()) return null;
		JsonNode x = node.get("x");
		JsonNode y = node.get("y");
		JsonNode z = node.get("z");
		if (!finiteNumber(x) || !finiteNumber(y) || !finiteNumber(z)) return null;
		double vx = x.asDouble(Double.NaN);
		double vy = y.asDouble(Double.NaN);
		double vz = z.asDouble(Double.NaN);
		if (!Double.isFinite(vx) || !Double.isFinite(vy) || !Double.isFinite(vz)) return null;
		return new Vec3(vx, vy, vz);
	}

	// Never trusts the client-reported position in the request: distance is checked against the
	// requester's latest server-known transform (room.players), not what the client claims.
	public Optional<ItemPickupResult> applyItemPickupRequest(String sessionId, String requesterPlayerId, JsonNode data) {
		if (data == null) return Optional.empty();
		JsonNode itemIdNode = data.get("itemId");
		if (itemIdNode == null || itemIdNode.isNull()) return Optional.empty();
		String itemId = itemIdNode.asText();

		RoomState room = rooms.get(sessionId);
		if (room == null) return Optional.empty();
		synchronized (room) {
			if (room.closed) return Optional.empty();
			if (!inEnemyScene(room, requesterPlayerId) || room.playerHealth.getOrDefault(requesterPlayerId, 0.0) <= 0) return Optional.empty();
			if (!budget(room, requesterPlayerId).pickup(clock.getAsLong())) return Optional.empty();
			pruneItems(room);
			AtomicReference<ItemSnapshot> ref = room.items.get(itemId);
			if (ref == null) return Optional.empty();

			ItemSnapshot current = ref.get();
			if (!current.active()) return Optional.empty();

			Vec3 requester = requesterPosition(room, requesterPlayerId);
			if (requester == null) return Optional.empty();
            double radius = current.itemType().startsWith("DUMMY_DROP") ? progression(room, requesterPlayerId).stats().pickupRadius() : ITEM_PICKUP_RADIUS;
			if (requester.distanceTo(Vec3.fromPosition(current.position())) > radius) return Optional.empty();

			// Only the caller that actually flips active true -> false wins the pickup; a concurrent
			// winner for the same item makes this CAS fail and this caller is rejected instead.
			if (!ref.compareAndSet(current, current.withActive(false))) return Optional.empty();

			room.items.remove(itemId, ref);
			room.itemCreatedAt.remove(itemId);
			room.itemsDirty.set(true);
            progression(room, requesterPlayerId).addExperience(switch (current.itemType()) {
                case "DUMMY_DROP" -> 10; case "DUMMY_DROP_ELITE" -> 40; default -> 0;
            });
			return Optional.of(new ItemPickupResult(itemId, current.itemType()));
		}
	}

	private static boolean inEnemyScene(RoomState room, String playerId) {
		JsonNode player = room.players.get(playerId);
		return player != null && "EMBER_PLANET".equals(player.path("scene").asText());
	}

	private Vec3 requesterPosition(RoomState room, String playerId) {
		Long receivedAt = room.transformAt.get(playerId);
		if (receivedAt == null || clock.getAsLong() - receivedAt >= MAX_TRANSFORM_AGE_MS) return null;
		return lastKnownPosition(room, playerId);
	}

	/** Commit a validated snowball hit before the target's render loop can stall. */
	public JsonNode applySnowballImpact(String sessionId, String attackerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null || !data.isObject()) return null;
		synchronized (room) {
			String targetId = data.path("targetPeerId").asText("");
			String hitId = data.path("id").asText("");
			if (room.closed || targetId.isBlank() || targetId.equals(attackerId)
					|| hitId.isBlank() || hitId.length() > 96
					|| room.appliedSnowballImpacts.contains(attackerId + ':' + hitId)
					|| !data.path("wasDashing").asBoolean(false)
					|| !finiteNumber(data.get("impactSpeed"))
					|| data.path("impactSpeed").asDouble() < 5 || data.path("impactSpeed").asDouble() > 100) return null;
			JsonNode attacker = room.players.get(attackerId);
			JsonNode target = room.players.get(targetId);
			if (attacker == null || target == null || !attacker.path("scene").asText().equals(target.path("scene").asText())
					|| room.playerHealth.getOrDefault(attackerId, 0.0) <= 0 || room.playerHealth.getOrDefault(targetId, 0.0) <= 0
					|| !("SNOW".equals(target.path("scene").asText()) || "PLANET".equals(target.path("scene").asText()))
					|| room.snowballInvulnerableUntil.getOrDefault(targetId, 0L) > clock.getAsLong()
					|| room.snowballAttackerCooldownUntil.getOrDefault(targetId, Map.of())
							.getOrDefault(attackerId, 0L) > clock.getAsLong()) return null;
			Vec3 attackerPosition = lastKnownPosition(room, attackerId);
			Vec3 targetPosition = lastKnownPosition(room, targetId);
			Vec3 hitPosition = vec3(data.get("hitPosition"));
			Vec3 direction = vec3(data.get("direction"));
			if (attackerPosition == null || targetPosition == null || hitPosition == null
					|| direction == null || !finiteNumber(data.get("impactRadius"))) return null;
			double impactRadius = data.path("impactRadius").asDouble();
			if (impactRadius <= 0 || impactRadius > MAX_IMPACT_RADIUS) return null;
			JsonNode attackerSnowball = room.snowballs.get(attackerId);
			if (attackerSnowball != null && finiteNumber(attackerSnowball.get("radius"))
					&& impactRadius > attackerSnowball.path("radius").asDouble() + 0.75) return null;
			JsonNode targetSnowball = room.snowballs.get(targetId);
			double targetRadius = targetSnowball != null && finiteNumber(targetSnowball.get("radius"))
					? Math.clamp(targetSnowball.path("radius").asDouble(), 0.5, MAX_IMPACT_RADIUS) : 0.5;
			double playerReach = 2 * SNOWBALL_PUSH_OFFSET + 2 * (impactRadius + targetRadius) + SNOWBALL_IMPACT_MARGIN;
			double tangentReach = SNOWBALL_PUSH_OFFSET + impactRadius + 2 * targetRadius + SNOWBALL_IMPACT_MARGIN;
			double radialReach = impactRadius + targetRadius + SNOWBALL_IMPACT_MARGIN;
			double hitReach = Math.hypot(tangentReach, radialReach);
			if (attackerPosition.distanceTo(targetPosition) > Math.max(12, playerReach)
					|| hitPosition.distanceTo(targetPosition) > Math.max(6, hitReach)) return null;
			Vec3 up = targetPosition.normalizeOrDefault(new Vec3(0, 1, 0));
			Vec3 away = targetPosition.subtract(attackerPosition);
			away = away.subtract(up.scale(away.dot(up))).normalizeOrDefault(new Vec3(1, 0, 0));
			Vec3 intended = targetPosition.add(away.scale(4.5));
			intended = intended.normalizeOrDefault(up).scale(Math.sqrt(targetPosition.lengthSq()));
			CombatCollisionWorld world = "PLANET".equals(target.path("scene").asText())
					? CombatCollisionWorld.terrain() : terrain();
			var obstruction = world.trace(targetPosition.add(up.scale(1.0)), intended.add(up.scale(1.0)));
			if (obstruction != null && obstruction.fraction() < 1) {
				intended = targetPosition.add(intended.subtract(targetPosition).scale(Math.max(0, obstruction.fraction() - 0.1)));
			}
			ObjectNode corrected = ((ObjectNode) target).deepCopy();
			corrected.putObject("position").put("x", intended.x()).put("y", intended.y()).put("z", intended.z());
			room.players.put(targetId, corrected);
			room.pendingPlayers.put(targetId, corrected);
			room.pendingKnockbackAcks.put(targetId, attackerId + ':' + hitId);
			room.snowballInvulnerableUntil.put(targetId, clock.getAsLong() + SNOWBALL_GLOBAL_INVULNERABILITY_MS);
			room.snowballAttackerCooldownUntil.computeIfAbsent(targetId, ignored -> new HashMap<>())
					.put(attackerId, clock.getAsLong() + SNOWBALL_ATTACKER_HIT_COOLDOWN_MS);
			room.lastSnowballHit.put(targetId, new SnowballHitCredit(attackerId, clock.getAsLong()));
			room.snowballInvulnerabilityExpired.remove(targetId);
			if (room.snowballs.get(targetId) instanceof ObjectNode previousSnowball) {
				ObjectNode protectedSnowball = previousSnowball.deepCopy();
				protectedSnowball.put("isInvulnerable", true);
				room.snowballs.put(targetId, protectedSnowball);
				room.pendingSnowballs.put(targetId, protectedSnowball);
			}
			String key = attackerId + ':' + hitId;
			room.appliedSnowballImpacts.add(key);
			if (room.appliedSnowballImpacts.size() > 512) room.appliedSnowballImpacts.clear();
			ObjectNode result = ((ObjectNode) data).deepCopy();
			// Victims scale damage by attacker/target score, so never trust the attacker's own claim.
			if (attackerSnowball != null && finiteNumber(attackerSnowball.get("totalScore"))
					&& attackerSnowball.path("totalScore").asDouble() > 0) {
				result.put("attackerScore", attackerSnowball.path("totalScore").asDouble());
			} else {
				result.remove("attackerScore");
			}
			result.putObject("targetPosition").put("x", intended.x()).put("y", intended.y()).put("z", intended.z());
			result.put("knockbackAckId", key);
			return result;
		}
	}

	private Vec3 lastKnownPosition(RoomState room, String playerId) {
		JsonNode player = room.players.get(playerId);
		return player == null ? null : vec3(player.get("position"));
	}

	private boolean spawnEnemy(RoomState room, Vec3 reference) {
		ThreadLocalRandom random = ThreadLocalRandom.current();
		for (int attempt = 0; attempt < ENEMY_SPAWN_MAX_ATTEMPTS; attempt++) {
			Vec3 candidate = randomSpawnPosition(reference, random);
			if (!isClearOfEnemies(room, candidate)) continue;

			boolean isElite = random.nextDouble() < ENEMY_ELITE_CHANCE;
			candidate = groundPosition(candidate, isElite);
			double maxHp = isElite ? ENEMY_BASE_HP * ENEMY_ELITE_HP_MULTIPLIER : ENEMY_BASE_HP;
			double moveSpeed = isElite ? ENEMY_ELITE_MOVE_SPEED : ENEMY_BASE_MOVE_SPEED;
			String id = "enemy-server-" + room.nextEnemyId.getAndIncrement();
			EnemySnapshot snapshot = new EnemySnapshot(id, candidate.toPosition(), uprightRotation(candidate),
					maxHp, maxHp, isElite, moveSpeed);
			room.enemies.put(id, new AtomicReference<>(snapshot));
			return true;
		}
		return false;
	}

	private static Rotation uprightRotation(Vec3 position) {
        Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
        Vec3 right = up.cross(Math.abs(up.y()) < 0.9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0)).normalizeOrDefault(new Vec3(1, 0, 0));
        return quaternionFromBasis(right, up, right.cross(up));
    }

    private static Vec3 randomSpawnPosition(Vec3 reference, ThreadLocalRandom random) {
		Vec3 up = reference.normalizeOrDefault(new Vec3(0, 1, 0));
		double distance = ENEMY_SPAWN_MIN_RADIUS + random.nextDouble() * (ENEMY_SPAWN_MAX_RADIUS - ENEMY_SPAWN_MIN_RADIUS);
		double angle = distance / PLANET_RADIUS;
		double azimuth = random.nextDouble() * Math.PI * 2;

		boolean useYArbitrary = Math.abs(up.y()) < 0.9;
		Vec3 arbitrary = useYArbitrary ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0);
		Vec3 tangentA = up.cross(arbitrary).normalizeOrDefault(new Vec3(1, 0, 0));
		Vec3 tangentB = up.cross(tangentA).normalizeOrDefault(new Vec3(0, 0, 1));
		Vec3 tangentDirection = tangentA.scale(Math.cos(azimuth)).add(tangentB.scale(Math.sin(azimuth)));

		Vec3 surfaceDirection = up.scale(Math.cos(angle)).add(tangentDirection.scale(Math.sin(angle)))
				.normalizeOrDefault(up);
		return surfaceDirection.scale(PLANET_RADIUS + ENEMY_SURFACE_OFFSET);
	}

	private static boolean isClearOfEnemies(RoomState room, Vec3 candidate) {
		for (AtomicReference<EnemySnapshot> ref : room.enemies.values()) {
			EnemySnapshot enemy = ref.get();
			if (candidate.distanceTo(Vec3.fromPosition(enemy.position())) < ENEMY_SPAWN_MIN_SEPARATION) return false;
		}
		return true;
	}

	private static Optional<Vec3> averagePlayerPosition(RoomState room) {
		double sx = 0, sy = 0, sz = 0;
		int count = 0;
		for (JsonNode player : room.players.values()) {
			JsonNode position = player.get("position");
			if (position == null) continue;
			sx += position.path("x").asDouble();
			sy += position.path("y").asDouble();
			sz += position.path("z").asDouble();
			count++;
		}
		if (count == 0) return Optional.empty();
		return Optional.of(new Vec3(sx / count, sy / count, sz / count));
	}

	/** Stop stale snowball motion without removing session members from the world. */
	public List<String> expirePlayerActivity(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return List.of();
		synchronized (room) {
			if (room.closed) return List.of();
			long now = clock.getAsLong();
			List<String> expired = room.transformAt.entrySet().stream()
					.filter(entry -> now - entry.getValue() >= MAX_TRANSFORM_AGE_MS)
					.map(Map.Entry::getKey).toList();
			for (String playerId : expired) {
				room.transformAt.remove(playerId);
				if (room.snowballs.get(playerId) instanceof com.fasterxml.jackson.databind.node.ObjectNode previous) {
					var stopped = previous.deepCopy();
					stopped.put("velocity", 0).put("isDashing", false);
					stopped.put("isInvulnerable", room.snowballInvulnerableUntil.getOrDefault(playerId, 0L) > now);
					stopped.remove("impact");
					room.snowballs.put(playerId, stopped);
					room.pendingSnowballs.put(playerId, stopped);
				}
			}
			room.snowballAttackerCooldownUntil.values().forEach(byAttacker -> byAttacker.values().removeIf(until -> until <= now));
			room.snowballAttackerCooldownUntil.values().removeIf(Map::isEmpty);
			for (var entry : room.snowballInvulnerableUntil.entrySet().stream().toList()) {
				if (entry.getValue() > now) continue;
				room.snowballInvulnerableUntil.remove(entry.getKey());
				room.snowballInvulnerabilityExpired.add(entry.getKey());
				if (room.snowballs.get(entry.getKey()) instanceof com.fasterxml.jackson.databind.node.ObjectNode previous) {
					var expiredSnapshot = previous.deepCopy();
					expiredSnapshot.put("isInvulnerable", false);
					room.snowballs.put(entry.getKey(), expiredSnapshot);
					room.pendingSnowballs.put(entry.getKey(), expiredSnapshot);
				}
			}
			return expired;
		}
	}

	public Map<String, Object> drainWorldState(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return null;
		synchronized (room) {
			if (room.closed) return null;
			Map<String, JsonNode> players = drainPending(room.pendingPlayers);
			Map<String, JsonNode> snowballs = drainPending(room.pendingSnowballs);
			if (players.isEmpty() && snowballs.isEmpty()) return null;
			return Map.of("transforms", players, "snowballs", snowballs);
		}
	}

	public void removePlayer(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (room.closed) return;
			room.players.remove(playerId);
			room.pendingKnockbackAcks.remove(playerId);
			room.pendingPlayers.remove(playerId); room.pendingSnowballs.remove(playerId);
			room.playerHealth.remove(playerId); room.playerDeathAt.remove(playerId);
            room.progression.remove(playerId);
            room.healthRevisions.remove(playerId);
            room.pendingSkills.removeIf(event -> event.playerId().equals(playerId));
			room.transformAt.remove(playerId); room.budgets.remove(playerId);
			room.snowTrailBudgets.remove(playerId);
			room.pendingContactDamage.removeIf(event -> event.playerId().equals(playerId));
			room.snowballs.remove(playerId);
			room.snowballInvulnerableUntil.remove(playerId); room.snowballInvulnerabilityExpired.remove(playerId);
			room.snowballAttackerCooldownUntil.remove(playerId);
			room.snowballAttackerCooldownUntil.values().forEach(byAttacker -> byAttacker.remove(playerId));
			room.lastSnowballHit.remove(playerId);
			room.nameTags.remove(playerId);
			pruneContactCooldowns(room);
		}
	}

	public void removeRoom(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			room.closed = true; rooms.remove(sessionId, room);
			room.players.clear(); room.pendingPlayers.clear(); room.pendingKnockbackAcks.clear();
			room.appliedSnowballImpacts.clear(); room.pendingSnowballs.clear(); room.transformAt.clear(); room.budgets.clear();
			room.playerHealth.clear(); room.playerDeathAt.clear();
            room.progression.clear(); room.pendingSkills.clear();
            room.healthRevisions.clear();
			room.knockbacks.clear(); room.staggerUntil.clear();
			room.enemies.clear(); room.items.clear(); room.itemCreatedAt.clear();
			room.pendingHits.clear(); room.pendingDeaths.clear(); room.pendingContactDamage.clear(); room.contactCooldowns.clear();
			room.snowballs.clear(); room.snowballInvulnerableUntil.clear(); room.snowballInvulnerabilityExpired.clear();
			room.snowballAttackerCooldownUntil.clear(); room.lastSnowballHit.clear();
			room.nameTags.clear(); room.snowHills.clear();
		}
	}
	public Iterable<String> sessionIds() { return List.copyOf(rooms.keySet()); }
	public String generation(String sessionId) {
		RoomState room = rooms.get(sessionId);
		return room == null ? "" : room.generation;
	}
	public Map<String, Object> envelope(String sessionId, Map<String, ?> payload) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return Map.of();
		synchronized (room) {
			Map<String, Object> result = new HashMap<>(payload);
			result.put("sessionId", sessionId); result.put("generation", room.generation);
			result.put("sequence", ++room.sequence); return result;
		}
	}

	private Map<String, JsonNode> drainPending(Map<String, JsonNode> pending) {
		Map<String, JsonNode> drained = new HashMap<>();
		pending.forEach((playerId, payload) -> {
			if (pending.remove(playerId, payload)) drained.put(playerId, payload);
		});
		return drained;
	}
}
