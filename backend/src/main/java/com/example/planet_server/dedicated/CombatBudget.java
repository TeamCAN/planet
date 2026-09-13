package com.example.planet_server.dedicated;

import java.util.LinkedHashMap;
import java.util.Map;

/** Accessed under the room monitor. All durations use server monotonic milliseconds. */
final class CombatBudget {
    private double candidateTokens = 10, pickupTokens = 10, fireDebt, fireTokens = 2;
    private long lastAt, highestShot;
    private final Map<String, Shot> shots = new LinkedHashMap<>();
    record Shot(String weapon, long expiresAt, boolean consumed) {}

    CombatBudget(long now) { lastAt = now; }

    void refill(long now) {
        long elapsed = Math.max(0, now - lastAt);
        candidateTokens = Math.min(10, candidateTokens + elapsed * .030);
        pickupTokens = Math.min(10, pickupTokens + elapsed * .010);
        fireDebt = Math.max(0, fireDebt - elapsed);
        fireTokens = Math.min(2, fireTokens + elapsed * .009);
        lastAt = now;
        shots.values().removeIf(shot -> shot.expiresAt() <= now);
    }

    boolean candidate(long now) {
        refill(now);
        if (candidateTokens < 1) return false;
        candidateTokens--; return true;
    }

    boolean pickup(long now) {
        refill(now);
        if (pickupTokens < 1) return false;
        pickupTokens--; return true;
    }

    boolean fire(String id, String weapon, long now) {
        refill(now);
        double interval = switch (weapon) { case "RIFLE" -> 1000.0 / 9; case "PISTOL" -> 1000.0 / 3; default -> 0; };
        long sequence;
        try { sequence = Long.parseLong(id); } catch (NumberFormatException invalid) { return false; }
        if (sequence <= highestShot) return false;
        highestShot = sequence;
        if (interval == 0 || id.isBlank() || id.length() > 128 || shots.containsKey(id)) return false;
        // One shared time debt prevents switching weapons from resetting the budget.
        if (fireTokens < 1 || fireDebt + interval > interval * 2 + .001) return false;
        fireDebt += interval; fireTokens--;
        shots.put(id, new Shot(weapon, now + 2000, false));
        return true;
    }

    boolean consume(String id, String weapon, long now) {
        refill(now);
        Shot shot = shots.get(id);
        if (shot == null || shot.consumed() || !shot.weapon().equals(weapon)) return false;
        shots.put(id, new Shot(weapon, shot.expiresAt(), true));
        return true;
    }

    int retainedShots() { return shots.size(); }
}
