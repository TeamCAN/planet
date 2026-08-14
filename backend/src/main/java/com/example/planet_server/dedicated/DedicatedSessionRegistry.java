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
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLease;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLeaseState;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

@Component
public class DedicatedSessionRegistry implements InitializingBean {
	private static final Logger log = LoggerFactory.getLogger(DedicatedSessionRegistry.class);
	private static final int DEFAULT_MAX_PLAYERS = 8;
	private static final String DEFAULT_AUTO_SESSION_NAME = "자동 세션";

	private final DedicatedSessionStore store;
	private final DedicatedServerLease serverLease;
	private final PasswordEncoder passwordEncoder;
	private final Map<String, DedicatedSessionRecord> sessions = new ConcurrentHashMap<>();
	private DedicatedServerLeaseState leaseState;

	public DedicatedSessionRegistry(DedicatedSessionStore store, DedicatedServerLease serverLease, PasswordEncoder passwordEncoder) {
		this.store = store;
		this.serverLease = serverLease;
		this.passwordEncoder = passwordEncoder;
	}

	@Override
	public synchronized void afterPropertiesSet() {
		leaseState = serverLease.acquire();
		Map<String, DedicatedSessionRecord> loadedSessions = store.loadAll();
		cleanupPreviousOwnerSessions(leaseState.previousServerId());
		sessions.clear();
		loadedSessions.entrySet().stream()
				.filter(entry -> shouldHydrate(entry.getValue(), leaseState.previousServerId()))
				.forEach(entry -> sessions.put(entry.getKey(), entry.getValue()));
		serverLease.startHeartbeat();
	}

	public synchronized DedicatedSessionView create(String playerId, DedicatedCreateSessionPayload payload) {
		requirePlayer(playerId);
		verifyLease();
		long now = System.currentTimeMillis();
		String sessionId = UUID.randomUUID().toString();
		DedicatedSessionRecord record = createRecord(playerId, payload);
		store.create(sessionId, record);
		DedicatedSessionRecord cachedRecord = withTimestamps(record, now, now);
		sessions.put(sessionId, cachedRecord);
		return cachedRecord.toView(sessionId);
	}

	public synchronized DedicatedSessionView join(String playerId, String sessionId, String invitePassword) {
		requirePlayer(playerId);
		verifyLease();
		if (sessionId == null || sessionId.isBlank()) throw api(HttpStatus.BAD_REQUEST, "sessionId is required.");
		DedicatedSessionRecord transactionRecord = store.transaction(sessionId, record -> joinRecord(record, playerId, invitePassword));
		DedicatedSessionRecord cachedRecord = withUpdatedAt(transactionRecord, System.currentTimeMillis());
		sessions.put(sessionId, cachedRecord);
		return cachedRecord.toView(sessionId);
	}

	public synchronized DedicatedSessionView autoJoin(String playerId) {
		requirePlayer(playerId);
		verifyLease();
		List<Map.Entry<String, DedicatedSessionRecord>> candidates = sessions.entrySet().stream()
				.filter(entry -> entry.getValue().isAutoMatch()
						&& !entry.getValue().isInviteOnly()
						&& entry.getValue().memberIds().size() < entry.getValue().getMaxPlayers())
				.sorted(Comparator.comparingInt((Map.Entry<String, DedicatedSessionRecord> entry) ->
						entry.getValue().getMaxPlayers() - entry.getValue().memberIds().size()).reversed()
						.thenComparingLong(entry -> entry.getValue().getCreatedAt()))
				.toList();
		for (Map.Entry<String, DedicatedSessionRecord> candidate : candidates) {
			try {
				return join(playerId, candidate.getKey(), null);
			} catch (AuthApiException error) {
				if (error.getStatus() != HttpStatus.CONFLICT && error.getStatus() != HttpStatus.NOT_FOUND) {
					throw error;
				}
			}
		}
		return create(playerId, new DedicatedCreateSessionPayload(DEFAULT_AUTO_SESSION_NAME, DEFAULT_MAX_PLAYERS, true, false, null));
	}

	public synchronized void leave(String playerId, String sessionId) {
		if (playerId == null || sessionId == null) return;
		verifyLease();
		DedicatedSessionRecord transactionRecord = store.transaction(sessionId, record -> leaveRecord(record, playerId));
		if (transactionRecord == null) {
			sessions.remove(sessionId);
			return;
		}
		DedicatedSessionRecord cachedRecord = withUpdatedAt(transactionRecord, System.currentTimeMillis());
		sessions.put(sessionId, cachedRecord);
	}

	public synchronized List<DedicatedSessionView> list() {
		return sessions.entrySet().stream()
				.map(entry -> entry.getValue().toView(entry.getKey()))
				.sorted(Comparator.comparingLong(DedicatedSessionView::updatedAt).reversed())
				.toList();
	}

	public synchronized boolean exists(String sessionId) {
		return sessionId != null && sessions.containsKey(sessionId);
	}

	private DedicatedSessionRecord createRecord(String playerId, DedicatedCreateSessionPayload payload) {
		String sessionName = value(payload == null ? null : payload.sessionName(), "New Session");
		int maxPlayers = payload == null || payload.maxPlayers() == null ? DEFAULT_MAX_PLAYERS : Math.max(1, payload.maxPlayers());
		boolean autoMatch = payload != null && Boolean.TRUE.equals(payload.autoMatch());
		boolean inviteOnly = payload != null && Boolean.TRUE.equals(payload.inviteOnly());
		String rawPassword = normalizePassword(payload == null ? null : payload.invitePassword());
		if (autoMatch && inviteOnly) throw api(HttpStatus.BAD_REQUEST, "Automatic sessions cannot be invite-only.");
		if (inviteOnly && rawPassword.isBlank()) throw api(HttpStatus.BAD_REQUEST, "Invite-only sessions require a password.");
		String passwordHash = rawPassword.isBlank() ? null : passwordEncoder.encode(rawPassword);
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put(playerId, true);
		return new DedicatedSessionRecord(sessionName, passwordHash, maxPlayers, autoMatch, inviteOnly, 0L, 0L, leaseState.serverId(), members);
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
				members);
	}

	private static DedicatedSessionRecord withTimestamps(DedicatedSessionRecord record, long createdAt, long updatedAt) {
		return copy(record, createdAt, updatedAt, record.getMembers());
	}

	private DedicatedSessionRecord joinRecord(DedicatedSessionRecord record, String playerId, String invitePassword) {
		if (record == null) throw api(HttpStatus.NOT_FOUND, "Session not found.");
		Map<String, Boolean> members = new LinkedHashMap<>(record.getMembers());
		if (!record.memberIds().contains(playerId)) {
			if (record.isInviteOnly() && !passwordEncoder.matches(normalizePassword(invitePassword), record.getPasswordHash())) {
				throw api(HttpStatus.FORBIDDEN, "Invalid session password.");
			}
			if (record.memberIds().size() >= record.getMaxPlayers()) throw api(HttpStatus.CONFLICT, "Session is full.");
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

	private static DedicatedSessionRecord withUpdatedAt(DedicatedSessionRecord record, long updatedAt) {
		if (record == null) return null;
		return copy(record, record.getCreatedAt(), updatedAt, record.getMembers());
	}

	private void cleanupPreviousOwnerSessions(String previousServerId) {
		if (previousServerId == null || previousServerId.isBlank()) return;
		try {
			store.deleteByOwnerServerId(previousServerId);
		} catch (RuntimeException error) {
			log.warn("Failed to clean up stale sessions for previous dedicated server owner: {}", previousServerId, error);
		}
	}

	private boolean shouldHydrate(DedicatedSessionRecord record, String previousServerId) {
		return previousServerId == null
				|| previousServerId.isBlank()
				|| !previousServerId.equals(record.getOwnerServerId());
	}

	private void verifyLease() {
		serverLease.verifyActive();
	}

	private static String value(String value, String fallback) {
		return value == null || value.isBlank() ? fallback : value.trim();
	}

	private static String normalizePassword(String password) {
		return password == null ? "" : password.trim();
	}

	private static void requirePlayer(String playerId) {
		if (playerId == null || playerId.isBlank()) throw api(HttpStatus.UNAUTHORIZED, "Authentication required.");
	}

	private static AuthApiException api(HttpStatus status, String message) {
		return new AuthApiException(status, message);
	}
}
