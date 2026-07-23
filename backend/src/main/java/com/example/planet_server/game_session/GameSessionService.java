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

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

	private static final Logger log = LoggerFactory.getLogger(GameSessionService.class);
	private static final String COLLECTION_NAME = "gameSessions";
	private static final int DEFAULT_MAX_PLAYERS = 8;
	private static final long MEMBER_HEARTBEAT_TIMEOUT_MS = 45_000L;

	private final FirebaseAdminProvider firebaseAdminProvider;

	public GameSessionService(FirebaseAdminProvider firebaseAdminProvider) {
		this.firebaseAdminProvider = firebaseAdminProvider;
	}

	public GameSession createSession(String ownerUid, CreateGameSessionRequest request) {
		String sessionId = UUID.randomUUID().toString();
		long now = System.currentTimeMillis();
		int maxPlayers = request.maxPlayers() == null ? DEFAULT_MAX_PLAYERS : request.maxPlayers();
		String sessionName = request.sessionName() == null || request.sessionName().isBlank()
				? "New Session"
				: request.sessionName().trim();
		boolean autoMatch = Boolean.TRUE.equals(request.autoMatch());
		boolean inviteOnly = Boolean.TRUE.equals(request.inviteOnly());
		if (autoMatch && inviteOnly) {
			throw new AuthApiException(HttpStatus.BAD_REQUEST, "Automatic sessions cannot be invite-only.");
		}
		String invitePassword = request.invitePassword() == null ? "" : request.invitePassword().trim();
		if (inviteOnly && invitePassword.isBlank()) {
			throw new AuthApiException(HttpStatus.BAD_REQUEST, "Invite-only sessions require a password.");
		}

		Map<String, Object> data = new HashMap<>();
		data.put("sessionId", sessionId);
		data.put("sessionName", sessionName);
		data.put("hostPeerId", request.hostPeerId());
		data.put("members", List.of(request.hostPeerId()));
		data.put("memberHeartbeats", Map.of(request.hostPeerId(), now));
		data.put("maxPlayers", maxPlayers);
		data.put("ownerUid", ownerUid == null ? "" : ownerUid);
		data.put("autoMatch", autoMatch);
		data.put("inviteOnly", inviteOnly);
		if (inviteOnly) {
			String salt = UUID.randomUUID().toString();
			data.put("invitePasswordSalt", salt);
			data.put("invitePasswordHash", hashInvitePassword(salt, invitePassword));
		}
		data.put("createdAt", now);
		data.put("updatedAt", now);

		try {
			sessions().document(sessionId).set(data).get();
			GameSession session = getSession(sessionId);
			log.info("[GameSession] CREATED id={} name=\"{}\" hostPeerId={} ownerUid={} members={}/{}",
					session.sessionId(),
					session.sessionName(),
					session.hostPeerId(),
					ownerUid == null ? "guest" : ownerUid,
					session.members().size(),
					session.maxPlayers());
			return session;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public List<GameSession> listSessions() {
		try {
			var documents = sessions().get().get().getDocuments();
			for (DocumentSnapshot document : documents) {
				pruneInactiveMembers(document);
			}
			return sessions().get().get().getDocuments().stream()
					.map(this::fromDocument)
					.sorted(Comparator.comparingLong(GameSession::updatedAt).reversed())
					.toList();
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public GameSession getSession(String sessionId) {
		try {
			DocumentSnapshot snapshot = sessions().document(sessionId).get().get();
			if (!snapshot.exists()) {
				throw new AuthApiException(HttpStatus.NOT_FOUND, "Session not found.");
			}
			return fromDocument(snapshot);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	public GameSession joinSession(String uid, String sessionId, String peerId, String invitePassword) {
		try {
			DocumentReference sessionRef = sessions().document(sessionId);
			GameSession joinedSession = firestore().runTransaction(transaction -> {
				DocumentSnapshot snapshot = transaction.get(sessionRef).get();
				if (!snapshot.exists()) {
					throw new AuthApiException(HttpStatus.NOT_FOUND, "Session not found.");
				}

				GameSession session = fromDocument(snapshot);
				List<String> members = new ArrayList<>(session.members());
				Map<String, Object> heartbeats = heartbeatMap(snapshot);
				long now = System.currentTimeMillis();
				if (!members.contains(peerId)) {
					requireInvitePassword(snapshot, invitePassword);
					if (members.size() >= session.maxPlayers()) {
						throw new AuthApiException(HttpStatus.CONFLICT, "Session is full.");
					}
					members.add(peerId);
				}
				heartbeats.put(peerId, now);

				transaction.update(sessionRef, Map.of(
						"members", members,
						"memberHeartbeats", heartbeats,
						"lastJoinedUid", uid == null ? "" : uid,
						"updatedAt", now));
				return new GameSession(
						session.sessionId(),
						session.sessionName(),
						session.hostPeerId(),
						members,
						session.maxPlayers(),
						session.autoMatch(),
						session.inviteOnly(),
						session.createdAt(),
						now);
			}).get();
			log.info("[GameSession] JOINED id={} name=\"{}\" peerId={} uid={} hostPeerId={} members={}/{}",
					joinedSession.sessionId(),
					joinedSession.sessionName(),
					peerId,
					uid == null ? "guest" : uid,
					joinedSession.hostPeerId(),
					joinedSession.members().size(),
					joinedSession.maxPlayers());
			return joinedSession;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unwrap(error);
		}
	}

	public void leaveSession(String sessionId, String peerId) {
		try {
			DocumentReference sessionRef = sessions().document(sessionId);
			LeaveSessionLogResult result = firestore().runTransaction(transaction -> {
				DocumentSnapshot snapshot = transaction.get(sessionRef).get();
				if (!snapshot.exists()) {
					return new LeaveSessionLogResult(sessionId, "", peerId, "", List.of(), 0, false, true);
				}

				GameSession session = fromDocument(snapshot);
				List<String> members = new ArrayList<>(session.members());
				members.remove(peerId);
				if (members.isEmpty()) {
					transaction.delete(sessionRef);
					return new LeaveSessionLogResult(
							session.sessionId(),
							session.sessionName(),
							peerId,
							session.hostPeerId(),
							members,
							session.maxPlayers(),
							true,
							false);
				}

				Map<String, Object> updates = new HashMap<>();
				Map<String, Object> heartbeats = heartbeatMap(snapshot);
				heartbeats.remove(peerId);
				updates.put("members", members);
				updates.put("memberHeartbeats", heartbeats);
				updates.put("updatedAt", System.currentTimeMillis());
				String nextHostPeerId = session.hostPeerId();
				if (peerId.equals(session.hostPeerId())) {
					nextHostPeerId = members.get(0);
					updates.put("hostPeerId", nextHostPeerId);
				}
				transaction.update(sessionRef, updates);
				return new LeaveSessionLogResult(
						session.sessionId(),
						session.sessionName(),
						peerId,
						nextHostPeerId,
						members,
						session.maxPlayers(),
						false,
						false);
			}).get();
			if (result.notFound()) {
				log.info("[GameSession] LEAVE_SKIPPED id={} peerId={} reason=session-not-found",
						result.sessionId(),
						result.peerId());
			} else if (result.deleted()) {
				log.info("[GameSession] DELETED id={} name=\"{}\" lastPeerId={} reason=empty-session",
						result.sessionId(),
						result.sessionName(),
						result.peerId());
			} else {
				log.info("[GameSession] LEFT id={} name=\"{}\" peerId={} hostPeerId={} members={}/{}",
						result.sessionId(),
						result.sessionName(),
						result.peerId(),
						result.hostPeerId(),
						result.members().size(),
						result.maxPlayers());
			}
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unwrap(error);
		}
	}

	public GameSession heartbeatSession(String sessionId, String peerId) {
		try {
			DocumentReference sessionRef = sessions().document(sessionId);
			GameSession session = firestore().runTransaction(transaction -> {
				DocumentSnapshot snapshot = transaction.get(sessionRef).get();
				if (!snapshot.exists()) {
					throw new AuthApiException(HttpStatus.NOT_FOUND, "Session not found.");
				}

				GameSession current = fromDocument(snapshot);
				if (!current.members().contains(peerId)) {
					throw new AuthApiException(HttpStatus.NOT_FOUND, "Peer is not in this session.");
				}

				long now = System.currentTimeMillis();
				Map<String, Object> heartbeats = heartbeatMap(snapshot);
				heartbeats.put(peerId, now);
				transaction.update(sessionRef, Map.of(
						"memberHeartbeats", heartbeats,
						"updatedAt", now));
				return new GameSession(
						current.sessionId(),
						current.sessionName(),
						current.hostPeerId(),
						current.members(),
						current.maxPlayers(),
						current.autoMatch(),
						current.inviteOnly(),
						current.createdAt(),
						now);
			}).get();
			log.debug("[GameSession] HEARTBEAT id={} peerId={} members={}/{}",
					session.sessionId(),
					peerId,
					session.members().size(),
					session.maxPlayers());
			return session;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unwrap(error);
		}
	}

	public PromoteHostResponse promoteHost(String sessionId, String oldHostPeerId, String peerId) {
		try {
			DocumentReference sessionRef = sessions().document(sessionId);
			PromoteHostResponse response = firestore().runTransaction(transaction -> {
				DocumentSnapshot snapshot = transaction.get(sessionRef).get();
				if (!snapshot.exists()) {
					return new PromoteHostResponse(false, null);
				}

				GameSession session = fromDocument(snapshot);
				if (!oldHostPeerId.equals(session.hostPeerId())) {
					return new PromoteHostResponse(false, session);
				}

				List<String> members = new ArrayList<>(session.members());
				members.remove(oldHostPeerId);
				if (members.isEmpty() || !peerId.equals(members.get(0))) {
					return new PromoteHostResponse(false, session);
				}

				long now = System.currentTimeMillis();
				transaction.update(sessionRef, Map.of(
						"members", members,
						"hostPeerId", peerId,
						"updatedAt", now));
				GameSession promotedSession = new GameSession(
						session.sessionId(),
						session.sessionName(),
						peerId,
						members,
						session.maxPlayers(),
						session.autoMatch(),
						session.inviteOnly(),
						session.createdAt(),
						now);
				return new PromoteHostResponse(true, promotedSession);
			}).get();
			if (response.promoted()) {
				log.info("[GameSession] HOST_PROMOTED id={} oldHostPeerId={} newHostPeerId={} members={}/{}",
						response.session().sessionId(),
						oldHostPeerId,
						peerId,
						response.session().members().size(),
						response.session().maxPlayers());
			} else {
				log.info("[GameSession] HOST_PROMOTE_SKIPPED id={} oldHostPeerId={} requestedPeerId={} reason=not-eligible",
						sessionId,
						oldHostPeerId,
						peerId);
			}
			return response;
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unwrap(error);
		}
	}

	public void deleteSession(String sessionId) {
		try {
			sessions().document(sessionId).delete().get();
			log.info("[GameSession] DELETED id={} reason=manual-delete", sessionId);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	private CollectionReference sessions() {
		firebaseAdminProvider.getAuth();
		return firestore().collection(COLLECTION_NAME);
	}

	private Firestore firestore() {
		return FirestoreClient.getFirestore();
	}

	private void pruneInactiveMembers(DocumentSnapshot document) {
		Map<String, Object> heartbeats = heartbeatMap(document);
		long now = System.currentTimeMillis();
		long updatedAt = longValue(document, "updatedAt");

		if (heartbeats.isEmpty()) {
			if (updatedAt == 0 || now - updatedAt > MEMBER_HEARTBEAT_TIMEOUT_MS) {
				deleteExpiredSession(document.getId(), "expired-without-heartbeat");
			}
			return;
		}

		GameSession session = fromDocument(document);
		List<String> activeMembers = session.members().stream()
				.filter(member -> isActiveHeartbeat(heartbeats.get(member), now))
				.toList();
		if (activeMembers.size() == session.members().size()) {
			return;
		}

		if (activeMembers.isEmpty()) {
			deleteExpiredSession(session.sessionId(), "no-active-members");
			return;
		}

		Map<String, Object> activeHeartbeats = new HashMap<>();
		for (String member : activeMembers) {
			activeHeartbeats.put(member, heartbeats.get(member));
		}
		String hostPeerId = activeMembers.contains(session.hostPeerId()) ? session.hostPeerId() : activeMembers.get(0);

		try {
			sessions().document(session.sessionId()).update(Map.of(
					"members", activeMembers,
					"memberHeartbeats", activeHeartbeats,
					"hostPeerId", hostPeerId,
					"updatedAt", now)).get();
			log.info("[GameSession] PRUNED id={} removed={} hostPeerId={} members={}/{}",
					session.sessionId(),
					session.members().size() - activeMembers.size(),
					hostPeerId,
					activeMembers.size(),
					session.maxPlayers());
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	private boolean isActiveHeartbeat(Object value, long now) {
		if (!(value instanceof Number heartbeatAt)) {
			return false;
		}
		return now - heartbeatAt.longValue() <= MEMBER_HEARTBEAT_TIMEOUT_MS;
	}

	@SuppressWarnings("unchecked")
	private Map<String, Object> heartbeatMap(DocumentSnapshot document) {
		Map<String, Object> heartbeats = (Map<String, Object>) document.get("memberHeartbeats");
		return heartbeats == null ? new HashMap<>() : new HashMap<>(heartbeats);
	}

	private void deleteExpiredSession(String sessionId, String reason) {
		try {
			sessions().document(sessionId).delete().get();
			log.info("[GameSession] DELETED id={} reason={}", sessionId, reason);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw unavailable(error);
		} catch (ExecutionException error) {
			throw unavailable(error);
		}
	}

	@SuppressWarnings("unchecked")
	private GameSession fromDocument(DocumentSnapshot document) {
		List<String> members = (List<String>) document.get("members");
		return new GameSession(
				valueOrDefault(document.getString("sessionId"), document.getId()),
				valueOrDefault(document.getString("sessionName"), "New Session"),
				valueOrDefault(document.getString("hostPeerId"), ""),
				members == null ? List.of() : members,
				intValue(document, "maxPlayers", DEFAULT_MAX_PLAYERS),
				Boolean.TRUE.equals(document.getBoolean("autoMatch")),
				Boolean.TRUE.equals(document.getBoolean("inviteOnly")),
				longValue(document, "createdAt"),
				longValue(document, "updatedAt"));
	}

	private void requireInvitePassword(DocumentSnapshot document, String invitePassword) {
		if (!Boolean.TRUE.equals(document.getBoolean("inviteOnly"))) {
			return;
		}

		String salt = document.getString("invitePasswordSalt");
		String expectedHash = document.getString("invitePasswordHash");
		String providedPassword = invitePassword == null ? "" : invitePassword.trim();
		if (salt == null || expectedHash == null || providedPassword.isBlank()
				|| !expectedHash.equals(hashInvitePassword(salt, providedPassword))) {
			throw new AuthApiException(HttpStatus.FORBIDDEN, "Invalid session password.");
		}
	}

	private String hashInvitePassword(String salt, String invitePassword) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			byte[] hashed = digest.digest((salt + ":" + invitePassword).getBytes(StandardCharsets.UTF_8));
			return Base64.getEncoder().encodeToString(hashed);
		} catch (NoSuchAlgorithmException error) {
			throw unavailable(error);
		}
	}

	private int intValue(DocumentSnapshot document, String field, int defaultValue) {
		Long value = document.getLong(field);
		return value == null ? defaultValue : value.intValue();
	}

	private long longValue(DocumentSnapshot document, String field) {
		Long value = document.getLong(field);
		return value == null ? 0L : value;
	}

	private String valueOrDefault(String value, String defaultValue) {
		return value == null || value.isBlank() ? defaultValue : value;
	}

	private RuntimeException unwrap(ExecutionException error) {
		Throwable cause = error.getCause();
		if (cause instanceof AuthApiException apiError) {
			return apiError;
		}
		return unavailable(error);
	}

	private AuthApiException unavailable(Exception error) {
		return new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to access game sessions.");
	}

	private record LeaveSessionLogResult(
			String sessionId,
			String sessionName,
			String peerId,
			String hostPeerId,
			List<String> members,
			int maxPlayers,
			boolean deleted,
			boolean notFound) {
	}
}
