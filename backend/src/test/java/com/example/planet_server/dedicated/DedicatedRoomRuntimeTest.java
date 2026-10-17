package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.ContactDamageEvent;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.EnemyDeathEvent;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.EnemySnapshot;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.ItemPickupResult;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.ItemSnapshot;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Position;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Rotation;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class DedicatedRoomRuntimeTest {
	private static final ObjectMapper mapper = new ObjectMapper();
    private static final java.util.concurrent.atomic.AtomicLong shotSequence = new java.util.concurrent.atomic.AtomicLong();

	@Test
	void largeSnowballTrailUsesSyncedSnowballPosition() {
		AtomicLong now = new AtomicLong(10_000);
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
		String room = "large-snowball-trail";
		runtime.createRoom(room);
		ObjectNode transform = mapper.createObjectNode().put("scene", "PLANET");
		transform.putObject("position").put("x", 0).put("y", 501.5).put("z", 0);
		transform.putObject("rotation").put("x", 0).put("y", 0).put("z", 0).put("w", 1);
		runtime.apply(room, "player", new DedicatedNetworkMessage("transform", transform, "player"));
		ObjectNode snowball = mapper.createObjectNode().put("radius", 24);
		snowball.putObject("position").put("x", 25.6).put("y", 524).put("z", 0);
		runtime.apply(room, "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
		ObjectNode trail = mapper.createObjectNode().put("id", "large").put("radius", 24);
		trail.putObject("from").put("x", 25.6).put("y", 524).put("z", 0);
		trail.putObject("to").put("x", 25.6).put("y", 524).put("z", 0);

		assertThat(runtime.applySnowTrail(room, "player", trail).revisions()).isNotEmpty();
		assertThat(runtime.applySnowTrail(room, "player", trail).duplicate()).isTrue();
		for (int index = 0; index < 3; index++) {
			trail.put("id", "burst-" + index);
			assertThat(runtime.applySnowTrail(room, "player", trail)).isNotNull();
		}
		trail.put("id", "burst-overflow");
		assertThat(runtime.applySnowTrailOutcome(room, "player", trail).rejectionReason()).isEqualTo("rate_limit");

		now.addAndGet(100);
		trail.put("id", "distant");
		trail.withObject("/from").put("x", 110).put("y", 510);
		trail.withObject("/to").put("x", 110).put("y", 510);
		assertThat(runtime.applySnowTrailOutcome(room, "player", trail).rejectionReason())
				.isEqualTo("snowball_position");

		snowball.withObject("/position").put("x", 200);
		runtime.apply(room, "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
		trail.put("id", "teleported");
		trail.withObject("/from").put("x", 200).put("y", 524);
		trail.withObject("/to").put("x", 200).put("y", 524);
		assertThat(runtime.applySnowTrailOutcome(room, "player", trail).rejectionReason())
				.isEqualTo("player_snowball_distance");
	}

	@Test
	void hitscanRifleAndPistolDealConfiguredDamageAndIgnoreUnsupportedWeapons() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-hitscan-damage";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);
		double startingHp = enemyHp(runtime, sessionId, enemyId);

		hitscan(runtime, sessionId, enemyId, "RIFLE");
		assertThat(enemyHp(runtime, sessionId, enemyId)).isEqualTo(startingHp - 25);

		hitscan(runtime, sessionId, enemyId, "PISTOL");
		assertThat(enemyHp(runtime, sessionId, enemyId)).isEqualTo(startingHp - 25 - 45);

		// Unsupported/unknown weapon ids (e.g. GRENADE, which explodes via a separate channel)
		// must not be treated as hitscan damage, and must not even mark enemy state dirty.
		double hpBeforeUnsupported = enemyHp(runtime, sessionId, enemyId);
		runtime.drainEnemyState(sessionId);
		hitscan(runtime, sessionId, enemyId, "GRENADE");
		hitscan(runtime, sessionId, enemyId, "NOT_A_WEAPON");
		assertThat(runtime.drainEnemyState(sessionId)).isNull();
		assertThat(enemyHp(runtime, sessionId, enemyId)).isEqualTo(hpBeforeUnsupported);
	}

	@Test
	void hitscanRejectsInvalidAimAndOutOfRangeTargets() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-hitscan-validation";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);
		Position enemyPosition = enemyPosition(runtime, sessionId, enemyId);
		double startingHp = enemyHp(runtime, sessionId, enemyId);

		setPlayerPosition(runtime, sessionId, "shooter", enemyPosition.x(), enemyPosition.y() - 10, enemyPosition.z());
		ObjectNode wrongDirection = hitscanData(enemyId, "RIFLE");
		ObjectNode wrongDirectionVector = wrongDirection.putObject("hitDirection");
		wrongDirectionVector.put("x", 1);
		wrongDirectionVector.put("y", 0);
		wrongDirectionVector.put("z", 0);
		runtime.applyWeaponFire(sessionId, "shooter", wrongDirection);
        runtime.applyHitscanCandidate(sessionId, "shooter", wrongDirection);
		assertThat(enemyHp(runtime, sessionId, enemyId)).isEqualTo(startingHp);

		setPlayerPosition(runtime, sessionId, "shooter", enemyPosition.x(), enemyPosition.y() - 901, enemyPosition.z());
		ObjectNode outOfRange = hitscanData(enemyId, "RIFLE");
		ObjectNode towardEnemy = outOfRange.putObject("hitDirection");
		towardEnemy.put("x", 0);
		towardEnemy.put("y", 1);
		towardEnemy.put("z", 0);
		runtime.applyWeaponFire(sessionId, "shooter", outOfRange);
        runtime.applyHitscanCandidate(sessionId, "shooter", outOfRange);
		assertThat(enemyHp(runtime, sessionId, enemyId)).isEqualTo(startingHp);
	}

	@Test
	void nonLethalHitscanReducesHpWithoutKillingOrDropping() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-non-lethal";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);

		hitscan(runtime, sessionId, enemyId, "RIFLE");

		assertThat(runtime.drainEnemyDeaths(sessionId)).isEmpty();
		assertThat(runtime.drainItemState(sessionId)).isNull();
		assertThat(enemyIds(runtime, sessionId)).contains(enemyId);
	}

	@Test
	void lethalHitscanKillsEnemyExactlyOnceAndDropsAnItem() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-lethal";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);
		double maxHp = enemyHp(runtime, sessionId, enemyId);
		int hitsToKill = (int) Math.ceil(maxHp / 25.0);

		for (int i = 0; i < hitsToKill; i++) hitscan(runtime, sessionId, enemyId, "RIFLE");

		List<EnemyDeathEvent> deaths = runtime.drainEnemyDeaths(sessionId);
		assertThat(deaths).hasSize(1);
		assertThat(deaths.get(0).id()).isEqualTo(enemyId);
		assertThat(enemyIds(runtime, sessionId)).doesNotContain(enemyId);

		List<ItemSnapshot> items = runtime.drainItemState(sessionId);
		assertThat(items).hasSize(1);
		assertThat(items.get(0).active()).isTrue();
		String expectedItemType = deaths.get(0).isElite() ? "DUMMY_DROP_ELITE" : "DUMMY_DROP";
		assertThat(items.get(0).itemType()).isEqualTo(expectedItemType);

		// Extra hits on an already-dead enemy id must be silently ignored, not double-counted.
		runtime.apply(sessionId, "shooter", new DedicatedNetworkMessage(
				"weaponHitscanCandidate", hitscanData(enemyId, "RIFLE"), "shooter"));
		assertThat(runtime.drainEnemyDeaths(sessionId)).isEmpty();
	}

	@Test
	void concurrentLethalHitscanProducesExactlyOneDeath() throws InterruptedException {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-concurrent-lethal";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);

		int threadCount = 8;
		ExecutorService pool = Executors.newFixedThreadPool(threadCount);
		CountDownLatch ready = new CountDownLatch(threadCount);
		CountDownLatch go = new CountDownLatch(1);
		try {
			for (int i = 0; i < threadCount; i++) {
				pool.submit(() -> {
					ready.countDown();
					await(go);
					// Each hit alone is lethal (RIFLE=25 > ENEMY_BASE_HP for a non-elite enemy is not
					// guaranteed, so PISTOL=45 combined with RIFLE spam below drives hp well past zero).
					hitscan(runtime, sessionId, enemyId, "PISTOL");
					hitscan(runtime, sessionId, enemyId, "PISTOL");
					hitscan(runtime, sessionId, enemyId, "PISTOL");
				});
			}
			ready.await(5, TimeUnit.SECONDS);
			go.countDown();
		} finally {
			pool.shutdown();
			pool.awaitTermination(5, TimeUnit.SECONDS);
		}

		assertThat(runtime.drainEnemyDeaths(sessionId)).hasSize(1);
		assertThat(enemyIds(runtime, sessionId)).doesNotContain(enemyId);
		assertThat(runtime.drainItemState(sessionId)).hasSize(1);
	}

	@Test
	void enemySnapshotSerializesIsEliteFieldNotElite() throws Exception {
		EnemySnapshot snapshot = new EnemySnapshot("enemy-1", new Position(1, 2, 3), Rotation.IDENTITY,
				100, 100, true, 3.2);

		JsonNode json = mapper.valueToTree(snapshot);

		assertThat(json.has("isElite")).isTrue();
		assertThat(json.get("isElite").asBoolean()).isTrue();
		assertThat(json.has("elite")).isFalse();
	}

	@Test
	void itemPickupSucceedsWithinRadiusAndRejectsOutsideRadius() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-pickup-radius";
		String itemId = spawnDroppedItem(runtime, sessionId, 0, 500, 0);

		setPlayerPosition(runtime, sessionId, "far-player", 0, 600, 0);
		Optional<ItemPickupResult> farResult = runtime.applyItemPickupRequest(sessionId, "far-player", pickupData(itemId));
		assertThat(farResult).isEmpty();

		setPlayerPosition(runtime, sessionId, "near-player", 0, 501, 0);
		Optional<ItemPickupResult> nearResult = runtime.applyItemPickupRequest(sessionId, "near-player", pickupData(itemId));
		assertThat(nearResult).isPresent();
		assertThat(nearResult.get().itemId()).isEqualTo(itemId);
	}

	@Test
	void concurrentItemPickupRequestsOnlyOneSucceeds() throws InterruptedException {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		String sessionId = "session-pickup-race";
		String itemId = spawnDroppedItem(runtime, sessionId, 0, 500, 0);

		int playerCount = 6;
		for (int i = 0; i < playerCount; i++) {
			setPlayerPosition(runtime, sessionId, "player-" + i, 0, 501, 0);
		}

		ExecutorService pool = Executors.newFixedThreadPool(playerCount);
		CountDownLatch ready = new CountDownLatch(playerCount);
		CountDownLatch go = new CountDownLatch(1);
		ConcurrentLinkedQueue<Optional<ItemPickupResult>> results = new ConcurrentLinkedQueue<>();
		try {
			for (int i = 0; i < playerCount; i++) {
				String playerId = "player-" + i;
				pool.submit(() -> {
					ready.countDown();
					await(go);
					results.add(runtime.applyItemPickupRequest(sessionId, playerId, pickupData(itemId)));
				});
			}
			ready.await(5, TimeUnit.SECONDS);
			go.countDown();
		} finally {
			pool.shutdown();
			pool.awaitTermination(5, TimeUnit.SECONDS);
		}

		long successCount = results.stream().filter(Optional::isPresent).count();
		assertThat(successCount).isEqualTo(1);
	}

	@Test
	void contactDamageAppliesIndependentlyToEachPlayerWithCooldown() throws Exception {
		AtomicLong now = new AtomicLong(10_000);
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
		String sessionId = "session-contact-damage";
		runtime.createRoom(sessionId);
		setPlayerPosition(runtime, sessionId, "spawn-anchor", 0, 500, 0);
		runtime.tickEnemies(sessionId);
		runtime.removePlayer(sessionId, "spawn-anchor");
		String enemyId = firstEnemyId(runtime, sessionId);

		// Pin the enemy at a known point so both players can be placed within contact radius
		// deterministically, instead of depending on the random spawn position.
		setEnemyPosition(runtime, sessionId, enemyId, 0, 500, 0);
		setPlayerPosition(runtime, sessionId, "player-a", 0.5, 500, 0);
		setPlayerPosition(runtime, sessionId, "player-b", -0.5, 500, 0);
		// Fresh Ember spawns are protected; contact damage starts once that window has passed.
		now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
		setPlayerPosition(runtime, sessionId, "player-a", 0.5, 500, 0);
		setPlayerPosition(runtime, sessionId, "player-b", -0.5, 500, 0);

		runtime.tickEnemyMovement(sessionId);
		List<ContactDamageEvent> firstTick = runtime.drainContactDamage(sessionId);
		assertThat(firstTick).extracting(ContactDamageEvent::playerId)
				.containsExactlyInAnyOrder("player-a", "player-b");

		// Immediately re-ticking is still within the cooldown window, so no further damage yet.
		runtime.tickEnemyMovement(sessionId);
		assertThat(runtime.drainContactDamage(sessionId)).isEmpty();
	}

	@Test
	void surroundingCrowdsReachContactRangeAndDealDamage() {
		for (int count : new int[] {1, 2, 5, 12, 30}) {
			var now = new java.util.concurrent.atomic.AtomicLong(10000);
			DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
			runtime.setTerrain(new CombatCollisionWorld(List.of()));
			String sessionId = "crowd-" + count;
			runtime.createRoom(sessionId);
			setPlayerPosition(runtime, sessionId, "player", 0, 501.02, 0);
			var enemies = RoomStateHandle.of(runtime, sessionId).enemies();
			for (int i = 0; i < count; i++) {
				double angle = 2 * Math.PI * i / count;
				String id = "enemy-" + i;
				var position = runtime.groundPosition(new DedicatedRoomRuntime.Vec3(
						3 * Math.cos(angle), 501.02, 3 * Math.sin(angle)), false).toPosition();
				enemies.put(id, new AtomicReference<>(new EnemySnapshot(
						id, position, Rotation.IDENTITY, 100, 100, false, 3.2)));
			}
			runtime.tickEnemyMovement(sessionId);
			assertThat(runtime.drainContactDamage(sessionId)).isEmpty();
			List<ContactDamageEvent> damage = List.of();
			for (int tick = 0; tick < 80 && damage.isEmpty(); tick++) {
				now.addAndGet(50);
				runtime.tickEnemyMovement(sessionId);
				damage = runtime.drainContactDamage(sessionId);
			}
			assertThat(damage).as("contact damage from a crowd of %s", count).isNotEmpty();
			assertThat(damage).extracting(ContactDamageEvent::playerId).containsOnly("player");
		}
	}

	private static void hitscan(DedicatedRoomRuntime runtime, String sessionId, String targetId, String weaponId) {
		Position enemyPosition = currentEnemies(runtime, sessionId).stream().filter(enemy -> enemy.id().equals(targetId))
                .map(EnemySnapshot::position).findFirst().orElse(new Position(0, 500, 0));
        String shooter = "shooter-" + java.util.UUID.randomUUID();
		setPlayerPosition(runtime, sessionId, shooter, enemyPosition.x(), enemyPosition.y() - 10, enemyPosition.z());
		ObjectNode data = hitscanData(targetId, weaponId);
        // The recorded ray must start at the test shooter, including randomly spawned x/z.
        data.putObject("origin").put("x", enemyPosition.x()).put("y", enemyPosition.y() - 10).put("z", enemyPosition.z());
		ObjectNode direction = data.putObject("hitDirection");
		direction.put("x", 0);
		direction.put("y", 1);
		direction.put("z", 0);
		runtime.applyWeaponFire(sessionId, shooter, data);
        runtime.applyHitscanCandidate(sessionId, shooter, data);
	}

	private static ObjectNode hitscanData(String targetId, String weaponId) {
		ObjectNode data = mapper.createObjectNode();
		data.put("shotId", Long.toString(shotSequence.incrementAndGet()));
        data.put("targetKind", "enemy");
		data.put("targetId", targetId);
		data.put("weaponId", weaponId);
		data.putObject("origin").put("x", 0).put("y", 500).put("z", 0);
		data.putObject("direction").put("x", 0).put("y", 1).put("z", 0);
		return data;
	}

	private static ObjectNode pickupData(String itemId) {
		ObjectNode data = mapper.createObjectNode();
		data.put("itemId", itemId);
		data.put("requestedAt", System.currentTimeMillis());
		return data;
	}

	private static void setPlayerPosition(DedicatedRoomRuntime runtime, String sessionId, String playerId,
			double x, double y, double z) {
		ObjectNode data = mapper.createObjectNode().put("scene", "EMBER_PLANET");
		ObjectNode position = data.putObject("position");
		position.put("x", x); position.put("y", y); position.put("z", z);
		ObjectNode rotation = data.putObject("rotation");
		rotation.put("x", 0); rotation.put("y", 0); rotation.put("z", 0); rotation.put("w", 1);
		runtime.apply(sessionId, playerId, new DedicatedNetworkMessage("transform", data, playerId));
	}

	private static String firstEnemyId(DedicatedRoomRuntime runtime, String sessionId) {
		List<EnemySnapshot> enemies = runtime.drainEnemyState(sessionId);
		assertThat(enemies).isNotEmpty();
		return enemies.get(0).id();
	}

	@SuppressWarnings("unchecked")
	private static List<EnemySnapshot> currentEnemies(DedicatedRoomRuntime runtime, String sessionId) {
		return (List<EnemySnapshot>) runtime.initialSync(sessionId).get("enemies");
	}

	private static List<String> enemyIds(DedicatedRoomRuntime runtime, String sessionId) {
		return currentEnemies(runtime, sessionId).stream().map(EnemySnapshot::id).toList();
	}

	private static double enemyHp(DedicatedRoomRuntime runtime, String sessionId, String enemyId) {
		return currentEnemies(runtime, sessionId).stream()
				.filter(enemy -> enemy.id().equals(enemyId))
				.findFirst()
				.orElseThrow()
				.hp();
	}

	private static Position enemyPosition(DedicatedRoomRuntime runtime, String sessionId, String enemyId) {
		return currentEnemies(runtime, sessionId).stream()
				.filter(enemy -> enemy.id().equals(enemyId))
				.findFirst()
				.orElseThrow()
				.position();
	}

	private static String spawnDroppedItem(DedicatedRoomRuntime runtime, String sessionId, double x, double y, double z) {
		RoomStateHandle room = RoomStateHandle.of(runtime, sessionId);
		String itemId = "item-test-1";
		Position position = new Position(x, y, z);
		room.items().put(itemId, new AtomicReference<>(new ItemSnapshot(itemId, "DUMMY_DROP", position, position, true)));
		return itemId;
	}

	private static void setEnemyPosition(DedicatedRoomRuntime runtime, String sessionId, String enemyId,
			double x, double y, double z) {
		RoomStateHandle room = RoomStateHandle.of(runtime, sessionId);
		AtomicReference<EnemySnapshot> ref = room.enemies().get(enemyId);
		EnemySnapshot current = ref.get();
		ref.set(new EnemySnapshot(current.id(), new Position(x, y, z), current.rotation(),
				current.hp(), current.maxHp(), current.isElite(), current.moveSpeed()));
	}

	private static void await(CountDownLatch latch) {
		try {
			latch.await(5, TimeUnit.SECONDS);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	// Reflection bridge into the package-private RoomState held by DedicatedRoomRuntime, used only
	// to set up deterministic fixtures (fixed positions) that the public API has no way to inject.
	@SuppressWarnings("unchecked")
	private record RoomStateHandle(Object room) {
		static RoomStateHandle of(DedicatedRoomRuntime runtime, String sessionId) {
			try {
				Field roomsField = DedicatedRoomRuntime.class.getDeclaredField("rooms");
				roomsField.setAccessible(true);
				Map<String, Object> rooms = (Map<String, Object>) roomsField.get(runtime);
				Object room = rooms.computeIfAbsent(sessionId, ignored -> newRoomState());
				return new RoomStateHandle(room);
			} catch (ReflectiveOperationException e) {
				throw new RuntimeException(e);
			}
		}

		private static Object newRoomState() {
			try {
				for (Class<?> nested : DedicatedRoomRuntime.class.getDeclaredClasses()) {
					if (nested.getSimpleName().equals("RoomState")) {
						var constructor = nested.getDeclaredConstructor();
						constructor.setAccessible(true);
						return constructor.newInstance();
					}
				}
				throw new IllegalStateException("RoomState class not found");
			} catch (ReflectiveOperationException e) {
				throw new RuntimeException(e);
			}
		}

		Map<String, AtomicReference<EnemySnapshot>> enemies() {
			return field("enemies");
		}

		Map<String, AtomicReference<ItemSnapshot>> items() {
			return field("items");
		}

		private <T> T field(String name) {
			try {
				Field field = room.getClass().getDeclaredField(name);
				field.setAccessible(true);
				return (T) field.get(room);
			} catch (ReflectiveOperationException e) {
				throw new RuntimeException(e);
			}
		}
	}
}
