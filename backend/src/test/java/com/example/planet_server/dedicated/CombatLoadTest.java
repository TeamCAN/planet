package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import java.lang.reflect.Method;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import com.corundumstudio.socketio.*;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.*;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

/** In-process handler/serialization benchmark. Does not measure TCP, Firebase or browser rendering. */
@Tag("combat-load")
class CombatLoadTest {
    @Test void measureNormalFireAndFloodAcrossRooms() throws Exception {
        StringBuilder report = new StringBuilder("repeat,rooms,execution,mode,flush_p50_ms,flush_p95_ms,flush_p99_ms,over_34ms_pct,request_p95_ms,max_pending,heap_before_bytes,heap_after_bytes,retained_budgets,retained_shots\n");
        for (int repeat = 0; repeat < 3; repeat++) for (int rooms : new int[] {1, 10, 50}) {
            for (boolean flood : new boolean[] {false, true}) {
                for (boolean parallel : repeat % 2 == 0 ? new boolean[] {false, true} : new boolean[] {true, false}) run(repeat, rooms, flood, parallel, report);
            }
        }
        Files.createDirectories(Path.of("build/reports/combat"));
        Files.writeString(Path.of("build/reports/combat/load.csv"), report);
        System.out.println(report);
    }

    void run(int repeat, int roomCount, boolean flood, boolean parallel, StringBuilder report) throws Exception {
        run(repeat, roomCount, flood, parallel, report, 4);
    }

    @Test void measureTwentyPlayerRooms() throws Exception {
        StringBuilder report = new StringBuilder("repeat,rooms,execution,mode,flush_p50_ms,flush_p95_ms,flush_p99_ms,over_34ms_pct,request_p95_ms,max_pending,heap_before_bytes,heap_after_bytes,retained_budgets,retained_shots\n");
        for (int repeat = 0; repeat < 2; repeat++) for (int rooms : new int[] {1, 10})
            for (boolean flood : new boolean[] {false, true}) run(repeat, rooms, flood, true, report, 20);
        Files.createDirectories(Path.of("build/reports/combat"));
        Files.writeString(Path.of("build/reports/combat/load-20-players.csv"), report);
        System.out.println("20 players per room, 24 enemies; TCP/Firebase/browser excluded\n" + report);
    }

    void run(int repeat, int roomCount, boolean flood, boolean parallel, StringBuilder report, int playerCount) throws Exception {
        AtomicLong now = new AtomicLong(10000);
        DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
        // Serialize every broadcast as JSON, without Mockito retaining every sent packet.
        BroadcastOperations broadcasts = mock(BroadcastOperations.class, withSettings().stubOnly().defaultAnswer(invocation -> {
            if (invocation.getMethod().getName().equals("sendEvent")) {
                for (int i = 1; i < invocation.getArguments().length; i++)
                    CombatAuthorityTest.JSON.writeValueAsBytes(invocation.getArguments()[i]);
            }
            return null;
        }));
        SocketIOServer server = mock(SocketIOServer.class, withSettings().stubOnly());
        when(server.getRoomOperations(anyString())).thenReturn(broadcasts);
        DedicatedSocketHandler handler = new DedicatedSocketHandler(server, null, new DedicatedClientRegistry(), null, runtime, new ActivityLeases(), parallel);
        Method flush = DedicatedSocketHandler.class.getDeclaredMethod("flushWorldStates"); flush.setAccessible(true);
        for (int r = 0; r < roomCount; r++) {
            String room = "room-" + r; runtime.createRoom(room);
            // Enemies only spawn around players in the Ember scene: one per player every spawn
            // interval, so four players reach 16 after four rounds.
            for (int p = 0; p < playerCount; p++)
                runtime.apply(room, "p" + p, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "p" + p));
            Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, room, "enemies");
            int enemyCount = playerCount == 20 ? 24 : 16;
            for (int i = 0; i < 40 && enemies.size() < enemyCount; i++) { now.addAndGet(2000); runtime.tickEnemies(room); }
            assertThat(enemies.size()).isGreaterThanOrEqualTo(enemyCount);
            enemies.values().forEach(ref -> ref.updateAndGet(enemy -> new EnemySnapshot(enemy.id(), enemy.position(), enemy.rotation(), 1e9, 1e9, false, enemy.moveSpeed())));
        }
        double[] flushMs = new double[300], requestMs = new double[300];
        double[] nextFire = new double[playerCount]; Arrays.fill(nextFire, now.get());
        long sequence = 0, maxPending = 0;
        long heapBefore = heap();
        try {
            for (int tick = -50; tick < 300; tick++) {
                now.addAndGet(34); long requestStart = System.nanoTime();
                boolean[] firing = new boolean[playerCount];
                for (int p = 0; p < playerCount; p++) {
                    if (now.get() >= nextFire[p]) { firing[p] = true; nextFire[p] += 1000.0 / (p == 3 ? 3 : 9); }
                }
                for (int r = 0; r < roomCount; r++) {
                    String room = "room-" + r;
                    Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, room, "enemies");
                    EnemySnapshot target = enemies.values().iterator().next().get();
                    for (int p = 0; p < playerCount; p++) {
                        String player = "p" + p;
                        runtime.apply(room, player, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), player));
                        var shot = CombatAuthorityTest.shot(++sequence, target.id(), p == 3 ? "PISTOL" : "RIFLE");
                        shot.withObject("/hitDirection").put("x", target.position().x()).put("y", target.position().y() - 500).put("z", target.position().z());
                        if (firing[p]) { runtime.applyWeaponFire(room, player, shot); runtime.applyHitscanCandidate(room, player, shot); }
                        if (flood) for (int n = 0; n < 100; n++) runtime.applyHitscanCandidate(room, player, shot);
                    }
                }
                long flushStart = System.nanoTime(); flush.invoke(handler);
                var tasks = DedicatedSocketHandler.class.getDeclaredField("roomTasks"); tasks.setAccessible(true);
                assertThat(((RoomTaskScheduler) tasks.get(handler)).awaitIdle(10000)).isTrue();
                long end = System.nanoTime();
                for (int r = 0; r < roomCount; r++) {
                    Queue<?> deaths = CombatAuthorityTest.field(runtime, "room-" + r, "pendingDeaths");
                    Queue<?> damage = CombatAuthorityTest.field(runtime, "room-" + r, "pendingContactDamage");
                    maxPending = Math.max(maxPending, deaths.size() + damage.size());
                }
                if (tick >= 0) { flushMs[tick] = (end - flushStart) / 1e6; requestMs[tick] = (flushStart - requestStart) / 1e6; }
            }
            long budgetCount = 0, shotCount = 0;
            for (int r = 0; r < roomCount; r++) {
                Map<String, CombatBudget> budgets = CombatAuthorityTest.field(runtime, "room-" + r, "budgets");
                budgetCount += budgets.size(); shotCount += budgets.values().stream().mapToInt(CombatBudget::retainedShots).sum();
            }
            Arrays.sort(flushMs); Arrays.sort(requestMs);
            long over = Arrays.stream(flushMs).filter(ms -> ms > 34).count();
            report.append(String.format(Locale.ROOT, "%d,%d,%s,%s,%.3f,%.3f,%.3f,%.2f,%.3f,%d,%d,%d,%d,%d%n", repeat + 1, roomCount, parallel ? "parallel" : "serial",
                    flood ? "flood" : "normal", flushMs[149], flushMs[284], flushMs[296], over * 100.0 / 300,
                    requestMs[284], maxPending, heapBefore, heap(), budgetCount, shotCount));
            assertThat(maxPending).isZero();
            if (roomCount == 10) assertThat(flushMs[284]).isLessThan(34);
        } finally {
            handler.shutdown();
            for (String room : runtime.sessionIds()) runtime.removeRoom(room);
            assertThat(runtime.sessionIds()).isEmpty();
        }
    }
    long heap() { return Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory(); }
}
