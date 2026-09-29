package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class SnowballKnockbackAuthorityTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test void serverCommitsKnockbackAndRejectsOldPositionUntilTargetAcknowledges() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode attacker = CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("isDashing", true), "attacker"));
        assertThat(((Map<?, ?>) runtime.initialSync("room").get("players")).containsKey("attacker")).isTrue();
        assertThat(((Map<?, ?>) runtime.initialSync("room").get("players")).containsKey("target")).isTrue();
        assertThat(((Map<?, ?>) runtime.initialSync("room").get("snowballs")).containsKey("attacker")).isTrue();
        assertThat(((JsonNode) ((Map<?, ?>) runtime.initialSync("room").get("snowballs")).get("attacker"))
                .path("isDashing").asBoolean()).isTrue();
        assertThat(((JsonNode) ((Map<?, ?>) runtime.initialSync("room").get("players")).get("attacker"))
                .path("scene").asText()).isEqualTo("SNOW");
        assertThat(((JsonNode) ((Map<?, ?>) runtime.initialSync("room").get("players")).get("target"))
                .path("scene").asText()).isEqualTo("SNOW");
        ObjectNode impact = MAPPER.createObjectNode().put("id", "hit-1").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        impact.put("impactRadius", 1.5);
        JsonNode result = runtime.applySnowballImpact("room", "attacker", impact);
        assertThat(result).isNotNull();
        assertThat(result.path("targetPosition").path("z").asDouble()).isLessThan(0);
        assertThat(result.path("knockbackAckId").asText()).isEqualTo("attacker:hit-1");
        assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNull();

        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        JsonNode committed = ((Map<?, JsonNode>) runtime.initialSync("room").get("players")).get("target");
        assertThat(committed.path("position")).isEqualTo(result.path("targetPosition"));

        ObjectNode acknowledged = target.deepCopy();
        acknowledged.set("position", result.path("targetPosition"));
        acknowledged.put("knockbackAckId", result.path("knockbackAckId").asText());
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", acknowledged, "target"));
        assertThat(((Map<?, ?>) runtime.initialSync("room").get("knockbackAcks"))).isEmpty();
        assertThat(((Map<?, JsonNode>) runtime.initialSync("room").get("players")).get("target"))
                .isEqualTo(acknowledged);
    }

    @Test void invalidImpactCannotMoveAnotherPlayer() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        var attacker = CombatAuthorityTest.transform(0, 500, 40).put("scene", "SNOW");
        var target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        ObjectNode impact = MAPPER.createObjectNode().put("id", "forged").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        impact.put("impactRadius", 1.5);
        assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNull();
        assertThat(((Map<?, JsonNode>) runtime.initialSync("room").get("players")).get("target"))
                .isEqualTo(target);
    }

    @Test void largeSnowballCanHitFromItsRealReach() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        // score ~1000: radius 14.7, so the ball center sits 1.85 + 14.7 ahead of the attacker body.
        var attacker = CombatAuthorityTest.transform(0, 500, 18).put("scene", "SNOW");
        var target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("isDashing", true).put("radius", 14.7), "attacker"));
        ObjectNode impact = MAPPER.createObjectNode().put("id", "big-hit").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 1.45);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        impact.put("impactRadius", 14.7);
        assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNotNull();
    }

    @Test void impactRadiusCannotOutgrowTheSyncedSnowball() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        var attacker = CombatAuthorityTest.transform(0, 500, 18).put("scene", "SNOW");
        var target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        // A base-size snowball claiming a huge radius to stretch its reach must be rejected.
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("isDashing", true).put("radius", 0.5), "attacker"));
        ObjectNode impact = MAPPER.createObjectNode().put("id", "inflated").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 1.45);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        impact.put("impactRadius", 14.7);
        assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNull();
        assertThat(((Map<?, JsonNode>) runtime.initialSync("room").get("players")).get("target"))
                .isEqualTo(target);
    }

    @Test void knockbackDestinationStaysAboveAnUphillSurface() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        runtime.setTerrain(new CombatCollisionWorld(List.of(new float[] {
                -20, 520, -20, 20, 480, -20, -20, 520, 20,
                20, 480, -20, 20, 480, 20, -20, 520, 20
        })));
        var attacker = CombatAuthorityTest.transform(4, 501, 0).put("scene", "SNOW");
        var target = CombatAuthorityTest.transform(0, 501, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        ObjectNode impact = MAPPER.createObjectNode().put("id", "uphill-hit").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35);
        impact.putObject("hitPosition").put("x", 0).put("y", 501).put("z", 0);
        impact.putObject("direction").put("x", -1).put("y", 0).put("z", 0);
        impact.put("impactRadius", 1.5);

        JsonNode position = runtime.applySnowballImpact("room", "attacker", impact).path("targetPosition");
        double x = position.path("x").asDouble();
        double y = position.path("y").asDouble();
        assertThat(x).isLessThan(0);
        assertThat(y - (500 - x)).isGreaterThan(1.3);
    }
}
