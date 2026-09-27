package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.corundumstudio.socketio.SocketIOClient;
import com.corundumstudio.socketio.SocketIOServer;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class DedicatedSocketHandlerTest {
	private static final ObjectMapper mapper = new ObjectMapper();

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
                && Integer.valueOf(2).equals(state.get("level")) && Integer.valueOf(0).equals(state.get("pendingChoices"))));
        assertThat(states).doesNotContainKey("forged");
        verify(server, never()).getRoomOperations(any());
        var sync = DedicatedSocketHandler.class.getDeclaredMethod("sendInitialSync", SocketIOClient.class);
        sync.setAccessible(true); sync.invoke(handler, client);
        verify(client).sendEvent(eq(DedicatedSocketEvents.SYNC_INITIAL), org.mockito.ArgumentMatchers.<Object>argThat(value -> value instanceof Map<?, ?> map
                && map.get("progression") instanceof Map<?, ?> state && Integer.valueOf(2).equals(state.get("level"))));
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
