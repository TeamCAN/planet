package com.example.planet_server.game_session;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.cloud.FirestoreClient;

@Service
public class GameSessionService {
	private static final String COLLECTION_NAME = "gameSessions";
	private static final int DEFAULT_MAX_PLAYERS = 8;
	private static final long MEMBER_HEARTBEAT_TIMEOUT_MS = 45_000L;
	private final FirebaseAdminProvider firebaseAdminProvider;

	public GameSessionService(FirebaseAdminProvider firebaseAdminProvider) {
		this.firebaseAdminProvider = firebaseAdminProvider;
	}

	public GameSession createSession(String uid, CreateGameSessionRequest request) {
		requireUid(uid);
		String sessionId = UUID.randomUUID().toString();
		long now = System.currentTimeMillis();
		int maxPlayers = request.maxPlayers() == null ? DEFAULT_MAX_PLAYERS : request.maxPlayers();
		String sessionName = request.sessionName() == null || request.sessionName().isBlank() ? "New Session" : request.sessionName().trim();
		boolean autoMatch = Boolean.TRUE.equals(request.autoMatch());
		boolean inviteOnly = Boolean.TRUE.equals(request.inviteOnly());
		if (autoMatch && inviteOnly) throw api(HttpStatus.BAD_REQUEST, "Automatic sessions cannot be invite-only.");
		String password = request.invitePassword() == null ? "" : request.invitePassword().trim();
		if (inviteOnly && password.isBlank()) throw api(HttpStatus.BAD_REQUEST, "Invite-only sessions require a password.");

		Map<String, Object> data = new HashMap<>();
		data.put("schemaVersion", 2);
		data.put("sessionId", sessionId);
		data.put("sessionName", sessionName);
		data.put("members", List.of(uid));
		data.put("memberHeartbeats", Map.of(uid, now));
		data.put("maxPlayers", maxPlayers);
		data.put("ownerUid", uid);
		data.put("autoMatch", autoMatch);
		data.put("inviteOnly", inviteOnly);
		if (inviteOnly) {
			String salt = UUID.randomUUID().toString();
			data.put("invitePasswordSalt", salt);
			data.put("invitePasswordHash", hash(salt, password));
		}
		data.put("createdAt", now);
		data.put("updatedAt", now);
		await(sessions().document(sessionId).set(data));
		return getSession(sessionId);
	}

	public List<GameSession> listSessions() {
		try {
			var documents = sessions().get().get().getDocuments();
			for (DocumentSnapshot document : documents) {
				if (isCurrent(document)) pruneInactiveMembers(document);
			}
			return sessions().get().get().getDocuments().stream().filter(this::isCurrent).map(this::fromDocument)
					.sorted(Comparator.comparingLong(GameSession::updatedAt).reversed()).toList();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt(); throw unavailable(error);
		} catch (ExecutionException error) { throw unavailable(error); }
	}

	public GameSession getSession(String sessionId) {
		try {
			DocumentSnapshot snapshot = sessions().document(sessionId).get().get();
			if (!snapshot.exists() || !isCurrent(snapshot)) throw api(HttpStatus.NOT_FOUND, "Session not found.");
			return fromDocument(snapshot);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt(); throw unavailable(error);
		} catch (ExecutionException error) { throw unavailable(error); }
	}

	public boolean isMember(String sessionId, String uid) {
		return getSession(sessionId).members().contains(uid);
	}

	public GameSession joinSession(String uid, String sessionId, String invitePassword) {
		requireUid(uid);
		try {
			DocumentReference ref = sessions().document(sessionId);
			return firestore().runTransaction(tx -> {
				DocumentSnapshot snapshot = tx.get(ref).get();
				if (!snapshot.exists() || !isCurrent(snapshot)) throw api(HttpStatus.NOT_FOUND, "Session not found.");
				GameSession session = fromDocument(snapshot);
				List<String> members = new ArrayList<>(session.members());
				if (!members.contains(uid)) {
					requirePassword(snapshot, invitePassword);
					if (members.size() >= session.maxPlayers()) throw api(HttpStatus.CONFLICT, "Session is full.");
					members.add(uid);
				}
				long now = System.currentTimeMillis();
				Map<String, Object> heartbeats = heartbeatMap(snapshot); heartbeats.put(uid, now);
				tx.update(ref, Map.of("members", members, "memberHeartbeats", heartbeats, "updatedAt", now));
				return copy(session, members, now);
			}).get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt(); throw unavailable(error);
		} catch (ExecutionException error) { throw unwrap(error); }
	}

	public void leaveSession(String sessionId, String uid) {
		requireUid(uid);
		try {
			DocumentReference ref = sessions().document(sessionId);
			firestore().runTransaction(tx -> {
				DocumentSnapshot snapshot = tx.get(ref).get();
				if (!snapshot.exists() || !isCurrent(snapshot)) return null;
				List<String> members = new ArrayList<>(fromDocument(snapshot).members()); members.remove(uid);
				if (members.isEmpty()) tx.delete(ref);
				else {
					Map<String, Object> heartbeats = heartbeatMap(snapshot); heartbeats.remove(uid);
					tx.update(ref, Map.of("members", members, "memberHeartbeats", heartbeats, "updatedAt", System.currentTimeMillis()));
				}
				return null;
			}).get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt(); throw unavailable(error);
		} catch (ExecutionException error) { throw unwrap(error); }
	}

	public GameSession heartbeatSession(String sessionId, String uid) {
		requireUid(uid);
		try {
			DocumentReference ref = sessions().document(sessionId);
			return firestore().runTransaction(tx -> {
				DocumentSnapshot snapshot = tx.get(ref).get();
				if (!snapshot.exists() || !isCurrent(snapshot)) throw api(HttpStatus.NOT_FOUND, "Session not found.");
				GameSession session = fromDocument(snapshot);
				if (!session.members().contains(uid)) throw api(HttpStatus.NOT_FOUND, "Player is not in this session.");
				long now = System.currentTimeMillis(); Map<String, Object> heartbeats = heartbeatMap(snapshot); heartbeats.put(uid, now);
				tx.update(ref, Map.of("memberHeartbeats", heartbeats, "updatedAt", now));
				return copy(session, session.members(), now);
			}).get();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt(); throw unavailable(error);
		} catch (ExecutionException error) { throw unwrap(error); }
	}

	public void deleteSession(String sessionId) { await(sessions().document(sessionId).delete()); }

	private void pruneInactiveMembers(DocumentSnapshot document) {
		Map<String, Object> heartbeats = heartbeatMap(document); long now = System.currentTimeMillis();
		List<String> active = fromDocument(document).members().stream()
				.filter(uid -> heartbeats.get(uid) instanceof Number n && now - n.longValue() <= MEMBER_HEARTBEAT_TIMEOUT_MS).toList();
		if (active.size() == fromDocument(document).members().size()) return;
		if (active.isEmpty()) { await(sessions().document(document.getId()).delete()); return; }
		Map<String, Object> activeHeartbeats = new HashMap<>(); active.forEach(uid -> activeHeartbeats.put(uid, heartbeats.get(uid)));
		await(sessions().document(document.getId()).update(Map.of("members", active, "memberHeartbeats", activeHeartbeats, "updatedAt", now)));
	}

	private boolean isCurrent(DocumentSnapshot document) { return Long.valueOf(2).equals(document.getLong("schemaVersion")); }
	@SuppressWarnings("unchecked") private Map<String, Object> heartbeatMap(DocumentSnapshot d) {
		Map<String, Object> value = (Map<String, Object>) d.get("memberHeartbeats"); return value == null ? new HashMap<>() : new HashMap<>(value);
	}
	@SuppressWarnings("unchecked") private GameSession fromDocument(DocumentSnapshot d) {
		List<String> members = (List<String>) d.get("members");
		return new GameSession(value(d.getString("sessionId"), d.getId()), value(d.getString("sessionName"), "New Session"),
				members == null ? List.of() : members, integer(d, "maxPlayers", DEFAULT_MAX_PLAYERS),
				Boolean.TRUE.equals(d.getBoolean("autoMatch")), Boolean.TRUE.equals(d.getBoolean("inviteOnly")), number(d, "createdAt"), number(d, "updatedAt"));
	}
	private GameSession copy(GameSession s, List<String> members, long updatedAt) {
		return new GameSession(s.sessionId(), s.sessionName(), members, s.maxPlayers(), s.autoMatch(), s.inviteOnly(), s.createdAt(), updatedAt);
	}
	private void requirePassword(DocumentSnapshot d, String password) {
		if (!Boolean.TRUE.equals(d.getBoolean("inviteOnly"))) return;
		String salt = d.getString("invitePasswordSalt"), expected = d.getString("invitePasswordHash");
		if (salt == null || expected == null || !expected.equals(hash(salt, password == null ? "" : password.trim())))
			throw api(HttpStatus.FORBIDDEN, "Invalid session password.");
	}
	private String hash(String salt, String password) {
		try { return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest((salt + ":" + password).getBytes(StandardCharsets.UTF_8))); }
		catch (NoSuchAlgorithmException error) { throw unavailable(error); }
	}
	private CollectionReference sessions() { firebaseAdminProvider.getAuth(); return firestore().collection(COLLECTION_NAME); }
	private Firestore firestore() { return FirestoreClient.getFirestore(); }
	private void requireUid(String uid) { if (uid == null || uid.isBlank()) throw api(HttpStatus.UNAUTHORIZED, "Authentication required."); }
	private int integer(DocumentSnapshot d, String f, int fallback) { Long n = d.getLong(f); return n == null ? fallback : n.intValue(); }
	private long number(DocumentSnapshot d, String f) { Long n = d.getLong(f); return n == null ? 0 : n; }
	private String value(String v, String fallback) { return v == null || v.isBlank() ? fallback : v; }
	private void await(com.google.api.core.ApiFuture<?> future) { try { future.get(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw unavailable(e); } catch (ExecutionException e) { throw unavailable(e); } }
	private RuntimeException unwrap(ExecutionException error) { return error.getCause() instanceof AuthApiException apiError ? apiError : unavailable(error); }
	private AuthApiException api(HttpStatus status, String message) { return new AuthApiException(status, message); }
	private AuthApiException unavailable(Exception ignored) { return api(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to access game sessions."); }
}
