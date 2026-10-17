package com.example.planet_server.dedicated;

import java.util.LinkedHashMap;
import java.util.Map;

/** Accessed under the room monitor. All durations use server monotonic milliseconds. */
final class CombatBudget {
    private double candidateTokens = 10, pickupTokens = 10, fireDebt, fireTokens = 2;
    private double fireRateMultiplier = 1, fireTokenRate = .009;
    private long lastAt, highestShot;
    private final Map<String, Shot> shots = new LinkedHashMap<>();
    record Shot(String weapon, long expiresAt, boolean consumed,
                DedicatedRoomRuntime.Vec3 origin, DedicatedRoomRuntime.Vec3 direction) {}

    Shot shot(String id) { return shots.get(id); }
    void setRay(String id, DedicatedRoomRuntime.Vec3 origin, DedicatedRoomRuntime.Vec3 direction) {
        Shot shot = shots.get(id);
        if (shot != null) shots.put(id, new Shot(shot.weapon(), shot.expiresAt(), shot.consumed(), origin, direction));
    }

    CombatBudget(long now) { lastAt = now; }

    void refill(long now) {
        long elapsed = Math.max(0, now - lastAt);
        candidateTokens = Math.min(10, candidateTokens + elapsed * .030);
        pickupTokens = Math.min(10, pickupTokens + elapsed * .010);
        fireDebt = Math.max(0, fireDebt - elapsed);
        fireTokens = Math.min(2, fireTokens + elapsed * fireTokenRate * fireRateMultiplier);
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
        return fire(id, weapon, now, 1);
    }

    boolean fire(String id, String weapon, long now, double multiplier) {
        return fire(id, weapon, now, multiplier, 0);
    }

    /** secondaryIntervalMs > 0 replaces the pistol interval while a capstone weapon holds the secondary slot. */
    boolean fire(String id, String weapon, long now, double multiplier, double secondaryIntervalMs) {
        // Refill at the server-owned upgraded rate; retaining the same two-shot burst cap.
        fireRateMultiplier = multiplier;
        // The burst refill must keep up with the fastest weapon this player may fire.
        fireTokenRate = secondaryIntervalMs > 0 ? Math.max(.009, 1 / secondaryIntervalMs) : .009;
        refill(now);
        double interval = switch (weapon) { case "RIFLE" -> 1000.0 / 9; case "PISTOL" -> 1000.0 / 3; default -> 0; };
        if (secondaryIntervalMs > 0 && "PISTOL".equals(weapon)) interval = secondaryIntervalMs;
        interval /= multiplier;
        long sequence;
        try { sequence = Long.parseLong(id); } catch (NumberFormatException invalid) { return false; }
        if (sequence <= highestShot) return false;
        highestShot = sequence;
        if (interval == 0 || id.isBlank() || id.length() > 128 || shots.containsKey(id)) return false;
        // One shared time debt prevents switching weapons from resetting the budget.
        if (fireTokens < 1 || fireDebt + interval > interval * 2 + .001) return false;
        fireDebt += interval; fireTokens--;
        shots.put(id, new Shot(weapon, now + 2000, false, null, null));
        return true;
    }

    boolean consume(String id, String weapon, long now) {
        refill(now);
        Shot shot = shots.get(id);
        if (shot == null || shot.consumed() || !shot.weapon().equals(weapon)) return false;
        shots.put(id, new Shot(weapon, shot.expiresAt(), true, shot.origin(), shot.direction()));
        return true;
    }

    int retainedShots() { return shots.size(); }
}
