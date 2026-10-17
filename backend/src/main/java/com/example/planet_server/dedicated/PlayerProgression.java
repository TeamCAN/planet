package com.example.planet_server.dedicated;

import java.util.*;

/** Server-owned run state. Access only while holding the room monitor. */
final class PlayerProgression {
    static final int MAX_LEVEL = 100;
    enum Upgrade {
        RIFLE_POWER("firearm"), PISTOL_POWER("firearm"), REGENERATION("passive"),
        VITALITY("passive"), ARMOR("passive"), MAGNET("passive"),
        ARC_BOLT("weapon"), PULSE("weapon"), RAPID_FIRE("firearm"),
        QUICK_RELOAD("firearm"), SHIELD("active");
        final String category;
        Upgrade(String category) { this.category = category; }
    }
    record Offer(String offerId, List<String> options) {}
    record Stats(double maxHealth, double regeneration, double armor, double pickupRadius,
                 double rifleDamage, double pistolDamage, double fireRateMultiplier, double reloadMultiplier) {}
    record Snapshot(int level, int experience, int experienceToNext, int pendingChoices,
                    Map<String, Integer> upgradeRanks, Offer offer, long revision, Stats stats,
                    long shieldCooldownMs, long shieldRemainingMs) {}
    private int level = 1, experience, pendingChoices;
    private long revision;
    private final EnumMap<Upgrade, Integer> ranks = new EnumMap<>(Upgrade.class);
    private Offer offer;
    long lastTickAt = -1, nextArcAt, nextPulseAt, shieldUntil, shieldReadyAt;
    private long requestAt = -1;
    private int requestTokens = 10;

    void resetOnDeath() {
        level = 1; experience = 0; pendingChoices = 0;
        ranks.clear(); offer = null; revision++;
        lastTickAt = -1; nextArcAt = 0; nextPulseAt = 0;
        shieldUntil = 0; shieldReadyAt = 0;
    }

    int level() { return level; }
    int rank(Upgrade id) { return ranks.getOrDefault(id, 0); }
    int required() { return level == MAX_LEVEL ? 0 : 20 + 10 * (level - 1); }
    boolean allowRequest(long now) {
        if (requestAt < 0) requestAt = now;
        long refill = Math.max(0, now - requestAt) / 200;
        if (refill > 0) { requestTokens = (int) Math.min(10, requestTokens + refill); requestAt = now; }
        if (requestTokens == 0) return false;
        requestTokens--; return true;
    }
    void addExperience(int amount) {
        if (amount <= 0 || level == MAX_LEVEL) return;
        long total = (long) experience + amount;
        while (level < MAX_LEVEL && total >= required()) {
            total -= required(); level++; pendingChoices++;
        }
        experience = level == MAX_LEVEL ? 0 : (int) total;
        revision++;
        ensureOffer();
    }
    private void ensureOffer() {
        if (pendingChoices == 0 || offer != null) return;
        List<String> eligible = new ArrayList<>();
        for (Upgrade id : Upgrade.values()) {
            long occupied = ranks.keySet().stream().filter(key -> key.category.equals(id.category)).count();
            int slots = switch (id.category) { case "weapon" -> 3; case "passive" -> 6; case "active" -> 1; default -> 99; };
            if (rank(id) < 5 && (rank(id) > 0 || occupied < slots)) eligible.add(id.name());
        }
        Collections.shuffle(eligible);
        offer = new Offer(UUID.randomUUID().toString(), eligible.isEmpty() ? List.of("HEAL")
                : List.copyOf(eligible.subList(0, Math.min(3, eligible.size()))));
    }
    String select(String offerId, String id, long expectedRevision) {
        if (offer == null || !offer.offerId().equals(offerId)) return "STALE_OFFER";
        if (expectedRevision != revision) return "STALE_STATE";
        if (!offer.options().contains(id)) return "INVALID_CHOICE";
        if (!"HEAL".equals(id)) ranks.merge(Upgrade.valueOf(id), 1, Integer::sum);
        pendingChoices--; revision++; offer = null; ensureOffer();
        return "OK";
    }
    Stats stats() {
        return new Stats(100 + 20 * rank(Upgrade.VITALITY), rank(Upgrade.REGENERATION), rank(Upgrade.ARMOR),
                3.5 * (1 + .2 * rank(Upgrade.MAGNET)), 25 * (1 + .15 * rank(Upgrade.RIFLE_POWER)),
                45 * (1 + .2 * rank(Upgrade.PISTOL_POWER)), 1 + .1 * rank(Upgrade.RAPID_FIRE),
                1 - .08 * rank(Upgrade.QUICK_RELOAD));
    }
    boolean activateShield(long now) {
        if (rank(Upgrade.SHIELD) == 0 || now < shieldReadyAt) return false;
        shieldUntil = now + 2000 + 500L * rank(Upgrade.SHIELD);
        shieldReadyAt = now + 20000;
        revision++; return true;
    }
    Snapshot snapshot(long now) {
        Map<String, Integer> named = new TreeMap<>();
        ranks.forEach((id, rank) -> named.put(id.name(), rank));
        return new Snapshot(level, experience, required(), pendingChoices, Map.copyOf(named), offer, revision, stats(),
                Math.max(0, shieldReadyAt - now), Math.max(0, shieldUntil - now));
    }
}
