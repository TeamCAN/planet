package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLease;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLeaseState;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

class DedicatedSessionRegistryTest {
    @Test void autoMatchSeparatesPlanetsAndKeepsSamePlanetPeersTogether() {
        var store = new FakeStore();
        var registry = registry(store); registry.afterPropertiesSet();
        var snow = registry.autoJoin("snow-owner", "PLANET");
        var ember = registry.autoJoin("ember-owner", "EMBER_PLANET");
        assertThat(ember.sessionId()).isNotEqualTo(snow.sessionId());
        assertThat(ember.planet()).isEqualTo("EMBER_PLANET");
        assertThat(registry.autoJoin("ember-peer", "EMBER_PLANET").sessionId()).isEqualTo(ember.sessionId());
        assertThat(registry.autoJoin("snow-peer", "PLANET").sessionId()).isEqualTo(snow.sessionId());
        assertThat(store.records.get(ember.sessionId()).getPlanet()).isEqualTo("EMBER_PLANET");
        registry.leave("ember-peer", ember.sessionId());
        assertThat(registry.planetOf(ember.sessionId())).isEqualTo("EMBER_PLANET");
    }

    @Test void explicitJoinCannotCrossPlanetsOrChangeMembership() {
        var registry = registry(new FakeStore()); registry.afterPropertiesSet();
        var ember = registry.create("owner", new DedicatedCreateSessionPayload("Ember", 8, false, false, null, "EMBER_PLANET"));
        assertThatThrownBy(() -> registry.join("snow-player", ember.sessionId(), null, "PLANET"))
                .isInstanceOf(DedicatedSessionException.class).hasMessage("Session belongs to another planet.");
        assertThat(registry.list().getFirst().members()).containsExactly("owner");
        assertThat(registry.join("ember-player", ember.sessionId(), null, "EMBER_PLANET").planet()).isEqualTo("EMBER_PLANET");
    }

    @Test void invalidPlanetDoesNotCreateSession() {
        var registry = registry(new FakeStore()); registry.afterPropertiesSet();
        assertThatThrownBy(() -> registry.autoJoin("player", "PLANET_SELECT")).isInstanceOf(DedicatedSessionException.class);
        assertThat(registry.list()).isEmpty();
    }


    @Test void blockedMutationDoesNotBlockAnotherSessionAndSameSessionCacheStaysOrdered() throws Exception {
        FakeStore store = new FakeStore();
        DedicatedSessionRegistry registry = registry(store); registry.afterPropertiesSet();
        var first = registry.create("owner-a", new DedicatedCreateSessionPayload("A", 4, false, false, null));
        var second = registry.create("owner-b", new DedicatedCreateSessionPayload("B", 4, false, false, null));
        var entered = new CountDownLatch(1); var release = new CountDownLatch(1);
        store.beforeTransaction = () -> {
            if (!Thread.currentThread().getName().equals("blocked-session")) return;
            entered.countDown();
            try { if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("transaction timed out"); }
            catch (InterruptedException error) { throw new IllegalStateException(error); }
        };
        var pool = Executors.newFixedThreadPool(3);
        try {
            var slow = pool.submit(() -> { Thread.currentThread().setName("blocked-session"); return registry.join("guest-a", first.sessionId(), null); });
            assertThat(entered.await(2, TimeUnit.SECONDS)).isTrue();
            var fast = pool.submit(() -> registry.join("guest-b", second.sessionId(), null));
            assertThat(fast.get(2, TimeUnit.SECONDS).members()).contains("owner-b", "guest-b");
            var leave = pool.submit(() -> registry.leave("guest-a", first.sessionId()));
            assertThatThrownBy(() -> leave.get(100, TimeUnit.MILLISECONDS)).isInstanceOf(java.util.concurrent.TimeoutException.class);
            release.countDown(); slow.get(2, TimeUnit.SECONDS); leave.get(2, TimeUnit.SECONDS);
            assertThat(registry.list().stream().filter(view -> view.sessionId().equals(first.sessionId())).findFirst().orElseThrow().members())
                    .containsExactly("owner-a");
        } finally { release.countDown(); pool.shutdownNow(); }
    }

	@Test
	void cacheReadsDoNotWaitForPendingStoreTransaction() throws Exception {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		var session = registry.create("player-a", new DedicatedCreateSessionPayload("Room", 4, false, false, null));
		CountDownLatch entered = new CountDownLatch(1), release = new CountDownLatch(1);
		store.beforeTransaction = () -> {
			entered.countDown();
			try { if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("test transaction timed out"); }
			catch (InterruptedException error) { Thread.currentThread().interrupt(); throw new IllegalStateException(error); }
		};
		var pool = Executors.newFixedThreadPool(2);
		try {
			var join = pool.submit(() -> registry.join("player-b", session.sessionId(), null));
			assertThat(entered.await(2, TimeUnit.SECONDS)).isTrue();
			var read = pool.submit(() -> {
				assertThat(registry.exists(session.sessionId())).isTrue();
				return registry.list();
			});
			assertThat(read.get(2, TimeUnit.SECONDS).getFirst().members()).containsExactly("player-a");
			release.countDown();
			join.get(2, TimeUnit.SECONDS);
			assertThat(registry.list().getFirst().members()).containsExactly("player-a", "player-b");
		} finally { release.countDown(); pool.shutdownNow(); }
	}

	@Test
	void afterPropertiesSetDoesNotRestoreLegacyMembership() {
		FakeStore store = new FakeStore();
		store.records.put("session-1", record("Hydrated", "player-a", 1000L));
		DedicatedSessionRegistry registry = registry(store);

		assertThat(registry.isReady()).isFalse();

		registry.afterPropertiesSet();

		assertThat(registry.isReady()).isTrue();
		assertThat(registry.list()).isEmpty();
	}

	@Test
	void sessionOperationsRejectBeforeRegistryIsReady() {
		DedicatedSessionRegistry registry = registry(new FakeStore());

		assertThatThrownBy(registry::list)
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated session registry is not ready");
		assertThatThrownBy(() -> registry.create("player-a", new DedicatedCreateSessionPayload("Room", 4, false, false, null)))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated session registry is not ready");
	}

	@Test
	void createPersistsSessionAndUpdatesCache() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();

		DedicatedSessionView view = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));

		assertThat(store.records).containsKey(view.sessionId());
		assertThat(registry.list()).extracting(DedicatedSessionView::sessionId).containsExactly(view.sessionId());
	}

	@Test
	void createUsesPersistedStoreTimestampsInCacheAndResponse() {
		FakeStore store = new FakeStore();
		store.nextCreatedAt = 1234L;
		store.nextUpdatedAt = 5678L;
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();

		DedicatedSessionView view = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));

		assertThat(view.createdAt()).isEqualTo(1234L);
		assertThat(view.updatedAt()).isEqualTo(5678L);
		assertThat(registry.list().getFirst().createdAt()).isEqualTo(1234L);
		assertThat(registry.list().getFirst().updatedAt()).isEqualTo(5678L);
	}

	@Test
	void joinAndLeaveUsePersistedStoreUpdatedAtInCacheAndResponse() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));

		store.nextUpdatedAt = 9000L;
		DedicatedSessionView joined = registry.join("player-b", created.sessionId(), null);

		assertThat(joined.updatedAt()).isEqualTo(9000L);
		assertThat(registry.list().getFirst().updatedAt()).isEqualTo(9000L);

		store.nextUpdatedAt = 9500L;
		registry.leave("player-b", created.sessionId());

		assertThat(registry.list().getFirst().updatedAt()).isEqualTo(9500L);
	}

	@Test
	void joinPersistsMemberAndKeepsPasswordHashInternal() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Private", 4, false, true, "secret"));

		DedicatedSessionView joined = registry.join("player-b", created.sessionId(), "secret");

		assertThat(joined.members()).containsExactly("player-a", "player-b");
		assertThat(store.records.get(created.sessionId()).getPasswordHash()).isNotEqualTo("secret");
		assertThat(store.records.get(created.sessionId()).getPasswordHash()).isNotBlank();
	}

	@Test
	void joinRejectsWrongPasswordAndFullSession() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Private", 1, false, true, "secret"));

		assertThatThrownBy(() -> registry.join("player-b", created.sessionId(), "wrong"))
				.isInstanceOfSatisfying(DedicatedSessionException.class,
						error -> assertThat(error.getCode()).isEqualTo(DedicatedSessionErrorCodes.SESSION_FORBIDDEN));

		assertThatThrownBy(() -> registry.join("player-b", created.sessionId(), "secret"))
				.isInstanceOfSatisfying(DedicatedSessionException.class,
						error -> assertThat(error.getCode()).isEqualTo(DedicatedSessionErrorCodes.SESSION_CONFLICT));
	}

	@Test
	void leaveDeletesEmptySession() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));

		registry.leave("player-a", created.sessionId());

		assertThat(store.records).doesNotContainKey(created.sessionId());
		assertThat(registry.list()).isEmpty();
		assertThat(registry.exists(created.sessionId())).isFalse();
	}

	@Test
	void joinTransactionFailureDoesNotMutateCache() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));
		store.failTransaction = true;

		assertThatThrownBy(() -> registry.join("player-b", created.sessionId(), null))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("store transaction failed");

		assertThat(registry.list().getFirst().members()).containsExactly("player-a");
	}

	@Test
	void leaveTransactionFailureDoesNotMutateCache() {
		FakeStore store = new FakeStore();
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		DedicatedSessionView created = registry.create("player-a",
				new DedicatedCreateSessionPayload("Room", 4, false, false, null));
		registry.join("player-b", created.sessionId(), null);
		store.failTransaction = true;

		assertThatThrownBy(() -> registry.leave("player-b", created.sessionId()))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("store transaction failed");

		assertThat(registry.list().getFirst().members()).containsExactly("player-a", "player-b");
	}

	@Test
	void autoJoinFallsBackToNextCandidateWhenFirstCandidateIsFullAtTransactionTime() {
		FakeStore store = new FakeStore();
		store.records.put("session-full", autoMatchRecord("Full", 2, 1000L, "player-a"));
		store.records.put("session-next", autoMatchRecord("Next", 2, 2000L, "player-b"));
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();
		store.records.get("session-full").setMemberIds(java.util.List.of("player-a", "player-c"));

		DedicatedSessionView joined = registry.autoJoin("player-new");

		assertThat(joined.sessionId()).isEqualTo("session-next");
		assertThat(joined.members()).containsExactly("player-b", "player-new");
	}

	@Test
	void autoJoinUsesCreatedAtAscendingWhenVacanciesTie() {
		FakeStore store = new FakeStore();
		store.records.put("session-later", autoMatchRecord("Later", 4, 2000L, "player-b"));
		store.records.put("session-earlier", autoMatchRecord("Earlier", 4, 1000L, "player-a"));
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();

		DedicatedSessionView joined = registry.autoJoin("player-new");

		assertThat(joined.sessionId()).isEqualTo("session-earlier");
	}

	@Test
	void autoJoinFillsSessionWithFewestVacanciesFirst() {
		FakeStore store = new FakeStore();
		store.records.put("session-emptier", autoMatchRecord("Emptier", 8, 1000L, "player-a"));
		store.records.put("session-fuller", autoMatchRecord("Fuller", 3, 2000L, "player-b", "player-c"));
		DedicatedSessionRegistry registry = registry(store);
		registry.afterPropertiesSet();

		DedicatedSessionView joined = registry.autoJoin("player-new");

		assertThat(joined.sessionId()).isEqualTo("session-fuller");
		assertThat(joined.members()).containsExactly("player-b", "player-c", "player-new");
	}

	@Test
	void storeFailureIsNotConvertedToEmptyListFallback() {
		FakeStore store = new FakeStore();
		store.failLoad = true;
		DedicatedSessionRegistry registry = registry(store);

		assertThatThrownBy(registry::afterPropertiesSet)
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("store unavailable");
	}

	@Test
	void afterPropertiesSetDeletesPreviousOwnerSessionsBeforeHydrate() {
		FakeStore store = new FakeStore();
		store.records.put("stale", ownedRecord("Stale", "previous-server"));
		store.records.put("active", ownedRecord("Active", "other-server"));
		FakeLease lease = new FakeLease("server-current", "previous-server");
		DedicatedSessionRegistry registry = registry(store, lease);

		registry.afterPropertiesSet();

		assertThat(store.deletedOwners).containsExactly("previous-server");
		assertThat(registry.list()).isEmpty();
		assertThat(lease.heartbeatStarted).isTrue();
	}

	@Test
	void afterPropertiesSetDoesNotReloadSessionsForPreviousOwnerCleanup() {
		FakeStore store = new FakeStore();
		store.records.put("stale", ownedRecord("Stale", "previous-server"));
		DedicatedSessionRegistry registry = registry(store, new FakeLease("server-current", "previous-server"));

		registry.afterPropertiesSet();

		assertThat(store.loadCount).isEqualTo(1);
	}

	@Test
	void afterPropertiesSetFiltersPreviousOwnerSessionsWhenCleanupFails() {
		FakeStore store = new FakeStore();
		store.records.put("stale", ownedRecord("Stale", "previous-server"));
		store.records.put("active", ownedRecord("Active", "other-server"));
		store.failDeleteByOwner = true;
		DedicatedSessionRegistry registry = registry(store, new FakeLease("server-current", "previous-server"));

		registry.afterPropertiesSet();

		assertThat(store.records).containsKeys("stale", "active");
		assertThat(registry.list()).isEmpty();
	}

	@Test
	void olderFiveMemberSessionCannotAppearOrBeJoinedAfterRestart() {
		FakeStore store = new FakeStore();
		DedicatedSessionRecord stale = autoMatchRecord("자동 세션", 8, 1000L, "a", "b", "c", "d", "e");
		stale.setOwnerServerId("two-restarts-ago");
		store.records.put("ghost-session", stale);
		DedicatedSessionRegistry registry = registry(store, new FakeLease("server-current", "previous-server"));
		registry.afterPropertiesSet();

		assertThat(registry.list()).isEmpty();
		assertThat(registry.exists("ghost-session")).isFalse();
		assertThatThrownBy(() -> registry.join("new-player", "ghost-session", null))
				.isInstanceOfSatisfying(DedicatedSessionException.class,
						error -> assertThat(error.getCode()).isEqualTo(DedicatedSessionErrorCodes.SESSION_NOT_FOUND));
		DedicatedSessionView joined = registry.autoJoin("new-player");
		assertThat(joined.sessionId()).isNotEqualTo("ghost-session");
		assertThat(joined.members()).containsExactly("new-player");
		assertThat(registry.list()).hasSize(1);
	}

	@Test
	void createRejectsWhenLeaseIsLost() {
		FakeStore store = new FakeStore();
		FakeLease lease = new FakeLease("server-current", null);
		DedicatedSessionRegistry registry = registry(store, lease);
		registry.afterPropertiesSet();
		lease.active = false;

		assertThatThrownBy(() -> registry.create("player-a", new DedicatedCreateSessionPayload("Room", 4, false, false, null)))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated server lock was lost");
	}

	@Test
	void autoJoinChecksLeaseOnlyBeforeJoiningTheCandidate() {
		FakeStore store = new FakeStore();
		store.records.put("session-open", autoMatchRecord("Open", 4, 1000L, "player-a"));
		FakeLease lease = new FakeLease("server-current", null);
		DedicatedSessionRegistry registry = registry(store, lease);
		registry.afterPropertiesSet();

		registry.autoJoin("player-new");

		assertThat(lease.verifyCount).isEqualTo(1);
	}

	@Test
	void autoJoinChecksLeaseBeforeEachRetriedCandidate() {
		FakeStore store = new FakeStore();
		store.records.put("session-full", autoMatchRecord("Full", 2, 1000L, "player-a"));
		store.records.put("session-next", autoMatchRecord("Next", 2, 2000L, "player-b"));
		FakeLease lease = new FakeLease("server-current", null);
		DedicatedSessionRegistry registry = registry(store, lease);
		registry.afterPropertiesSet();
		// 캐시에는 빈자리가 있지만 트랜잭션 시점에는 꽉 찬 후보
		store.records.put("session-full", autoMatchRecord("Full", 2, 1000L, "player-a", "player-c"));

		DedicatedSessionView joined = registry.autoJoin("player-new");

		assertThat(joined.sessionId()).isEqualTo("session-next");
		assertThat(lease.verifyCount).isEqualTo(2);
	}

	@Test
	void autoJoinChecksLeaseBeforeCreatingFallbackSession() {
		FakeStore store = new FakeStore();
		FakeLease lease = new FakeLease("server-current", null);
		DedicatedSessionRegistry registry = registry(store, lease);
		registry.afterPropertiesSet();

		registry.autoJoin("player-new");

		assertThat(lease.verifyCount).isEqualTo(1);
		assertThat(store.records).hasSize(1);
	}

	@Test
	void autoJoinRejectsWithoutChangingSessionsWhenLeaseIsLost() {
		FakeStore store = new FakeStore();
		store.records.put("session-open", autoMatchRecord("Open", 4, 1000L, "player-a"));
		FakeLease lease = new FakeLease("server-current", null);
		DedicatedSessionRegistry registry = registry(store, lease);
		registry.afterPropertiesSet();
		lease.active = false;

		assertThatThrownBy(() -> registry.autoJoin("player-new"))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated server lock was lost");
		assertThat(store.records.get("session-open").memberIds()).containsExactly("player-a");

		FakeStore emptyStore = new FakeStore();
		FakeLease emptyLease = new FakeLease("server-current", null);
		DedicatedSessionRegistry emptyRegistry = registry(emptyStore, emptyLease);
		emptyRegistry.afterPropertiesSet();
		emptyLease.active = false;

		assertThatThrownBy(() -> emptyRegistry.autoJoin("player-new"))
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated server lock was lost");
		assertThat(emptyStore.records).isEmpty();
	}

	private static DedicatedSessionRegistry registry(FakeStore store) {
		return registry(store, new FakeLease("server-current", null));
	}

	private static DedicatedSessionRegistry registry(FakeStore store, FakeLease lease) {
		return new DedicatedSessionRegistry(store, lease, new BCryptPasswordEncoder());
	}

	private static DedicatedSessionRecord record(String sessionName, String playerId, long updatedAt) {
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put(playerId, true);
		return new DedicatedSessionRecord(sessionName, null, 8, false, false, 1000L, updatedAt, null, members);
	}

	private static DedicatedSessionRecord autoMatchRecord(String sessionName, int maxPlayers, long createdAt, String... playerIds) {
		Map<String, Boolean> members = new LinkedHashMap<>();
		for (String playerId : playerIds) members.put(playerId, true);
		return new DedicatedSessionRecord(sessionName, null, maxPlayers, true, false, createdAt, createdAt, "server-current", members);
	}

	private static DedicatedSessionRecord ownedRecord(String sessionName, String ownerServerId) {
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put("player-a", true);
		return new DedicatedSessionRecord(sessionName, null, 8, false, false, 1000L, 1000L, ownerServerId, members);
	}

	private static final class FakeStore implements DedicatedSessionStore {
		Runnable beforeTransaction = () -> {};
		final Map<String, DedicatedSessionRecord> records = new LinkedHashMap<>();
		final java.util.List<String> deletedOwners = new java.util.ArrayList<>();
		boolean failLoad;
		boolean failCreate;
		boolean failUpdate;
		boolean failTransaction;
		boolean failDeleteByOwner;
		long nextCreatedAt = 1000L;
		long nextUpdatedAt = 1000L;
		int loadCount;

		@Override
		public Map<String, DedicatedSessionRecord> loadAll() {
			loadCount++;
			if (failLoad) throw new IllegalStateException("store unavailable");
			return new LinkedHashMap<>(records);
		}

		@Override
		public DedicatedSessionRecord create(String sessionId, DedicatedSessionRecord record) {
			if (failCreate) throw new IllegalStateException("store create failed");
			DedicatedSessionRecord stored = new DedicatedSessionRecord(
					record.getSessionName(),
					record.getPasswordHash(),
					record.getMaxPlayers(),
					record.isAutoMatch(),
					record.isInviteOnly(),
					nextCreatedAt,
					nextUpdatedAt,
					record.getOwnerServerId(),
					record.getMembers()).withPlanet(record.getPlanet());
			records.put(sessionId, stored);
			return stored;
		}

		@Override
		public void update(String sessionId, DedicatedSessionRecord record) {
			if (failUpdate) throw new IllegalStateException("store update failed");
			records.put(sessionId, record);
		}

		@Override
		public DedicatedSessionRecord transaction(String sessionId, Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation) {
			beforeTransaction.run();
			if (failTransaction) throw new IllegalStateException("store transaction failed");
			DedicatedSessionRecord next = mutation.apply(records.get(sessionId));
			if (next == null) {
				records.remove(sessionId);
			} else {
				DedicatedSessionRecord stored = new DedicatedSessionRecord(
						next.getSessionName(),
						next.getPasswordHash(),
						next.getMaxPlayers(),
						next.isAutoMatch(),
						next.isInviteOnly(),
						next.getCreatedAt(),
						nextUpdatedAt,
						next.getOwnerServerId(),
						next.getMembers()).withPlanet(next.getPlanet());
				records.put(sessionId, stored);
			}
			return records.get(sessionId);
		}

		@Override
		public void deleteByOwnerServerId(String ownerServerId, Map<String, DedicatedSessionRecord> sessions) {
			if (failDeleteByOwner) throw new IllegalStateException("delete by owner failed");
			deletedOwners.add(ownerServerId);
			sessions.entrySet().stream()
					.filter(entry -> ownerServerId.equals(entry.getValue().getOwnerServerId()))
					.map(Map.Entry::getKey)
					.forEach(records::remove);
		}

		@Override
		public void delete(String sessionId) {
			records.remove(sessionId);
		}
	}

	private static final class FakeLease implements DedicatedServerLease {
		private final DedicatedServerLeaseState state;
		boolean active = true;
		boolean heartbeatStarted;
		int verifyCount;

		FakeLease(String serverId, String previousServerId) {
			this.state = new DedicatedServerLeaseState(serverId, "owner-test", "hash-test", previousServerId);
		}

		@Override
		public DedicatedServerLeaseState acquire() {
			return state;
		}

		@Override
		public void startHeartbeat() {
			heartbeatStarted = true;
		}

		@Override
		public void verifyActive() {
			verifyCount++;
			if (!active) throw new IllegalStateException("Dedicated server lock was lost");
		}

		@Override
		public void stopHeartbeat() {
			active = false;
		}
	}
}
