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

    @Test void attackerScoreComesFromTheSyncedSnowballNotTheClaim() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW"), "target"));
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("radius", 1.5).put("totalScore", 120), "attacker"));
        ObjectNode impact = MAPPER.createObjectNode().put("id", "score-claim").put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35).put("impactRadius", 1.5)
                .put("attackerScore", 99_999);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);

        JsonNode result = runtime.applySnowballImpact("room", "attacker", impact);
        assertThat(result).isNotNull();
        assertThat(result.path("attackerScore").asDouble()).isEqualTo(120);
    }

    @Test void hitImmunityIsGlobalBrieflyThenOnlyAgainstTheSameAttacker() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "a", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "a"));
        runtime.apply("room", "b", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(4, 500, 0).put("scene", "SNOW"), "b"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));

        assertThat(hitAndAcknowledge(runtime, "a", "a-1", target)).isTrue();
        now.addAndGet(500);
        assertThat(hitAndAcknowledge(runtime, "b", "b-1", target)).as("global window blocks everyone").isFalse();
        now.addAndGet(500);
        assertThat(hitAndAcknowledge(runtime, "b", "b-2", target)).as("another attacker may follow up").isTrue();
        now.addAndGet(1_000);
        assertThat(hitAndAcknowledge(runtime, "a", "a-2", target)).as("same attacker still on cooldown").isFalse();
        now.addAndGet(1_100);
        assertThat(hitAndAcknowledge(runtime, "a", "a-3", target)).as("same attacker after 3s").isTrue();
    }

    @Test void deadPlayersCannotHitOrBeHit() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "a", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "a"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        runtime.requestPlayerDeath("room", "target");
        assertThat(hitAndAcknowledge(runtime, "a", "on-dead-target", target)).isFalse();
    }

    @Test void deathShortlyAfterASnowballHitCreditsTheAttacker() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "a", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "a"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        assertThat(hitAndAcknowledge(runtime, "a", "lethal", target)).isTrue();

        now.addAndGet(200);
        runtime.requestPlayerDeath("room", "target");
        var death = runtime.drainContactDamage("room").stream().filter(event -> event.hp() == 0).findFirst();
        assertThat(death).isPresent();
        assertThat(death.get().killerId()).isEqualTo("a");
    }

    @Test void staleSnowballHitDoesNotClaimALaterDeath() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "a", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "a"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        assertThat(hitAndAcknowledge(runtime, "a", "old", target)).isTrue();

        now.addAndGet(6_000);
        runtime.requestPlayerDeath("room", "target");
        var death = runtime.drainContactDamage("room").stream().filter(event -> event.hp() == 0).findFirst();
        assertThat(death).isPresent();
        assertThat(death.get().killerId()).isNull();
    }

    @Test void crackStacksShatterTheSnowballAndCreditTheFinalAttacker() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        int threshold = DedicatedRoomRuntime.SNOWBALL_CRACK_THRESHOLD;
        for (int i = 0; i < threshold; i++) {
            String attacker = "a" + i;
            runtime.apply("room", attacker, new DedicatedNetworkMessage("transform",
                    CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), attacker));
        }
        runtime.drainContactDamage("room");

        for (int i = 0; i < threshold; i++) {
            JsonNode result = hit(runtime, "a" + i, "crack-" + i, target);
            assertThat(result).isNotNull();
            assertThat(result.path("crackStacks").asInt()).isEqualTo(i + 1);
            if (i < threshold - 1) {
                assertThat(runtime.drainContactDamage("room").stream().anyMatch(event -> event.hp() == 0)).isFalse();
            }
            now.addAndGet(1_000);
        }
        var death = runtime.drainContactDamage("room").stream().filter(event -> event.hp() == 0).findFirst();
        assertThat(death).isPresent();
        assertThat(death.get().playerId()).isEqualTo("target");
        assertThat(death.get().killerId()).isEqualTo("a" + (threshold - 1));
    }

    @Test void crackStacksExpireOutsideTheWindow() {
        var now = new AtomicLong(10_000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("room");
        ObjectNode target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "a", new DedicatedNetworkMessage("transform",
                CombatAuthorityTest.transform(0, 500, 4).put("scene", "SNOW"), "a"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));

        assertThat(hit(runtime, "a", "first", target).path("crackStacks").asInt()).isEqualTo(1);
        now.addAndGet(DedicatedRoomRuntime.SNOWBALL_CRACK_WINDOW_MS);
        assertThat(hit(runtime, "a", "second", target).path("crackStacks").asInt()).isEqualTo(1);
    }

    private static JsonNode hit(DedicatedRoomRuntime runtime, String attacker, String hitId, ObjectNode target) {
        ObjectNode impact = MAPPER.createObjectNode().put("id", hitId).put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35).put("impactRadius", 1.5);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        JsonNode result = runtime.applySnowballImpact("room", attacker, impact);
        if (result == null) return null;
        ObjectNode back = target.deepCopy().put("knockbackAckId", result.path("knockbackAckId").asText());
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", back, "target"));
        return result;
    }

    private static boolean hitAndAcknowledge(DedicatedRoomRuntime runtime, String attacker, String hitId, ObjectNode target) {
        ObjectNode impact = MAPPER.createObjectNode().put("id", hitId).put("targetPeerId", "target")
                .put("wasDashing", true).put("impactSpeed", 35).put("impactRadius", 1.5);
        impact.putObject("hitPosition").put("x", 0).put("y", 500).put("z", 0);
        impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);
        JsonNode result = runtime.applySnowballImpact("room", attacker, impact);
        if (result == null) return false;
        ObjectNode back = target.deepCopy().put("knockbackAckId", result.path("knockbackAckId").asText());
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", back, "target"));
        return true;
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

    @Test void largeSnowballsCanHitBeforePlayerBodiesTouch() {
        for (double radius : new double[] { 4.3, 5.7, 39.8, 55.2 }) {
            var runtime = new DedicatedRoomRuntime();
            runtime.createRoom("room");
            double playerDistance = 3.7 + 2 * (radius + 0.5);
            var attacker = CombatAuthorityTest.transform(0, 500, playerDistance).put("scene", "SNOW");
            var target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
            runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
            runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
            runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                    MAPPER.createObjectNode().put("radius", radius).put("isDashing", true), "attacker"));
            runtime.apply("room", "target", new DedicatedNetworkMessage("snowballSync",
                    MAPPER.createObjectNode().put("radius", 0.5), "target"));

            ObjectNode impact = MAPPER.createObjectNode().put("id", "large-hit").put("targetPeerId", "target")
                    .put("wasDashing", true).put("impactSpeed", 35).put("impactRadius", radius);
            impact.putObject("hitPosition").put("x", 0).put("y", 500 + radius)
                    .put("z", 1.85 + radius + 1);
            impact.putObject("direction").put("x", 0).put("y", 0).put("z", -1);

            assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNotNull();
        }
    }

    @Test void smallSnowballCanHitTheLowerSurfaceOfALargeSnowball() {
        var runtime = new DedicatedRoomRuntime();
        runtime.createRoom("room");
        double largeRadius = 39.8;
        double smallRadius = 0.5;
        double largeCenterDistance = 1.85 + largeRadius;
        double smallCenterDistance = largeCenterDistance + 9.3;
        var attacker = CombatAuthorityTest.transform(smallCenterDistance + 1.85 + smallRadius, 500, 0)
                .put("scene", "SNOW");
        var target = CombatAuthorityTest.transform(0, 500, 0).put("scene", "SNOW");
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("transform", attacker, "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("transform", target, "target"));
        runtime.apply("room", "attacker", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("radius", smallRadius).put("isDashing", true), "attacker"));
        runtime.apply("room", "target", new DedicatedNetworkMessage("snowballSync",
                MAPPER.createObjectNode().put("radius", largeRadius), "target"));

        ObjectNode impact = MAPPER.createObjectNode().put("id", "lower-surface-hit")
                .put("targetPeerId", "target").put("wasDashing", true)
                .put("impactSpeed", 35).put("impactRadius", smallRadius);
        impact.putObject("hitPosition").put("x", smallCenterDistance).put("y", 500 + smallRadius).put("z", 0);
        impact.putObject("direction").put("x", -1).put("y", 0).put("z", 0);

        assertThat(runtime.applySnowballImpact("room", "attacker", impact)).isNotNull();
    }

    @Test void knockbackTargetDoesNotTeleportAboveAnUphillSurface() {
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
        assertThat(Math.hypot(x, y)).isCloseTo(Math.hypot(0, 501),
                org.assertj.core.data.Offset.offset(0.01));
    }
}
