package com.example.planet_server.dedicated;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ser.std.StdSerializer;

@Component
public class DedicatedRoomRuntime {
	private static final Logger log = LoggerFactory.getLogger(DedicatedRoomRuntime.class);

	// Enemy gameplay values are server-owned. Client constants contain presentation values only.
	private static final double PLANET_RADIUS = 500;
	private static final double ENEMY_SURFACE_OFFSET = 1.2;
	// Spawn counts, intervals, radii and level scaling are live-tunable: see EnemyBalance.
	private static final double ENEMY_SPAWN_MIN_SEPARATION = 3.2;
	private static final int ENEMY_SPAWN_MAX_ATTEMPTS = 16;
	// Ember seaLevel(-7.5)보다 약간 위. 이보다 낮은 지면(호수)에는 생성하지 않는다.
	private static final double ENEMY_SPAWN_MIN_ELEVATION = -6.5;
	private static final double ENEMY_BASE_HP = 100;
	private static final int MAX_ENEMY_PROJECTILES = 128;
	private static final double ENEMY_ELITE_HP_MULTIPLIER = 4;
	private static final double ENEMY_BASE_MOVE_SPEED = 2.56;
	private static final double ENEMY_ELITE_MOVE_SPEED = 1.92;
	private static final double ENEMY_MOVE_SEPARATION_RADIUS = 3.4;
	private static final double ENEMY_SEPARATION_STRENGTH = 1.35;
	private static final double ENEMY_MAX_SEPARATION_TO_CHASE_RATIO = 0.5;
	private static final double ENEMY_CONTACT_DAMAGE = 12;
	private static final long ENEMY_CONTACT_DAMAGE_INTERVAL_MS = 800;
	private static final double ENEMY_CONTACT_RADIUS = 1.35;
	// Melee reach is measured along the ground; this bounds the height gap so a ledge is not in reach.
	private static final double ENEMY_MELEE_REACH_HEIGHT = 3;
	private static final double ENEMY_SLOT_MAX_HEIGHT_GAP = 3.5;
	private static final double HITSCAN_RIFLE_RANGE = 900;
	private static final double HITSCAN_PISTOL_RANGE = 1200;

	// Mirrors MAX_FRAME_DELTA in frontend/src/global/constants.ts: caps the simulated step so a
	// scheduler stall (GC pause, slow tick) can't fling an enemy across the map on the next tick.
	private static final double MAX_ENEMY_TICK_DELTA_SECONDS = 1.0 / 20;

	// Mirrors ITEM_PICKUP_RADIUS in frontend/src/features/items/constants.ts.
	private static final double ITEM_PICKUP_RADIUS = 3.5;
	private static final long MAX_TRANSFORM_AGE_MS = 1000;
	// An enemy no player has been near for this long is dropped, so respawning elsewhere does not
	// leave a growing crowd behind that every client keeps simulating and rendering.
	static final long ENEMY_STRANDED_DESPAWN_MS = 10_000;
	private static final double SNOWBALL_PUSH_OFFSET = 1.85;
	private static final double MAX_IMPACT_RADIUS = PLANET_RADIUS / 2;
	private static final double SNOWBALL_IMPACT_MARGIN = 2;
	private static final double SNOW_TRAIL_REFILL_MS = 45;
	private static final double SNOW_TRAIL_BURST = 4;
	private static final long ITEM_TTL_MS = 120000;
	private static final int MAX_ITEMS = 256;
	private static final long FIXED_ITEM_RESPAWN_MS = 15_000;
	static final String HEALTH_PACK = "HEALTH_PACK";
	// Enemy weak point: a sphere in the upper body (the body spans -1..0.4), in body-scale units. Mirrors ENEMY_WEAK_POINT on the client.
	static final double WEAK_POINT_HEIGHT = 0.1, WEAK_POINT_RADIUS = 0.3, WEAK_POINT_MULTIPLIER = 3;
	// The client aims at an interpolated pose, so the server sphere is slightly forgiving.
	private static final double WEAK_POINT_TOLERANCE = 1.1;
	/** Inside this distance of the rocket's impact a target takes the direct hit on top of the blast. */
	static final double ROCKET_DIRECT_RADIUS = 2;
	/** A standing player's head, measured from the body centre of the 2 m tall capsule. */
	static final double PLAYER_HEAD_HEIGHT = 0.65, PLAYER_HEAD_RADIUS = 0.35;
	static final double HEALTH_PACK_HEAL = 40;
	static final long HEALTH_PACK_INTERVAL_MS = 25_000;
	private static final int HEALTH_PACKS_PER_PLAYER = 2;
	static final String GRENADE_PACK = "GRENADE_PACK";
	// Katana bleed: every cut target keeps losing health once a second. A new cut restarts it.
	static final double KATANA_BLEED_DAMAGE = 15;
	static final int KATANA_BLEED_TICKS = 4;
	static final long KATANA_BLEED_INTERVAL_MS = 1000;
	// Weapon paths: gambler crits, incendiary burn, inferno patches, pierce.
	static final double KATANA_CRIT_MULTIPLIER = 2;
	static final int INCENDIARY_BURN_TICKS = 3;
	static final double INFERNO_RADIUS_SHARE = .6;
	private static final int MAX_FIRE_FIELDS = 32;
	private static final long FIRE_FIELD_TICK_MS = 250;
	static final double SHIELD_RADIUS = 1.6;
	// A burning player takes a smaller share of the burn than an enemy does.
	static final double INCENDIARY_PLAYER_SHARE = .5;
	// Pierce follows the hitscan body size; elites are bigger.
	private static final double PIERCE_ENVELOPE = 1.1, ENEMY_ELITE_HIT_SCALE = 1.7;
	// Boss hunter: appears once someone reaches this level and chases the highest-level player in the room.
	static final int BOSS_MIN_LEVEL = 8;
	static final long BOSS_RESPAWN_MS = 90_000;
	static final double BOSS_HP_MULTIPLIER = 5, BOSS_DAMAGE_MULTIPLIER = 2.5, BOSS_MOVE_SPEED = 4.32;
	private static final int BOSS_DROP_COUNT = 5;
	static final long GRENADE_PACK_INTERVAL_MS = 40_000;
	private static final int GRENADE_PACKS_PER_PLAYER = 1;
	// A thrown grenade may explode for this long, and no farther than this from its thrower.
	private static final long GRENADE_LIFETIME_MS = 10_000;
	private static final double GRENADE_MAX_DISTANCE = 150;
	private static final int MAX_LIVE_GRENADES = 8;
	private static final double HEALTH_PACK_MIN_DISTANCE = 20, HEALTH_PACK_MAX_DISTANCE = 60;
	private static final double HEALTH_PACK_NEARBY_RADIUS = 90;
	private static final int HEALTH_PACK_SPAWN_ATTEMPTS = 8;
	// Mirrors snowballSettings.invulnerabilityDuration / attackerHitCooldown in
	// frontend/src/features/snowball/constants.ts. A hit makes the target briefly immune to
	// everyone (so simultaneous hits do not stack), then immune only to that same attacker for
	// longer (so one attacker cannot chain hits, but others can follow up).
	private static final long SNOWBALL_GLOBAL_INVULNERABILITY_MS = 750;
	private static final long SNOWBALL_ATTACKER_HIT_COOLDOWN_MS = 3_000;
	// A death within this window after a confirmed snowball hit is credited to that attacker.
	private static final long SNOWBALL_KILL_CREDIT_WINDOW_MS = 5_000;
	// Crack stacks: confirmed player hits within the window. Reaching the threshold shatters the
	// snowball (death). Mirrors snowballSettings.crackStackWindow / crackStackThreshold.
	static final long SNOWBALL_CRACK_WINDOW_MS = 15_000;
	static final int SNOWBALL_CRACK_THRESHOLD = 3;
	// Ember 스폰·리스폰 직후 무적 시간. 클라이언트는 남은 시간을 서버에서 받아 쓰므로 이 값만 바꾸면 된다.
	static final long EMBER_SPAWN_PROTECTION_MS = 3_000;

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

	@JsonSerialize(using = WireVectorSerializer.class)
	public record Position(double x, double y, double z) {}

	@JsonSerialize(using = WireVectorSerializer.class)
	public record Rotation(double x, double y, double z, double w) {
		static final Rotation IDENTITY = new Rotation(0, 0, 0, 1);
	}

	/**
	 * Enemy, projectile and item snapshots go out at 20 Hz; full-precision doubles more than double
	 * their JSON size. 1e-4 is a tenth of a millimetre on positions and far below visible on rotations.
	 * Only the wire copy is rounded; the simulation keeps its full-precision records.
	 */
	static final class WireVectorSerializer extends StdSerializer<Record> {
		private static final double SCALE = 1e4;
		WireVectorSerializer() { super(Record.class); }

		@Override
		public void serialize(Record value, JsonGenerator generator, SerializerProvider provider) throws IOException {
			generator.writeStartObject();
			if (value instanceof Position p) {
				write(generator, "x", p.x()); write(generator, "y", p.y()); write(generator, "z", p.z());
			} else if (value instanceof Rotation r) {
				write(generator, "x", r.x()); write(generator, "y", r.y()); write(generator, "z", r.z()); write(generator, "w", r.w());
			}
			generator.writeEndObject();
		}

		private static void write(JsonGenerator generator, String name, double value) throws IOException {
			generator.writeNumberField(name, Double.isFinite(value) ? Math.round(value * SCALE) / SCALE : value);
		}
	}

	public record EnemySnapshot(String id, Position position, Rotation rotation,
            double hp, double maxHp, boolean isElite, double moveSpeed, EnemyType type,
            long hitSequence, String hitWeapon, Position hitDirection) {
        public EnemySnapshot(String id, Position position, Rotation rotation,
                double hp, double maxHp, boolean isElite, double moveSpeed) {
            this(id, position, rotation, hp, maxHp, isElite, moveSpeed, EnemyType.MELEE);
        }
        public EnemySnapshot(String id, Position position, Rotation rotation,
                double hp, double maxHp, boolean isElite, double moveSpeed, EnemyType type) {
            this(id, position, rotation, hp, maxHp, isElite, moveSpeed, type, 0, "RIFLE", new Position(0, 0, 1));
        }
        EnemySnapshot withPose(Position position, Rotation rotation) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, type, hitSequence, hitWeapon, hitDirection);
        }
        EnemySnapshot withHp(double hp) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, type, hitSequence, hitWeapon, hitDirection);
        }
        EnemySnapshot hit(double hp, String weapon, Position direction) {
            return new EnemySnapshot(id, position, rotation, hp, maxHp, isElite, moveSpeed, type, hitSequence + 1, weapon, direction);
        }
    }

	public record EnemyProjectileState(String id, Position position, Position direction, double speed) {}

	public record EnemyProjectileImpact(String id, Position position) {}

	/** Server-simulated homing shot. Tuning is captured at fire time so a balance patch never bends shots in flight. */
	private static final class EnemyProjectile {
		final String id, targetId;
		final EnemyBalance.Projectile tuning;
		final Vec3 origin;
		Vec3 position, direction;
		double traveled;

		EnemyProjectile(String id, String targetId, Vec3 position, Vec3 direction, EnemyBalance.Projectile tuning) {
			this.id = id; this.targetId = targetId; this.origin = position; this.position = position; this.direction = direction; this.tuning = tuning;
		}
	}

	/** Damage a player dealt to one enemy, decaying with the targeting half-life. */
	private static final class Threat {
		double amount;
		long at;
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

	public enum DamageKind { HITSCAN, MELEE, PROJECTILE, EXPLOSION, BLEED, ENVIRONMENT }

	/** sourcePosition is captured at attack time; health-only updates have no source or kind.
	 * killerId is the lethal PvP attacker in Ember or the recent snowball attacker in Snow. */
	public record ContactDamageEvent(String playerId, double damage, double hp, double maxHealth, long healthRevision,
                                    String killerId, Position sourcePosition, DamageKind damageKind) {
        public ContactDamageEvent(String playerId, double damage, double hp, double maxHealth, long healthRevision, String killerId) {
            this(playerId, damage, hp, maxHealth, healthRevision, killerId, null, null);
        }
		public ContactDamageEvent(String playerId, double damage, double hp, double maxHealth, long healthRevision) { this(playerId, damage, hp, maxHealth, healthRevision, null); }
        public ContactDamageEvent(String playerId, double damage, double hp, double maxHealth) { this(playerId, damage, hp, maxHealth, -1); }
		public ContactDamageEvent(String playerId, double damage, double hp) { this(playerId, damage, hp, 100); }
		public ContactDamageEvent(String playerId, double damage) { this(playerId, damage, 100 - damage); }
	}

    public record ProgressionResult(PlayerProgression.Snapshot state, String result) {}
    public record SkillEvent(String id, String playerId, String skillId, Position origin, List<Position> targets, double radius) {}

	record PlayerPosition(String playerId, Vec3 position) {}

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

	/** Damage over time (katana bleed, incendiary burn). One entry per kind and target; a new hit restarts it. */
	private static final class Bleed {
		final String attackerId, targetId;
		final boolean enemy;
		final double damage;
		long nextAt;
		int ticksLeft;
		Bleed(String attackerId, String targetId, boolean enemy, double damage, int ticks, long nextAt) {
			this.attackerId = attackerId; this.targetId = targetId; this.enemy = enemy;
			this.damage = damage; this.ticksLeft = ticks; this.nextAt = nextAt;
		}
	}
	private record Slow(double factor, long until) {}
	private record Launch(long startedAt, double height) {}
	/** A burning patch left by an inferno rocket. */
	private record FireField(String playerId, Vec3 center, double radius, double enemyDps, double playerDps, long until) {}

	private static final class RoomState {
		boolean closed;
		final String generation = UUID.randomUUID().toString();
		final SnowWorldState snow = new SnowWorldState();
		final Map<String, SnowTrailBudget> snowTrailBudgets = new HashMap<>();
		long sequence;
		final Map<String, Long> transformAt = new ConcurrentHashMap<>();
		final Map<String, Double> playerHealth = new HashMap<>();
        final Map<String, Integer> playerKills = new HashMap<>();
        boolean playerKillsDirty;
        final Map<String, Long> healthRevisions = new HashMap<>();
        final Map<String, PlayerProgression> progression = new HashMap<>();
        final Queue<SkillEvent> pendingSkills = new ConcurrentLinkedQueue<>();
		final Map<String, Long> playerDeathAt = new HashMap<>();
		final Map<String, Long> spawnProtectedUntil = new HashMap<>();
		final Set<String> pendingSpawnProtection = new HashSet<>();
		// Respawned players whose protection starts with their first transform from the new spawn point.
		final Set<String> awaitingRespawnTransform = new HashSet<>();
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
		// target -> confirmed hit times inside the crack window, oldest first.
		final Map<String, ArrayDeque<Long>> snowballCrackHits = new HashMap<>();
		final Map<String, JsonNode> pendingPlayers = new ConcurrentHashMap<>();
		final Map<String, JsonNode> pendingSnowballs = new ConcurrentHashMap<>();
		final Map<String, JsonNode> nameTags = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowHills = new ConcurrentHashMap<>();
		final Map<String, FixedItemPickup> fixedItemPickups = new ConcurrentHashMap<>();
		final Map<String, AtomicReference<EnemySnapshot>> enemies = new ConcurrentHashMap<>();
		final Map<String, AtomicReference<ItemSnapshot>> items = new ConcurrentHashMap<>();
		final AtomicInteger nextEnemyId = new AtomicInteger();
		final AtomicInteger nextItemId = new AtomicInteger();
		final Map<String, Long> nextEnemySpawnAt = new HashMap<>();
		final Map<String, Long> enemyStrandedSince = new HashMap<>();
		final Map<String, Long> nextHealthPackAt = new HashMap<>();
		final Map<String, Long> nextGrenadePackAt = new HashMap<>();
		String bossId, bossTargetId;
		// 대상 키("enemy:<id>", "player:<id>")별 진행 중인 카타나 출혈
		final Map<String, Bleed> bleeds = new HashMap<>();
		final List<FireField> fireFields = new ArrayList<>();
		long nextFireFieldTickAt;
		long nextBossAt;
		// 투척자별 수류탄 ID와 투척 시각으로 서버가 확인한 수류탄만 피해 허용
		final Map<String, Map<String, Long>> liveGrenades = new HashMap<>();
		final Map<String, String> enemyTargets = new HashMap<>();
		final Map<String, Map<String, Threat>> enemyThreat = new HashMap<>();
		final Map<String, Long> nextEnemyFireAt = new HashMap<>();
		final MeleeSlots meleeSlots = new MeleeSlots();
		final Map<String, EnemyProjectile> projectiles = new java.util.LinkedHashMap<>();
		final List<EnemyProjectileImpact> projectileImpacts = new ArrayList<>();
		boolean projectilesDirty;
		long nextProjectileId;
		long lastProjectileTickAt;
		final AtomicBoolean enemiesDirty = new AtomicBoolean();
		final AtomicBoolean itemsDirty = new AtomicBoolean();
		final Queue<EnemyHitEvent> pendingHits = new ConcurrentLinkedQueue<>();
		final Queue<EnemyDeathEvent> pendingDeaths = new ConcurrentLinkedQueue<>();
		final Queue<ContactDamageEvent> pendingContactDamage = new ConcurrentLinkedQueue<>();
		final Map<String, Vec3> knockbacks = new HashMap<>();
        final Map<String, Long> staggerUntil = new HashMap<>();
        // Grenade path effects on enemies: stunned (flash), slowed (frost), thrown into the air (blast).
        final Map<String, Long> stunnedUntil = new HashMap<>();
        final Map<String, Slow> slows = new HashMap<>();
        final Map<String, Launch> launches = new HashMap<>();
		final Map<String, Long> contactCooldowns = new ConcurrentHashMap<>();
		volatile long lastEnemyTickAt;
	}

	private final LongSupplier clock;
	public DedicatedRoomRuntime() { this(() -> System.nanoTime() / 1_000_000); }
	DedicatedRoomRuntime(LongSupplier clock) { this.clock = clock; }
	private volatile Supplier<EnemyBalance> balance = () -> EnemyBalance.DEFAULT;
	@Autowired(required = false)
	void useBalanceStore(EnemyBalanceStore store) { balance = store::current; }
	void setBalance(EnemyBalance fixed) { balance = () -> fixed; }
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
					JsonNode previous = room.players.put(playerId, message.data().deepCopy());
					room.playerHealth.putIfAbsent(playerId, 100.0);
                    if (inEnemyScene(room, playerId) && room.playerKills.putIfAbsent(playerId, 0) == null) room.playerKillsDirty = true;
                    room.progression.computeIfAbsent(playerId, ignored -> new PlayerProgression());
					// Entering the Ember scene is a spawn. After a respawn the client may spend seconds loading
					// the new spawn point, so protection starts with its first transform from there.
					boolean enteredScene = previous == null || !"EMBER_PLANET".equals(previous.path("scene").asText());
					boolean respawned = room.awaitingRespawnTransform.remove(playerId);
					if (inEnemyScene(room, playerId) && room.playerHealth.get(playerId) > 0 && (enteredScene || respawned)) {
						grantSpawnProtection(room, playerId);
					}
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
            snapshot.put("playerKills", Map.copyOf(room.playerKills));
			snapshot.put("healthRevisions", Map.copyOf(room.healthRevisions));
			snapshot.put("spawnProtection", spawnProtectionRemaining(room, room.spawnProtectedUntil.keySet()));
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
			EnemyBalance tuning = balance.get();

			Map<String, Integer> engagedCounts = new HashMap<>();
			List<String> stranded = new ArrayList<>();
			for (var entry : room.enemies.entrySet()) {
				Vec3 position = Vec3.fromPosition(entry.getValue().get().position());
				PlayerPosition nearest = findNearestPlayer(position, activePlayers);
				if (position.distanceTo(nearest.position()) <= tuning.aggroRadius()) {
					engagedCounts.merge(nearest.playerId(), 1, Integer::sum);
					room.enemyStrandedSince.remove(entry.getKey());
				} else if (room.enemyTargets.containsKey(entry.getKey())) {
					// Still chasing someone who hit it from afar.
					room.enemyStrandedSince.remove(entry.getKey());
				} else if (now - room.enemyStrandedSince.computeIfAbsent(entry.getKey(), ignored -> now) >= ENEMY_STRANDED_DESPAWN_MS) {
					stranded.add(entry.getKey());
				}
			}
			for (String enemyId : stranded) forgetEnemy(room, enemyId);
			if (!stranded.isEmpty()) room.enemiesDirty.set(true);

			// Each player fills up independently at a pace set by their own level, so a respawn
			// elsewhere is repopulated instead of waiting for stranded enemies to walk over.
			for (PlayerPosition player : activePlayers) {
				int level = progression(room, player.playerId()).level();
				if (engagedCounts.getOrDefault(player.playerId(), 0) >= tuning.maxPerPlayerAt(level)
						|| now < room.nextEnemySpawnAt.getOrDefault(player.playerId(), 0L)) continue;
				if (room.enemies.size() >= tuning.roomMaxCount()
						&& !removeFarthestIdleEnemy(room, activePlayers, tuning.aggroRadius())) continue;
				if (spawnEnemy(room, player.position(), tuning, level)) room.enemiesDirty.set(true);
				room.nextEnemySpawnAt.put(player.playerId(), now + (long) tuning.spawnIntervalMs().at(level));
			}
			for (PlayerPosition player : activePlayers) {
				spawnSupply(room, player, now, HEALTH_PACK, room.nextHealthPackAt, HEALTH_PACK_INTERVAL_MS, HEALTH_PACKS_PER_PLAYER);
				spawnSupply(room, player, now, GRENADE_PACK, room.nextGrenadePackAt, GRENADE_PACK_INTERVAL_MS, GRENADE_PACKS_PER_PLAYER);
			}
			tickBoss(room, activePlayers, tuning, now);
		}
	}

	/** Keeps at most one boss alive, always hunting the highest-level player at or above BOSS_MIN_LEVEL. */
	private void tickBoss(RoomState room, List<PlayerPosition> activePlayers, EnemyBalance tuning, long now) {
		PlayerPosition hunted = null;
		int huntedLevel = BOSS_MIN_LEVEL - 1;
		for (PlayerPosition player : activePlayers) {
			int level = progression(room, player.playerId()).level();
			if (level > huntedLevel) { hunted = player; huntedLevel = level; }
		}
		AtomicReference<EnemySnapshot> boss = room.bossId == null ? null : room.enemies.get(room.bossId);
		if (boss != null && boss.get().hp() > 0) {
			// A dead or departed quarry hands the hunt to the next strongest player; with nobody left the boss leaves.
			boolean targetActive = activePlayers.stream().anyMatch(player -> player.playerId().equals(room.bossTargetId));
			if (targetActive) return;
			if (hunted != null) { room.bossTargetId = hunted.playerId(); return; }
			forgetEnemy(room, room.bossId); room.enemiesDirty.set(true);
			room.bossId = null; room.bossTargetId = null;
			return;
		}
		if (room.bossId != null) {
			room.bossId = null; room.bossTargetId = null;
			room.nextBossAt = now + BOSS_RESPAWN_MS;
		}
		if (hunted == null || now < room.nextBossAt) return;
		ThreadLocalRandom random = ThreadLocalRandom.current();
		for (int attempt = 0; attempt < ENEMY_SPAWN_MAX_ATTEMPTS; attempt++) {
			Vec3 candidate = randomSpawnPosition(hunted.position(), random, tuning.spawnMinRadius(), tuning.spawnMaxRadius());
			if (!isClearOfEnemies(room, candidate) || !isAboveWater(candidate)) continue;
			candidate = groundPosition(candidate, true);
			if (CombatRocks.ember().contains(candidate, true)) continue;
			double maxHp = ENEMY_BASE_HP * ENEMY_ELITE_HP_MULTIPLIER * BOSS_HP_MULTIPLIER * tuning.hpMultiplier().at(huntedLevel);
			String id = "enemy-server-" + room.nextEnemyId.getAndIncrement();
			room.enemies.put(id, new AtomicReference<>(new EnemySnapshot(id, candidate.toPosition(), uprightRotation(candidate),
					maxHp, maxHp, true, BOSS_MOVE_SPEED, EnemyType.BOSS)));
			room.bossId = id; room.bossTargetId = hunted.playerId();
			room.enemiesDirty.set(true);
			return;
		}
	}

	/** Keeps a few supply packs within walking distance of each player; unclaimed packs expire with ITEM_TTL_MS. */
	private void spawnSupply(RoomState room, PlayerPosition player, long now, String itemType,
			Map<String, Long> nextAt, long intervalMs, int perPlayer) {
		// The first pack also waits a full interval, so a fresh spawn does not start beside one.
		Long dueAt = nextAt.putIfAbsent(player.playerId(), now + intervalMs);
		if (dueAt == null || now < dueAt) return;
		nextAt.put(player.playerId(), now + intervalMs);
		long nearby = room.items.values().stream().map(AtomicReference::get)
				.filter(item -> itemType.equals(item.itemType())
						&& Vec3.fromPosition(item.position()).distanceTo(player.position()) <= HEALTH_PACK_NEARBY_RADIUS).count();
		if (nearby >= perPlayer) return;
		ThreadLocalRandom random = ThreadLocalRandom.current();
		for (int attempt = 0; attempt < HEALTH_PACK_SPAWN_ATTEMPTS; attempt++) {
			Vec3 candidate = randomSpawnPosition(player.position(), random, HEALTH_PACK_MIN_DISTANCE, HEALTH_PACK_MAX_DISTANCE);
			if (!isAboveWater(candidate)) continue;
			Vec3 position = groundPosition(candidate, false);
			String id = "item-server-" + room.nextItemId.getAndIncrement();
			room.items.put(id, new AtomicReference<>(new ItemSnapshot(id, itemType, position.toPosition(),
					position.normalizeOrDefault(new Vec3(0, 1, 0)).toPosition(), true)));
			room.itemCreatedAt.put(id, now);
			pruneItems(room); room.itemsDirty.set(true);
			return;
		}
	}

	/** Frees a room slot from the enemy no player can currently reach; engaged enemies are never taken. */
	private static boolean removeFarthestIdleEnemy(RoomState room, List<PlayerPosition> players, double aggroRadius) {
		String farthestId = null;
		double farthestDistance = aggroRadius;
		for (var entry : room.enemies.entrySet()) {
			// The boss is always on a hunt, however far away it is.
			if (entry.getKey().equals(room.bossId)) continue;
			Vec3 position = Vec3.fromPosition(entry.getValue().get().position());
			double distance = position.distanceTo(findNearestPlayer(position, players).position());
			if (distance > farthestDistance) {
				farthestDistance = distance;
				farthestId = entry.getKey();
			}
		}
		if (farthestId == null) return false;
		forgetEnemy(room, farthestId);
		room.enemiesDirty.set(true);
		return true;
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
			EnemyBalance tuning = balance.get();

			// Snapshot every enemy's position once at tick start so separation is computed against a
			// single consistent moment, not against positions other enemies are updating mid-loop.
			List<PlayerPosition> enemyPositions = room.enemies.entrySet().stream()
					.map(entry -> new PlayerPosition(entry.getKey(), Vec3.fromPosition(entry.getValue().get().position())))
					.toList();

			Map<String, Vec3> slotPlayers = new HashMap<>(), slotEnemies = new HashMap<>();
			players.forEach(player -> slotPlayers.put(player.playerId(), player.position()));
			enemyPositions.forEach(enemy -> slotEnemies.put(enemy.playerId(), enemy.position()));
			EnemySeparationIndex separationIndex = new EnemySeparationIndex(enemyPositions, ENEMY_MOVE_SEPARATION_RADIUS);
			room.meleeSlots.begin(slotPlayers, slotEnemies, tuning.melee(), now, this::isSlotStandable);

			for (var entry : room.enemies.entrySet()) {
				String enemyId = entry.getKey();
				AtomicReference<EnemySnapshot> ref = entry.getValue();

				// The map is weakly-consistent under concurrent iteration: a hitscan on another thread
				// may have killed and removed this exact enemy since the snapshot above was taken.
				// Skip it rather than enqueue contact damage or resurrect it with a pose update.
				EnemySnapshot currentSnapshot = ref.get();
				if (currentSnapshot.hp() <= 0 || room.enemies.get(enemyId) != ref) continue;

				Vec3 position = Vec3.fromPosition(currentSnapshot.position());

				// Touching is independent of the chase target: every player this enemy overlaps takes
				// damage on cooldown. Beyond that, only the holder of an approach spot may strike, and
				// only the player that spot belongs to, so the ring size caps how many attack at once.
				String attackTarget = room.meleeSlots.attackTarget(enemyId);
				for (PlayerPosition player : players) {
					boolean touching = position.distanceTo(player.position())
							<= ENEMY_CONTACT_RADIUS * progression(room, player.playerId()).stats().bodyScale();
					if (!touching && !(player.playerId().equals(attackTarget)
							&& inMeleeReach(position, player.position(), currentSnapshot.isElite(), tuning.melee()))) continue;
					if (isContactDamageOffCooldown(room, enemyId, player.playerId(), now)
							&& (touching || hasClearLine(position, player.position()))) {
						room.contactCooldowns.put(contactKey(enemyId, player.playerId()), now);
                        damagePlayer(room, player.playerId(), Math.max(1, ENEMY_CONTACT_DAMAGE * (enemyId.equals(room.bossId) ? BOSS_DAMAGE_MULTIPLIER : 1)
                                - progression(room, player.playerId()).stats().armor()), position, DamageKind.MELEE);
					}
				}

				if (deltaSeconds <= 0) continue;

				PlayerPosition target = selectTarget(room, enemyId, position, players, tuning, now);
				// Enemies left behind by a respawn stay put until a player comes within aggro range or hits them.
				boolean melee = currentSnapshot.type() != EnemyType.RANGED;
				MeleeSlots.Assignment spot = target == null || !melee ? null
						: room.meleeSlots.assign(enemyId, target.playerId(), position, currentSnapshot.isElite(), now);
				if (target == null || !melee) room.meleeSlots.release(enemyId);
				if (target == null && !room.knockbacks.containsKey(enemyId)) continue;

				Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
				Vec3 toTarget = target == null ? new Vec3(0, 0, 0) : target.position().subtract(position);
				toTarget = toTarget.subtract(up.scale(toTarget.dot(up)));
				Vec3 moveDirection = toTarget;
				double speedScale = target == null ? 0 : 1;
				if (target != null && currentSnapshot.type() == EnemyType.RANGED) {
					var ranged = tuning.ranged();
					double distance = position.distanceTo(target.position());
					// Hold a band around the target: back off when crowded, close in when out of reach.
					if (distance < ranged.preferredMinDistance()) moveDirection = toTarget.scale(-1);
					else if (distance <= ranged.preferredMaxDistance()) speedScale = 0;
					tryFireProjectile(room, enemyId, currentSnapshot, position, target, distance, tuning, now);
				}
				// Melee enemies walk to their reserved spot. With every spot taken they hold outside
				// the waiting ring instead of piling onto the player.
				boolean overflow = false;
				if (spot != null) {
					moveDirection = spot.position().subtract(position);
					moveDirection = moveDirection.subtract(up.scale(moveDirection.dot(up)));
				} else if (melee && target != null && position.distanceTo(target.position()) <= tuning.melee().claimRadius()) {
					overflow = true;
					double distance = Math.sqrt(toTarget.lengthSq());
					double holdRadius = tuning.melee().waitRadius() + ENEMY_MOVE_SEPARATION_RADIUS;
					if (distance > 1e-3) moveDirection = toTarget.scale(1 - holdRadius / distance);
				}
				boolean holding = spot != null || overflow;

				Vec3 separation = new Vec3(0, 0, 0);
				for (EnemySeparationIndex.Neighbor neighbor : separationIndex.nearby(position)) {
					PlayerPosition other = neighbor.enemy();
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
				// Without a spot of their own, held enemies still need room to spread out.
				if (overflow) maxSeparation = Math.max(maxSeparation, 1);
				if (separation.lengthSq() > maxSeparation * maxSeparation) {
					separation = separation.scale(maxSeparation / Math.sqrt(separation.lengthSq()));
				}
				moveDirection = moveDirection.add(separation);
				// Arriving, not chasing: never step past the spot.
				double maxStep = holding ? Math.sqrt(moveDirection.lengthSq()) : Double.POSITIVE_INFINITY;
				if (moveDirection.lengthSq() < 1e-6) moveDirection = up.cross(new Vec3(1, 0, 0));

				Vec3 moveDirectionNorm = moveDirection.normalizeOrDefault(new Vec3(0, 0, 0));
				Vec3 impulse = room.knockbacks.getOrDefault(enemyId, new Vec3(0, 0, 0));
                Slow slow = room.slows.get(enemyId);
                if (slow != null && now >= slow.until()) { room.slows.remove(enemyId); slow = null; }
                Launch launch = room.launches.get(enemyId);
                if (launch != null && now - launch.startedAt() >= PlayerProgression.GRENADE_BLAST_AIR_MS) { room.launches.remove(enemyId); launch = null; }
                boolean disabled = now < room.staggerUntil.getOrDefault(enemyId, 0L) || now < room.stunnedUntil.getOrDefault(enemyId, 0L) || launch != null;
                double chaseSpeed = disabled ? 0 : currentSnapshot.moveSpeed() * speedScale * (slow == null ? 1 : 1 - slow.factor());
                double chaseStep = Math.min(chaseSpeed * deltaSeconds, maxStep);
                Vec3 candidatePosition = position.add(moveDirectionNorm.scale(chaseStep)).add(impulse.scale(deltaSeconds));
                Vec3 nextPosition = CombatRocks.ember().move(position, groundPosition(candidatePosition, currentSnapshot.isElite()), currentSnapshot.isElite());
                // A blast grenade throws the enemy up along a short arc; the ground snap above keeps the arc from drifting.
                if (launch != null) nextPosition = nextPosition.add(up.scale(launch.height()
                        * Math.sin(Math.PI * (now - launch.startedAt()) / (double) PlayerProgression.GRENADE_BLAST_AIR_MS)));
                if (spot != null) room.meleeSlots.reportProgress(enemyId, chaseStep > 1e-3 && nextPosition.distanceTo(position) < chaseStep * 0.25, now);
                Vec3 remainingImpulse = impulse.scale(Math.exp(-7 * deltaSeconds));
                if (remainingImpulse.lengthSq() < 0.01) { room.knockbacks.remove(enemyId); room.staggerUntil.remove(enemyId); }
                else room.knockbacks.put(enemyId, remainingImpulse);

				// Face the target even while retreating or holding, so ranged enemies keep aiming.
				Vec3 facing = toTarget.lengthSq() > 1e-6 ? toTarget.normalizeOrDefault(moveDirectionNorm) : moveDirectionNorm;
				Vec3 right = up.cross(facing).normalizeOrDefault(new Vec3(1, 0, 0));
				Vec3 forward = right.cross(up).normalizeOrDefault(facing);
				Rotation rotation = quaternionFromBasis(right, up, forward);

				Position nextPositionRecord = nextPosition.toPosition();
				ref.updateAndGet(old -> old.hp() <= 0 ? old : old.withPose(nextPositionRecord, rotation));
				room.enemiesDirty.set(true);
			}
		}
	}

	private static boolean inMeleeReach(Vec3 enemy, Vec3 player, boolean elite, EnemyBalance.Melee melee) {
		Vec3 up = enemy.normalizeOrDefault(new Vec3(0, 1, 0));
		Vec3 offset = player.subtract(enemy);
		double height = offset.dot(up);
		double reach = melee.attackRange() + (elite ? MeleeSlots.ELITE_EXTRA_RADIUS : 0);
		return Math.abs(height) <= ENEMY_MELEE_REACH_HEIGHT && offset.lengthSq() - height * height <= reach * reach;
	}

	private boolean hasClearLine(Vec3 from, Vec3 to) {
		return terrain().trace(from, to) == null && CombatStructures.trace(from, to, 0) == null;
	}

	/** A spot is usable when it has dry ground near the player's height and nothing stands between the two. */
	private boolean isSlotStandable(Vec3 player, Vec3 spot) {
		Vec3 radial = spot.normalizeOrDefault(new Vec3(0, 1, 0));
		var ground = terrain().trace(radial.scale(PLANET_RADIUS + 150), radial.scale(PLANET_RADIUS - 150));
		double groundRadius = ground == null ? PLANET_RADIUS : Math.sqrt(ground.position().lengthSq());
		if (groundRadius < PLANET_RADIUS + ENEMY_SPAWN_MIN_ELEVATION) return false;
		if (Math.abs(groundRadius - Math.sqrt(player.lengthSq())) > ENEMY_SLOT_MAX_HEIGHT_GAP) return false;
		Vec3 body = radial.scale(groundRadius + 1.02);
		Vec3 chest = player.add(player.normalizeOrDefault(radial));
		return terrain().trace(chest, body) == null && CombatStructures.trace(chest, body, 1.02) == null;
	}

	private PlayerPosition selectTarget(RoomState room, String enemyId, Vec3 position, List<PlayerPosition> players,
			EnemyBalance tuning, long now) {
		// The boss ignores aggro range and threat: it follows its quarry across the planet.
		if (enemyId.equals(room.bossId)) {
			for (PlayerPosition player : players) {
				if (!player.playerId().equals(room.bossTargetId)) continue;
				room.enemyTargets.put(enemyId, player.playerId());
				return player;
			}
		}
		var targeting = tuning.targeting();
		Map<String, Threat> threats = room.enemyThreat.get(enemyId);
		if (threats != null) {
			threats.values().removeIf(threat -> decayedThreat(threat, targeting, now) < 1);
			if (threats.isEmpty()) { room.enemyThreat.remove(enemyId); threats = null; }
		}
		String currentId = room.enemyTargets.get(enemyId);
		PlayerPosition best = null, current = null;
		double bestScore = Double.NEGATIVE_INFINITY, currentScore = Double.NEGATIVE_INFINITY;
		for (PlayerPosition player : players) {
			double distance = position.distanceTo(player.position());
			Threat threat = threats == null ? null : threats.get(player.playerId());
			// Being hit pulls an enemy in from any distance; otherwise only players in aggro range count.
			if (distance > tuning.aggroRadius() && threat == null) continue;
			double closeness = 1 - Math.min(distance, tuning.aggroRadius()) / tuning.aggroRadius();
			double damage = threat == null ? 0 : decayedThreat(threat, targeting, now);
			double score = targeting.distanceWeight() * closeness + targeting.damageWeight() * damage / ENEMY_BASE_HP;
			if (score > bestScore) { best = player; bestScore = score; }
			if (player.playerId().equals(currentId)) { current = player; currentScore = score; }
		}
		// Stickiness: a rival must beat the current target by switchMargin, or targets flicker every tick.
		PlayerPosition chosen = current != null && bestScore < currentScore + targeting.switchMargin() ? current : best;
		if (chosen == null) room.enemyTargets.remove(enemyId);
		else room.enemyTargets.put(enemyId, chosen.playerId());
		return chosen;
	}

	private static double decayedThreat(Threat threat, EnemyBalance.Targeting targeting, long now) {
		return threat.amount * Math.pow(0.5, Math.max(0, now - threat.at) / targeting.threatHalfLifeMs());
	}

	private void addThreat(RoomState room, String enemyId, String playerId, double damage) {
		if (damage <= 0 || !room.enemies.containsKey(enemyId)) return;
		long now = clock.getAsLong();
		Threat threat = room.enemyThreat.computeIfAbsent(enemyId, ignored -> new HashMap<>())
				.computeIfAbsent(playerId, ignored -> new Threat());
		threat.amount = decayedThreat(threat, balance.get().targeting(), now) + damage;
		threat.at = now;
	}

	private static void forgetEnemy(RoomState room, String enemyId) {
		room.enemies.remove(enemyId); room.knockbacks.remove(enemyId); room.staggerUntil.remove(enemyId);
		room.stunnedUntil.remove(enemyId); room.slows.remove(enemyId); room.launches.remove(enemyId);
		room.enemyTargets.remove(enemyId); room.enemyThreat.remove(enemyId); room.nextEnemyFireAt.remove(enemyId);
		room.enemyStrandedSince.remove(enemyId);
	}

	private void tryFireProjectile(RoomState room, String enemyId, EnemySnapshot enemy, Vec3 position,
			PlayerPosition target, double distance, EnemyBalance tuning, long now) {
		if (distance > tuning.ranged().fireRange() || now < room.nextEnemyFireAt.getOrDefault(enemyId, 0L)
				|| room.projectiles.size() >= MAX_ENEMY_PROJECTILES) return;
		Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
		Vec3 muzzle = position.add(up.scale(enemy.isElite() ? 1.6 : 0.9));
		// No line of sight: keep repositioning and retry next tick instead of wasting the shot on a wall.
		if (terrain().trace(muzzle, target.position()) != null) return;
		room.nextEnemyFireAt.put(enemyId, now + (long) tuning.ranged().fireIntervalMs());
		String id = "enemy-shot-" + room.nextProjectileId++;
		room.projectiles.put(id, new EnemyProjectile(id, target.playerId(), muzzle,
				target.position().subtract(muzzle).normalizeOrDefault(up), tuning.projectile()));
		room.projectilesDirty = true;
	}

	public void tickEnemyProjectiles(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (room.closed) return;
			long now = clock.getAsLong();
			long last = room.lastProjectileTickAt;
			room.lastProjectileTickAt = now;
			if (room.projectiles.isEmpty() || last == 0) return;
			double deltaSeconds = Math.min(Math.max((now - last) / 1000.0, 0), MAX_ENEMY_TICK_DELTA_SECONDS);
			if (deltaSeconds <= 0) return;

			List<PlayerPosition> players = collectPlayerPositions(room);
			var iterator = room.projectiles.values().iterator();
			while (iterator.hasNext()) {
				EnemyProjectile shot = iterator.next();
				var tuning = shot.tuning;
				if (shot.traveled < tuning.homingDistance()) {
					for (PlayerPosition player : players) {
						if (!player.playerId().equals(shot.targetId)) continue;
						shot.direction = steer(shot.direction, player.position().subtract(shot.position),
								Math.toRadians(tuning.turnRateDegPerSec()) * deltaSeconds);
					}
				}
				double step = Math.min(tuning.speed() * deltaSeconds, tuning.maxDistance() - shot.traveled);
				Vec3 next = shot.position.add(shot.direction.scale(step));
				var wall = terrain().trace(shot.position, next);
				Vec3 end = wall == null ? next : wall.position();
				PlayerPosition victim = firstPlayerOnSegment(shot.position, end, players,
						player -> tuning.hitRadius() * progression(room, player.playerId()).stats().bodyScale());
				shot.traveled += step;
				if (victim != null) {
					double armor = progression(room, victim.playerId()).stats().armor();
					damagePlayer(room, victim.playerId(), tuning.damage() <= 0 ? 0 : Math.max(1, tuning.damage() - armor), shot.origin, DamageKind.PROJECTILE);
					room.projectileImpacts.add(new EnemyProjectileImpact(shot.id, victim.position().toPosition()));
					iterator.remove();
				} else if (wall != null || shot.traveled >= tuning.maxDistance() - 1e-9) {
					room.projectileImpacts.add(new EnemyProjectileImpact(shot.id, end.toPosition()));
					iterator.remove();
				} else {
					shot.position = next;
				}
			}
			room.projectilesDirty = true;
		}
	}

	/** Turns direction toward desired by at most maxAngle radians (unit vectors in, unit vector out). */
	private static Vec3 steer(Vec3 direction, Vec3 desired, double maxAngle) {
		Vec3 wanted = desired.normalizeOrDefault(direction);
		double cos = Math.max(-1, Math.min(1, direction.dot(wanted)));
		double angle = Math.acos(cos);
		if (angle <= maxAngle) return wanted;
		double sin = Math.sin(angle);
		if (sin < 1e-6) return direction; // directly behind: no unique turn axis, keep flying
		double t = maxAngle / angle;
		return direction.scale(Math.sin((1 - t) * angle) / sin).add(wanted.scale(Math.sin(t * angle) / sin))
				.normalizeOrDefault(direction);
	}

	private static PlayerPosition firstPlayerOnSegment(Vec3 start, Vec3 end, List<PlayerPosition> players,
			java.util.function.ToDoubleFunction<PlayerPosition> radius) {
		Vec3 segment = end.subtract(start);
		double lengthSq = segment.lengthSq();
		PlayerPosition first = null;
		double firstAlong = Double.POSITIVE_INFINITY;
		for (PlayerPosition player : players) {
			double along = lengthSq < 1e-12 ? 0 : Math.max(0, Math.min(1, player.position().subtract(start).dot(segment) / lengthSq));
			if (start.add(segment.scale(along)).distanceTo(player.position()) <= radius.applyAsDouble(player) && along < firstAlong) {
				first = player; firstAlong = along;
			}
		}
		return first;
	}

	public Map<String, Object> drainProjectileState(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return null;
		synchronized (room) {
			if (room.closed || !room.projectilesDirty) return null;
			room.projectilesDirty = false;
			List<EnemyProjectileState> shots = room.projectiles.values().stream()
					.map(shot -> new EnemyProjectileState(shot.id, shot.position.toPosition(), shot.direction.toPosition(), shot.tuning.speed()))
					.toList();
			List<EnemyProjectileImpact> impacts = List.copyOf(room.projectileImpacts);
			room.projectileImpacts.clear();
			return Map.of("projectiles", shots, "impacts", impacts);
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
			// Until a respawned client reports from its new spawn point, its last transform is still
			// the spot it died at: enemies there must not chase or hit it.
			if (room.awaitingRespawnTransform.contains(entry.getKey())) continue;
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
			boolean accepted, double damage, double hp, boolean killed, boolean weakPoint) {
		HitscanResult(String shotId, String targetId, String weaponId, boolean accepted, double damage, double hp, boolean killed) {
			this(shotId, targetId, weaponId, accepted, damage, hp, killed, false);
		}
	}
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
            PlayerProgression progress = progression(room, playerId);
            PlayerProgression.SecondaryStats secondary = progress.secondaryStats();
            String weapon = data.path("weaponId").asText("");
            if (!budget.fire(shotId, weapon, clock.getAsLong(), progress.stats().fireRateMultiplier(),
                    secondary.weapon() == PlayerProgression.Secondary.PISTOL ? 0 : secondary.intervalMs())) return false;
            Vec3 ray = direction.normalizeOrDefault(new Vec3(0, 0, 1));
            budget.setRay(shotId, origin, ray);
            if ("PISTOL".equals(weapon)) progress.noteSecondaryShot(clock.getAsLong());
            if ("PISTOL".equals(weapon) && secondary.areaRadius() > 0 && inEnemyScene(room, playerId)) {
                if (secondary.dashDistance() > 0) dashSlash(room, playerId, secondary, ray);
                else rocketBlast(room, playerId, secondary, origin, ray);
            }
            // The focus beam locks on by itself, so the server picks its target instead of trusting a client hit.
            if ("PISTOL".equals(weapon) && progress.laserFocusConeDeg() > 0) focusBeam(room, playerId, secondary, origin, ray);
            return true;
		}
	}

	/** Spends one grenade. False means the thrower has none, so the throw must not be relayed. */
	public boolean applyGrenadeThrow(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null) return false;
		synchronized (room) {
			if (room.closed) return false;
			// Stock and enemy damage only exist on the combat planet.
			if (!inEnemyScene(room, playerId)) return true;
			String id = data.path("grenadeId").asText("");
			if (id.isBlank() || id.length() > 128 || room.playerHealth.getOrDefault(playerId, 0.0) <= 0) return false;
			long now = clock.getAsLong();
			Map<String, Long> live = room.liveGrenades.computeIfAbsent(playerId, ignored -> new HashMap<>());
			live.values().removeIf(thrownAt -> now - thrownAt >= GRENADE_LIFETIME_MS);
			if (live.containsKey(id) || live.size() >= MAX_LIVE_GRENADES || !progression(room, playerId).useGrenade()) return false;
			live.put(id, now);
			return true;
		}
	}

	/** Damages enemies around a grenade this player really threw. The explosion itself is always relayed. */
	public void applyGrenadeExplode(String sessionId, String playerId, JsonNode data) {
		RoomState room = rooms.get(sessionId);
		if (room == null || data == null) return;
		synchronized (room) {
			if (room.closed || !inEnemyScene(room, playerId)) return;
			Map<String, Long> live = room.liveGrenades.get(playerId);
			Long thrownAt = live == null ? null : live.remove(data.path("grenadeId").asText(""));
			Vec3 center = vec3(data.get("position"));
			Vec3 thrower = lastKnownPosition(room, playerId);
			if (thrownAt == null || clock.getAsLong() - thrownAt >= GRENADE_LIFETIME_MS || center == null || thrower == null
					|| center.distanceTo(thrower) > GRENADE_MAX_DISTANCE) return;
			var stats = progression(room, playerId).stats();
			for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
				Vec3 position = Vec3.fromPosition(ref.get().position());
				double distance = position.distanceTo(center);
				if (distance > stats.grenadeRadius()) continue;
				strikeEnemy(room, playerId, ref, stats.grenadeDamage() * (1 - .6 * distance / stats.grenadeRadius()),
						position.subtract(center).normalizeOrDefault(new Vec3(0, 1, 0)));
			}
			// Players in the open take the blast too, the thrower included. The grenade upgrade scales it like the enemy damage.
			double upgrade = stats.grenadeDamage() / new PlayerProgression().stats().grenadeDamage();
			Vec3 blast = center.add(center.normalizeOrDefault(new Vec3(0, 1, 0)).scale(.3)); // lifted off the ground it rests on
			for (PlayerPosition player : collectPlayerPositions(room)) {
				double distance = player.position().distanceTo(center);
				if (distance > stats.grenadeRadius() || !hasClearLine(blast, player.position())) continue;
				double ratio = distance / stats.grenadeRadius();
				damagePlayerByPlayer(room, playerId, player.playerId(), upgrade
						* (PvpBalance.GRENADE_MAX_DAMAGE + (PvpBalance.GRENADE_MIN_DAMAGE - PvpBalance.GRENADE_MAX_DAMAGE) * ratio), center, DamageKind.EXPLOSION);
			}
			grenadePath(room, playerId, center, stats.grenadeRadius());
		}
	}

	/** The rocket detonates on the first enemy or surface along the recorded camera ray. */
	private void rocketBlast(RoomState room, String playerId, PlayerProgression.SecondaryStats weapon, Vec3 origin, Vec3 ray) {
		double range = weapon.weapon().range;
		var wall = terrain().trace(origin, origin.add(ray.scale(range)));
		double reach = wall == null ? range : wall.position().distanceTo(origin);
		Vec3 impact = wall == null ? null : wall.position();
		for (AtomicReference<EnemySnapshot> ref : room.enemies.values()) {
			EnemySnapshot enemy = ref.get();
			Vec3 offset = Vec3.fromPosition(enemy.position()).subtract(origin);
			double along = offset.dot(ray), envelope = (enemy.isElite() ? 1.7 : 1) * 2.3;
			if (enemy.hp() <= 0 || along <= 0 || along >= reach
					|| offset.subtract(ray.scale(along)).lengthSq() > envelope * envelope) continue;
			reach = along; impact = Vec3.fromPosition(enemy.position());
		}
		List<PlayerPosition> others = collectPlayerPositions(room).stream().filter(player -> !player.playerId().equals(playerId)).toList();
		for (PlayerPosition player : others) {
			Vec3 offset = player.position().subtract(origin);
			double along = offset.dot(ray), envelope = 2.3 * progression(room, player.playerId()).stats().bodyScale();
			if (along <= 0 || along >= reach || offset.subtract(ray.scale(along)).lengthSq() > envelope * envelope) continue;
			reach = along; impact = player.position();
		}
		if (impact == null) return;
		Vec3 center = impact;
		double playerBlast = progression(room, playerId).secondaryPlayerDamage();
		double playerDirect = playerBlast;
		for (PlayerPosition player : others) {
			double distance = player.position().distanceTo(center);
			if (distance <= weapon.areaRadius()) damagePlayerByPlayer(room, playerId, player.playerId(), playerBlast * (1 - .6 * distance / weapon.areaRadius())
					+ (distance <= ROCKET_DIRECT_RADIUS ? playerDirect : 0), center, DamageKind.EXPLOSION);
		}
		for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
			Vec3 position = Vec3.fromPosition(ref.get().position());
			double distance = position.distanceTo(center);
			if (distance > weapon.areaRadius()) continue;
			strikeEnemy(room, playerId, ref, weapon.areaDamage() * (1 - .6 * distance / weapon.areaRadius())
					+ (distance <= ROCKET_DIRECT_RADIUS ? weapon.enemyDamage() : 0),
					position.subtract(center).normalizeOrDefault(ray));
		}
		room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "ROCKET", center.toPosition(), List.of(), weapon.areaRadius()));
		int inferno = progression(room, playerId).path(PlayerProgression.Upgrade.MASTER_RPG_INFERNO);
		if (inferno > 0) {
			double radius = weapon.areaRadius() * INFERNO_RADIUS_SHARE;
			long duration = PlayerProgression.infernoDurationMs(inferno);
			room.fireFields.add(new FireField(playerId, center, radius, PlayerProgression.infernoDps(inferno),
					PlayerProgression.infernoPlayerDps(inferno), clock.getAsLong() + duration));
			if (room.fireFields.size() > MAX_FIRE_FIELDS) room.fireFields.remove(0);
			// The duration rides in the first target entry so the client knows how long to draw the patch.
			room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "INFERNO", center.toPosition(),
					List.of(new Position(duration, 0, 0)), radius));
		}
	}

	/**
	 * The thrower's grenade path adds one effect to the basic blast. Enemies are handled here; players hear the
	 * event and apply the blind, slow or launch to themselves, since their movement and view live on the client.
	 */
	private void grenadePath(RoomState room, String playerId, Vec3 center, double radius) {
		PlayerProgression progress = progression(room, playerId);
		PlayerProgression.Upgrade path = progress.grenadePath();
		if (path == null) return;
		int rank = progress.rank(path);
		long now = clock.getAsLong();
		String skill = path.name();
		long durationMs = 0;
		double strength = 0;
		switch (path) {
			case GRENADE_FIRE -> {
				durationMs = PlayerProgression.grenadeFireDurationMs(rank);
				double fireRadius = radius * INFERNO_RADIUS_SHARE;
				room.fireFields.add(new FireField(playerId, center, fireRadius, PlayerProgression.grenadeFireDps(rank),
						PlayerProgression.grenadeFirePlayerDps(rank), now + durationMs));
				if (room.fireFields.size() > MAX_FIRE_FIELDS) room.fireFields.remove(0);
				room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "INFERNO", center.toPosition(),
						List.of(new Position(durationMs, 0, 0)), fireRadius));
				return;
			}
			case GRENADE_FLASH -> durationMs = PlayerProgression.grenadeFlashMs(rank);
			case GRENADE_FROST -> { durationMs = PlayerProgression.GRENADE_FROST_MS; strength = PlayerProgression.grenadeFrostSlow(rank); }
			case GRENADE_BLAST -> { durationMs = PlayerProgression.GRENADE_BLAST_AIR_MS; strength = PlayerProgression.grenadeBlastImpulse(rank); }
			default -> { return; }
		}
		for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
			EnemySnapshot enemy = ref.get();
			Vec3 position = Vec3.fromPosition(enemy.position());
			if (enemy.hp() <= 0 || position.distanceTo(center) > radius) continue;
			String id = enemy.id();
			switch (path) {
				case GRENADE_FLASH -> room.stunnedUntil.put(id, now + durationMs);
				case GRENADE_FROST -> room.slows.put(id, new Slow(strength, now + durationMs));
				case GRENADE_BLAST -> {
					Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
					Vec3 away = position.subtract(center);
					Vec3 tangent = away.subtract(up.scale(away.dot(up))).normalizeOrDefault(new Vec3(0, 0, 0));
					double weight = enemy.isElite() ? .55 : 1;
					room.knockbacks.put(id, tangent.scale(strength * weight));
					room.launches.put(id, new Launch(now, PlayerProgression.grenadeBlastLift(rank) * weight));
				}
				default -> {}
			}
		}
		// Players: duration in x, strength in y (slow share, or launch speed for the blast).
		double playerStrength = path == PlayerProgression.Upgrade.GRENADE_BLAST ? PlayerProgression.grenadeBlastImpulse(rank) : strength;
		room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, skill, center.toPosition(),
				List.of(new Position(durationMs, playerStrength, rank)), radius));
	}

	/** Damages the best-aligned enemy or other player inside the lock-on cone along the camera ray. */
	private void focusBeam(RoomState room, String playerId, PlayerProgression.SecondaryStats weapon, Vec3 origin, Vec3 ray) {
		PlayerProgression progress = progression(room, playerId);
		double bestAlignment = Math.cos(Math.toRadians(progress.laserFocusConeDeg()));
		double range = weapon.weapon().range;
		AtomicReference<EnemySnapshot> bestEnemy = null;
		String bestPlayer = null;
		if (inEnemyScene(room, playerId)) for (AtomicReference<EnemySnapshot> ref : room.enemies.values()) {
			EnemySnapshot enemy = ref.get();
			Vec3 position = Vec3.fromPosition(enemy.position());
			double alignment = alignment(origin, ray, position, range);
			if (enemy.hp() <= 0 || alignment <= bestAlignment || !hasClearLine(origin, position)) continue;
			bestAlignment = alignment; bestEnemy = ref;
		}
		for (PlayerPosition player : collectPlayerPositions(room)) {
			if (player.playerId().equals(playerId) || room.playerHealth.getOrDefault(player.playerId(), 0.0) <= 0) continue;
			double alignment = alignment(origin, ray, player.position(), range);
			if (alignment <= bestAlignment || !hasClearLine(origin, player.position())) continue;
			bestAlignment = alignment; bestPlayer = player.playerId(); bestEnemy = null;
		}
		if (bestPlayer != null) {
			damagePlayerByPlayer(room, playerId, bestPlayer, progress.secondaryPlayerDamage() * progress.laserFocusFactor(), origin, DamageKind.HITSCAN);
			return;
		}
		if (bestEnemy == null) return;
		Vec3 position = Vec3.fromPosition(bestEnemy.get().position());
		strikeEnemy(room, playerId, bestEnemy, weapon.enemyDamage() * progress.laserFocusFactor(),
				position.subtract(origin).normalizeOrDefault(ray));
	}

	/** Cosine between the ray and the direction to a point, or -1 when the point is out of range. */
	private static double alignment(Vec3 origin, Vec3 ray, Vec3 point, double range) {
		Vec3 offset = point.subtract(origin);
		double distance = Math.sqrt(offset.lengthSq());
		return distance < 1e-3 || distance > range ? -1 : offset.dot(ray) / distance;
	}

	/** The dash cuts every enemy along the ground path, which stops at the first wall. */
	private void dashSlash(RoomState room, String playerId, PlayerProgression.SecondaryStats weapon, Vec3 ray) {
		Vec3 player = requesterPosition(room, playerId);
		if (player == null) return;
		Vec3 up = player.normalizeOrDefault(new Vec3(0, 1, 0));
		Vec3 forward = ray.subtract(up.scale(ray.dot(up))).normalizeOrDefault(null);
		if (forward == null) return;
		Vec3 start = player.add(up.scale(.6));
		// A mastered blade shields its wielder through the dash and a moment after it.
		if (weapon.dashInvulnerableMs() > 0) progression(room, playerId).dashInvulnerableUntil =
				clock.getAsLong() + PlayerProgression.KATANA_DASH_MS + weapon.dashInvulnerableMs();
		var wall = terrain().trace(start, start.add(forward.scale(weapon.dashDistance())));
		Vec3 end = wall == null ? start.add(forward.scale(weapon.dashDistance())) : wall.position();
		Vec3 path = end.subtract(start);
		double lengthSq = path.lengthSq();
		List<Position> crits = new ArrayList<>();
		for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
			EnemySnapshot enemy = ref.get();
			Vec3 position = Vec3.fromPosition(enemy.position());
			double along = lengthSq < 1e-9 ? 0 : Math.max(0, Math.min(1, position.subtract(start).dot(path) / lengthSq));
			double reach = weapon.areaRadius() + (enemy.isElite() ? MeleeSlots.ELITE_EXTRA_RADIUS : 0);
			if (start.add(path.scale(along)).distanceTo(position) > reach) continue;
			double crit = rollCrit(room, playerId, position, crits);
			strikeEnemy(room, playerId, ref, weapon.areaDamage() * crit, forward);
			addDot(room, "bleed", playerId, enemy.id(), true, KATANA_BLEED_DAMAGE * crit, KATANA_BLEED_TICKS);
		}
		double playerCut = progression(room, playerId).secondaryPlayerDamage();
		for (PlayerPosition other : collectPlayerPositions(room)) {
			if (other.playerId().equals(playerId)) continue;
			double along = lengthSq < 1e-9 ? 0 : Math.max(0, Math.min(1, other.position().subtract(start).dot(path) / lengthSq));
			double reach = weapon.areaRadius() * progression(room, other.playerId()).stats().bodyScale();
			if (start.add(path.scale(along)).distanceTo(other.position()) > reach) continue;
			double crit = rollCrit(room, playerId, other.position(), crits);
			damagePlayerByPlayer(room, playerId, other.playerId(), playerCut * crit, player, DamageKind.MELEE);
			addDot(room, "bleed", playerId, other.playerId(), false, KATANA_BLEED_DAMAGE * crit, KATANA_BLEED_TICKS);
		}
		room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "SLASH", start.toPosition(), List.of(end.toPosition()), weapon.areaRadius()));
		if (!crits.isEmpty()) room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "CRIT", end.toPosition(), crits, 1));
		int wave = progression(room, playerId).path(PlayerProgression.Upgrade.MASTER_KATANA_WAVE);
		if (wave > 0) swordWave(room, playerId, end, wave);
	}

	/** Gambler crit roll: returns the damage factor and records where a crit landed for the effect. */
	private double rollCrit(RoomState room, String playerId, Vec3 position, List<Position> crits) {
		PlayerProgression progress = progression(room, playerId);
		if (progress.critChance() == 0 || progress.random.nextDouble() >= progress.critChance()) return 1;
		if (crits.size() < 16) crits.add(position.toPosition());
		return KATANA_CRIT_MULTIPLIER;
	}

	/** Sword wave released where the dash ends: every enemy and other player in the ring takes one cut. */
	private void swordWave(RoomState room, String playerId, Vec3 center, int rank) {
		double radius = PlayerProgression.waveRadius(rank);
		for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
			Vec3 position = Vec3.fromPosition(ref.get().position());
			if (position.distanceTo(center) > radius + (ref.get().isElite() ? MeleeSlots.ELITE_EXTRA_RADIUS : 0)) continue;
			strikeEnemy(room, playerId, ref, PlayerProgression.waveDamage(rank), position.subtract(center).normalizeOrDefault(new Vec3(0, 1, 0)));
		}
		for (PlayerPosition other : collectPlayerPositions(room)) {
			if (other.playerId().equals(playerId) || other.position().distanceTo(center) > radius) continue;
			damagePlayerByPlayer(room, playerId, other.playerId(), PlayerProgression.wavePlayerDamage(rank), center, DamageKind.MELEE);
		}
		room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "WAVE", center.toPosition(), List.of(), radius));
	}

	private void addDot(RoomState room, String kind, String attackerId, String targetId, boolean enemy, double damage, int ticks) {
		if (damage <= 0 || ticks <= 0) return;
		room.bleeds.put(kind + (enemy ? ":enemy:" : ":player:") + targetId,
				new Bleed(attackerId, targetId, enemy, damage, ticks, clock.getAsLong() + KATANA_BLEED_INTERVAL_MS));
	}

	/** A piercing round keeps going past its first target along the recorded ray until a wall stops it. */
	private void pierce(RoomState room, String playerId, CombatBudget.Shot shot, String firstTargetId, double damage, int count) {
		if (shot == null || shot.origin() == null || shot.direction() == null) return;
		Vec3 origin = shot.origin(), ray = shot.direction();
		double range = progression(room, playerId).secondary().range;
		var wall = terrain().trace(origin, origin.add(ray.scale(range)));
		double reach = wall == null ? range : wall.position().distanceTo(origin);
		List<Map.Entry<Double, AtomicReference<EnemySnapshot>>> line = new ArrayList<>();
		for (AtomicReference<EnemySnapshot> ref : room.enemies.values()) {
			EnemySnapshot enemy = ref.get();
			if (enemy.hp() <= 0 || enemy.id().equals(firstTargetId)) continue;
			Vec3 offset = Vec3.fromPosition(enemy.position()).subtract(origin);
			double along = offset.dot(ray), envelope = PIERCE_ENVELOPE * (enemy.isElite() ? ENEMY_ELITE_HIT_SCALE : 1);
			if (along <= 0 || along >= reach || offset.subtract(ray.scale(along)).lengthSq() > envelope * envelope) continue;
			line.add(Map.entry(along, ref));
		}
		line.sort(Map.Entry.comparingByKey());
		for (var entry : line.subList(0, Math.min(count, line.size())))
			strikeEnemy(room, playerId, entry.getValue(), damage, ray);
	}

	/** Server-decided damage outside the hitscan candidate path (splash, sweep). */
	private void strikeEnemy(RoomState room, String playerId, AtomicReference<EnemySnapshot> ref, double damage, Vec3 direction) {
		EnemySnapshot previous = ref.get();
		if (previous.hp() <= 0 || damage <= 0 || room.enemies.get(previous.id()) != ref) return;
		double hp = Math.max(0, previous.hp() - damage);
		ref.set(previous.hit(hp, "PISTOL", direction.toPosition())); room.enemiesDirty.set(true);
		addThreat(room, previous.id(), playerId, previous.hp() - hp);
		room.pendingHits.add(new EnemyHitEvent(previous.id(), previous.hitSequence() + 1, previous.position(), direction.toPosition(), "PISTOL", previous.isElite(), hp == 0));
		if (hp > 0) return;
		forgetEnemy(room, previous.id());
		room.pendingDeaths.add(new EnemyDeathEvent(previous.id(), previous.position(), previous.isElite()));
		spawnDrop(room, previous);
		onEnemyKilled(room, playerId, previous);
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
			PlayerProgression progress = progression(room, playerId);
			boolean secondaryShot = "PISTOL".equals(weapon);
			// The focus beam already struck its own target when it fired.
			if (secondaryShot && progress.laserFocusConeDeg() > 0) return Optional.of(rejected);
			// The rocket's direct hit is judged around its impact when it fired.
			if (secondaryShot && progress.secondary() == PlayerProgression.Secondary.RPG) return Optional.of(rejected);
			if ("player".equals(data.path("targetKind").asText())) {
				Vec3 targetPosition = requesterPosition(room, target);
				if (!inEnemyScene(room, playerId) || !inEnemyScene(room, target)
						|| target.equals(playerId) || targetPosition == null || room.playerHealth.getOrDefault(target, 0.0) <= 0
						|| !isValidHitscanCandidate(room, playerId, new EnemySnapshot(target, targetPosition.toPosition(),
							Rotation.IDENTITY, 100, 100, false, 0), weapon, data)) return Optional.of(rejected);
			boolean weakPoint = secondaryShot && progress.secondary().hitsWeakPoints()
					&& rayHitsPlayerHead(room, target, targetPosition, budget(room, playerId).shot(id), progress.weakPointScale());
			double raw = (secondaryShot
					? progress.secondaryPlayerDamage() * progress.laserOverloadFactor(clock.getAsLong()) * progress.incendiaryHitFactor()
					: progress.riflePlayerDamage()) * (weakPoint ? progress.playerWeakPointMultiplier() : 1);
			double applied = damagePlayer(room, target, raw * progression(room, target).pvpDamageTaken(secondaryShot ? progress.armorPenetration() : 0),
					budget(room, playerId).shot(id).origin(), DamageKind.HITSCAN, playerId);
			if (secondaryShot && applied > 0) addDot(room, "burn", playerId, target, false,
					progress.incendiaryBurn() * INCENDIARY_PLAYER_SHARE, INCENDIARY_BURN_TICKS);
				double hp = room.playerHealth.get(target);
				return Optional.of(new HitscanResult(id, target, weapon, applied > 0, applied, hp, hp == 0, weakPoint));
			}
			if (!"enemy".equals(data.path("targetKind").asText())) return Optional.of(rejected);
			if (!inEnemyScene(room, playerId)) return Optional.of(rejected);
			AtomicReference<EnemySnapshot> ref = room.enemies.get(target);
			if (ref == null) return Optional.of(rejected);
			EnemySnapshot previous = ref.get();
			if (previous.hp() <= 0 || !isValidHitscanCandidate(room, playerId, previous, weapon, data))
				return Optional.of(rejected);
            var stats = progress.stats();
			double base = secondaryShot ? stats.pistolDamage() * progress.laserOverloadFactor(clock.getAsLong()) * progress.incendiaryHitFactor()
					: stats.rifleDamage();
			boolean weakPoint = secondaryShot && progress.secondary().hitsWeakPoints()
					&& rayHitsWeakPoint(budget(room, playerId).shot(id), previous, progress.weakPointScale());
			if (weakPoint) base *= progress.weakPointMultiplier();
			double damage = Math.min(previous.hp(), base);
			if (damage <= 0) return Optional.of(rejected);
			double hp = previous.hp() - damage;
			Vec3 direction = vec3(data.get("hitDirection")).normalizeOrDefault(new Vec3(0, 0, 1));
            Vec3 up = Vec3.fromPosition(previous.position()).normalizeOrDefault(new Vec3(0, 1, 0));
            Vec3 tangent = direction.subtract(up.scale(direction.dot(up))).normalizeOrDefault(new Vec3(0, 0, 0));
            // Rapid capstone weapons reuse the pistol id but must not stack the pistol's heavy knockback per bullet.
            boolean heavy = "PISTOL".equals(weapon) && progression(room, playerId).secondary().fireRate <= 3;
            double impulseSpeed = heavy ? 13 : "PISTOL".equals(weapon) ? 2 : 6;
            double knockbackMultiplier = finiteNumber(data.get("knockbackMultiplier"))
                    ? Math.max(0, Math.min(100, data.get("knockbackMultiplier").doubleValue())) : 3;
            impulseSpeed *= knockbackMultiplier;
            room.knockbacks.put(target, tangent.scale(impulseSpeed * (previous.isElite() ? 0.55 : 1)));
            room.staggerUntil.put(target, clock.getAsLong() + (heavy ? 220 : 110));
            ref.set(previous.hit(hp, weapon, direction.toPosition())); room.enemiesDirty.set(true);
            addThreat(room, target, playerId, damage);
			boolean killed = hp == 0;
            room.pendingHits.add(new EnemyHitEvent(target, previous.hitSequence() + 1, previous.position(), direction.toPosition(), weapon, previous.isElite(), killed));
			if (killed) {
				forgetEnemy(room, target);
				room.pendingDeaths.add(new EnemyDeathEvent(target, previous.position(), previous.isElite()));
				spawnDrop(room, previous);
				onEnemyKilled(room, playerId, previous);
			}
			if (secondaryShot && !killed) addDot(room, "burn", playerId, target, true, progress.incendiaryBurn(), INCENDIARY_BURN_TICKS);
			if (secondaryShot && progress.pierceTargets() > 0) pierce(room, playerId, budget(room, playerId).shot(id), target,
					stats.pistolDamage() * progress.pierceFactor(), progress.pierceTargets());
			return Optional.of(new HitscanResult(id, target, weapon, true, damage, hp, killed, weakPoint));
		}
	}

	/** A hit from another player: the victim's PvP armor share applies before the common health path. */
	private double damagePlayerByPlayer(RoomState room, String attackerId, String victimId, double damage, Vec3 source, DamageKind kind) {
		return damagePlayer(room, victimId, damage * progression(room, victimId).pvpDamageTaken(), source, kind, attackerId);
	}

	private double damagePlayer(RoomState room, String playerId, double damage) {
        return damagePlayer(room, playerId, damage, null, DamageKind.ENVIRONMENT);
    }

	private double damagePlayer(RoomState room, String playerId, double damage, Vec3 source, DamageKind kind) {
        return damagePlayer(room, playerId, damage, source, kind, null);
    }

    private double damagePlayer(RoomState room, String playerId, double damage, Vec3 source, DamageKind kind, String attackerId) {
        PlayerProgression progress = progression(room, playerId);
        long now = clock.getAsLong();
        if (progress.debugInvulnerable()) return 0;
        if (progress.dashInvulnerableUntil > now) return 0;
		if (room.spawnProtectedUntil.getOrDefault(playerId, 0L) > now) return 0;
        if (progress.shieldUp(now)) {
            damage = progress.absorbShield(now, damage);
            shieldEvent(room, playerId, progress.shieldUp(now) ? "SHIELD_HIT" : "SHIELD_BREAK", now);
            if (damage <= 0) return 0;
        }
		double previous = room.playerHealth.getOrDefault(playerId, 0.0);
		double applied = Math.min(previous, Math.max(0, damage));
		if (applied <= 0) return 0;
		double hp = previous - applied;
		room.playerHealth.put(playerId, hp);
        String killerId = null;
		if (hp == 0) {
            room.playerDeathAt.put(playerId, clock.getAsLong());
            killerId = inEnemyScene(room, playerId) ? attackerId : takeSnowballKiller(room, playerId);
            if (room.playerKills.containsKey(playerId)) {
                room.playerKills.put(playerId, 0);
                if (killerId != null && !killerId.equals(playerId) && room.playerKills.containsKey(killerId))
                    room.playerKills.merge(killerId, 1, Integer::sum);
                room.playerKillsDirty = true;
            }
            if (playerId.equals(killerId)) killerId = null;
            progression(room, playerId).resetOnDeath();
			room.snowballCrackHits.remove(playerId);
			room.snowballs.remove(playerId);
			room.pendingSnowballs.remove(playerId);
        }
		room.pendingContactDamage.add(healthEvent(room, playerId, applied,
                killerId, source, kind));
		return applied;
	}

	/** Self-only surrender/environmental death request; never removes session membership. */
	public void requestPlayerDeath(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		synchronized (room) {
			if (!room.closed) {
				// A client can die before its first transform establishes server health.
				room.playerHealth.putIfAbsent(playerId, progression(room, playerId).stats().maxHealth());
                progression(room, playerId).shieldUntil = 0; progression(room, playerId).shieldHp = 0;
                progression(room, playerId).dashInvulnerableUntil = 0;
                progression(room, playerId).debugConfigure(false, 1);
                room.spawnProtectedUntil.remove(playerId);
                damagePlayer(room, playerId, room.playerHealth.get(playerId));
            }
        }
	}

	private void grantSpawnProtection(RoomState room, String playerId) {
		room.spawnProtectedUntil.put(playerId, clock.getAsLong() + EMBER_SPAWN_PROTECTION_MS);
		room.pendingSpawnProtection.add(playerId);
	}

	/** Remaining protection per player in ms, so clients need neither the duration nor the server clock. */
	private Map<String, Long> spawnProtectionRemaining(RoomState room, Set<String> playerIds) {
		Map<String, Long> remaining = new HashMap<>();
		for (String playerId : playerIds) {
			long left = room.spawnProtectedUntil.getOrDefault(playerId, 0L) - clock.getAsLong();
			if (left > 0) remaining.put(playerId, left);
		}
		return remaining;
	}

	public Optional<ContactDamageEvent> requestPlayerRespawn(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return Optional.empty();
		synchronized (room) {
			Long diedAt = room.playerDeathAt.get(playerId);
			if (room.closed) return Optional.empty();
			if (diedAt == null) {
                double max = progression(room, playerId).stats().maxHealth();
				return room.playerHealth.getOrDefault(playerId, max) == max
						? Optional.of(new ContactDamageEvent(playerId, 0, max, max, room.healthRevisions.getOrDefault(playerId, 0L))) : Optional.empty();
			}
			if (clock.getAsLong() - diedAt < 1000) return Optional.empty();
			room.pendingContactDamage.removeIf(event -> event.playerId().equals(playerId));
            double max = progression(room, playerId).stats().maxHealth();
			room.playerDeathAt.remove(playerId); room.playerHealth.put(playerId, max);
			room.transformAt.remove(playerId);
			room.awaitingRespawnTransform.add(playerId);
			if (inEnemyScene(room, playerId)) grantSpawnProtection(room, playerId);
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
                } else if ("progressionDebugGrant".equals(type)) {
                    var debug = progress.snapshot(now).debug();
                    var speed = data.path("moveSpeedMultiplier");
                    var invulnerable = data.path("invulnerable");
                    var levels = data.path("levels");
                    if ((!speed.isMissingNode() && (!speed.isNumber() || !Double.isFinite(speed.asDouble()) || speed.asDouble() < 1 || speed.asDouble() > 10))
                            || (!invulnerable.isMissingNode() && !invulnerable.isBoolean())
                            || (!levels.isMissingNode() && (!levels.isIntegralNumber() || !levels.canConvertToInt() || levels.asInt() < 1 || levels.asInt() > 99))) {
                        return Optional.of(new ProgressionResult(progress.snapshot(now), "INVALID_CHOICE"));
                    }
                    if (!speed.isMissingNode() || !invulnerable.isMissingNode())
                        progress.debugConfigure(invulnerable.asBoolean(debug.invulnerable()), speed.asDouble(debug.moveSpeedMultiplier()));
                    if (!levels.isMissingNode()) progress.debugAddLevels(levels.asInt());
                    double previousMax = progress.stats().maxHealth();
                    int experience = data.path("experience").asInt(0);
                    if (experience > 0) progress.addExperience(experience);
                    // One message carries every rank change, so a bulk grant is not cut short by the request budget.
                    for (var entry : data.path("ranks").properties()) {
                        if (!progress.debugSetRank(entry.getKey(), entry.getValue().asInt(0))) result = "INVALID_CHOICE";
                    }
                    healPlayer(room, playerId, progress.stats().maxHealth() - previousMax);
                } else if ("activeSkillRequest".equals(type) && "ROCKET_JUMP".equals(data.path("skill").asText())) {
                    if (!progress.useRocketJump(now)) result = "NOT_READY";
                    else rocketJump(room, playerId, requesterPosition(room, playerId), progress.path(PlayerProgression.Upgrade.MASTER_RPG_JUMP));
                } else if ("activeSkillRequest".equals(type)) {
                    if (!progress.activateShield(now)) result = "NOT_READY";
                    else shieldEvent(room, playerId, "SHIELD", now);
                }
            }
            return Optional.of(new ProgressionResult(progress.snapshot(now), result));
        }
    }

    /** The rocket jump goes off under the jumper's feet: it hurts everyone around except the jumper. */
    private void rocketJump(RoomState room, String playerId, Vec3 center, int rank) {
        double radius = PlayerProgression.ROCKET_JUMP_RADIUS;
        for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
            Vec3 position = Vec3.fromPosition(ref.get().position());
            double distance = position.distanceTo(center);
            if (distance > radius) continue;
            strikeEnemy(room, playerId, ref, PlayerProgression.rocketJumpDamage(rank) * (1 - .6 * distance / radius),
                    position.subtract(center).normalizeOrDefault(new Vec3(0, 1, 0)));
        }
        for (PlayerPosition other : collectPlayerPositions(room)) {
            double distance = other.position().distanceTo(center);
            if (other.playerId().equals(playerId) || distance > radius) continue;
            damagePlayerByPlayer(room, playerId, other.playerId(), PlayerProgression.rocketJumpPlayerDamage(rank) * (1 - .6 * distance / radius), center, DamageKind.EXPLOSION);
        }
        room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "ROCKET", center.toPosition(), List.of(), radius));
    }

    /** Everyone sees the bubble: remaining time in x, shield left in y, full shield in z. */
    private void shieldEvent(RoomState room, String playerId, String skill, long now) {
        PlayerProgression progress = progression(room, playerId);
        Vec3 position = lastKnownPosition(room, playerId);
        room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, skill,
                (position == null ? new Vec3(0, 0, 0) : position).toPosition(),
                List.of(new Position(Math.max(0, progress.shieldUntil - now), progress.shieldHp, progress.shieldMaxHp)), SHIELD_RADIUS));
    }

    /** Kill rewards for whoever landed the killing blow. */
    private void onEnemyKilled(RoomState room, String killerId, EnemySnapshot enemy) {
        if (killerId == null || !room.playerHealth.containsKey(killerId)) return;
        PlayerProgression progress = progression(room, killerId);
        int heal = progress.rank(PlayerProgression.Upgrade.KILL_HEAL);
        if (heal > 0) healPlayer(room, killerId, PlayerProgression.killHeal(heal)
                * (enemy.isElite() ? PlayerProgression.ELITE_KILL_HEAL_MULTIPLIER : 1));
        int stacks = progress.noteKillRush(clock.getAsLong());
        // Stacks in x, how long they last in y. Only the killer's client applies the speed.
        if (stacks > 0) room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), killerId, "RUSH", enemy.position(),
                List.of(new Position(stacks, PlayerProgression.RUSH_DURATION_MS, 0)), 0));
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
        return healthEvent(room, playerId, damage, null, null, null);
    }

    private ContactDamageEvent healthEvent(RoomState room, String playerId, double damage, String killerId, Vec3 source, DamageKind kind) {
        long revision = room.healthRevisions.merge(playerId, 1L, Long::sum);
        return new ContactDamageEvent(playerId, damage, room.playerHealth.getOrDefault(playerId, 0.0),
                progression(room, playerId).stats().maxHealth(), revision, killerId, source == null ? null : source.toPosition(), kind);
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
            tickBleeds(room, now);
            tickFireFields(room, now);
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
                int frenzy = p.path(PlayerProgression.Upgrade.MASTER_GATLING_FRENZY);
                if (frenzy > 0 && now < p.frenzyUntil && now >= p.nextFrenzyTickAt) {
                    p.nextFrenzyTickAt = now + PlayerProgression.FRENZY_TICK_MS;
                    frenzyAura(room, entry.getKey(), origin, frenzy);
                }
                int pulse = p.rank(PlayerProgression.Upgrade.PULSE);
                if (pulse > 0 && now >= p.nextPulseAt) {
                    p.nextPulseAt = now + 4000 - 250L * (pulse - 1);
                    autoAttack(room, playerId, origin, "PULSE", 5 + .75 * (pulse - 1), 15 + 10 * (pulse - 1), balance.get().roomMaxCount());
                }
            }
        }
    }

    /** The overheated gatling scorches everything close around its wielder. */
    private void frenzyAura(RoomState room, String playerId, Vec3 origin, int rank) {
        double share = PlayerProgression.FRENZY_TICK_MS / 1000.0;
        for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
            Vec3 position = Vec3.fromPosition(ref.get().position());
            if (position.distanceTo(origin) > PlayerProgression.FRENZY_RADIUS + (ref.get().isElite() ? MeleeSlots.ELITE_EXTRA_RADIUS : 0)) continue;
            strikeEnemy(room, playerId, ref, PlayerProgression.frenzyDps(rank) * share, position.subtract(origin).normalizeOrDefault(new Vec3(0, 1, 0)));
        }
        for (PlayerPosition other : collectPlayerPositions(room)) {
            if (other.playerId().equals(playerId) || other.position().distanceTo(origin) > PlayerProgression.FRENZY_RADIUS) continue;
            damagePlayerByPlayer(room, playerId, other.playerId(), PlayerProgression.frenzyPlayerDps(rank) * share, origin, DamageKind.EXPLOSION);
        }
        // One ring per tick, so the effect follows its wielder.
        room.pendingSkills.add(new SkillEvent(UUID.randomUUID().toString(), playerId, "FRENZY", origin.toPosition(), List.of(), PlayerProgression.FRENZY_RADIUS));
    }

    /** Inferno patches burn whoever stands in them, a few times a second, until they go out. */
    private void tickFireFields(RoomState room, long now) {
        room.fireFields.removeIf(field -> now >= field.until());
        if (room.fireFields.isEmpty() || now < room.nextFireFieldTickAt) return;
        room.nextFireFieldTickAt = now + FIRE_FIELD_TICK_MS;
        double share = FIRE_FIELD_TICK_MS / 1000.0;
        for (FireField field : List.copyOf(room.fireFields)) {
            for (AtomicReference<EnemySnapshot> ref : List.copyOf(room.enemies.values())) {
                Vec3 position = Vec3.fromPosition(ref.get().position());
                if (position.distanceTo(field.center()) > field.radius()) continue;
                strikeEnemy(room, field.playerId(), ref, field.enemyDps() * share, position.normalizeOrDefault(new Vec3(0, 1, 0)));
            }
            for (PlayerPosition player : collectPlayerPositions(room)) {
                if (player.playerId().equals(field.playerId()) || player.position().distanceTo(field.center()) > field.radius()) continue;
                damagePlayerByPlayer(room, field.playerId(), player.playerId(), field.playerDps() * share, field.center(), DamageKind.EXPLOSION);
            }
        }
    }

    /** One bleed tick per interval; a bleed ends with its ticks or with its target. */
    private void tickBleeds(RoomState room, long now) {
        for (var iterator = room.bleeds.entrySet().iterator(); iterator.hasNext();) {
            var entry = iterator.next();
            Bleed bleed = entry.getValue();
            AtomicReference<EnemySnapshot> ref = bleed.enemy ? room.enemies.get(bleed.targetId) : null;
            boolean alive = bleed.enemy ? ref != null && ref.get().hp() > 0 : room.playerHealth.getOrDefault(bleed.targetId, 0.0) > 0;
            if (!alive) { iterator.remove(); continue; }
            if (now < bleed.nextAt) continue;
            bleed.nextAt += KATANA_BLEED_INTERVAL_MS;
            if (bleed.enemy) strikeEnemy(room, bleed.attackerId, ref, bleed.damage,
                    Vec3.fromPosition(ref.get().position()).normalizeOrDefault(new Vec3(0, 1, 0)));
            else damagePlayerByPlayer(room, bleed.attackerId, bleed.targetId, bleed.damage, null, DamageKind.BLEED);
            if (--bleed.ticksLeft == 0) iterator.remove();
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
            addThreat(room, previous.id(), playerId, previous.hp() - hp);
            room.pendingHits.add(new EnemyHitEvent(previous.id(), previous.hitSequence() + 1, previous.position(), direction, "RIFLE", previous.isElite(), hp == 0));
            if (hp == 0) {
                forgetEnemy(room, previous.id());
                room.pendingDeaths.add(new EnemyDeathEvent(previous.id(), previous.position(), previous.isElite()));
                spawnDrop(room, previous);
                onEnemyKilled(room, playerId, previous);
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
		// A boss leaves a pile of elite crystals where it fell.
		for (int extra = 1; deadEnemy.type() == EnemyType.BOSS && extra < BOSS_DROP_COUNT; extra++) {
			String extraId = "item-server-" + room.nextItemId.getAndIncrement();
			room.items.put(extraId, new AtomicReference<>(new ItemSnapshot(extraId, itemType, deadEnemy.position(), up, true)));
			room.itemCreatedAt.put(extraId, clock.getAsLong());
		}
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
		double range = "PISTOL".equals(weaponId) ? progression(room, shooterPlayerId).secondary().range : hitscanRange(weaponId);
		if (distance <= 1e-6 || range <= 0 || distance > range) return false;

        CombatBudget.Shot shot = budget(room, shooterPlayerId).shot(data.path("shotId").asText(""));
        if (shot == null || shot.origin() == null || shot.direction() == null) return false;
        if (direction.dot(shot.direction()) < 0.999) return false;
        // Camera shoulder offset dominates at close range. Validate against the recorded
        // camera ray and a model envelope (including animation/network interpolation).
        Vec3 fromCamera = Vec3.fromPosition(enemy.position()).subtract(shot.origin());
        double alongRay = fromCamera.dot(shot.direction());
        // A player target is passed in as a stand-in snapshot; its shrink upgrade narrows the envelope.
        double envelope = (enemy.isElite() ? 1.7 : 1) * 2.3
                * (room.players.containsKey(enemy.id()) ? progression(room, enemy.id()).stats().bodyScale() : 1);
        if (alongRay < -envelope || alongRay > range + envelope) return false;
        return fromCamera.subtract(shot.direction().scale(Math.max(0, alongRay))).lengthSq()
                <= envelope * envelope;
	}

	/** Judged from the recorded camera ray, never from a client claim. */
	private static boolean rayHitsWeakPoint(CombatBudget.Shot shot, EnemySnapshot enemy, double weakPointScale) {
		if (shot == null || shot.origin() == null || shot.direction() == null) return false;
		double scale = enemy.isElite() ? 1.7 : 1;
		Vec3 body = Vec3.fromPosition(enemy.position());
		Vec3 center = body.add(body.normalizeOrDefault(new Vec3(0, 1, 0)).scale(WEAK_POINT_HEIGHT * scale));
		Vec3 offset = center.subtract(shot.origin());
		double along = offset.dot(shot.direction());
		double radius = WEAK_POINT_RADIUS * scale * weakPointScale * WEAK_POINT_TOLERANCE;
		return along > 0 && offset.subtract(shot.direction().scale(along)).lengthSq() <= radius * radius;
	}

	/** A prone body has no fixed head position on the server, so it takes body damage only. */
	private boolean rayHitsPlayerHead(RoomState room, String target, Vec3 body, CombatBudget.Shot shot, double weakPointScale) {
		JsonNode transform = room.players.get(target);
		if (shot == null || shot.origin() == null || shot.direction() == null || transform == null || transform.path("isProne").asBoolean(false)) return false;
		double scale = progression(room, target).stats().bodyScale();
		Vec3 center = body.add(body.normalizeOrDefault(new Vec3(0, 1, 0)).scale(PLAYER_HEAD_HEIGHT * scale));
		Vec3 offset = center.subtract(shot.origin());
		double along = offset.dot(shot.direction());
		double radius = PLAYER_HEAD_RADIUS * scale * weakPointScale * WEAK_POINT_TOLERANCE;
		return along > 0 && offset.subtract(shot.direction().scale(along)).lengthSq() <= radius * radius;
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

			// A full-health player leaves the pack for someone who needs it.
			if (HEALTH_PACK.equals(current.itemType()) && room.playerHealth.getOrDefault(requesterPlayerId, 0.0)
					>= progression(room, requesterPlayerId).stats().maxHealth()) return Optional.empty();

			// A full pouch leaves the grenades for someone who needs them.
			if (GRENADE_PACK.equals(current.itemType())
					&& progression(room, requesterPlayerId).stats().grenades() >= progression(room, requesterPlayerId).maxGrenades()) return Optional.empty();

			// Only the caller that actually flips active true -> false wins the pickup; a concurrent
			// winner for the same item makes this CAS fail and this caller is rejected instead.
			if (!ref.compareAndSet(current, current.withActive(false))) return Optional.empty();

			room.items.remove(itemId, ref);
			room.itemCreatedAt.remove(itemId);
			room.itemsDirty.set(true);
            progression(room, requesterPlayerId).addExperience(switch (current.itemType()) {
                case "DUMMY_DROP" -> 10; case "DUMMY_DROP_ELITE" -> 40; default -> 0;
            });
			if (HEALTH_PACK.equals(current.itemType())) healPlayer(room, requesterPlayerId, HEALTH_PACK_HEAL);
			if (GRENADE_PACK.equals(current.itemType())) progression(room, requesterPlayerId).refillGrenades();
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
			ArrayDeque<Long> crackHits = room.snowballCrackHits.computeIfAbsent(targetId, ignored -> new ArrayDeque<>());
			while (!crackHits.isEmpty() && clock.getAsLong() - crackHits.peekFirst() >= SNOWBALL_CRACK_WINDOW_MS) crackHits.pollFirst();
			crackHits.addLast(clock.getAsLong());
			int crackStacks = crackHits.size();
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
			result.put("crackStacks", crackStacks);
			if (crackStacks >= SNOWBALL_CRACK_THRESHOLD) {
				// Shattered: the server kills the target itself so the victim client cannot ignore it.
				// lastSnowballHit was just recorded, so the kill is credited to this attacker.
				room.snowballCrackHits.remove(targetId);
				room.spawnProtectedUntil.remove(targetId);
				damagePlayer(room, targetId, room.playerHealth.getOrDefault(targetId, 0.0));
			}
			return result;
		}
	}

	private Vec3 lastKnownPosition(RoomState room, String playerId) {
		JsonNode player = room.players.get(playerId);
		return player == null ? null : vec3(player.get("position"));
	}

	private boolean spawnEnemy(RoomState room, Vec3 reference, EnemyBalance tuning, int level) {
		ThreadLocalRandom random = ThreadLocalRandom.current();
		for (int attempt = 0; attempt < ENEMY_SPAWN_MAX_ATTEMPTS; attempt++) {
			Vec3 candidate = randomSpawnPosition(reference, random, tuning.spawnMinRadius(), tuning.spawnMaxRadius());
			if (!isClearOfEnemies(room, candidate) || !isAboveWater(candidate)) continue;

			boolean isElite = random.nextDouble() < tuning.eliteChance().at(level);
			EnemyType type = tuning.pickType(level, random);
			candidate = groundPosition(candidate, isElite);
			if (CombatRocks.ember().contains(candidate, isElite)) continue;
			boolean ranged = type == EnemyType.RANGED;
			double maxHp = ENEMY_BASE_HP * (ranged ? tuning.ranged().hpMultiplier() : 1)
					* (isElite ? ENEMY_ELITE_HP_MULTIPLIER : 1) * tuning.hpMultiplier().at(level);
			double moveSpeed = (ranged ? tuning.ranged().moveSpeed() : ENEMY_BASE_MOVE_SPEED)
					* (isElite ? ENEMY_ELITE_MOVE_SPEED / ENEMY_BASE_MOVE_SPEED : 1) * tuning.moveSpeedMultiplier().at(level);
			String id = "enemy-server-" + room.nextEnemyId.getAndIncrement();
			EnemySnapshot snapshot = new EnemySnapshot(id, candidate.toPosition(), uprightRotation(candidate),
					maxHp, maxHp, isElite, moveSpeed, type);
			room.enemies.put(id, new AtomicReference<>(snapshot));
			// The first shot waits a full interval, so a ranged enemy never fires on the frame it appears.
			if (ranged) room.nextEnemyFireAt.put(id, clock.getAsLong() + (long) tuning.ranged().fireIntervalMs());
			return true;
		}
		return false;
	}

	private boolean isAboveWater(Vec3 position) {
		Vec3 radial = position.normalizeOrDefault(new Vec3(0, 1, 0));
		var hit = terrain().trace(radial.scale(PLANET_RADIUS + 150), radial.scale(PLANET_RADIUS - 150));
		return hit == null || Math.sqrt(hit.position().lengthSq()) >= PLANET_RADIUS + ENEMY_SPAWN_MIN_ELEVATION;
	}

	private static Rotation uprightRotation(Vec3 position) {
        Vec3 up = position.normalizeOrDefault(new Vec3(0, 1, 0));
        Vec3 right = up.cross(Math.abs(up.y()) < 0.9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0)).normalizeOrDefault(new Vec3(1, 0, 0));
        return quaternionFromBasis(right, up, right.cross(up));
    }

    private static Vec3 randomSpawnPosition(Vec3 reference, ThreadLocalRandom random, double minRadius, double maxRadius) {
		Vec3 up = reference.normalizeOrDefault(new Vec3(0, 1, 0));
		double distance = minRadius + random.nextDouble() * (maxRadius - minRadius);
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
			Map<String, Long> spawnProtection = spawnProtectionRemaining(room, room.pendingSpawnProtection);
			room.pendingSpawnProtection.clear();
			if (players.isEmpty() && snowballs.isEmpty() && spawnProtection.isEmpty() && !room.playerKillsDirty) return null;
            Map<String, Object> state = new HashMap<>();
            state.put("transforms", players); state.put("snowballs", snowballs); state.put("spawnProtection", spawnProtection);
            if (room.playerKillsDirty) {
                state.put("playerKills", Map.copyOf(room.playerKills));
                room.playerKillsDirty = false;
            }
            return state;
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
            if (room.playerKills.remove(playerId) != null) room.playerKillsDirty = true;
			room.spawnProtectedUntil.remove(playerId); room.pendingSpawnProtection.remove(playerId);
			room.awaitingRespawnTransform.remove(playerId);
			room.nextEnemySpawnAt.remove(playerId); room.nextHealthPackAt.remove(playerId);
			room.nextGrenadePackAt.remove(playerId); room.liveGrenades.remove(playerId);
			if (playerId.equals(room.bossTargetId)) room.bossTargetId = null;
			room.bleeds.keySet().removeIf(key -> key.endsWith(":player:" + playerId));
			room.enemyTargets.values().removeIf(playerId::equals);
			room.enemyThreat.values().forEach(threats -> threats.remove(playerId));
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
			room.snowballCrackHits.remove(playerId);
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
			room.playerHealth.clear(); room.playerDeathAt.clear(); room.playerKills.clear();
			room.spawnProtectedUntil.clear(); room.pendingSpawnProtection.clear(); room.awaitingRespawnTransform.clear();
            room.progression.clear(); room.pendingSkills.clear();
            room.healthRevisions.clear();
			room.knockbacks.clear(); room.staggerUntil.clear();
			room.stunnedUntil.clear(); room.slows.clear(); room.launches.clear();
			room.enemies.clear(); room.nextEnemySpawnAt.clear(); room.enemyStrandedSince.clear();
			room.enemyTargets.clear(); room.enemyThreat.clear(); room.nextEnemyFireAt.clear();
			room.projectiles.clear(); room.projectileImpacts.clear(); room.items.clear(); room.itemCreatedAt.clear();
			room.pendingHits.clear(); room.pendingDeaths.clear(); room.pendingContactDamage.clear(); room.contactCooldowns.clear();
			room.snowballs.clear(); room.snowballInvulnerableUntil.clear(); room.snowballInvulnerabilityExpired.clear();
			room.snowballAttackerCooldownUntil.clear(); room.lastSnowballHit.clear(); room.snowballCrackHits.clear();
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
