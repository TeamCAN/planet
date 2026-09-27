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

    @Test void inactivePlayerIsHiddenButAcceptedPositionIsRetainedForRecovery() {
        var now = new AtomicLong(10000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        var transform = CombatAuthorityTest.transform(0, 500, 0);
        runtime.apply("room", "player", new DedicatedNetworkMessage("transform", transform, "player"));
        var snowball = new ObjectMapper().createObjectNode().put("isDashing", true).put("velocity", 25).put("totalScore", 900);
        snowball.putObject("impact").put("id", "old-impact");
        runtime.apply("room", "player", new DedicatedNetworkMessage("snowballSync", snowball, "player"));
        assertThat(runtime.expirePlayerActivity("room")).isEmpty();
        now.addAndGet(1000);
        assertThat(runtime.expirePlayerActivity("room")).containsExactly("player");
        assertThat(runtime.expirePlayerActivity("room")).isEmpty();
        assertThat(runtime.initialSync("room").get("players")).isEqualTo(java.util.Map.of("player", transform));
        assertThat(runtime.initialSync("room").get("inactivePlayerIds")).isEqualTo(java.util.List.of("player"));
        assertThat(runtime.drainWorldState("room")).isNull();
        var retained = (com.fasterxml.jackson.databind.JsonNode) ((java.util.Map<?, ?>) runtime.initialSync("room").get("snowballs")).get("player");
        assertThat(retained.path("isDashing").asBoolean()).isFalse();
        assertThat(retained.has("impact")).isFalse();
        assertThat(retained.path("totalScore").asInt()).isEqualTo(900);
        runtime.apply("room", "player", new DedicatedNetworkMessage("transform", transform, "player"));
        assertThat(runtime.initialSync("room").get("inactivePlayerIds")).isEqualTo(java.util.List.of());
    }
}
