package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

class ActivityLeasesTest {
    @Test void expiryIsMonotonicAndCannotBeExtendedByLateMessagesOrNewProbes() {
        var now = new AtomicLong(10000);
        var leases = new ActivityLeases(now::get);
        var socket = UUID.randomUUID();
        String old = leases.issue(socket);
        assertThat(leases.accepts(socket, old)).isTrue();
        assertThat(leases.accepts(UUID.randomUUID(), old)).isFalse();
        assertThat(leases.accepts(socket, "forged")).isFalse();
        now.addAndGet(ActivityLeases.LIFETIME_MS - 1);
        assertThat(leases.accepts(socket, old)).isTrue();
        now.incrementAndGet();
        String fresh = leases.issue(socket);
        assertThat(leases.accepts(socket, old)).isFalse();
        assertThat(leases.accepts(socket, fresh)).isTrue();
        leases.clear(socket);
        assertThat(leases.accepts(socket, fresh)).isFalse();
        assertThat(leases.accepts(socket, null)).isFalse();
    }

    @Test void missingLeaseOnTheWireDoesNotBecomeFreshDuringDeserialization() throws Exception {
        var message = new ObjectMapper().readValue("""
            {"type":"transform","data":{},"senderId":"player","generation":"room"}
            """, DedicatedNetworkMessage.class);
        assertThat(message.activityLease()).isNull();
    }

    @Test void leaseSurvivesRoutineProbesUntilItsOwnExpiry() {
        var now = new AtomicLong(10000);
        var leases = new ActivityLeases(now::get);
        var socket = UUID.randomUUID();
        String first = leases.issue(socket);
        for (int i = 0; i < 11; i++) {
            now.addAndGet(250);
            leases.issue(socket);
        }
        assertThat(leases.accepts(socket, first)).isTrue();
        now.set(13000);
        assertThat(leases.accepts(socket, first)).isFalse();
    }

    @Test void delayedPlayerRemainsVisibleAndStaleSnowballMotionStops() {
        var now = new AtomicLong(10000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        var transform = CombatAuthorityTest.transform(0, 500, 0);
        runtime.apply("room", "player", new DedicatedNetworkMessage("transform", transform, "player"));
        var snowball = new ObjectMapper().createObjectNode().put("isDashing", true).put("velocity", 25)
                .put("totalScore", 900).put("isInvulnerable", true);
        snowball.putObject("impact").put("id", "old-impact");
        // The global hit window is short (750ms), so report it late enough that it is still open
        // when the transform goes stale at 1000ms.
        now.addAndGet(300);
        runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
        assertThat(runtime.expirePlayerActivity("room")).isEmpty();
        now.addAndGet(700);
        assertThat(runtime.expirePlayerActivity("room")).containsExactly("player");
        assertThat(runtime.expirePlayerActivity("room")).isEmpty();
        assertThat(runtime.initialSync("room").get("players")).isEqualTo(java.util.Map.of("player", transform));
        assertThat(runtime.initialSync("room").get("inactivePlayerIds")).isEqualTo(java.util.List.of());
        var update = runtime.drainWorldState("room");
        assertThat(update.get("transforms")).isEqualTo(java.util.Map.of("player", transform));
        var retained = (com.fasterxml.jackson.databind.JsonNode) ((java.util.Map<?, ?>) runtime.initialSync("room").get("snowballs")).get("player");
        assertThat(retained.path("isDashing").asBoolean()).isFalse();
        assertThat(retained.path("isInvulnerable").asBoolean()).isTrue();
        assertThat(retained.has("impact")).isFalse();
        assertThat(retained.path("totalScore").asInt()).isEqualTo(900);
        assertThat(update.get("snowballs")).isEqualTo(java.util.Map.of("player", retained));
        now.addAndGet(4001);
        runtime.expirePlayerActivity("room");
        var expiredSnowball = (com.fasterxml.jackson.databind.JsonNode) ((java.util.Map<?, ?>) runtime.initialSync("room")
                .get("snowballs")).get("player");
        assertThat(expiredSnowball.path("isInvulnerable").asBoolean()).isFalse();
        assertThat(runtime.drainWorldState("room").get("snowballs"))
                .isEqualTo(java.util.Map.of("player", expiredSnowball));
        runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
        assertThat(((com.fasterxml.jackson.databind.JsonNode) ((java.util.Map<?, ?>) runtime.initialSync("room")
                .get("snowballs")).get("player")).path("isInvulnerable").asBoolean()).isFalse();
        runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync",
                snowball.deepCopy().put("isInvulnerable", false), "player"));
        runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
        assertThat(((com.fasterxml.jackson.databind.JsonNode) ((java.util.Map<?, ?>) runtime.initialSync("room")
                .get("snowballs")).get("player")).path("isInvulnerable").asBoolean()).isTrue();
        assertThat(runtime.initialSync("room").get("players")).isEqualTo(java.util.Map.of("player", transform));
        assertThat(runtime.initialSync("room").get("inactivePlayerIds")).isEqualTo(java.util.List.of());
        runtime.apply("room", "player", new DedicatedNetworkMessage("transform", transform, "player"));
        assertThat(runtime.initialSync("room").get("inactivePlayerIds")).isEqualTo(java.util.List.of());
    }

    @Test void backgroundPlayerRemainsAnEnemyTarget() throws Exception {
        var now = new AtomicLong(10000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        var transform = CombatAuthorityTest.transform(0, 500, 0).put("scene", "EMBER_PLANET");
        runtime.apply("room", "player", new DedicatedNetworkMessage("transform", transform, "player"));
        now.addAndGet(5000);
        runtime.expirePlayerActivity("room");
        var rooms = DedicatedRoomRuntime.class.getDeclaredField("rooms");
        rooms.setAccessible(true);
        var room = ((java.util.Map<?, ?>) rooms.get(runtime)).get("room");
        var collect = DedicatedRoomRuntime.class.getDeclaredMethod("collectPlayerPositions", room.getClass());
        collect.setAccessible(true);
        assertThat((java.util.List<?>) collect.invoke(runtime, room)).hasSize(1);
    }
}
