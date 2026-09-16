package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;

class PlayerProgressionTest {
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
        for (int i = 0; i < 60 && p.rank(upgrade) < rank; i++) {
            var s = p.snapshot(0);
            String id = s.offer().options().contains(upgrade.name()) ? upgrade.name() : s.offer().options().getFirst();
            assertThat(p.select(s.offer().offerId(), id, s.revision())).isEqualTo("OK");
        }
        assertThat(p.rank(upgrade)).isGreaterThanOrEqualTo(rank);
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
        assertThat(q.snapshot(0).experience()).isEqualTo(5);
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
        var p = new PlayerProgression(); p.addExperience(Integer.MAX_VALUE);
        boolean sawTwo = false, sawOne = false;
        for (int i = 0; i < 55; i++) {
            var s = p.snapshot(0);
            if (s.offer().options().size() == 2) sawTwo = true;
            if (s.offer().options().size() == 1) sawOne = true;
            for (String id : s.offer().options()) assertThat(s.upgradeRanks().getOrDefault(id, 0)).isLessThan(5);
            assertThat(p.select(s.offer().offerId(), s.offer().options().getFirst(), s.revision())).isEqualTo("OK");
        }
        assertThat(sawTwo).isTrue(); assertThat(sawOne).isTrue();
        var s = p.snapshot(0);
        assertThat(s.offer().options()).containsExactly("HEAL");
        p.select(s.offer().offerId(), "HEAL", s.revision());
        assertThat(p.snapshot(0).offer().options()).containsExactly("HEAL");
        assertThat(p.snapshot(0).upgradeRanks().values()).allMatch(rank -> rank == 5);
        assertThat(p.stats().maxHealth()).isEqualTo(200);
        assertThat(p.stats().rifleDamage()).isEqualTo(43.75);
        assertThat(p.stats().pistolDamage()).isEqualTo(90);
        assertThat(p.stats().reloadMultiplier()).isEqualTo(.6);
        assertThat(p.stats().fireRateMultiplier()).isEqualTo(1.5);
    }
    @Test void shieldUsesServerTimeAndRequestBudgetRefills() {
        var p = new PlayerProgression();
        assertThat(p.activateShield(1000)).isFalse();
        acquire(p, PlayerProgression.Upgrade.SHIELD, 1);
        assertThat(p.activateShield(1000)).isTrue();
        assertThat(p.activateShield(1001)).isFalse();
        assertThat(p.snapshot(1000).shieldCooldownMs()).isEqualTo(20000);
        assertThat(p.snapshot(21000).shieldRemainingMs()).isZero();
        assertThat(p.activateShield(21000)).isTrue();
        for (int i = 0; i < 10; i++) assertThat(p.allowRequest(100)).isTrue();
        assertThat(p.allowRequest(100)).isFalse();
        assertThat(p.allowRequest(300)).isTrue();
    }
}
