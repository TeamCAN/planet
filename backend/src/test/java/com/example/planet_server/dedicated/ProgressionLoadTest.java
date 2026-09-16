package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import java.util.*;
import java.util.concurrent.atomic.*;
import java.nio.file.*;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.*;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

/** Local progression tick + serialization benchmark, with production terrain and 8 fully upgraded players. */
@Tag("combat-load")
class ProgressionLoadTest {
    @Test void eightPlayersWithBothAutomaticAttacksHaveBoundedEvents() throws Exception {
        var now = new AtomicLong(10000);
        var runtime = new DedicatedRoomRuntime(now::get); runtime.createRoom("load");
        var origin = runtime.groundPosition(new Vec3(0,500,0), false).add(new Vec3(0, 2, 0));
        for (int i = 0; i < 8; i++) runtime.apply("load", "p" + i,
                new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(origin.x(), origin.y(), origin.z()), "p" + i));
        Map<String, PlayerProgression> progress = CombatAuthorityTest.field(runtime, "load", "progression");
        for (var p : progress.values()) {
            p.addExperience(Integer.MAX_VALUE);
            for (int i = 0; i < 55; i++) {
                var s = p.snapshot(now.get()); p.select(s.offer().offerId(), s.offer().options().getFirst(), s.revision());
            }
        }
        Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, "load", "enemies");
        for (int i = 0; i < 16; i++) {
            double angle = i * Math.PI / 8;
            var position = origin.add(new Vec3(Math.sin(angle) * 4, 1, Math.cos(angle) * 4));
            enemies.put("e" + i, new AtomicReference<>(new EnemySnapshot("e" + i, position.toPosition(), Rotation.IDENTITY,1e9,1e9,false,0)));
        }
        double[] timings = new double[300];
        int maxSkills = 0, maxHits = 0;
        for (int tick = -50; tick < 300; tick++) {
            now.addAndGet(34);
            for (int i = 0; i < 8; i++) runtime.apply("load", "p" + i,
                    new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(origin.x(), origin.y(), origin.z()), "p" + i));
            long start = System.nanoTime();
            runtime.tickProgression("load");
            var skills = runtime.drainSkills("load"); var hits = runtime.drainEnemyHits("load");
            CombatAuthorityTest.JSON.writeValueAsBytes(skills); CombatAuthorityTest.JSON.writeValueAsBytes(hits);
            CombatAuthorityTest.JSON.writeValueAsBytes(runtime.drainContactDamage("load"));
            if (tick >= 0) timings[tick] = (System.nanoTime() - start) / 1e6;
            maxSkills = Math.max(maxSkills, skills.size()); maxHits = Math.max(maxHits, hits.size());
        }
        assertThat(maxSkills).isBetween(1, 16);
        assertThat(maxHits).isBetween(1, 152);
        assertThat(runtime.drainSkills("load")).isEmpty();
        Arrays.sort(timings);
        String report = String.format(Locale.ROOT, "players,enemies,p50_ms,p95_ms,p99_ms,max_skill_events,max_hit_events%n8,16,%.3f,%.3f,%.3f,%d,%d%n",
                timings[149], timings[284], timings[296], maxSkills, maxHits);
        Files.createDirectories(Path.of("build/reports/combat"));
        Files.writeString(Path.of("build/reports/combat/progression-load.csv"), report);
        System.out.println(report);
        runtime.removeRoom("load");
    }
}
