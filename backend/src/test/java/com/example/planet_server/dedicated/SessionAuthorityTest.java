package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import java.lang.reflect.Method;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import com.corundumstudio.socketio.*;
import com.example.planet_server.dedicated.dto.*;

class SessionAuthorityTest {
    @Test void failedEntryEchoesItsRequestId() throws Exception {
        var socket = socket("player", null);
        when(sessions.join("player", "missing", null, "PLANET"))
                .thenThrow(new DedicatedSessionException("SESSION_NOT_FOUND", "Missing session."));
        invoke("join", new Class<?>[] { SocketIOClient.class, DedicatedJoinSessionPayload.class }, socket,
                new DedicatedJoinSessionPayload("missing", null, "PLANET", "failed-request"));
        verify(socket).sendEvent(eq(DedicatedSocketEvents.SESSION_ERROR), org.mockito.ArgumentMatchers.<Object>argThat(value ->
                value instanceof Map<?, ?> map && "failed-request".equals(map.get("requestId"))));
        assertThat(clients.get(socket).orElseThrow().sessionId()).isNull();
    }

    @Test void autoJoinAnotherPlanetLeavesOldRoomBeforeEnteringNewRoom() throws Exception {
        var socket = socket("player", "ember");
        var snow = new DedicatedSessionView("snow", "Snow", List.of("player"), 8, true, false, 1, 1, "PLANET");
        when(sessions.autoJoin("player", "PLANET")).thenReturn(snow);
        invoke("autoJoin", new Class<?>[] { SocketIOClient.class, com.fasterxml.jackson.databind.JsonNode.class },
                socket, CombatAuthorityTest.JSON.createObjectNode().put("planet", "PLANET").put("requestId", "request-snow"));
        assertThat(clients.get(socket).orElseThrow().sessionId()).isEqualTo("snow");
        verify(socket).leaveRoom("ember");
        verify(socket).joinRoom("snow");
        verify(socket).sendEvent(eq(DedicatedSocketEvents.SESSION_JOINED), org.mockito.ArgumentMatchers.<Object>argThat(value ->
                value instanceof Map<?, ?> map && "request-snow".equals(map.get("requestId"))));
        verify(sessions).leave("player", "ember");
        assertThat(runtime.initialSync("ember")).isEmpty();
    }

    final SocketIOServer server = mock(SocketIOServer.class, RETURNS_DEEP_STUBS);
    final DedicatedClientRegistry clients = new DedicatedClientRegistry();
    final DedicatedSessionRegistry sessions = mock(DedicatedSessionRegistry.class);
    final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
    final ActivityLeases leases = new ActivityLeases();
    final DedicatedSocketHandler handler = new DedicatedSocketHandler(server, null, clients, sessions, runtime, leases);
    @org.junit.jupiter.api.AfterEach void shutdownHandler() { handler.shutdown(); }

    SocketIOClient socket(String player, String room) {
        SocketIOClient socket = mock(SocketIOClient.class);
        UUID id = UUID.randomUUID(); when(socket.getSessionId()).thenReturn(id);
        when(server.getClient(id)).thenReturn(socket);
        clients.authenticate(socket, player);
        if (room != null) { runtime.createRoom(room); clients.join(socket, room); when(sessions.planetOf(room)).thenReturn("EMBER_PLANET"); }
        return socket;
    }
    void invoke(String name, Class<?>[] types, Object... args) throws Exception {
        Method method = DedicatedSocketHandler.class.getDeclaredMethod(name, types);
        method.setAccessible(true); method.invoke(handler, args);
        if (name.equals("flushWorldStates")) {
            var field = DedicatedSocketHandler.class.getDeclaredField("roomTasks"); field.setAccessible(true);
            assertThat(((RoomTaskScheduler) field.get(handler)).awaitIdle(2000)).isTrue();
        }
    }
    void message(SocketIOClient socket, DedicatedNetworkMessage message) throws Exception {
        var liveMessage = new DedicatedNetworkMessage(message.type(), message.data(), message.senderId(),
                message.generation(), leases.issue(socket.getSessionId()));
        invoke("message", new Class<?>[] { SocketIOClient.class, DedicatedNetworkMessage.class }, socket, liveMessage);
    }

    @Test void obsoleteSocketCannotWriteOrRemoveReplacementMembership() throws Exception {
        SocketIOClient old = socket("player", "a");
        SocketIOClient replacement = socket("player", "b");
        message(old, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "player", runtime.generation("a")));
        invoke("disconnect", new Class<?>[] { SocketIOClient.class }, old);
        assertThat(clients.get(replacement).orElseThrow().sessionId()).isEqualTo("b");
        assertThat(clients.socketIdOf("player")).contains(replacement.getSessionId());
        verify(sessions, never()).leave(anyString(), anyString());
        assertThat((Map<?, ?>) runtime.initialSync("a").get("players")).isEmpty();
    }

    @Test void reconnectResumesSessionBeforeDepartureGraceExpires() throws Exception {
        SocketIOClient old = socket("player", "a");
        runtime.apply("a", "player", new DedicatedNetworkMessage(
                "transform", CombatAuthorityTest.transform(0, 500, 0), "player"));
        DedicatedSessionView current = new DedicatedSessionView(
                "a", "Room", List.of("player"), 8, false, false, 1000L, 1000L);
        when(sessions.join("player", "a", null)).thenReturn(current);

        try {
            invoke("disconnect", new Class<?>[] { SocketIOClient.class }, old);
            Method takePending = DedicatedSocketHandler.class.getDeclaredMethod("takePendingDeparture", String.class);
            takePending.setAccessible(true);
            var pending = (DedicatedClientRegistry.ClientState) takePending.invoke(handler, "player");
            SocketIOClient replacement = socket("player", null);
            invoke("restoreSession", new Class<?>[] { SocketIOClient.class, String.class, DedicatedClientRegistry.ClientState.class, boolean.class },
                    replacement, "player", pending, false);

            assertThat(clients.get(replacement).orElseThrow().sessionId()).isEqualTo("a");
            assertThat(((Map<?, ?>) runtime.initialSync("a").get("players")).containsKey("player")).isTrue();
            verify(sessions).join("player", "a", null);
            verify(sessions, never()).leave(anyString(), anyString());
        } finally {
            handler.shutdown();
        }
    }

    @Test void freshPageEntryRemovesPreviousSpawnStateBeforeMatching() throws Exception {
        SocketIOClient old = socket("player", "a");
        socket("observer", "a");
        runtime.apply("a", "player", new DedicatedNetworkMessage(
                "transform", CombatAuthorityTest.transform(0, 500, 0), "player"));
        var previous = clients.removeSocket(old.getSessionId()).orElseThrow();
        SocketIOClient replacement = socket("player", null);
        try {
            invoke("restoreSession", new Class<?>[] { SocketIOClient.class, String.class, DedicatedClientRegistry.ClientState.class, boolean.class },
                    replacement, "player", previous, true);
            assertThat(clients.get(replacement).orElseThrow().sessionId()).isNull();
            assertThat((Map<?, ?>) runtime.initialSync("a").get("players")).isEmpty();
            verify(sessions).leave("player", "a");
            verify(sessions, never()).join(anyString(), anyString(), any());
            verify(server.getRoomOperations("a")).sendEvent(eq(DedicatedSocketEvents.PLAYER_LEFT), any());
        } finally {
            handler.shutdown();
        }
    }

    @Test void failedJoinAndFailedPersistenceClearOldSocketAuthority() throws Exception {
        SocketIOClient socket = socket("player", "a");
        doThrow(new IllegalStateException("store unavailable")).when(sessions).leave("player", "a");
        invoke("join", new Class<?>[] { SocketIOClient.class, DedicatedJoinSessionPayload.class }, socket,
                new DedicatedJoinSessionPayload("b", null));
        assertThat(clients.get(socket).orElseThrow().sessionId()).isNull();
        verify(socket).leaveRoom("a");
        message(socket, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "player", runtime.generation("a")));
        assertThat(runtime.initialSync("a")).isEmpty();
    }

    @Test void repeatedAutoJoinKeepsCurrentSession() throws Exception {
        SocketIOClient socket = socket("player", "a");
        DedicatedSessionView current = new DedicatedSessionView(
                "a", "Auto", List.of("player"), 8, true, false, 1000L, 1000L);
        when(sessions.join("player", "a", null)).thenReturn(current);

        invoke("autoJoin", new Class<?>[] { SocketIOClient.class, com.fasterxml.jackson.databind.JsonNode.class }, socket, CombatAuthorityTest.JSON.createObjectNode().put("planet", "EMBER_PLANET"));

        assertThat(clients.get(socket).orElseThrow().sessionId()).isEqualTo("a");
        verify(sessions).join("player", "a", null);
        verify(sessions, never()).leave(anyString(), anyString());
        verify(sessions, never()).autoJoin(anyString());
        verify(socket, never()).leaveRoom("a");
    }

    @Test void repeatedJoinToSameSessionKeepsCurrentSession() throws Exception {
        SocketIOClient socket = socket("player", "a");
        DedicatedSessionView current = new DedicatedSessionView(
                "a", "Room", List.of("player"), 8, false, false, 1000L, 1000L);
        when(sessions.join("player", "a", null, null)).thenReturn(current);

        invoke("join", new Class<?>[] { SocketIOClient.class, DedicatedJoinSessionPayload.class }, socket,
                new DedicatedJoinSessionPayload("a", null));

        assertThat(clients.get(socket).orElseThrow().sessionId()).isEqualTo("a");
        verify(sessions).join("player", "a", null, null);
        verify(sessions, never()).leave(anyString(), anyString());
        verify(socket, never()).leaveRoom("a");
    }

    @Test void generationAndCurrentMembershipDetermineRoutingNotPayloadIdentity() throws Exception {
        SocketIOClient socket = socket("player", "a"); runtime.createRoom("b");
        var data = CombatAuthorityTest.transform(0, 500, 0).put("sessionId", "b").put("ownerPeerId", "victim");
        message(socket, new DedicatedNetworkMessage("transform", data, "victim", runtime.generation("b")));
        assertThat((Map<?, ?>) runtime.initialSync("a").get("players")).isEmpty();
        message(socket, new DedicatedNetworkMessage("transform", data, "victim", runtime.generation("a")));
        assertThat(((Map<?, ?>) runtime.initialSync("a").get("players")).keySet()).isEqualTo(Set.of("player"));
        assertThat((Map<?, ?>) runtime.initialSync("b").get("players")).isEmpty();
        message(socket, new DedicatedNetworkMessage("transform", data, "victim"));
        verify(socket, atLeastOnce()).sendEvent(eq(DedicatedSocketEvents.SESSION_ERROR), any());
    }

    @Test void failedTargetJoinDoesNotRestoreAuthorityToPreviousRoom() throws Exception {
        SocketIOClient socket = socket("player", "a");
        when(sessions.join("player", "b", null, null)).thenThrow(new IllegalStateException("join failed"));
        invoke("join", new Class<?>[] { SocketIOClient.class, DedicatedJoinSessionPayload.class }, socket,
                new DedicatedJoinSessionPayload("b", null));
        assertThat(clients.get(socket).orElseThrow().sessionId()).isNull();
        assertThat(runtime.initialSync("a")).isEmpty();
        verify(sessions).leave("player", "a");
    }

    @Test void identityFieldsAreRewrittenForEachAuthorityBoundary() throws Exception {
        Method sanitize = DedicatedSocketHandler.class.getDeclaredMethod("sanitize", DedicatedNetworkMessage.class, String.class);
        sanitize.setAccessible(true);
        for (var entry : Map.of("snowballSync", "ownerPeerId", "chat", "senderId",
                "snowImpactHillCarveResult", "awardedPeerId", "snowImpactHill", "creatorPeerId",
                "snowTrail", "sourcePeerId", "nameTagSync", "peerId").entrySet()) {
            var data = CombatAuthorityTest.JSON.createObjectNode().put(entry.getValue(), "victim");
            var trusted = (DedicatedNetworkMessage) sanitize.invoke(handler, new DedicatedNetworkMessage(entry.getKey(), data, "victim"), "actual");
            assertThat(trusted.senderId()).isEqualTo("actual");
            assertThat(trusted.data().path(entry.getValue()).asText()).isEqualTo("actual");
            assertThat(data.path(entry.getValue()).asText()).isEqualTo("victim");
        }
    }

    @Test void snowTrailsReachOnlySubscribedPlayersAndNewSubscribersReceiveSnapshots() throws Exception {
        SocketIOClient owner = socket("owner", "snow");
        SocketIOClient viewer = socket("viewer", "snow");
        SocketIOClient distant = socket("distant", "snow");
        when(server.getRoomOperations("snow").getClients()).thenReturn(Set.of(owner, viewer, distant));
        double coordinate = 288.6751345948129;
        var point = CombatAuthorityTest.JSON.createObjectNode()
                .put("x", -coordinate).put("y", coordinate).put("z", coordinate);
        var transform = CombatAuthorityTest.JSON.createObjectNode();
        transform.set("position", point);
        transform.set("rotation", CombatAuthorityTest.JSON.createObjectNode()
                .put("x", 0).put("y", 0).put("z", 0).put("w", 1));
        transform.put("scene", "PLANET");
        runtime.apply("snow", "owner", new DedicatedNetworkMessage("transform", transform, "owner"));
        invoke("subscribeSnow", new Class<?>[] { SocketIOClient.class, com.fasterxml.jackson.databind.JsonNode.class },
                viewer, CombatAuthorityTest.JSON.createObjectNode()
                        .set("chunks", CombatAuthorityTest.JSON.createArrayNode().add(0).add(1)));
        invoke("flushSnowSnapshots", new Class<?>[] {});
        verify(viewer, times(1)).sendEvent(eq(DedicatedSocketEvents.SNOW_SNAPSHOT), any());
        invoke("flushSnowSnapshots", new Class<?>[] {});
        verify(viewer, times(2)).sendEvent(eq(DedicatedSocketEvents.SNOW_SNAPSHOT), any());

        var trail = CombatAuthorityTest.JSON.createObjectNode()
                .put("id", "owner:one").put("radius", 2.0);
        trail.set("from", point);
        trail.set("to", point);
        message(owner, new DedicatedNetworkMessage("snowTrail", trail, "owner", runtime.generation("snow")));
        invoke("flushSnowDeltas", new Class<?>[] {});
        verify(owner).sendEvent(eq(DedicatedSocketEvents.NETWORK_MESSAGE), any());
        verify(viewer).sendEvent(eq(DedicatedSocketEvents.SNOW_DELTA_BATCH), any());
        verify(distant, never()).sendEvent(eq(DedicatedSocketEvents.SNOW_DELTA_BATCH), any());
    }

    @Test void initialSyncIsStampedAndOnlyContainsCurrentRoom() throws Exception {
        SocketIOClient socket = socket("p", "a"); runtime.createRoom("b");
        runtime.apply("b", "other", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "other"));
        invoke("sendInitialSync", new Class<?>[] { SocketIOClient.class }, socket);
        verify(socket).sendEvent(eq(DedicatedSocketEvents.SYNC_INITIAL), org.mockito.ArgumentMatchers.<Object>argThat(value ->
                value instanceof Map<?, ?> map && map.get("sessionId").equals("a")
                && map.get("generation").equals(runtime.generation("a")) && ((Map<?, ?>) map.get("players")).isEmpty()));
    }

    @Test void impactHillRestorationIsStoredAndSentToSubscribedPlayers() throws Exception {
        SocketIOClient owner = socket("owner", "snow-hill");
        SocketIOClient viewer = socket("viewer", "snow-hill");
        SocketIOClient distant = socket("distant", "snow-hill");
        when(server.getRoomOperations("snow-hill").getClients()).thenReturn(Set.of(owner, viewer, distant));
        double coordinate = 288.6751345948129;
        var point = CombatAuthorityTest.JSON.createObjectNode()
                .put("x", -coordinate).put("y", coordinate).put("z", coordinate);
        var transform = CombatAuthorityTest.JSON.createObjectNode();
        transform.set("position", point);
        transform.set("rotation", CombatAuthorityTest.JSON.createObjectNode()
                .put("x", 0).put("y", 0).put("z", 0).put("w", 1));
        transform.put("scene", "PLANET");
        runtime.apply("snow-hill", "owner", new DedicatedNetworkMessage("transform", transform, "owner"));
        invoke("subscribeSnow", new Class<?>[] { SocketIOClient.class, com.fasterxml.jackson.databind.JsonNode.class },
                viewer, CombatAuthorityTest.JSON.createObjectNode()
                        .set("chunks", CombatAuthorityTest.JSON.createArrayNode().add(0)));
        var trail = CombatAuthorityTest.JSON.createObjectNode().put("id", "before").put("radius", 2.0);
        trail.set("from", point); trail.set("to", point);
        message(owner, new DedicatedNetworkMessage("snowTrail", trail, "owner", runtime.generation("snow-hill")));
        invoke("flushSnowDeltas", new Class<?>[] {});
        clearInvocations(viewer, distant);

        var hill = CombatAuthorityTest.JSON.createObjectNode().put("id", "hill-one");
        hill.set("position", point);
        var areas = hill.putArray("restoreAreas");
        for (int i = 0; i < 7; i++) {
            var area = areas.addObject().put("radius", 2.0);
            area.set("center", point);
        }
        message(owner, new DedicatedNetworkMessage("snowImpactHill", hill, "owner", runtime.generation("snow-hill")));
        assertThat(runtime.snowSnapshot("snow-hill", 0).get("revision")).isEqualTo(2L);
        invoke("flushSnowDeltas", new Class<?>[] {});
        verify(viewer).sendEvent(eq(DedicatedSocketEvents.SNOW_DELTA_BATCH), any());
        verify(distant, never()).sendEvent(eq(DedicatedSocketEvents.SNOW_DELTA_BATCH), any());
        assertThat(((List<?>) runtime.initialSync("snow-hill").get("snowImpactHills"))).hasSize(1);
    }

    @Test void playerDamageIsBroadcastOnlyToItsRoom() throws Exception {
        SocketIOClient socket = socket("p", "b"); runtime.createRoom("a");
        invoke("sendPlayerDamage", new Class<?>[] { String.class, DedicatedRoomRuntime.ContactDamageEvent.class },
                "a", new DedicatedRoomRuntime.ContactDamageEvent("p", 12));
        verify(socket, never()).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), any());
        verify(server.getRoomOperations("a")).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), any());
        invoke("sendPlayerDamage", new Class<?>[] { String.class, DedicatedRoomRuntime.ContactDamageEvent.class },
                "b", new DedicatedRoomRuntime.ContactDamageEvent("p", 12));
        verify(server.getRoomOperations("b")).sendEvent(eq(DedicatedSocketEvents.PLAYER_DAMAGE), any());
    }

    @Test void slowSessionPersistenceDoesNotBlockOtherRoomTicks() throws Exception {
        SocketIOClient leaving = socket("leaving", "a"); socket("staying", "b");
        runtime.apply("b", "staying", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "staying"));
        CountDownLatch enteredStore = new CountDownLatch(1), releaseStore = new CountDownLatch(1);
        doAnswer(call -> { enteredStore.countDown(); releaseStore.await(5, TimeUnit.SECONDS); return null; })
                .when(sessions).leave("leaving", "a");
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            var leave = pool.submit(() -> { invoke("leave", new Class<?>[] {SocketIOClient.class}, leaving); return null; });
            try {
                assertThat(enteredStore.await(2, TimeUnit.SECONDS)).isTrue();
                var tick = pool.submit(() -> { invoke("flushWorldStates", new Class<?>[0]); return null; });
                tick.get(2, TimeUnit.SECONDS);
                assertThat((List<?>) runtime.initialSync("b").get("enemies")).isNotEmpty();
            } finally { releaseStore.countDown(); }
            leave.get(2, TimeUnit.SECONDS);
        }
    }

    @Test void missingSocketObjectStillReleasesRuntimeMembership() throws Exception {
        SocketIOClient old = socket("p", "a");
        var previous = clients.removeSocket(old.getSessionId()).orElseThrow();
        invoke("leaveCurrentSession", new Class<?>[] {SocketIOClient.class, DedicatedClientRegistry.ClientState.class}, null, previous);
        assertThat(runtime.initialSync("a")).isEmpty();
        verify(sessions).leave("p", "a");
    }
    @Test void everyAcceptedEnemyHitIsBroadcastToTheRoomBeforeSnapshots() throws Exception {
        SocketIOClient shooter = socket("p", "a"); socket("observer", "a");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0,500,0), "p"));
        Map<String, java.util.concurrent.atomic.AtomicReference<DedicatedRoomRuntime.EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime,"a","enemies");
        enemies.put("e", new java.util.concurrent.atomic.AtomicReference<>(new DedicatedRoomRuntime.EnemySnapshot("e", new DedicatedRoomRuntime.Position(0,510,0), DedicatedRoomRuntime.Rotation.IDENTITY,50,50,false,3.2)));
        for (int id = 1; id <= 2; id++) {
            var shot = CombatAuthorityTest.shot(id,"e","RIFLE");
            message(shooter, new DedicatedNetworkMessage("weaponFire",shot,"p",runtime.generation("a")));
            message(shooter, new DedicatedNetworkMessage("weaponHitscanCandidate",shot,"p",runtime.generation("a")));
        }
        invoke("flushWorldStates",new Class<?>[0]);
        verify(server.getRoomOperations("a"),times(2)).sendEvent(eq(DedicatedSocketEvents.ENEMY_HIT),any());
        verify(server.getRoomOperations("a")).sendEvent(eq(DedicatedSocketEvents.ENEMY_DEATH),any());
        verify(server.getRoomOperations("b"),never()).sendEvent(eq(DedicatedSocketEvents.ENEMY_HIT),any());
        assertThat(runtime.drainEnemyHits("a")).isEmpty();
        var ordered = inOrder(server.getRoomOperations("a"));
        ordered.verify(server.getRoomOperations("a"), times(2)).sendEvent(eq(DedicatedSocketEvents.ENEMY_HIT), any());
        ordered.verify(server.getRoomOperations("a")).sendEvent(eq(DedicatedSocketEvents.ENEMY_STATE), any());
    }

}
