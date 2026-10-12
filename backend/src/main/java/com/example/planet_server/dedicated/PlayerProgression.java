package com.example.planet_server.dedicated;

import java.util.*;

/** Server-owned run state. Access only while holding the room monitor. */
final class PlayerProgression {
    static final int MAX_LEVEL = 100;
    /** Chance that an eligible offer carries one capstone weapon card. */
    static final double CAPSTONE_CHANCE = 0.35;
    enum Upgrade {
        RIFLE_POWER("firearm"), PISTOL_POWER("firearm"), REGENERATION("passive"),
        VITALITY("passive"), ARMOR("passive"), MAGNET("passive"),
        ARC_BOLT("weapon"), PULSE("weapon"), RAPID_FIRE("firearm"),
        QUICK_RELOAD("firearm"), SHIELD("active"),
        SWIFT("passive"), SHRINK("passive"), BLINK("mobility"), GRENADE_POWER("firearm"),
        RECOIL_CONTROL("firearm", 3),
        // Offered only while the matching capstone weapon holds the secondary slot.
        MASTER_LASER("mastery", 3), MASTER_GATLING("mastery", 3), MASTER_RPG("mastery", 3), MASTER_KATANA("mastery", 3),
        MASTER_SNIPER("mastery", 3),
        ULT_LASER("capstone", 1), ULT_GATLING("capstone", 1), ULT_RPG("capstone", 1),
        ULT_SNIPER("capstone", 1), ULT_KATANA("capstone", 1);
        final String category;
        final int maxRank;
        Upgrade(String category) { this(category, 5); }
        Upgrade(String category, int maxRank) { this.category = category; this.maxRank = maxRank; }
    }
    /**
     * Capstone weapons replace the secondary slot. They keep the "PISTOL" wire id, so the fire
     * budget, hit validation and effects need no second weapon protocol.
     * Splash and sweep damage are applied by the server when the shot is fired.
     */
    enum Secondary {
        PISTOL(null, 45, 35, 3, 1200, 0, 0, 0),
        LASER(Upgrade.ULT_LASER, 21.8, 6, 20, 900, 0, 0, 0),
        GATLING(Upgrade.ULT_GATLING, 36, 7, 18, 900, 0, 0, 0),
        RPG(Upgrade.ULT_RPG, 230, 60, 0.9, 600, 9, 230, 0),
        SNIPER(Upgrade.ULT_SNIPER, 450, 80, 1.1, 1500, 0, 0, 0),
        KATANA(Upgrade.ULT_KATANA, 0, 70, 1, 0, 3, 320, 15.4);
        final Upgrade upgrade;
        final double enemyDamage, playerDamage, fireRate, range, areaRadius, areaDamage, dashDistance;
        Secondary(Upgrade upgrade, double enemyDamage, double playerDamage, double fireRate, double range,
                  double areaRadius, double areaDamage, double dashDistance) {
            this.upgrade = upgrade; this.enemyDamage = enemyDamage; this.playerDamage = playerDamage;
            this.fireRate = fireRate; this.range = range; this.areaRadius = areaRadius;
            this.areaDamage = areaDamage; this.dashDistance = dashDistance;
        }
        double intervalMs() { return 1000.0 / fireRate; }
        /** The weapon-only upgrade line, or null for weapons without one. */
        Upgrade mastery() {
            return switch (this) {
                case LASER -> Upgrade.MASTER_LASER; case GATLING -> Upgrade.MASTER_GATLING;
                case RPG -> Upgrade.MASTER_RPG; case KATANA -> Upgrade.MASTER_KATANA;
                case SNIPER -> Upgrade.MASTER_SNIPER;
                default -> null;
            };
        }
        /** Only the scoped rifle rewards a shot through the enemy weak point. */
        boolean hitsWeakPoints() { return this == SNIPER; }
    }
    /** The secondary weapon as this player actually wields it, with mastery and reload upgrades applied. */
    record SecondaryStats(Secondary weapon, double enemyDamage, double areaRadius, double areaDamage,
                          double dashDistance, double intervalMs, long dashInvulnerableMs) {}
    static final long KATANA_DASH_MS = 160, KATANA_MASTER_INVULNERABLE_MS = 200;
    record Offer(String offerId, List<String> options) {}
    record Stats(double maxHealth, double regeneration, double armor, double pickupRadius,
                 double rifleDamage, double pistolDamage, double fireRateMultiplier, double reloadMultiplier,
                 double moveSpeedMultiplier, double bodyScale, double blinkDistance, double blinkCooldownMs,
                 String secondaryWeapon, double grenadeDamage, double grenadeRadius, int maxGrenades, int grenades,
                 double recoilMultiplier, double energyRegenMultiplier, double dashDistance, double weakPointScale,
                 double pvpDamageTaken) {}
    record Snapshot(int level, int experience, int experienceToNext, int pendingChoices,
                    Map<String, Integer> upgradeRanks, Offer offer, long revision, Stats stats,
                    long shieldCooldownMs, long shieldRemainingMs) {}
    static final int BASE_GRENADES = 2;
    // Damage upgrades now count against players too, so health grows faster to keep fights from ending in one burst.
    static final int VITALITY_PER_RANK = 40;
    private int level = 1, experience, pendingChoices;
    private int grenades = BASE_GRENADES;
    private long revision;
    private final EnumMap<Upgrade, Integer> ranks = new EnumMap<>(Upgrade.class);
    private Offer offer;
    long lastTickAt = -1, nextArcAt, nextPulseAt, shieldUntil, shieldReadyAt, dashInvulnerableUntil;
    private long requestAt = -1;
    private int requestTokens = 10;
    Random random = new Random();

    void resetOnDeath() {
        level = 1; experience = 0; pendingChoices = 0;
        ranks.clear(); offer = null; revision++;
        grenades = BASE_GRENADES;
        lastTickAt = -1; nextArcAt = 0; nextPulseAt = 0;
        shieldUntil = 0; shieldReadyAt = 0; dashInvulnerableUntil = 0;
    }

    int level() { return level; }
    int rank(Upgrade id) { return ranks.getOrDefault(id, 0); }
    int required() { return level == MAX_LEVEL ? 0 : 20 + 10 * (level - 1); }
    int maxGrenades() { return BASE_GRENADES + rank(Upgrade.GRENADE_POWER) / 2; }
    boolean useGrenade() {
        if (grenades == 0) return false;
        grenades--; revision++; return true;
    }
    boolean refillGrenades() {
        if (grenades >= maxGrenades()) return false;
        grenades = maxGrenades(); revision++; return true;
    }
    /** A larger pouch arrives with its new slots filled; a smaller one drops the excess. */
    private void resizeGrenadePouch(int previousMax) {
        grenades = Math.max(0, Math.min(maxGrenades(), grenades + Math.max(0, maxGrenades() - previousMax)));
    }
    Secondary secondary() {
        for (Secondary weapon : Secondary.values()) if (weapon.upgrade != null && rank(weapon.upgrade) > 0) return weapon;
        return Secondary.PISTOL;
    }
    private int mastery() {
        Upgrade line = secondary().mastery();
        return line == null ? 0 : rank(line);
    }
    /** The sniper line widens the weak point its scope reveals. */
    double weakPointScale() { return secondary() == Secondary.SNIPER ? 1 + .2 * mastery() : 1; }
    private double reloadMultiplier() { return 1 - .08 * rank(Upgrade.QUICK_RELOAD); }
    SecondaryStats secondaryStats() {
        Secondary weapon = secondary();
        int m = mastery();
        return switch (weapon) {
            case PISTOL -> new SecondaryStats(weapon, 45 * (1 + .2 * rank(Upgrade.PISTOL_POWER)), 0, 0, 0, weapon.intervalMs(), 0);
            case LASER, GATLING -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .1 * m), 0, 0, 0, weapon.intervalMs(), 0);
            case RPG -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .05 * m), weapon.areaRadius * (1 + .1 * m),
                    weapon.areaDamage * (1 + .05 * m), 0, weapon.intervalMs(), 0);
            // The blade has no magazine: the reload upgrade shortens its reuse time instead.
            case KATANA -> new SecondaryStats(weapon, 0, weapon.areaRadius, weapon.areaDamage * (1 + .15 * m),
                    weapon.dashDistance * (1 + .08 * m), weapon.intervalMs() * reloadMultiplier(),
                    m == Upgrade.MASTER_KATANA.maxRank ? KATANA_MASTER_INVULNERABLE_MS : 0);
            case SNIPER -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .1 * m), 0, 0, 0, weapon.intervalMs(), 0);
            default -> new SecondaryStats(weapon, weapon.enemyDamage, weapon.areaRadius, weapon.areaDamage,
                    weapon.dashDistance, weapon.intervalMs(), 0);
        };
    }
    /** Damage upgrades count against players in the same proportion as against enemies. */
    double riflePlayerDamage() { return PvpBalance.RIFLE_DAMAGE * (1 + .15 * rank(Upgrade.RIFLE_POWER)); }
    /** Share of another player's hit that still lands on this player after armor. */
    double pvpDamageTaken() { return PvpBalance.DAMAGE_SCALE * (1 - PvpBalance.ARMOR_REDUCTION_PER_RANK * rank(Upgrade.ARMOR)); }
    double secondaryPlayerDamage() {
        Secondary weapon = secondary();
        int m = mastery();
        return weapon.playerDamage * switch (weapon) {
            case PISTOL -> 1 + .2 * rank(Upgrade.PISTOL_POWER);
            case RPG -> 1 + .05 * m;
            case KATANA -> 1 + .15 * m;
            default -> 1 + .1 * m;
        };
    }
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
        boolean hasCapstone = secondary() != Secondary.PISTOL;
        List<String> eligible = new ArrayList<>(), capstones = new ArrayList<>();
        for (Upgrade id : Upgrade.values()) {
            if ("capstone".equals(id.category)) {
                // A mastered rifle unlocks one final secondary weapon; the first pick is final.
                if (!hasCapstone && rank(Upgrade.RIFLE_POWER) == Upgrade.RIFLE_POWER.maxRank) capstones.add(id.name());
                continue;
            }
            // Capstone damage is fixed, so pistol ranks would be a dead pick afterwards.
            if (hasCapstone && id == Upgrade.PISTOL_POWER) continue;
            if ("mastery".equals(id.category) && id != secondary().mastery()) continue;
            long occupied = ranks.keySet().stream().filter(key -> key.category.equals(id.category)).count();
            int slots = switch (id.category) { case "weapon" -> 3; case "passive" -> 6; case "active" -> 1; default -> 99; };
            if (rank(id) < id.maxRank && (rank(id) > 0 || occupied < slots)) eligible.add(id.name());
        }
        Collections.shuffle(eligible, random);
        List<String> options = new ArrayList<>(eligible.subList(0, Math.min(3, eligible.size())));
        // Once every ranked upgrade is taken the capstone no longer depends on the roll.
        if (!capstones.isEmpty() && (options.isEmpty() || random.nextDouble() < CAPSTONE_CHANCE)) {
            String capstone = capstones.get(random.nextInt(capstones.size()));
            if (options.size() == 3) options.set(2, capstone); else options.add(capstone);
        }
        offer = new Offer(UUID.randomUUID().toString(), options.isEmpty() ? List.of("HEAL") : List.copyOf(options));
    }
    String select(String offerId, String id, long expectedRevision) {
        if (offer == null || !offer.offerId().equals(offerId)) return "STALE_OFFER";
        if (expectedRevision != revision) return "STALE_STATE";
        if (!offer.options().contains(id)) return "INVALID_CHOICE";
        int pouch = maxGrenades();
        if (!"HEAL".equals(id)) ranks.merge(Upgrade.valueOf(id), 1, Integer::sum);
        resizeGrenadePouch(pouch);
        pendingChoices--; revision++; offer = null; ensureOffer();
        return "OK";
    }
    /** Development shortcut around the offer flow; the socket handler admits it for development-mode users only. */
    boolean debugSetRank(String id, int rank) {
        Upgrade upgrade;
        try { upgrade = Upgrade.valueOf(id); } catch (IllegalArgumentException unknown) { return false; }
        int next = Math.max(0, Math.min(upgrade.maxRank, rank));
        // Only one capstone can hold the secondary slot.
        if ("capstone".equals(upgrade.category) && next > 0) ranks.keySet().removeIf(key -> "capstone".equals(key.category));
        int pouch = maxGrenades();
        if (next == 0) ranks.remove(upgrade); else ranks.put(upgrade, next);
        resizeGrenadePouch(pouch);
        revision++; offer = null; ensureOffer();
        return true;
    }
    Stats stats() {
        SecondaryStats secondary = secondaryStats();
        int blink = rank(Upgrade.BLINK);
        // The gatling line also steadies the gun, on top of the general recoil upgrade.
        double recoil = (1 - .15 * rank(Upgrade.RECOIL_CONTROL)) * (secondary.weapon() == Secondary.GATLING ? 1 - .15 * mastery() : 1);
        // Laser energy counts as its reload, so the reload upgrade speeds it up as well.
        double energyRegen = (secondary.weapon() == Secondary.LASER ? 1 + .25 * mastery() : 1) / reloadMultiplier();
        return new Stats(100 + VITALITY_PER_RANK * rank(Upgrade.VITALITY), rank(Upgrade.REGENERATION), rank(Upgrade.ARMOR),
                3.5 * (1 + .2 * rank(Upgrade.MAGNET)), 25 * (1 + .15 * rank(Upgrade.RIFLE_POWER)),
                secondary.enemyDamage(),
                1 + .1 * rank(Upgrade.RAPID_FIRE), reloadMultiplier(),
                1 + .08 * rank(Upgrade.SWIFT), 1 - .08 * rank(Upgrade.SHRINK),
                blink == 0 ? 0 : 5 + blink, blink == 0 ? 0 : 6500 - 500 * blink,
                secondary.weapon().name(),
                250 * (1 + .25 * rank(Upgrade.GRENADE_POWER)), 7 * (1 + .1 * rank(Upgrade.GRENADE_POWER)),
                maxGrenades(), grenades, recoil, energyRegen, secondary.dashDistance(), weakPointScale(), pvpDamageTaken());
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
