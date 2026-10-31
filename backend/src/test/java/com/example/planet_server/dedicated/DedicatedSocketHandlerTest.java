package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;

import java.lang.reflect.Method;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;

import com.corundumstudio.socketio.SocketIOClient;
import com.corundumstudio.socketio.SocketIOServer;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class DedicatedSocketHandlerTest {
    @Test void crossPlanetTransformCannotEnterOrBroadcastInRoom() throws Exception {
        var fixture = new ActivityFixture();
        try {
            var lease = fixture.leases.issue(fixture.client.getSessionId());
            fixture.send("transform", CombatAuthorityTest.transform(0, 500, 0).put("scene", "PLANET"), lease);
            assertThat((Map<?, ?>) fixture.runtime.initialSync("room").get("players")).isEmpty();
            verify(fixture.server, never()).getRoomOperations(any());
        } finally { fixture.handler.shutdown(); }
    }

	private static final ObjectMapper mapper = new ObjectMapper();

    @Test void slowInitialSyncOnlyBlocksItsOwnRoom() throws Exception {
        var fixture = new ActivityFixture();
        var entered = new java.util.concurrent.CountDownLatch(1);
        var release = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(3);
        SocketIOClient other = mock(SocketIOClient.class);
        when(other.getSessionId()).thenReturn(UUID.randomUUID());
        fixture.runtime.createRoom("other-room");
        fixture.clients.authenticate(other, "other-player"); fixture.clients.join(other, "other-room");
        org.mockito.Mockito.doAnswer(invocation -> {
            entered.countDown();
            if (!release.await(5, java.util.concurrent.TimeUnit.SECONDS)) throw new IllegalStateException("send timed out");
            return null;
        }).when(fixture.client).sendEvent(eq(DedicatedSocketEvents.SYNC_INITIAL), any(Object.class));
        Method initial = DedicatedSocketHandler.class.getDeclaredMethod("sendInitialSync", SocketIOClient.class);
        initial.setAccessible(true);
        Method message = DedicatedSocketHandler.class.getDeclaredMethod("message", SocketIOClient.class, DedicatedNetworkMessage.class);
        message.setAccessible(true);
        try {
            var slow = pool.submit(() -> { initial.invoke(fixture.handler, fixture.client); return null; });
            assertThat(entered.await(2, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            var otherMessage = new DedicatedNetworkMessage("chat", mapper.createObjectNode().put("text", "hello"), "other-player",
                    fixture.runtime.generation("other-room"), null);
            var fast = pool.submit(() -> { message.invoke(fixture.handler, other, otherMessage); return null; });
            fast.get(2, java.util.concurrent.TimeUnit.SECONDS);
            var sameRoom = pool.submit(() -> { initial.invoke(fixture.handler, fixture.client); return null; });
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> sameRoom.get(100, java.util.concurrent.TimeUnit.MILLISECONDS))
                    .isInstanceOf(java.util.concurrent.TimeoutException.class);
            release.countDown(); slow.get(2, java.util.concurrent.TimeUnit.SECONDS); sameRoom.get(2, java.util.concurrent.TimeUnit.SECONDS);
        } finally { release.countDown(); pool.shutdownNow(); fixture.handler.shutdown(); }
    }

	@Test void mapEnvelopeSkipsIntermediateConversionAndPreservesWireJson() throws Exception {
		var fixture = new ActivityFixture();
		try {
			var nested = Map.of("enemies", java.util.List.of(new DedicatedRoomRuntime.Position(1.234567, 2.5, 3.75)),
					"revisions", Map.of(4, 7L));
			Method method = DedicatedSocketHandler.class.getDeclaredMethod("wireSnapshot", String.class, Map.class);
			method.setAccessible(true);
			Object wire = method.invoke(fixture.handler, "room", nested);
			assertThat(wire).isInstanceOf(Map.class);
			Map<?, ?> envelope = (Map<?, ?>) wire;
			assertThat(envelope.get("enemies")).isSameAs(nested.get("enemies"));
			var json = mapper.valueToTree(wire);
			var previous = mapper.valueToTree(mapper.convertValue(nested, new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {}));
			assertThat(json.get("enemies")).isEqualTo(previous.get("enemies"));
			assertThat(json.get("revisions")).isEqualTo(previous.get("revisions"));
			assertThat(json.path("enemies").get(0).path("x").asDouble()).isEqualTo(1.2346);
			assertThat(json.path("sessionId").asText()).isEqualTo("room");
			assertThat(json.path("sequence").asLong()).isPositive();
		} finally { fixture.handler.shutdown(); }
	}

	@Test void acceptedSnowballHitBroadcastsServerPosition() throws Exception {
		var fixture = new ActivityFixture();
		try {
			fixture.runtime.apply("room", "player", new DedicatedNetworkMessage("transform",
					CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "player"));
			fixture.runtime.apply("room", "target", new DedicatedNetworkMessage("transform",
					CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW"), "target"));
			fixture.runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync",
					mapper.createObjectNode().put("isDashing", true), "player"));
			var impact = mapper.createObjectNode().put("id", "hit-1").put("targetPeerId", "target")
					.put("wasDashing", true).put("impactSpeed", 35).put("impactRadius", 1.5);
			impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
			impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
			fixture.send("snowballImpact", impact, fixture.leases.issue(fixture.client.getSessionId()));
			verify(fixture.server.getRoomOperations("room")).sendEvent(eq(DedicatedSocketEvents.NETWORK_MESSAGE),
					org.mockito.ArgumentMatchers.argThat((Object value) -> value instanceof Map<?, ?> envelope
							&& "snowballImpact".equals(envelope.get("type"))
							&& envelope.get("data") instanceof Map<?, ?> data
							&& data.get("targetPosition") instanceof Map<?, ?>));
		} finally {
			fixture.handler.shutdown();
		}
	}

	@Test void activityExpiryDoesNotRemoveOrDisconnectPlayer() throws Exception {
		var fixture = new ActivityFixture();
		try {
			String lease = fixture.leases.issue(fixture.client.getSessionId());
			fixture.send("transform", CombatAuthorityTest.transform(0, 500, 0), lease);
			fixture.now.addAndGet(5000);
			var flush = DedicatedSocketHandler.class.getDeclaredMethod("flushWorldStates");
			flush.setAccessible(true);
			flush.invoke(fixture.handler);
			verify(fixture.server.getRoomOperations("room"), never()).sendEvent(eq(DedicatedSocketEvents.PLAYER_LEFT), any(Object.class));
			verify(fixture.client, never()).disconnect();
			verify(fixture.server.getRoomOperations("room"), org.mockito.Mockito.timeout(2000)).sendEvent(eq(DedicatedSocketEvents.WORLD_STATE), any(Object.class));
		} finally {
			fixture.handler.shutdown();
		}
	}

	@Test void outageBurstCannotMoveAttackOrChangeSharedWorldEvenWithFreshClientTimestamps() throws Exception {
		var fixture = new ActivityFixture();
		String lease = fixture.leases.issue(fixture.client.getSessionId());
		fixture.send("transform", CombatAuthorityTest.transform(0, 500, 0), lease);
		fixture.now.addAndGet(5000);
		for (String type : new String[] { "transform", "snowballSync", "snowballImpact", "snowTrail", "snowImpactHill",
				"snowImpactHillCarveResult", "snowImpactHillRemove", "weaponFire", "weaponHitscanCandidate",
				"grenadeThrow", "grenadeExplode", "itemPickup", "itemPickupRequest", "itemDebugSpawn",
				"activeSkillRequest", "playerDeathRequest", "playerRespawnRequest" }) {
			ObjectNode data = CombatAuthorityTest.transform(100, 500, 0).put("firedAt", System.currentTimeMillis());
			fixture.send(type, data, lease);
		}
		var positions = CombatAuthorityTest.<Map<String, ObjectNode>>field(fixture.runtime, "room", "players");
		assertThat(positions.get("player").path("position").path("x").asDouble()).isZero();
		assertThat(CombatAuthorityTest.<Map<String, Object>>field(fixture.runtime, "room", "snowballs")).isEmpty();
		assertThat(CombatAuthorityTest.<Map<String, Object>>field(fixture.runtime, "room", "budgets")).isEmpty();
		verifyNoInteractions(fixture.server);
		verify(fixture.client, never()).sendEvent(any(), org.mockito.ArgumentMatchers.<Object[]>any());
		fixture.handler.shutdown();
	}

	@Test void freshTransformFireAndHitInTheSameTickStillApplyAndOldLeaseCannotResume() throws Exception {
		var fixture = new ActivityFixture();
		String old = fixture.leases.issue(fixture.client.getSessionId());
		fixture.now.addAndGet(ActivityLeases.LIFETIME_MS);
		String fresh = fixture.leases.issue(fixture.client.getSessionId());
		fixture.send("transform", CombatAuthorityTest.transform(99, 500, 0), old);
		assertThat(CombatAuthorityTest.<Map<String, Object>>field(fixture.runtime, "room", "players")).isEmpty();
		fixture.send("transform", CombatAuthorityTest.transform(0, 500, 0), fresh);
		Map<String, AtomicReference<DedicatedRoomRuntime.EnemySnapshot>> enemies = CombatAuthorityTest.field(fixture.runtime, "room", "enemies");
		enemies.put("enemy", new AtomicReference<>(new DedicatedRoomRuntime.EnemySnapshot("enemy",
				new DedicatedRoomRuntime.Position(0, 510, 0), DedicatedRoomRuntime.Rotation.IDENTITY, 100, 100, false, 3.2)));
		ObjectNode shot = CombatAuthorityTest.shot(1, "enemy", "RIFLE");
		fixture.send("weaponFire", shot, fresh);
		fixture.send("weaponHitscanCandidate", shot, fresh);
		assertThat(enemies.get("enemy").get().hp()).isEqualTo(75);
		fixture.leases.clear(fixture.client.getSessionId());
		fixture.send("transform", CombatAuthorityTest.transform(100, 500, 0), fresh);
		assertThat(CombatAuthorityTest.<Map<String, ObjectNode>>field(fixture.runtime, "room", "players")
				.get("player").path("position").path("x").asDouble()).isZero();
		fixture.handler.shutdown();
	}

	private static final class ActivityFixture {
		final AtomicLong now = new AtomicLong(10000);
		final ActivityLeases leases = new ActivityLeases(now::get);
		final SocketIOServer server = mock(SocketIOServer.class, RETURNS_DEEP_STUBS);
		final DedicatedClientRegistry clients = new DedicatedClientRegistry();
		final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
		final SocketIOClient client = mock(SocketIOClient.class);
		final DedicatedSessionRegistry sessions = mock(DedicatedSessionRegistry.class);
        final DedicatedSocketHandler handler = new DedicatedSocketHandler(server, null, clients, sessions, runtime, leases);
		ActivityFixture() {
            when(sessions.planetOf("room")).thenReturn("EMBER_PLANET");
			runtime.createRoom("room");
			when(client.getSessionId()).thenReturn(UUID.randomUUID());
			clients.authenticate(client, "player"); clients.join(client, "room");
		}
		void send(String type, ObjectNode data, String lease) throws Exception {
			var method = DedicatedSocketHandler.class.getDeclaredMethod("message", SocketIOClient.class, DedicatedNetworkMessage.class);
			method.setAccessible(true);
			method.invoke(handler, client, new DedicatedNetworkMessage(type, data, "player", runtime.generation("room"), lease));
		}
	}

    @Test void debugGrantPermissionFailureRepliesInsteadOfSilentlyDroppingTheRequest() throws Exception {
        var fixture = new ActivityFixture();
        try {
            fixture.runtime.apply("room", "player", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "player"));
            var admins = mock(com.example.planet_server.auth.AdminAccounts.class);
            when(admins.useAdmin()).thenReturn(true);
            when(admins.roleFor("player")).thenReturn("player");
            fixture.handler.useBalanceEditing(null, admins);
            fixture.send("progressionDebugGrant", mapper.createObjectNode().put("invulnerable", true), null);
            verify(fixture.client).sendEvent(eq("progression:state"), org.mockito.ArgumentMatchers.<Object>argThat(value ->
                    value instanceof Map<?, ?> map && "FORBIDDEN".equals(map.get("result"))));
            assertThat(fixture.runtime.progressionState("room", "player").orElseThrow().state().debug().invulnerable()).isFalse();
        } finally { fixture.handler.shutdown(); }
    }

    @Test void debugGrantSocketPathAppliesLevelsAndAcknowledgesAuthoritativeSettings() throws Exception {
        var fixture = new ActivityFixture();
        try {
            fixture.runtime.apply("room", "player", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "player"));
            fixture.send("progressionDebugGrant", mapper.createObjectNode().put("levels", 1).put("invulnerable", true).put("moveSpeedMultiplier", 3), null);
            verify(fixture.client).sendEvent(eq("progression:state"), org.mockito.ArgumentMatchers.<Object>argThat(value ->
                    value instanceof Map<?, ?> map && "OK".equals(map.get("result"))
                    && map.get("state") instanceof Map<?, ?> state && Integer.valueOf(2).equals(state.get("level"))
                    && state.get("debug") instanceof Map<?, ?> debug && Boolean.TRUE.equals(debug.get("invulnerable"))));
            assertThat(fixture.runtime.progressionState("room", "player").orElseThrow().state().stats().moveSpeedMultiplier()).isEqualTo(3);
        } finally { fixture.handler.shutdown(); }
    }

    @Test void progressionIsPrivateUsesAuthenticatedPlayerAndSurvivesInitialSync() throws Exception {
        var server = mock(SocketIOServer.class);
        var clients = new DedicatedClientRegistry();
        var runtime = new DedicatedRoomRuntime(); runtime.createRoom("room");
        var client = mock(SocketIOClient.class);
        when(client.getSessionId()).thenReturn(UUID.randomUUID());
        clients.authenticate(client, "real-player"); clients.join(client, "room");
        runtime.apply("room", "real-player", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0,500,0), "real-player"));
        Map<String, PlayerProgression> states = CombatAuthorityTest.field(runtime, "room", "progression");
        states.get("real-player").addExperience(40);
        var s = states.get("real-player").snapshot(0);
        var data = mapper.createObjectNode().put("offerId", s.offer().offerId()).put("upgradeId", s.offer().options().getFirst())
                .put("expectedRevision", s.revision()).put("playerId", "forged").put("experience", 99999);
        var handler = new DedicatedSocketHandler(server, null, clients, null, runtime);
        var method = DedicatedSocketHandler.class.getDeclaredMethod("message", SocketIOClient.class, DedicatedNetworkMessage.class);
        method.setAccessible(true);
        method.invoke(handler, client, new DedicatedNetworkMessage("progressionSelectRequest", data, "forged", runtime.generation("room")));
        verify(client).sendEvent(eq("progression:state"), org.mockito.ArgumentMatchers.<Object>argThat(value -> value instanceof Map<?, ?> map
                && "OK".equals(map.get("result")) && map.get("state") instanceof Map<?, ?> state
                && Integer.valueOf(3).equals(state.get("level")) && Integer.valueOf(1).equals(state.get("pendingChoices"))));
        assertThat(states).doesNotContainKey("forged");
        verify(server, never()).getRoomOperations(any());
        var sync = DedicatedSocketHandler.class.getDeclaredMethod("sendInitialSync", SocketIOClient.class);
        sync.setAccessible(true); sync.invoke(handler, client);
        verify(client).sendEvent(eq(DedicatedSocketEvents.SYNC_INITIAL), org.mockito.ArgumentMatchers.<Object>argThat(value -> value instanceof Map<?, ?> map
                && map.get("progression") instanceof Map<?, ?> state && Integer.valueOf(3).equals(state.get("level"))));
        handler.shutdown();
    }

	@Test
	void weaponFireIsSupportedAndSenderIdIsTrustedFromServerPlayer() throws Exception {
		DedicatedSocketHandler handler = new DedicatedSocketHandler(null, null, null, null, null);

		assertThat(invokeSupported(handler, "weaponFire")).isTrue();

		ObjectNode payload = mapper.createObjectNode();
		payload.put("shotId", "client-forged:7");
		payload.put("weaponId", "RIFLE");
		payload.put("firedAt", 1234L);
		payload.put("senderId", "client-forged");

		DedicatedNetworkMessage sanitized = invokeSanitize(
				handler,
				new DedicatedNetworkMessage("weaponFire", payload, "client-forged"),
				"server-player");

		assertThat(sanitized.type()).isEqualTo("weaponFire");
		assertThat(sanitized.senderId()).isEqualTo("server-player");
		assertThat(sanitized.data().path("senderId").asText()).isEqualTo("client-forged");
		assertThat(sanitized.data().path("shotId").asText()).isEqualTo("client-forged:7");
	}

	@Test
	void obstacleBreakEventsAreRelayed() throws Exception {
		DedicatedSocketHandler handler = new DedicatedSocketHandler(null, null, null, null, null);

		assertThat(invokeSupported(handler, "obstacleBreak")).isTrue();
	}

	@Test
	void grenadeEventsAreSupportedAndOwnerPeerIdIsTrustedFromServerPlayer() throws Exception {
		DedicatedSocketHandler handler = new DedicatedSocketHandler(null, null, null, null, null);

		assertThat(invokeSupported(handler, "grenadeThrow")).isTrue();
		assertThat(invokeSupported(handler, "grenadeExplode")).isTrue();

		ObjectNode payload = mapper.createObjectNode();
		payload.put("grenadeId", "client-forged:1");
		payload.put("ownerPeerId", "client-forged");
		payload.put("throwableId", "FRAG_GRENADE");

		DedicatedNetworkMessage sanitized = invokeSanitize(
				handler,
				new DedicatedNetworkMessage("grenadeThrow", payload, "client-forged"),
				"server-player");

		assertThat(sanitized.type()).isEqualTo("grenadeThrow");
		assertThat(sanitized.senderId()).isEqualTo("server-player");
		assertThat(sanitized.data().path("ownerPeerId").asText()).isEqualTo("server-player");
	}

	@Test
	void playerDamageIsBroadcastToItsSessionWithoutFollowingTheTargetSocket() throws Exception {
		SocketIOServer server = mock(SocketIOServer.class, org.mockito.Mockito.RETURNS_DEEP_STUBS);
		DedicatedClientRegistry clients = new DedicatedClientRegistry();
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
        runtime.createRoom("session-A");
        DedicatedSocketHandler handler = new DedicatedSocketHandler(server, null, clients, null, runtime);

		SocketIOClient client = mock(SocketIOClient.class);
		UUID socketId = UUID.randomUUID();
		when(client.getSessionId()).thenReturn(socketId);
		when(server.getClient(socketId)).thenReturn(client);

		clients.authenticate(client, "player-1");
		clients.join(client, "session-A");

		DedicatedRoomRuntime.ContactDamageEvent damage = new DedicatedRoomRuntime.ContactDamageEvent("player-1", 12);

		// The player's socket is registered under "session-A". A damage event generated for a
		// different session ("session-B") must not be delivered to it, even though the registry
		// still resolves player-1 -> this exact socket.
		invokeSendPlayerDamage(handler, "session-B", damage);
		verify(client, never()).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), any());
		verify(server.getRoomOperations("session-B")).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), any());

		invokeSendPlayerDamage(handler, "session-A", damage);
		verify(server.getRoomOperations("session-A")).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), org.mockito.ArgumentMatchers.<Object>argThat(value -> value instanceof Map<?, ?> map
                && map.get("damage").equals(12.0) && map.get("sessionId").equals("session-A")));
	}

	private static void invokeSendPlayerDamage(DedicatedSocketHandler handler, String sessionId,
			DedicatedRoomRuntime.ContactDamageEvent damage) throws Exception {
		Method method = DedicatedSocketHandler.class.getDeclaredMethod(
				"sendPlayerDamage", String.class, DedicatedRoomRuntime.ContactDamageEvent.class);
		method.setAccessible(true);
		method.invoke(handler, sessionId, damage);
	}

	private static boolean invokeSupported(DedicatedSocketHandler handler, String type) throws Exception {
		Method method = DedicatedSocketHandler.class.getDeclaredMethod("isSupportedMessage", String.class);
		method.setAccessible(true);
		return (boolean) method.invoke(handler, type);
	}

	private static DedicatedNetworkMessage invokeSanitize(
			DedicatedSocketHandler handler,
			DedicatedNetworkMessage message,
			String playerId) throws Exception {
		Method method = DedicatedSocketHandler.class.getDeclaredMethod("sanitize", DedicatedNetworkMessage.class, String.class);
		method.setAccessible(true);
		return (DedicatedNetworkMessage) method.invoke(handler, message, playerId);
	}
}
