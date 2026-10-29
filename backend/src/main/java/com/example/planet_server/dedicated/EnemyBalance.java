package com.example.planet_server.dedicated;

import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.random.RandomGenerator;

/**
 * Ember enemy tuning. Defaults live here; Firestore {@code gameBalance/ember} may override any
 * subset of fields at runtime (see {@link EnemyBalanceStore}). Immutable, so a tick that read one
 * instance never sees a half-applied balance patch.
 */
public record EnemyBalance(
		double spawnMinRadius,
		double spawnMaxRadius,
		double aggroRadius,
		int roomMaxCount,
		LevelCurve maxPerPlayer,
		LevelCurve spawnIntervalMs,
		LevelCurve eliteChance,
		LevelCurve hpMultiplier,
		LevelCurve moveSpeedMultiplier,
		Map<EnemyType, TypeSpawn> spawnTable,
		Ranged ranged,
		Projectile projectile,
		Targeting targeting,
		Melee melee) {

	/** value(level) = clamp(base + perLevel * (level - 1), min, max). */
	public record LevelCurve(double base, double perLevel, double min, double max) {
		public double at(int level) {
			return Math.max(min, Math.min(max, base + perLevel * (Math.max(1, level) - 1)));
		}

		void validate(String name, double lowest, double highest) {
			if (!Double.isFinite(base) || !Double.isFinite(perLevel) || !Double.isFinite(min) || !Double.isFinite(max))
				throw new IllegalArgumentException(name + " must be finite");
			if (min > max) throw new IllegalArgumentException(name + ".min must not exceed max");
			if (min < lowest || max > highest)
				throw new IllegalArgumentException(name + " must stay within [" + lowest + ", " + highest + "]");
		}

		static LevelCurve from(Object raw, LevelCurve fallback) {
			Map<?, ?> map = section(raw, "level curve");
			if (map == null) return fallback;
			return new LevelCurve(number(map, "base", fallback.base), number(map, "perLevel", fallback.perLevel),
					number(map, "min", fallback.min), number(map, "max", fallback.max));
		}
	}

	/** Share of a player's spawns that become this type; the curve starts at minLevel. MELEE takes the rest. */
	public record TypeSpawn(int minLevel, LevelCurve share) {
		public double shareAt(int level) { return level < minLevel ? 0 : share.at(level - minLevel + 1); }
	}

	/** Ranged enemies hold a band around their target and fire homing shots from inside fireRange. */
	public record Ranged(double hpMultiplier, double moveSpeed, double preferredMinDistance,
			double preferredMaxDistance, double fireRange, double fireIntervalMs) {}

	/** Homing shots steer at most turnRateDegPerSec, and only for their first homingDistance units. */
	public record Projectile(double speed, double homingDistance, double maxDistance,
			double turnRateDegPerSec, double damage, double hitRadius) {}

	/** score = distanceWeight * closeness(0..1) + damageWeight * (recent damage / 100), damage decaying by halfLife. */
	public record Targeting(double distanceWeight, double damageWeight, double threatHalfLifeMs, double switchMargin) {}

	/**
	 * Inside claimRadius melee enemies reserve one of slotCount spots at slotRadius and attack from
	 * there within attackRange; the rest queue on waitSlotCount spots at waitRadius.
	 */
	public record Melee(double attackRange, int slotCount, double slotRadius, int waitSlotCount,
			double waitRadius, double claimRadius) {}

	public static final EnemyBalance DEFAULT = new EnemyBalance(
			// Every enemy is a full model on every client: 48 per room made Ember stutter.
			26, 54, 70, 24,
			// +1 enemy every 5 levels, 8 → 10
			new LevelCurve(8, 0.2, 1, 10),
			// 2.0s → 0.8s between spawns per player
			new LevelCurve(2000, -40, 800, 2000),
			new LevelCurve(0.15, 0.01, 0, 0.45),
			new LevelCurve(1, 0.04, 1, 5),
			new LevelCurve(1, 0.01, 1, 1.6),
			// Ranged from level 10 at 10%, reaching 30% at level 20.
			Map.of(EnemyType.RANGED, new TypeSpawn(10, new LevelCurve(0.1, 0.02, 0, 0.3))),
			new Ranged(0.7, 2.24, 14, 22, 32, 2200),
			new Projectile(11.7, 14, 45, 60, 10, 0.9),
			new Targeting(1, 1.5, 5000, 0.25),
			// Bodies are 1.4 wide: six fit side by side on a 1.7 ring, ten on the 4.6 ring behind it.
			new Melee(2, 6, 1.7, 10, 4.6, 14));

	public EnemyBalance {
		if (!(spawnMinRadius > 0 && spawnMinRadius < spawnMaxRadius))
			throw new IllegalArgumentException("spawnMinRadius must be positive and below spawnMaxRadius");
		// Freshly spawned enemies must already be inside aggro range or they would idle at birth.
		if (!(spawnMaxRadius < aggroRadius && aggroRadius <= 500))
			throw new IllegalArgumentException("aggroRadius must exceed spawnMaxRadius and be at most 500");
		if (roomMaxCount < 1 || roomMaxCount > 200) throw new IllegalArgumentException("roomMaxCount must be 1..200");
		maxPerPlayer.validate("maxPerPlayer", 0, roomMaxCount);
		spawnIntervalMs.validate("spawnIntervalMs", 100, 600_000);
		eliteChance.validate("eliteChance", 0, 1);
		hpMultiplier.validate("hpMultiplier", 0.1, 100);
		moveSpeedMultiplier.validate("moveSpeedMultiplier", 0.1, 10);

		spawnTable = Collections.unmodifiableMap(copyOf(spawnTable));
		double maxShare = 0;
		for (var entry : spawnTable.entrySet()) {
			if (entry.getKey() == EnemyType.MELEE) throw new IllegalArgumentException("MELEE is the remainder and has no spawnTable row");
			if (entry.getKey() == EnemyType.BOSS) throw new IllegalArgumentException("BOSS is spawned by the hunt and has no spawnTable row");
			TypeSpawn row = entry.getValue();
			if (row.minLevel < 1 || row.minLevel > PlayerProgression.MAX_LEVEL)
				throw new IllegalArgumentException("spawnTable." + entry.getKey() + ".minLevel must be 1.." + PlayerProgression.MAX_LEVEL);
			row.share.validate("spawnTable." + entry.getKey() + ".share", 0, 1);
			maxShare += row.share.max;
		}
		if (maxShare > 1) throw new IllegalArgumentException("spawnTable shares may not exceed 1 in total");

		requireRange("ranged.hpMultiplier", ranged.hpMultiplier, 0.1, 100);
		requireRange("ranged.moveSpeed", ranged.moveSpeed, 0, 50);
		if (!(0 < ranged.preferredMinDistance && ranged.preferredMinDistance < ranged.preferredMaxDistance
				&& ranged.preferredMaxDistance < ranged.fireRange && ranged.fireRange <= 200))
			throw new IllegalArgumentException("ranged needs 0 < preferredMinDistance < preferredMaxDistance < fireRange <= 200");
		requireRange("ranged.fireIntervalMs", ranged.fireIntervalMs, 100, 60_000);

		requireRange("projectile.speed", projectile.speed, 1, 200);
		requireRange("projectile.maxDistance", projectile.maxDistance, 1, 500);
		requireRange("projectile.homingDistance", projectile.homingDistance, 0, projectile.maxDistance);
		requireRange("projectile.turnRateDegPerSec", projectile.turnRateDegPerSec, 0, 1080);
		requireRange("projectile.damage", projectile.damage, 0, 1000);
		requireRange("projectile.hitRadius", projectile.hitRadius, 0.1, 5);

		requireRange("targeting.distanceWeight", targeting.distanceWeight, 0, 100);
		requireRange("targeting.damageWeight", targeting.damageWeight, 0, 100);
		requireRange("targeting.threatHalfLifeMs", targeting.threatHalfLifeMs, 100, 600_000);
		requireRange("targeting.switchMargin", targeting.switchMargin, 0, 100);

		requireRange("melee.slotCount", melee.slotCount, 1, 16);
		requireRange("melee.waitSlotCount", melee.waitSlotCount, 0, 32);
		// An enemy standing on its spot must be able to reach the player from it.
		if (!(0 < melee.slotRadius && melee.slotRadius <= melee.attackRange && melee.attackRange <= 10))
			throw new IllegalArgumentException("melee needs 0 < slotRadius <= attackRange <= 10");
		if (!(melee.slotRadius < melee.waitRadius && melee.waitRadius < melee.claimRadius && melee.claimRadius <= 100))
			throw new IllegalArgumentException("melee needs slotRadius < waitRadius < claimRadius <= 100");
	}

	public int maxPerPlayerAt(int level) { return (int) Math.floor(maxPerPlayer.at(level)); }

	public EnemyType pickType(int level, RandomGenerator random) {
		double roll = random.nextDouble(), cumulative = 0;
		for (var entry : spawnTable.entrySet()) {
			cumulative += entry.getValue().shareAt(level);
			if (roll < cumulative) return entry.getKey();
		}
		return EnemyType.MELEE;
	}

	/** Missing fields keep their defaults; any invalid value rejects the whole document. */
	public static EnemyBalance fromDocument(Map<String, Object> document) {
		Map<?, ?> map = section(document == null ? null : document.get("enemy"), "enemy");
		if (map == null) return DEFAULT;
		double roomMax = number(map, "roomMaxCount", DEFAULT.roomMaxCount);
		if (roomMax != Math.rint(roomMax)) throw new IllegalArgumentException("roomMaxCount must be an integer");

		Map<EnemyType, TypeSpawn> table = copyOf(DEFAULT.spawnTable);
		Map<?, ?> rows = section(map.get("spawnTable"), "spawnTable");
		if (rows != null) {
			for (var entry : rows.entrySet()) {
				EnemyType type;
				try { type = EnemyType.valueOf(String.valueOf(entry.getKey())); }
				catch (IllegalArgumentException error) { throw new IllegalArgumentException("unknown enemy type " + entry.getKey()); }
				Map<?, ?> row = section(entry.getValue(), "spawnTable." + type);
				TypeSpawn fallback = table.getOrDefault(type, new TypeSpawn(1, new LevelCurve(0, 0, 0, 0)));
				double minLevel = number(row, "minLevel", fallback.minLevel);
				if (minLevel != Math.rint(minLevel)) throw new IllegalArgumentException("minLevel must be an integer");
				table.put(type, new TypeSpawn((int) minLevel, LevelCurve.from(row.get("share"), fallback.share)));
			}
		}

		Ranged r = DEFAULT.ranged;
		Map<?, ?> ranged = section(map.get("ranged"), "ranged");
		if (ranged != null) r = new Ranged(number(ranged, "hpMultiplier", r.hpMultiplier), number(ranged, "moveSpeed", r.moveSpeed),
				number(ranged, "preferredMinDistance", r.preferredMinDistance), number(ranged, "preferredMaxDistance", r.preferredMaxDistance),
				number(ranged, "fireRange", r.fireRange), number(ranged, "fireIntervalMs", r.fireIntervalMs));

		Projectile p = DEFAULT.projectile;
		Map<?, ?> projectile = section(map.get("projectile"), "projectile");
		if (projectile != null) p = new Projectile(number(projectile, "speed", p.speed),
				number(projectile, "homingDistance", p.homingDistance), number(projectile, "maxDistance", p.maxDistance),
				number(projectile, "turnRateDegPerSec", p.turnRateDegPerSec), number(projectile, "damage", p.damage),
				number(projectile, "hitRadius", p.hitRadius));

		Targeting t = DEFAULT.targeting;
		Map<?, ?> targeting = section(map.get("targeting"), "targeting");
		if (targeting != null) t = new Targeting(number(targeting, "distanceWeight", t.distanceWeight),
				number(targeting, "damageWeight", t.damageWeight), number(targeting, "threatHalfLifeMs", t.threatHalfLifeMs),
				number(targeting, "switchMargin", t.switchMargin));

		Melee m = DEFAULT.melee;
		Map<?, ?> melee = section(map.get("melee"), "melee");
		if (melee != null) m = new Melee(number(melee, "attackRange", m.attackRange), integer(melee, "slotCount", m.slotCount),
				number(melee, "slotRadius", m.slotRadius), integer(melee, "waitSlotCount", m.waitSlotCount),
				number(melee, "waitRadius", m.waitRadius), number(melee, "claimRadius", m.claimRadius));

		return new EnemyBalance(
				number(map, "spawnMinRadius", DEFAULT.spawnMinRadius),
				number(map, "spawnMaxRadius", DEFAULT.spawnMaxRadius),
				number(map, "aggroRadius", DEFAULT.aggroRadius),
				(int) roomMax,
				LevelCurve.from(map.get("maxPerPlayer"), DEFAULT.maxPerPlayer),
				LevelCurve.from(map.get("spawnIntervalMs"), DEFAULT.spawnIntervalMs),
				LevelCurve.from(map.get("eliteChance"), DEFAULT.eliteChance),
				LevelCurve.from(map.get("hpMultiplier"), DEFAULT.hpMultiplier),
				LevelCurve.from(map.get("moveSpeedMultiplier"), DEFAULT.moveSpeedMultiplier),
				table, r, p, t, m);
	}

	/** The inverse of {@link #fromDocument}: every field, in the same shape the Firestore document uses. */
	public Map<String, Object> toDocument() {
		Map<String, Object> enemy = new LinkedHashMap<>();
		enemy.put("spawnMinRadius", spawnMinRadius);
		enemy.put("spawnMaxRadius", spawnMaxRadius);
		enemy.put("aggroRadius", aggroRadius);
		enemy.put("roomMaxCount", roomMaxCount);
		enemy.put("maxPerPlayer", curve(maxPerPlayer));
		enemy.put("spawnIntervalMs", curve(spawnIntervalMs));
		enemy.put("eliteChance", curve(eliteChance));
		enemy.put("hpMultiplier", curve(hpMultiplier));
		enemy.put("moveSpeedMultiplier", curve(moveSpeedMultiplier));
		Map<String, Object> table = new LinkedHashMap<>();
		spawnTable.forEach((type, row) -> table.put(type.name(), Map.of("minLevel", row.minLevel, "share", curve(row.share))));
		enemy.put("spawnTable", table);
		enemy.put("ranged", Map.of("hpMultiplier", ranged.hpMultiplier, "moveSpeed", ranged.moveSpeed,
				"preferredMinDistance", ranged.preferredMinDistance, "preferredMaxDistance", ranged.preferredMaxDistance,
				"fireRange", ranged.fireRange, "fireIntervalMs", ranged.fireIntervalMs));
		enemy.put("projectile", Map.of("speed", projectile.speed, "homingDistance", projectile.homingDistance,
				"maxDistance", projectile.maxDistance, "turnRateDegPerSec", projectile.turnRateDegPerSec,
				"damage", projectile.damage, "hitRadius", projectile.hitRadius));
		enemy.put("targeting", Map.of("distanceWeight", targeting.distanceWeight, "damageWeight", targeting.damageWeight,
				"threatHalfLifeMs", targeting.threatHalfLifeMs, "switchMargin", targeting.switchMargin));
		enemy.put("melee", Map.of("attackRange", melee.attackRange, "slotCount", melee.slotCount,
				"slotRadius", melee.slotRadius, "waitSlotCount", melee.waitSlotCount,
				"waitRadius", melee.waitRadius, "claimRadius", melee.claimRadius));
		return Map.of("enemy", enemy);
	}

	private static Map<String, Object> curve(LevelCurve curve) {
		return Map.of("base", curve.base, "perLevel", curve.perLevel, "min", curve.min, "max", curve.max);
	}

	private static EnumMap<EnemyType, TypeSpawn> copyOf(Map<EnemyType, TypeSpawn> source) {
		EnumMap<EnemyType, TypeSpawn> copy = new EnumMap<>(EnemyType.class);
		copy.putAll(source);
		return copy;
	}

	private static Map<?, ?> section(Object raw, String name) {
		if (raw == null) return null;
		if (!(raw instanceof Map<?, ?> map)) throw new IllegalArgumentException(name + " must be a map");
		return map;
	}

	private static void requireRange(String name, double value, double lowest, double highest) {
		if (!(value >= lowest && value <= highest))
			throw new IllegalArgumentException(name + " must be within [" + lowest + ", " + highest + "]");
	}

	private static int integer(Map<?, ?> map, String key, int fallback) {
		double value = number(map, key, fallback);
		if (value != Math.rint(value)) throw new IllegalArgumentException(key + " must be an integer");
		return (int) value;
	}

	private static double number(Map<?, ?> map, String key, double fallback) {
		Object value = map.get(key);
		if (value == null) return fallback;
		if (!(value instanceof Number number) || !Double.isFinite(number.doubleValue()))
			throw new IllegalArgumentException(key + " must be a finite number");
		return number.doubleValue();
	}
}
