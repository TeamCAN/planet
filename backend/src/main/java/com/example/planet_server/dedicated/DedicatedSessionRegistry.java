package com.example.planet_server.dedicated;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;

@Component
public class DedicatedSessionRegistry {
	private static final int DEFAULT_MAX_PLAYERS = 8;
	private final Map<String, SessionState> sessions = new ConcurrentHashMap<>();

	private static final class SessionState {
		final String sessionId;
		final String password;
		final long createdAt;
		final LinkedHashSet<String> members = new LinkedHashSet<>();
		String sessionName;
		int maxPlayers;
		boolean autoMatch;
		boolean inviteOnly;
		long updatedAt;

		SessionState(String sessionId, String ownerId, DedicatedCreateSessionPayload payload, long now) {
			this.sessionId = sessionId;
			this.sessionName = value(payload == null ? null : payload.sessionName(), "New Session");
			this.maxPlayers = payload == null || payload.maxPlayers() == null ? DEFAULT_MAX_PLAYERS : Math.max(1, payload.maxPlayers());
			this.autoMatch = payload != null && Boolean.TRUE.equals(payload.autoMatch());
			this.inviteOnly = payload != null && Boolean.TRUE.equals(payload.inviteOnly());
			this.password = payload == null || payload.invitePassword() == null ? "" : payload.invitePassword().trim();
			this.createdAt = now;
			this.updatedAt = now;
			this.members.add(ownerId);
			if (autoMatch && inviteOnly) throw api(HttpStatus.BAD_REQUEST, "Automatic sessions cannot be invite-only.");
			if (inviteOnly && password.isBlank()) throw api(HttpStatus.BAD_REQUEST, "Invite-only sessions require a password.");
		}

		private static String value(String value, String fallback) {
			return value == null || value.isBlank() ? fallback : value.trim();
		}
	}

	public synchronized DedicatedSessionView create(String playerId, DedicatedCreateSessionPayload payload) {
		requirePlayer(playerId);
		long now = System.currentTimeMillis();
		SessionState state = new SessionState(UUID.randomUUID().toString(), playerId, payload, now);
		sessions.put(state.sessionId, state);
		return view(state);
	}

	public synchronized DedicatedSessionView join(String playerId, String sessionId, String invitePassword) {
		requirePlayer(playerId);
		if (sessionId == null || sessionId.isBlank()) throw api(HttpStatus.BAD_REQUEST, "sessionId is required.");
		SessionState state = sessions.get(sessionId);
		if (state == null) throw api(HttpStatus.NOT_FOUND, "Session not found.");
		if (!state.members.contains(playerId)) {
			if (state.inviteOnly && !state.password.equals(invitePassword == null ? "" : invitePassword.trim())) {
				throw api(HttpStatus.FORBIDDEN, "Invalid session password.");
			}
			if (state.members.size() >= state.maxPlayers) throw api(HttpStatus.CONFLICT, "Session is full.");
			state.members.add(playerId);
		}
		state.updatedAt = System.currentTimeMillis();
		return view(state);
	}

	public synchronized DedicatedSessionView autoJoin(String playerId) {
		requirePlayer(playerId);
		Optional<SessionState> joinable = sessions.values().stream()
				.filter(session -> session.autoMatch && !session.inviteOnly && session.members.size() < session.maxPlayers)
				.sorted(Comparator.comparingInt((SessionState session) -> session.maxPlayers - session.members.size()).reversed())
				.findFirst();
		return joinable.map(session -> join(playerId, session.sessionId, null))
				.orElseGet(() -> create(playerId, new DedicatedCreateSessionPayload("자동 세션", DEFAULT_MAX_PLAYERS, true, false, null)));
	}

	public synchronized void leave(String playerId, String sessionId) {
		if (playerId == null || sessionId == null) return;
		SessionState state = sessions.get(sessionId);
		if (state == null) return;
		state.members.remove(playerId);
		if (state.members.isEmpty()) sessions.remove(sessionId);
		else state.updatedAt = System.currentTimeMillis();
	}

	public synchronized List<DedicatedSessionView> list() {
		return sessions.values().stream()
				.map(this::view)
				.sorted(Comparator.comparingLong(DedicatedSessionView::updatedAt).reversed())
				.toList();
	}

	private DedicatedSessionView view(SessionState state) {
		return new DedicatedSessionView(state.sessionId, state.sessionName, List.copyOf(new ArrayList<>(state.members)),
				state.maxPlayers, state.autoMatch, state.inviteOnly, state.createdAt, state.updatedAt);
	}

	private static void requirePlayer(String playerId) {
		if (playerId == null || playerId.isBlank()) throw api(HttpStatus.UNAUTHORIZED, "Authentication required.");
	}

	private static AuthApiException api(HttpStatus status, String message) {
		return new AuthApiException(status, message);
	}
}
