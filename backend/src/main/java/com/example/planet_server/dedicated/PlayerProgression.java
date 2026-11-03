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
        QUICK_RELOAD("firearm"), EXTENDED_MAGAZINE("firearm"), SHIELD("active"),
        SWIFT("passive"), SHRINK("passive"), BLINK("mobility"), GRENADE_POWER("firearm"),
        RECOIL_CONTROL("firearm", 3),
        // Rewards for kills: a little health, and a short speed boost that stacks per kill.
        KILL_HEAL("passive"), KILL_RUSH("passive"),
        // Grenade paths: any of the four keeps the basic blast and adds one effect; picking one closes the rest.
        GRENADE_FIRE("grenade", 3), GRENADE_FLASH("grenade", 3), GRENADE_FROST("grenade", 3), GRENADE_BLAST("grenade", 3),
        // Offered only while the matching capstone weapon holds the secondary slot.
        MASTER_LASER("mastery", 3), MASTER_GATLING("mastery", 3), MASTER_RPG("mastery", 3), MASTER_KATANA("mastery", 3),
        MASTER_SNIPER("mastery", 3),
        // Each capstone weapon offers two paths; taking one closes the other for the rest of the run.
        MASTER_LASER_OVERLOAD("path", 3), MASTER_LASER_FOCUS("path", 3),
        MASTER_GATLING_INCENDIARY("path", 3), MASTER_GATLING_FRENZY("path", 3),
        MASTER_RPG_INFERNO("path", 3), MASTER_RPG_JUMP("path", 3),
        MASTER_SNIPER_RELOAD("path", 3), MASTER_SNIPER_PIERCE("path", 3),
        MASTER_KATANA_GAMBLER("path", 3), MASTER_KATANA_WAVE("path", 3),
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
        SNIPER(Upgrade.ULT_SNIPER, 450, 100, 1.1, 1500, 0, 0, 0),
        KATANA(Upgrade.ULT_KATANA, 0, 70, 1 / 1.5, 0, 3, 320, 15.4);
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
        /** The two mutually exclusive paths of this weapon; empty for the pistol. */
        List<Upgrade> paths() {
            return switch (this) {
                case LASER -> List.of(Upgrade.MASTER_LASER_OVERLOAD, Upgrade.MASTER_LASER_FOCUS);
                case GATLING -> List.of(Upgrade.MASTER_GATLING_INCENDIARY, Upgrade.MASTER_GATLING_FRENZY);
                case RPG -> List.of(Upgrade.MASTER_RPG_INFERNO, Upgrade.MASTER_RPG_JUMP);
                case SNIPER -> List.of(Upgrade.MASTER_SNIPER_RELOAD, Upgrade.MASTER_SNIPER_PIERCE);
                case KATANA -> List.of(Upgrade.MASTER_KATANA_GAMBLER, Upgrade.MASTER_KATANA_WAVE);
                default -> List.of();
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
                 double pvpDamageTaken, double magazineSizeMultiplier) {}
    record Snapshot(int level, int experience, int experienceToNext, int pendingChoices,
                    Map<String, Integer> upgradeRanks, Offer offer, long revision, Stats stats,
                    long shieldCooldownMs, long shieldRemainingMs, long rocketJumpCooldownMs, DebugSettings debug) {}
    record DebugSettings(boolean invulnerable, double moveSpeedMultiplier) {}
    private boolean debugInvulnerable;
    private double debugMoveSpeedMultiplier = 1;

    boolean debugInvulnerable() { return debugInvulnerable; }
    void debugConfigure(boolean invulnerable, double speed) {
        if (debugInvulnerable == invulnerable && debugMoveSpeedMultiplier == speed) return;
        debugInvulnerable = invulnerable;
        debugMoveSpeedMultiplier = speed;
        revision++;
    }
    void debugAddLevels(int count) {
        for (int i = 0; i < count && level < MAX_LEVEL; i++) addExperience(required() - experience);
    }
    static final int BASE_GRENADES = 2;
    // Damage upgrades now count against players too, so health grows faster to keep fights from ending in one burst.
    static final int VITALITY_PER_RANK = 40;
    private int level = 1, experience, pendingChoices;
    private int grenades = BASE_GRENADES;
    private long revision;
    private final EnumMap<Upgrade, Integer> ranks = new EnumMap<>(Upgrade.class);
    private Offer offer;
    long lastTickAt = -1, nextArcAt, nextPulseAt, shieldUntil, shieldReadyAt, dashInvulnerableUntil;
    // Weapon path state. The gatling heat repeats the client gauge so the server knows when the gun overheats.
    private long laserFiredAt = Long.MIN_VALUE / 2, laserStreakFrom, gatlingFiredAt = Long.MIN_VALUE / 2;
    private double gatlingHeat;
    private boolean gatlingOverheated;
    long frenzyUntil, nextFrenzyTickAt, rocketJumpReadyAt;
    // Shield: a bubble that follows its owner and soaks up a fixed amount of damage until it breaks or times out.
    double shieldHp, shieldMaxHp;
    // Kill rush: stacks fall off together when no kill lands for a while.
    int rushStacks;
    long rushUntil;
    private long requestAt = -1;
    private int requestTokens = 10;
    Random random = new Random();

    void resetOnDeath() {
        debugInvulnerable = false; debugMoveSpeedMultiplier = 1;
        level = 1; experience = 0; pendingChoices = 0;
        ranks.clear(); offer = null; revision++;
        grenades = BASE_GRENADES;
        lastTickAt = -1; nextArcAt = 0; nextPulseAt = 0;
        shieldUntil = 0; shieldReadyAt = 0; dashInvulnerableUntil = 0;
        laserFiredAt = Long.MIN_VALUE / 2; laserStreakFrom = 0; gatlingFiredAt = Long.MIN_VALUE / 2;
        gatlingHeat = 0; gatlingOverheated = false; frenzyUntil = 0; nextFrenzyTickAt = 0; rocketJumpReadyAt = 0;
        shieldHp = 0; shieldMaxHp = 0; rushStacks = 0; rushUntil = 0;
    }

    // ---- Kill rewards. Values mirror the client catalog. ----
    static final long RUSH_DURATION_MS = 3000;
    static final double RUSH_SPEED_PER_STACK = .04;
    static double killHeal(int rank) { return 2 + 2 * rank; }
    static final double ELITE_KILL_HEAL_MULTIPLIER = 3;
    static int maxRushStacks(int rank) { return 2 + 2 * rank; }
    /** Adds one rush stack for a kill (or starts over after a lapse). Returns the stack count, 0 without the upgrade. */
    int noteKillRush(long now) {
        int rush = rank(Upgrade.KILL_RUSH);
        if (rush == 0) return 0;
        rushStacks = now < rushUntil ? Math.min(maxRushStacks(rush), rushStacks + 1) : 1;
        rushUntil = now + RUSH_DURATION_MS;
        return rushStacks;
    }

    // ---- Shield ----
    static final long SHIELD_DURATION_MS = 5000;
    static double shieldCapacity(int rank) { return 60 + 30 * rank; }
    static long shieldCooldownMs(int rank) { return 20000 - 1000L * rank; }
    boolean shieldUp(long now) { return now < shieldUntil && shieldHp > 0; }
    /** Takes what the shield can hold out of a hit and returns the rest. */
    double absorbShield(long now, double damage) {
        if (!shieldUp(now) || damage <= 0) return damage;
        double absorbed = Math.min(shieldHp, damage);
        shieldHp -= absorbed;
        if (shieldHp <= 1e-9) { shieldHp = 0; shieldUntil = 0; revision++; }
        return damage - absorbed;
    }

    // ---- Grenade paths ----
    static final List<Upgrade> GRENADE_PATHS = List.of(Upgrade.GRENADE_FIRE, Upgrade.GRENADE_FLASH, Upgrade.GRENADE_FROST, Upgrade.GRENADE_BLAST);
    /** The grenade path in use and its rank, or null. */
    Upgrade grenadePath() {
        for (Upgrade path : GRENADE_PATHS) if (rank(path) > 0) return path;
        return null;
    }
    static long grenadeFireDurationMs(int rank) { return 3000 + 1000L * rank; }
    static double grenadeFireDps(int rank) { return 30 + 15 * rank; }
    static double grenadeFirePlayerDps(int rank) { return 8 + 4 * rank; }
    static long grenadeFlashMs(int rank) { return 1000 + 500L * rank; }
    static double grenadeFrostSlow(int rank) { return .3 + .1 * rank; }
    static final long GRENADE_FROST_MS = 3000;
    static double grenadeBlastImpulse(int rank) { return 18 + 4 * rank; }
    static double grenadeBlastLift(int rank) { return 2.5 + .5 * rank; }
    static final long GRENADE_BLAST_AIR_MS = 900;
    /** Every upgrade that excludes this one: the other path of a weapon, or the other grenade paths. */
    static List<Upgrade> exclusiveWith(Upgrade id) {
        if (GRENADE_PATHS.contains(id)) return GRENADE_PATHS.stream().filter(other -> other != id).toList();
        Upgrade rival = rival(id);
        return rival == null ? List.of() : List.of(rival);
    }

    // ---- Weapon paths. Values mirror the client catalog. ----
    static final long LASER_STREAK_GAP_MS = 300, LASER_OVERLOAD_RAMP_MS = 2000;
    static final double GATLING_HEAT_PER_SHOT = .016, GATLING_COOL_PER_SECOND = .4, GATLING_RESUME_AT = .35;
    static final long GATLING_COOL_DELAY_MS = 350, FRENZY_TICK_MS = 250;
    static final double FRENZY_RADIUS = 5, ROCKET_JUMP_RADIUS = 5;

    /** Rank of a path upgrade, counted only while its weapon holds the secondary slot. */
    int path(Upgrade id) { return secondary().paths().contains(id) ? rank(id) : 0; }
    static Upgrade rival(Upgrade id) {
        for (Secondary weapon : Secondary.values()) {
            List<Upgrade> paths = weapon.paths();
            int index = paths.indexOf(id);
            if (index >= 0) return paths.get(1 - index);
        }
        return null;
    }
    /** Records one secondary shot for the laser streak and the gatling heat. Returns true when this shot starts a frenzy. */
    boolean noteSecondaryShot(long now) {
        Secondary weapon = secondary();
        if (weapon == Secondary.LASER) {
            if (now - laserFiredAt > LASER_STREAK_GAP_MS) laserStreakFrom = now;
            laserFiredAt = now;
            return false;
        }
        if (weapon != Secondary.GATLING) return false;
        coolGatling(now);
        gatlingFiredAt = now;
        gatlingHeat = Math.min(1, gatlingHeat + GATLING_HEAT_PER_SHOT);
        // Allow for float drift against the client gauge, which overheats at exactly 1.
        if (gatlingOverheated || gatlingHeat < .999) return false;
        gatlingOverheated = true;
        int frenzy = path(Upgrade.MASTER_GATLING_FRENZY);
        if (frenzy == 0) return false;
        frenzyUntil = now + frenzyDurationMs(frenzy);
        nextFrenzyTickAt = now;
        return true;
    }
    private void coolGatling(long now) {
        // An overheated gun cools at once; otherwise cooling waits for a short pause in fire.
        long idle = Math.max(0, now - gatlingFiredAt);
        long cooling = gatlingOverheated ? idle : Math.max(0, idle - GATLING_COOL_DELAY_MS);
        gatlingHeat = Math.max(0, gatlingHeat - GATLING_COOL_PER_SECOND * cooling / 1000.0);
        if (gatlingHeat <= GATLING_RESUME_AT) gatlingOverheated = false;
    }
    static long frenzyDurationMs(int rank) { return 2000 + 1000L * rank; }
    static double frenzyDps(int rank) { return 150 + 75 * rank; }
    static double frenzyPlayerDps(int rank) { return 30 + 15 * rank; }
    /** Laser damage factor from an unbroken stream: up to +25% per overload rank after two seconds. */
    double laserOverloadFactor(long now) {
        int overload = path(Upgrade.MASTER_LASER_OVERLOAD);
        if (overload == 0 || now - laserFiredAt > LASER_STREAK_GAP_MS) return 1;
        return 1 + .25 * overload * Math.min(1, (now - laserStreakFrom) / (double) LASER_OVERLOAD_RAMP_MS);
    }
    /** Half-angle of the focus beam's lock-on cone, in degrees; 0 without the path. */
    double laserFocusConeDeg() { int r = path(Upgrade.MASTER_LASER_FOCUS); return r == 0 ? 0 : 4 + 2 * r; }
    double laserFocusFactor() { return 1 + .05 * path(Upgrade.MASTER_LASER_FOCUS); }
    double incendiaryHitFactor() { return 1 + .08 * path(Upgrade.MASTER_GATLING_INCENDIARY); }
    double incendiaryBurn() { int r = path(Upgrade.MASTER_GATLING_INCENDIARY); return r == 0 ? 0 : 3 + 3 * r; }
    static long infernoDurationMs(int rank) { return 3000 + 1000L * rank; }
    static double infernoDps(int rank) { return 40 + 20 * rank; }
    static double infernoPlayerDps(int rank) { return 10 + 5 * rank; }
    static long rocketJumpCooldownMs(int rank) { return 8000 - 1500L * rank; }
    static double rocketJumpDamage(int rank) { return 120 + 60 * rank; }
    static double rocketJumpPlayerDamage(int rank) { return 30 + 10 * rank; }
    /** Starts the rocket jump cooldown; false when the path is missing or still cooling down. */
    boolean useRocketJump(long now) {
        int jump = path(Upgrade.MASTER_RPG_JUMP);
        if (jump == 0 || now < rocketJumpReadyAt) return false;
        rocketJumpReadyAt = now + rocketJumpCooldownMs(jump);
        return true;
    }
    double weakPointMultiplier() { return 3 + .25 * path(Upgrade.MASTER_SNIPER_RELOAD); }
    /** A player's head stays below the enemy multiplier: base sniper damage already one-shots base health. */
    double playerWeakPointMultiplier() { return 2 + .25 * path(Upgrade.MASTER_SNIPER_RELOAD); }
    /** Share of the target's armor the sniper mastery ignores; the full line ignores all of it. */
    double armorPenetration() { return secondary() == Secondary.SNIPER ? mastery() / (double) Upgrade.MASTER_SNIPER.maxRank : 0; }
    int pierceTargets() { return path(Upgrade.MASTER_SNIPER_PIERCE); }
    double pierceFactor() { return .6 + .1 * path(Upgrade.MASTER_SNIPER_PIERCE); }
    double critChance() { int r = path(Upgrade.MASTER_KATANA_GAMBLER); return r == 0 ? 0 : .15 + .1 * r; }
    static double waveRadius(int rank) { return 6 + rank; }
    static double waveDamage(int rank) { return 100 + 50 * rank; }
    static double wavePlayerDamage(int rank) { return 25 + 10 * rank; }

    int level() { return level; }
    int rank(Upgrade id) { return ranks.getOrDefault(id, 0); }
    int required() { return level == MAX_LEVEL ? 0 : 20; }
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
    /** Pistol ranks carry over to a capstone at half strength, since capstone damage starts much higher. */
    static final double PISTOL_POWER_PER_RANK = .2, CAPSTONE_POWER_PER_RANK = .1;
    private double secondaryPowerFactor() {
        return 1 + (secondary() == Secondary.PISTOL ? PISTOL_POWER_PER_RANK : CAPSTONE_POWER_PER_RANK) * rank(Upgrade.PISTOL_POWER);
    }
    SecondaryStats secondaryStats() {
        Secondary weapon = secondary();
        int m = mastery();
        double power = secondaryPowerFactor();
        return switch (weapon) {
            case PISTOL -> new SecondaryStats(weapon, 45 * power, 0, 0, 0, weapon.intervalMs(), 0);
            case LASER, GATLING -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .1 * m) * power, 0, 0, 0, weapon.intervalMs(), 0);
            case RPG -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .05 * m) * power, weapon.areaRadius * (1 + .1 * m),
                    weapon.areaDamage * (1 + .05 * m) * power, 0, weapon.intervalMs(), 0);
            // The blade has no magazine: the reload upgrade shortens its reuse time instead.
            case KATANA -> new SecondaryStats(weapon, 0, weapon.areaRadius, weapon.areaDamage * (1 + .15 * m) * power,
                    weapon.dashDistance * (1 + .08 * m), weapon.intervalMs() * reloadMultiplier(),
                    m == Upgrade.MASTER_KATANA.maxRank ? KATANA_MASTER_INVULNERABLE_MS : 0);
            case SNIPER -> new SecondaryStats(weapon, weapon.enemyDamage * (1 + .1 * m) * power, 0, 0, 0, weapon.intervalMs(), 0);
            default -> new SecondaryStats(weapon, weapon.enemyDamage, weapon.areaRadius, weapon.areaDamage,
                    weapon.dashDistance, weapon.intervalMs(), 0);
        };
    }
    /** Damage upgrades count against players in the same proportion as against enemies. */
    double riflePlayerDamage() { return PvpBalance.RIFLE_DAMAGE * (1 + .15 * rank(Upgrade.RIFLE_POWER)); }
    /** Share of another player's hit that still lands on this player after armor. */
    double pvpDamageTaken() { return pvpDamageTaken(0); }
    double pvpDamageTaken(double armorPenetration) {
        return PvpBalance.DAMAGE_SCALE * (1 - PvpBalance.ARMOR_REDUCTION_PER_RANK * rank(Upgrade.ARMOR) * (1 - armorPenetration));
    }
    double secondaryPlayerDamage() {
        Secondary weapon = secondary();
        int m = mastery();
        return weapon.playerDamage * secondaryPowerFactor() * switch (weapon) {
            case PISTOL -> 1;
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
            if ("mastery".equals(id.category) && id != secondary().mastery()) continue;
            if ("path".equals(id.category) && !secondary().paths().contains(id)) continue;
            if (exclusiveWith(id).stream().anyMatch(other -> rank(other) > 0)) continue;
            long occupied = ranks.keySet().stream().filter(key -> key.category.equals(id.category)).count();
            int slots = switch (id.category) { case "weapon" -> 3; case "passive" -> 6; case "active" -> 1; default -> 99; };
            if (rank(id) < id.maxRank && (rank(id) > 0 || occupied < slots)) eligible.add(id.name());
        }
        Collections.shuffle(eligible, random);
        List<String> options = new ArrayList<>(eligible.subList(0, Math.min(3, eligible.size())));
        if (!capstones.isEmpty() && options.size() < 3) {
            // Slots the ranked upgrades leave empty go to capstones, so a nearly exhausted catalog still offers a full choice.
            Collections.shuffle(capstones, random);
            for (String capstone : capstones) { if (options.size() == 3) break; options.add(capstone); }
        } else if (!capstones.isEmpty() && random.nextDouble() < CAPSTONE_CHANCE) {
            options.set(2, capstones.get(random.nextInt(capstones.size())));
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
        // Likewise only one path per weapon.
        if (next > 0) exclusiveWith(upgrade).forEach(ranks::remove);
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
                (1 + .08 * rank(Upgrade.SWIFT)) * debugMoveSpeedMultiplier, 1 - .08 * rank(Upgrade.SHRINK),
                blink == 0 ? 0 : 5 + blink, blink == 0 ? 0 : 6500 - 500 * blink,
                secondary.weapon().name(),
                250 * (1 + .25 * rank(Upgrade.GRENADE_POWER)), 7 * (1 + .1 * rank(Upgrade.GRENADE_POWER)),
                maxGrenades(), grenades, recoil, energyRegen, secondary.dashDistance(), weakPointScale(), pvpDamageTaken(), 1 + .2 * rank(Upgrade.EXTENDED_MAGAZINE));
    }
    boolean activateShield(long now) {
        int shield = rank(Upgrade.SHIELD);
        if (shield == 0 || now < shieldReadyAt) return false;
        shieldUntil = now + SHIELD_DURATION_MS;
        shieldMaxHp = shieldHp = shieldCapacity(shield);
        shieldReadyAt = now + shieldCooldownMs(shield);
        revision++; return true;
    }
    Snapshot snapshot(long now) {
        Map<String, Integer> named = new TreeMap<>();
        ranks.forEach((id, rank) -> named.put(id.name(), rank));
        return new Snapshot(level, experience, required(), pendingChoices, Map.copyOf(named), offer, revision, stats(),
                Math.max(0, shieldReadyAt - now), Math.max(0, shieldUntil - now), Math.max(0, rocketJumpReadyAt - now),
                new DebugSettings(debugInvulnerable, debugMoveSpeedMultiplier));
    }
}
