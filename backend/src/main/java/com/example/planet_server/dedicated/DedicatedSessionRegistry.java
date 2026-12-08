package com.example.planet_server.dedicated;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLease;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLeaseState;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

@Component
public class DedicatedSessionRegistry implements InitializingBean {
	private static final Logger log = LoggerFactory.getLogger(DedicatedSessionRegistry.class);
	private static final int DEFAULT_MAX_PLAYERS = 20;
	private static final String DEFAULT_AUTO_SESSION_NAME = "자동 세션";

	private final DedicatedSessionStore store;
	private final DedicatedServerLease serverLease;
	private final PasswordEncoder passwordEncoder;
	private final Map<String, DedicatedSessionRecord> sessions = new ConcurrentHashMap<>();
	private volatile DedicatedServerLeaseState leaseState;
	private final KeyedLocks<String> mutationLocks = new KeyedLocks<>();
	private volatile boolean ready;

	public DedicatedSessionRegistry(DedicatedSessionStore store, DedicatedServerLease serverLease, PasswordEncoder passwordEncoder) {
		this.store = store;
		this.serverLease = serverLease;
		this.passwordEncoder = passwordEncoder;
	}

	@Override
	public synchronized void afterPropertiesSet() {
		ready = false;
		leaseState = serverLease.acquire();
		Map<String, DedicatedSessionRecord> loadedSessions = store.loadAll();
		cleanupPreviousOwnerSessions(leaseState.previousServerId(), loadedSessions);
		sessions.clear();
		loadedSessions.entrySet().stream()
				.filter(entry -> isCurrentOwner(entry.getValue()))
				.forEach(entry -> sessions.put(entry.getKey(), entry.getValue()));
		serverLease.startHeartbeat();
		ready = true;
	}

	public DedicatedSessionView create(String playerId, DedicatedCreateSessionPayload payload) {
		requireReady();
		requirePlayer(playerId);
		verifyLease();
		String sessionId = UUID.randomUUID().toString();
		DedicatedSessionRecord record = createRecord(playerId, payload);
		DedicatedSessionRecord cachedRecord = SessionEntryTiming.store(() -> store.create(sessionId, record));
		sessions.put(sessionId, cachedRecord);
		return cachedRecord.toView(sessionId);
	}

	public DedicatedSessionView join(String playerId, String sessionId, String invitePassword) {
        return join(playerId, sessionId, invitePassword, null);
    }

    public DedicatedSessionView join(String playerId, String sessionId, String invitePassword, String planet) {
		requireReady();
		if (sessionId == null || sessionId.isBlank()) throw sessionError(DedicatedSessionErrorCodes.INVALID_PAYLOAD, "sessionId is required.");
		try (var mutationScope = mutationLocks.acquire(sessionId)) {
			requirePlayer(playerId);
			verifyLease();
			DedicatedSessionRecord cachedRecord = SessionEntryTiming.store(
					() -> store.transaction(sessionId, record -> joinRecord(record, playerId, invitePassword, planet)));
			sessions.put(sessionId, cachedRecord);
			return cachedRecord.toView(sessionId);
		}
	}

	public DedicatedSessionView autoJoin(String playerId) { return autoJoin(playerId, "PLANET"); }

    public DedicatedSessionView autoJoin(String playerId, String requestedPlanet) {
        String planet = normalizePlanet(requestedPlanet);
		requireReady();
		requirePlayer(playerId);
		// 소유권 확인은 실제로 쓰는 join/create가 각 시도 직전에 한다(RTDB 왕복 중복 제거)
		List<Map.Entry<String, DedicatedSessionRecord>> candidates = sessions.entrySet().stream()
				.filter(entry -> planet.equals(entry.getValue().getPlanet()) && entry.getValue().isAutoMatch()
						&& !entry.getValue().isInviteOnly()
						&& entry.getValue().memberIds().size() < entry.getValue().getMaxPlayers())
				.sorted(Comparator.comparingInt((Map.Entry<String, DedicatedSessionRecord> entry) ->
						entry.getValue().getMaxPlayers() - entry.getValue().memberIds().size())
						.thenComparingLong(entry -> entry.getValue().getCreatedAt()))
				.toList();
		for (Map.Entry<String, DedicatedSessionRecord> candidate : candidates) {
			try {
				return join(playerId, candidate.getKey(), null, planet);
			} catch (DedicatedSessionException error) {
				if (!DedicatedSessionErrorCodes.SESSION_CONFLICT.equals(error.getCode())
						&& !DedicatedSessionErrorCodes.SESSION_NOT_FOUND.equals(error.getCode())) {
					throw error;
				}
			}
		}
		return create(playerId, new DedicatedCreateSessionPayload(DEFAULT_AUTO_SESSION_NAME, DEFAULT_MAX_PLAYERS, true, false, null, planet));
	}

	public void leave(String playerId, String sessionId) {
		requireReady();
		if (playerId == null || sessionId == null) return;
		try (var mutationScope = mutationLocks.acquire(sessionId)) {
			verifyLease();
			DedicatedSessionRecord transactionRecord = SessionEntryTiming.store(
					() -> store.transaction(sessionId, record -> leaveRecord(record, playerId)));
			if (transactionRecord == null) {
				sessions.remove(sessionId);
				return;
			}
			sessions.put(sessionId, transactionRecord);
		}
	}

	// Readers expose committed cache entries without waiting for an unrelated RTDB mutation.
	public List<DedicatedSessionView> list() {
		requireReady();
		return sessions.entrySet().stream()
				.map(entry -> entry.getValue().toView(entry.getKey()))
				.sorted(Comparator.comparingLong(DedicatedSessionView::updatedAt).reversed())
				.toList();
	}

	public String planetOf(String sessionId) {
        DedicatedSessionRecord record = sessions.get(sessionId);
        return record == null ? null : record.getPlanet();
    }

    public static String normalizePlanet(String planet) {
        if (planet == null) return "PLANET";
        if (!java.util.Set.of("PLANET", "EMBER_PLANET", "SNOW", "GAME").contains(planet))
            throw sessionError(DedicatedSessionErrorCodes.INVALID_PAYLOAD, "Unsupported planet.");
        return planet;
    }

    public boolean exists(String sessionId) {
		requireReady();
		return sessionId != null && sessions.containsKey(sessionId);
	}

	public boolean isReady() {
		return ready;
	}

	private DedicatedSessionRecord createRecord(String playerId, DedicatedCreateSessionPayload payload) {
		String sessionName = value(payload == null ? null : payload.sessionName(), "New Session");
		int maxPlayers = payload == null || payload.maxPlayers() == null ? DEFAULT_MAX_PLAYERS : Math.max(1, payload.maxPlayers());
		boolean autoMatch = payload != null && Boolean.TRUE.equals(payload.autoMatch());
		boolean inviteOnly = payload != null && Boolean.TRUE.equals(payload.inviteOnly());
		String rawPassword = normalizePassword(payload == null ? null : payload.invitePassword());
		if (autoMatch && inviteOnly) throw sessionError(DedicatedSessionErrorCodes.INVALID_PAYLOAD, "Automatic sessions cannot be invite-only.");
		if (inviteOnly && rawPassword.isBlank()) throw sessionError(DedicatedSessionErrorCodes.INVALID_PAYLOAD, "Invite-only sessions require a password.");
		String passwordHash = rawPassword.isBlank() ? null : passwordEncoder.encode(rawPassword);
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put(playerId, true);
		return new DedicatedSessionRecord(sessionName, passwordHash, maxPlayers, autoMatch, inviteOnly, 0L, 0L, leaseState.serverId(), members).withPlanet(normalizePlanet(payload == null ? null : payload.planet()));
	}

	private static DedicatedSessionRecord copy(DedicatedSessionRecord record, long createdAt, long updatedAt, Map<String, Boolean> members) {
		return new DedicatedSessionRecord(
				record.getSessionName(),
				record.getPasswordHash(),
				record.getMaxPlayers(),
				record.isAutoMatch(),
				record.isInviteOnly(),
				createdAt,
				updatedAt,
				record.getOwnerServerId(),
				members).withPlanet(record.getPlanet());
	}

	private DedicatedSessionRecord joinRecord(DedicatedSessionRecord record, String playerId, String invitePassword, String planet) {
		if (record == null || !isCurrentOwner(record)) throw sessionError(DedicatedSessionErrorCodes.SESSION_NOT_FOUND, "Session not found.");
		if (planet != null && !record.getPlanet().equals(normalizePlanet(planet)))
            throw sessionError(DedicatedSessionErrorCodes.SESSION_CONFLICT, "Session belongs to another planet.");
        Map<String, Boolean> members = new LinkedHashMap<>(record.getMembers());
		if (!record.memberIds().contains(playerId)) {
			if (record.isInviteOnly() && !passwordEncoder.matches(normalizePassword(invitePassword), record.getPasswordHash())) {
				throw sessionError(DedicatedSessionErrorCodes.SESSION_FORBIDDEN, "Invalid session password.");
			}
			if (record.memberIds().size() >= record.getMaxPlayers()) throw sessionError(DedicatedSessionErrorCodes.SESSION_CONFLICT, "Session is full.");
			members.put(playerId, true);
		}
		return copy(record, record.getCreatedAt(), 0L, members);
	}

	private static DedicatedSessionRecord leaveRecord(DedicatedSessionRecord record, String playerId) {
		if (record == null) return null;
		Map<String, Boolean> members = new LinkedHashMap<>(record.getMembers());
		members.remove(playerId);
		if (members.isEmpty()) return null;
		return copy(record, record.getCreatedAt(), 0L, members);
	}

	private void cleanupPreviousOwnerSessions(String previousServerId, Map<String, DedicatedSessionRecord> loadedSessions) {
		if (previousServerId == null || previousServerId.isBlank()) return;
		try {
			store.deleteByOwnerServerId(previousServerId, loadedSessions);
		} catch (RuntimeException error) {
			log.warn("Failed to clean up stale sessions for previous dedicated server owner: {}", previousServerId, error);
		}
	}

	private boolean isCurrentOwner(DedicatedSessionRecord record) {
		// 이전 lease의 세션은 정리에 실패했어도 현재 접속으로 간주하지 않음
		return leaseState.serverId().equals(record.getOwnerServerId());
	}

	private void verifyLease() {
		SessionEntryTiming.verifyLease(serverLease::verifyActive);
	}

	private void requireReady() {
		if (!ready) {
			throw new IllegalStateException("Dedicated session registry is not ready");
		}
	}

	private static String value(String value, String fallback) {
		return value == null || value.isBlank() ? fallback : value.trim();
	}

	private static String normalizePassword(String password) {
		return password == null ? "" : password.trim();
	}

	private static void requirePlayer(String playerId) {
		if (playerId == null || playerId.isBlank()) throw sessionError(DedicatedSessionErrorCodes.UNAUTHORIZED, "Authentication required.");
	}

	private static DedicatedSessionException sessionError(String code, String message) {
		return new DedicatedSessionException(code, message);
	}
}
