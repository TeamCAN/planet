package com.example.planet_server.dedicated;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;

class PlayerProgressionTest {
    @Test void extendedMagazineCanBeSelectedAndResetsOnDeath() {
        var p = new PlayerProgression();
        assertThat(p.stats().magazineSizeMultiplier()).isEqualTo(1);
        acquire(p, PlayerProgression.Upgrade.EXTENDED_MAGAZINE, 1);
        assertThat(p.stats().magazineSizeMultiplier()).isCloseTo(
                1 + .2 * p.rank(PlayerProgression.Upgrade.EXTENDED_MAGAZINE), org.assertj.core.data.Offset.offset(1e-9));
        p.debugSetRank("EXTENDED_MAGAZINE", 99);
        assertThat(p.rank(PlayerProgression.Upgrade.EXTENDED_MAGAZINE)).isEqualTo(5);
        assertThat(p.snapshot(0).stats().magazineSizeMultiplier()).isEqualTo(2);
        p.resetOnDeath();
        assertThat(p.stats().magazineSizeMultiplier()).isEqualTo(1);
        assertThat(p.rank(PlayerProgression.Upgrade.EXTENDED_MAGAZINE)).isZero();
    }

    @Test void deathResetsProgressionAndPreservesRevisionOrdering() throws Exception {
        var now = new java.util.concurrent.atomic.AtomicLong(10000);
        var runtime = new DedicatedRoomRuntime(now::get);
        runtime.createRoom("a");
        runtime.apply("a", "p", new com.example.planet_server.dedicated.dto.DedicatedNetworkMessage(
            "transform", CombatAuthorityTest.transform(0,500,0), "p"));
        java.util.Map<String, PlayerProgression> entries = CombatAuthorityTest.field(runtime, "a", "progression");
        var p = entries.get("p");
        acquire(p, PlayerProgression.Upgrade.SHIELD, 1);
        assertThat(p.activateShield(now.get())).isTrue();
        long revision = p.snapshot(now.get()).revision();
        runtime.requestPlayerDeath("a", "p");
        var reset = runtime.progressionState("a", "p").orElseThrow().state();
        assertThat(reset.level()).isEqualTo(1);
        assertThat(reset.experience()).isZero();
        assertThat(reset.pendingChoices()).isZero();
        assertThat(reset.offer()).isNull();
        assertThat(reset.upgradeRanks()).isEmpty();
        assertThat(reset.stats()).isEqualTo(new PlayerProgression().stats());
        assertThat(reset.shieldCooldownMs()).isZero();
        assertThat(reset.shieldRemainingMs()).isZero();
        assertThat(reset.revision()).isGreaterThan(revision);
        runtime.requestPlayerDeath("a", "p");
        assertThat(p.snapshot(now.get()).revision()).isEqualTo(reset.revision());
        now.addAndGet(1000);
        assertThat(runtime.requestPlayerRespawn("a", "p").orElseThrow().hp()).isEqualTo(100);
    }

    static void acquire(PlayerProgression p, PlayerProgression.Upgrade upgrade, int rank) {
        p.addExperience(Integer.MAX_VALUE);
        for (int i = 0; i < 90 && p.rank(upgrade) < rank; i++) {
            var s = p.snapshot(0);
            // Level 100 caps the picks; a test that needs more takes the rest directly.
            if (s.offer() == null) { p.debugSetRank(upgrade.name(), rank); break; }
            String id = s.offer().options().contains(upgrade.name()) ? upgrade.name() : s.offer().options().getFirst();
            assertThat(p.select(s.offer().offerId(), id, s.revision())).isEqualTo("OK");
        }
        assertThat(p.rank(upgrade)).isGreaterThanOrEqualTo(rank);
    }
    @Test void everyLevelRequiresTwentyExperienceUntilTheCap() {
        var p = new PlayerProgression();
        for (int level = 1; level < PlayerProgression.MAX_LEVEL; level++) {
            assertThat(p.snapshot(0).level()).isEqualTo(level);
            assertThat(p.snapshot(0).experienceToNext()).isEqualTo(20);
            p.addExperience(19);
            assertThat(p.snapshot(0).level()).isEqualTo(level);
            assertThat(p.snapshot(0).experience()).isEqualTo(19);
            p.addExperience(1);
            assertThat(p.snapshot(0).level()).isEqualTo(level + 1);
            assertThat(p.snapshot(0).experience()).isZero();
            assertThat(p.snapshot(0).pendingChoices()).isEqualTo(level);
        }
        assertThat(p.snapshot(0).experienceToNext()).isZero();
        p.addExperience(20);
        assertThat(p.snapshot(0).level()).isEqualTo(PlayerProgression.MAX_LEVEL);
        assertThat(p.snapshot(0).experience()).isZero();
        assertThat(p.snapshot(0).pendingChoices()).isEqualTo(99);
    }
    @Test void fixedExperienceCarriesAcrossMultipleLevels() {
        var p = new PlayerProgression();
        p.addExperience(15);
        p.addExperience(50);
        assertThat(p.snapshot(0).level()).isEqualTo(4);
        assertThat(p.snapshot(0).experience()).isEqualTo(5);
        assertThat(p.snapshot(0).experienceToNext()).isEqualTo(20);
        assertThat(p.snapshot(0).pendingChoices()).isEqualTo(3);
    }
    @Test void experienceCarriesAcrossLevelsAndCapsWithoutOverflow() {
        var p = new PlayerProgression();
        p.addExperience(19);
        assertThat(p.snapshot(0).level()).isEqualTo(1);
        p.addExperience(1);
        assertThat(p.snapshot(0).experience()).isZero();
        assertThat(p.snapshot(0).pendingChoices()).isEqualTo(1);
        var q = new PlayerProgression(); q.addExperience(15); q.addExperience(40);
        assertThat(q.snapshot(0).level()).isEqualTo(3);
        assertThat(q.snapshot(0).experience()).isEqualTo(15);
        assertThat(q.snapshot(0).pendingChoices()).isEqualTo(2);
        q.addExperience(Integer.MAX_VALUE); q.addExperience(Integer.MAX_VALUE);
        assertThat(q.snapshot(0).level()).isEqualTo(100);
        assertThat(q.snapshot(0).experienceToNext()).isZero();
        assertThat(q.snapshot(0).pendingChoices()).isEqualTo(99);
        assertThat(q.snapshot(0).experience()).isZero();
    }
    @Test void offersAreStableDistinctAndCannotBeForgedOrReplayed() {
        var p = new PlayerProgression();
        assertThat(p.select("fake", "HEAL", 0)).isEqualTo("STALE_OFFER");
        p.addExperience(20);
        var before = p.snapshot(0);
        assertThat(before.offer().options()).hasSize(3).doesNotHaveDuplicates();
        p.addExperience(10);
        assertThat(p.snapshot(0).offer()).isEqualTo(before.offer());
        String id = before.offer().options().getFirst();
        assertThat(p.select(before.offer().offerId(), id, before.revision())).isEqualTo("STALE_STATE");
        var current = p.snapshot(0);
        assertThat(p.select(current.offer().offerId(), "FORGED", current.revision())).isEqualTo("INVALID_CHOICE");
        assertThat(p.select(current.offer().offerId(), id, current.revision())).isEqualTo("OK");
        assertThat(p.select(current.offer().offerId(), id, current.revision())).isEqualTo("STALE_OFFER");
        assertThat(p.snapshot(0).pendingChoices()).isZero();
    }
    @Test void maxRanksAreExcludedAndExhaustedCatalogOffersRepeatableHeal() {
        var p = new PlayerProgression(); p.random = capstoneRoll(1, 0); p.addExperience(Integer.MAX_VALUE);
        // Eight passives compete for six slots: fill the slots with the stat passives this test checks.
        for (String passive : List.of("REGENERATION", "VITALITY", "ARMOR", "MAGNET", "SWIFT", "SHRINK")) p.debugSetRank(passive, 1);
        boolean sawTwo = false, sawOne = false, sawFilled = false;
        // Every ranked upgrade the slots allow, until only the unlocked capstone is left; the roll never succeeds here.
        for (int i = 0; i < 120 && !p.snapshot(0).offer().options().stream().allMatch(id -> id.startsWith("ULT_")); i++) {
            var s = p.snapshot(0);
            if (s.offer().options().size() == 2) sawTwo = true;
            if (s.offer().options().size() == 1) sawOne = true;
            // Once the rifle is mastered, a short offer is topped up with capstones instead of shrinking.
            if (s.offer().options().stream().anyMatch(id -> id.startsWith("ULT_"))) { sawFilled = true; assertThat(s.offer().options()).hasSize(3); }
            for (String id : s.offer().options())
                if (!id.startsWith("ULT_")) assertThat(s.upgradeRanks().getOrDefault(id, 0)).isLessThan(PlayerProgression.Upgrade.valueOf(id).maxRank);
            assertThat(p.select(s.offer().offerId(), s.offer().options().getFirst(), s.revision())).isEqualTo("OK");
        }
        assertThat(sawFilled || (sawTwo && sawOne)).isTrue();
        assertThat(p.snapshot(0).upgradeRanks()).allSatisfy((id, rank) ->
                assertThat(rank).isEqualTo(PlayerProgression.Upgrade.valueOf(id).maxRank));
        // The kill passives found no slot, and exactly one grenade path was taken.
        assertThat(p.snapshot(0).upgradeRanks()).doesNotContainKeys("KILL_HEAL", "KILL_RUSH");
        assertThat(PlayerProgression.GRENADE_PATHS.stream().filter(path -> p.rank(path) > 0)).hasSize(1);
        assertThat(p.stats().recoilMultiplier()).isEqualTo(1 - .15 * 3);
        assertThat(p.stats().maxHealth()).isEqualTo(300);
        assertThat(p.stats().rifleDamage()).isEqualTo(43.75);
        assertThat(p.stats().pistolDamage()).isEqualTo(90);
        assertThat(p.stats().reloadMultiplier()).isEqualTo(.6);
        assertThat(p.stats().fireRateMultiplier()).isEqualTo(1.5);
        assertThat(p.stats().moveSpeedMultiplier()).isEqualTo(1.4);
        assertThat(p.stats().bodyScale()).isEqualTo(.6);
        assertThat(p.stats().blinkDistance()).isEqualTo(10);
        assertThat(p.stats().blinkCooldownMs()).isEqualTo(4000);
        assertThat(p.stats().grenadeDamage()).isEqualTo(562.5);
        assertThat(p.stats().grenadeRadius()).isEqualTo(10.5);
        assertThat(p.stats().maxGrenades()).isEqualTo(4);
        assertThat(p.stats().grenades()).isEqualTo(4); // each new pouch slot arrives filled
        // With nothing else left, the unlocked capstones fill a full offer of three without a roll.
        var s = p.snapshot(0);
        assertThat(s.offer().options()).hasSize(3).allMatch(id -> id.startsWith("ULT_")).doesNotHaveDuplicates();
        if (s.offer().options().contains("ULT_LASER")) p.select(s.offer().offerId(), "ULT_LASER", s.revision());
        else p.debugSetRank("ULT_LASER", 1);
        // The weapon line and both paths open only for the weapon in hand, three ranks deep.
        s = p.snapshot(0);
        assertThat(s.offer().options()).containsExactlyInAnyOrder("MASTER_LASER", "MASTER_LASER_OVERLOAD", "MASTER_LASER_FOCUS");
        p.select(s.offer().offerId(), "MASTER_LASER_FOCUS", s.revision());
        // Taking one path closes the other for good.
        for (int i = 0; i < 5; i++) {
            s = p.snapshot(0);
            assertThat(s.offer().options()).doesNotContain("MASTER_LASER_OVERLOAD")
                    .containsAnyOf("MASTER_LASER", "MASTER_LASER_FOCUS");
            p.select(s.offer().offerId(), s.offer().options().contains("MASTER_LASER") ? "MASTER_LASER" : "MASTER_LASER_FOCUS", s.revision());
        }
        assertThat(p.rank(PlayerProgression.Upgrade.MASTER_LASER_FOCUS)).isEqualTo(3);
        // Mastery +30%, and the five pistol ranks carry over at +10% each.
        assertThat(p.stats().pistolDamage()).isCloseTo(21.8 * 1.3 * 1.5, org.assertj.core.data.Offset.offset(1e-9));
        assertThat(p.stats().energyRegenMultiplier()).isCloseTo(1.75 / .6, org.assertj.core.data.Offset.offset(1e-9));
        s = p.snapshot(0);
        assertThat(s.offer().options()).containsExactly("HEAL");
        p.select(s.offer().offerId(), "HEAL", s.revision());
        assertThat(p.snapshot(0).offer().options()).containsExactly("HEAL");
    }
    /** A roll source whose capstone chance and capstone index are fixed; shuffles stay valid permutations. */
    static java.util.Random capstoneRoll(double chanceRoll, int index) {
        return new java.util.Random() {
            @Override public double nextDouble() { return chanceRoll; }
            @Override public int nextInt(int bound) { return Math.min(index, bound - 1); }
        };
    }
    /** Masters the rifle and takes the given capstone through the normal offer path. */
    static void capstone(PlayerProgression p, PlayerProgression.Upgrade weapon) {
        p.random = capstoneRoll(1, 0);
        acquire(p, PlayerProgression.Upgrade.RIFLE_POWER, 5);
        p.random = capstoneRoll(0, weapon.ordinal() - PlayerProgression.Upgrade.ULT_LASER.ordinal());
        var stale = p.snapshot(0);
        assertThat(p.select(stale.offer().offerId(), stale.offer().options().getFirst(), stale.revision())).isEqualTo("OK");
        var s = p.snapshot(0);
        assertThat(s.offer().options()).anyMatch(id -> id.startsWith("ULT_"));
        // A nearly exhausted catalog fills the offer with shuffled capstones, so the wanted one may not be on the table.
        if (s.offer().options().contains(weapon.name())) assertThat(p.select(s.offer().offerId(), weapon.name(), s.revision())).isEqualTo("OK");
        else p.debugSetRank(weapon.name(), 1);
        // Random picks on the way may include pistol ranks, which now scale the capstone; tests start from base damage.
        p.debugSetRank("PISTOL_POWER", 0);
    }
    @Test void capstoneNeedsMasteredRifleAndIsFinal() {
        var p = new PlayerProgression(); p.random = capstoneRoll(0, 2); p.addExperience(Integer.MAX_VALUE);
        // The roll always succeeds, yet nothing is offered before the rifle is mastered.
        for (int i = 0; i < 20 && p.rank(PlayerProgression.Upgrade.RIFLE_POWER) < 5; i++) {
            var s = p.snapshot(0);
            assertThat(s.offer().options()).noneMatch(id -> id.startsWith("ULT_"));
            String id = s.offer().options().contains("RIFLE_POWER") ? "RIFLE_POWER" : s.offer().options().getFirst();
            p.select(s.offer().offerId(), id, s.revision());
        }
        capstone(p, PlayerProgression.Upgrade.ULT_RPG);
        assertThat(p.stats().secondaryWeapon()).isEqualTo("RPG");
        assertThat(p.stats().pistolDamage()).isEqualTo(230);
        assertThat(p.secondary().intervalMs()).isEqualTo(1000 / .9);
        assertThat(p.secondary().areaRadius).isEqualTo(9);
        for (int i = 0; i < 20; i++) {
            var s = p.snapshot(0);
            assertThat(s.offer().options()).noneMatch(id -> id.startsWith("ULT_")
                    || (id.startsWith("MASTER_") && !id.startsWith("MASTER_RPG")));
            p.select(s.offer().offerId(), s.offer().options().getFirst(), s.revision());
        }
        p.resetOnDeath();
        assertThat(p.stats().secondaryWeapon()).isEqualTo("PISTOL");
    }
    @Test void pistolRanksCarryOverToTheCapstoneAtHalfStrength() {
        var p = new PlayerProgression();
        p.debugSetRank("PISTOL_POWER", 3);
        assertThat(p.stats().pistolDamage()).isCloseTo(45 * 1.6, org.assertj.core.data.Offset.offset(1e-9));
        p.debugSetRank("ULT_GATLING", 1);
        assertThat(p.stats().pistolDamage()).isCloseTo(36 * 1.3, org.assertj.core.data.Offset.offset(1e-9));
        assertThat(p.secondaryPlayerDamage()).isCloseTo(7 * 1.3, org.assertj.core.data.Offset.offset(1e-9));
        p.debugSetRank("ULT_KATANA", 1);
        assertThat(p.secondaryStats().areaDamage()).isCloseTo(320 * 1.3, org.assertj.core.data.Offset.offset(1e-9));
    }
    @Test void shieldUsesServerTimeAndRequestBudgetRefills() {
        var p = new PlayerProgression();
        assertThat(p.activateShield(1000)).isFalse();
        acquire(p, PlayerProgression.Upgrade.SHIELD, 1);
        assertThat(p.activateShield(1000)).isTrue();
        assertThat(p.activateShield(1001)).isFalse();
        assertThat(p.snapshot(1000).shieldCooldownMs()).isEqualTo(PlayerProgression.shieldCooldownMs(1));
        assertThat(p.snapshot(1000 + PlayerProgression.SHIELD_DURATION_MS).shieldRemainingMs()).isZero();
        assertThat(p.activateShield(1000 + PlayerProgression.shieldCooldownMs(1))).isTrue();
        for (int i = 0; i < 10; i++) assertThat(p.allowRequest(100)).isTrue();
        assertThat(p.allowRequest(100)).isFalse();
        assertThat(p.allowRequest(300)).isTrue();
    }
}
