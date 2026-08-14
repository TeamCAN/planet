package com.example.planet_server.dedicated;

import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import com.corundumstudio.socketio.SocketIOClient;
import com.corundumstudio.socketio.SocketIOServer;
import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.dedicated.DedicatedClientRegistry.ClientState;
import com.example.planet_server.dedicated.dto.DedicatedCreateSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedJoinSessionPayload;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.example.planet_server.dedicated.dto.DedicatedSessionView;
import com.example.planet_server.dedicated.rtdb.ServerLockLostException;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.google.firebase.auth.FirebaseAuthException;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

@Component
public class DedicatedSocketHandler {
	private static final Logger log = LoggerFactory.getLogger(DedicatedSocketHandler.class);

	private final SocketIOServer server;
	private final FirebaseAdminProvider firebase;
	private final DedicatedClientRegistry clients;
	private final DedicatedSessionRegistry sessions;
	private final DedicatedRoomRuntime runtime;
	private final ScheduledExecutorService broadcaster = Executors.newSingleThreadScheduledExecutor();

	public DedicatedSocketHandler(SocketIOServer server, FirebaseAdminProvider firebase, DedicatedClientRegistry clients,
			DedicatedSessionRegistry sessions, DedicatedRoomRuntime runtime) {
		this.server = server;
		this.firebase = firebase;
		this.clients = clients;
		this.sessions = sessions;
		this.runtime = runtime;
	}

	@PostConstruct
	void register() {
		server.addConnectListener(this::connect);
		server.addDisconnectListener(this::disconnect);
		server.addEventListener(DedicatedSocketEvents.SESSION_LIST, Object.class, (client, ignored, ack) -> sendSessionList(client));
		server.addEventListener(DedicatedSocketEvents.SESSION_CREATE, DedicatedCreateSessionPayload.class, (client, payload, ack) -> create(client, payload));
		server.addEventListener(DedicatedSocketEvents.SESSION_JOIN, DedicatedJoinSessionPayload.class, (client, payload, ack) -> join(client, payload));
		server.addEventListener(DedicatedSocketEvents.SESSION_AUTO_JOIN, Object.class, (client, ignored, ack) -> autoJoin(client));
		server.addEventListener(DedicatedSocketEvents.SESSION_LEAVE, Object.class, (client, ignored, ack) -> leave(client));
		server.addEventListener(DedicatedSocketEvents.SYNC_INITIAL_REQUEST, Object.class, (client, ignored, ack) -> sendInitialSync(client));
		server.addEventListener(DedicatedSocketEvents.NETWORK_MESSAGE, DedicatedNetworkMessage.class, (client, message, ack) -> message(client, message));
		broadcaster.scheduleAtFixedRate(this::flushWorldStates, 34, 34, TimeUnit.MILLISECONDS);
	}

	private void connect(SocketIOClient client) {
		String token = authToken(client);
		try {
			if (token == null || token.isBlank()) throw new IllegalArgumentException();
			String uid = firebase.getAuth().verifyIdToken(token).getUid();
			clients.authenticate(client, uid).map(server::getClient).filter(java.util.Objects::nonNull).ifPresent(SocketIOClient::disconnect);
			sendSessionList(client);
		} catch (FirebaseAuthException | IllegalArgumentException error) {
			error(client, "UNAUTHORIZED", "Firebase authentication is required.");
			client.disconnect();
		}
	}

	private void create(SocketIOClient client, DedicatedCreateSessionPayload payload) {
		ClientState state = requireClient(client);
		if (state == null) return;
		try {
			leaveCurrentSession(client, state);
			enterSession(client, state.playerId(), sessions.create(state.playerId(), payload));
		} catch (AuthApiException error) {
			error(client, sessionErrorCode(error), error.getMessage());
		} catch (ServerLockLostException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		} catch (IllegalStateException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		}
	}

	private void join(SocketIOClient client, DedicatedJoinSessionPayload payload) {
		ClientState state = requireClient(client);
		if (state == null) return;
		if (payload == null || payload.sessionId() == null || payload.sessionId().isBlank()) {
			error(client, "INVALID_PAYLOAD", "sessionId is required.");
			return;
		}
		try {
			leaveCurrentSession(client, state);
			enterSession(client, state.playerId(), sessions.join(state.playerId(), payload.sessionId(), payload.invitePassword()));
		} catch (AuthApiException error) {
			error(client, sessionErrorCode(error), error.getMessage());
		} catch (ServerLockLostException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		} catch (IllegalStateException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		}
	}

	private void autoJoin(SocketIOClient client) {
		ClientState state = requireClient(client);
		if (state == null) return;
		try {
			leaveCurrentSession(client, state);
			enterSession(client, state.playerId(), sessions.autoJoin(state.playerId()));
		} catch (AuthApiException error) {
			error(client, sessionErrorCode(error), error.getMessage());
		} catch (ServerLockLostException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		} catch (IllegalStateException error) {
			error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
		}
	}

	private void enterSession(SocketIOClient client, String playerId, DedicatedSessionView session) {
		client.joinRoom(session.sessionId());
		clients.join(client, session.sessionId());
		client.sendEvent(DedicatedSocketEvents.SESSION_JOINED, Map.of(
				"sessionId", session.sessionId(),
				"playerId", playerId,
				"session", session));
		client.sendEvent(DedicatedSocketEvents.SYNC_INITIAL, runtime.initialSync(session.sessionId()));
		server.getRoomOperations(session.sessionId()).sendEvent(DedicatedSocketEvents.SESSION_UPDATED, Map.of("session", session));
		broadcastSessionList();
	}

	private void message(SocketIOClient client, DedicatedNetworkMessage message) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null || state.sessionId() == null) {
			error(client, "NOT_A_MEMBER", "Join a session first.");
			return;
		}
		if (message == null || message.type() == null || (message.data() == null && !"playerLeave".equals(message.type()))) {
			error(client, "INVALID_PAYLOAD", "Message type and data are required.");
			return;
		}
		if (!isSupportedMessage(message.type())) {
			error(client, "INVALID_PAYLOAD", "Unsupported message type.");
			return;
		}
		DedicatedNetworkMessage trusted = sanitize(message, state.playerId());
		runtime.apply(state.sessionId(), state.playerId(), trusted);
		if ("transform".equals(message.type()) || "snowballSync".equals(message.type())) return;
		if ("chat".equals(message.type()) && "whisper".equals(message.data().path("channel").asText())) {
			String target = message.data().path("targetId").asText();
			server.getRoomOperations(state.sessionId()).getClients().stream()
					.filter(targetClient -> clients.get(targetClient).map(s -> s.playerId().equals(target) || s.playerId().equals(state.playerId())).orElse(false))
					.forEach(targetClient -> targetClient.sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, trusted));
			return;
		}
		server.getRoomOperations(state.sessionId()).sendEvent(DedicatedSocketEvents.NETWORK_MESSAGE, trusted);
	}

	private DedicatedNetworkMessage sanitize(DedicatedNetworkMessage message, String playerId) {
		JsonNode data = message.data();
		if (!(data instanceof ObjectNode object)) return new DedicatedNetworkMessage(message.type(), data, playerId);
		ObjectNode trusted = object.deepCopy();
		switch (message.type()) {
			case "snowballSync" -> trusted.put("ownerPeerId", playerId);
			case "snowImpactHill" -> trusted.put("creatorPeerId", playerId);
			case "snowImpactHillCarveResult" -> trusted.put("awardedPeerId", playerId);
			case "snowTrail" -> trusted.put("sourcePeerId", playerId);
			case "nameTagSync" -> trusted.put("peerId", playerId);
			case "chat" -> trusted.put("senderId", playerId);
			default -> { }
		}
		return new DedicatedNetworkMessage(message.type(), trusted, playerId);
	}

	private boolean isSupportedMessage(String type) {
		return switch (type) {
			case "transform", "snowballSync", "snowImpactHill", "snowImpactHillCarveResult",
					"snowImpactHillRemove", "snowTrail", "chat", "nameTagSync", "playerLeave" -> true;
			default -> false;
		};
	}

	private void sendInitialSync(SocketIOClient client) {
		clients.get(client)
				.filter(state -> state.sessionId() != null)
				.ifPresent(state -> client.sendEvent(DedicatedSocketEvents.SYNC_INITIAL, runtime.initialSync(state.sessionId())));
	}

	private void leave(SocketIOClient client) {
		clients.get(client).ifPresent(state -> {
			try {
				leaveCurrentSession(client, state);
				clients.leave(client);
			} catch (AuthApiException error) {
				error(client, sessionErrorCode(error), error.getMessage());
			} catch (ServerLockLostException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
			} catch (IllegalStateException error) {
				error(client, "SESSION_STORE_UNAVAILABLE", error.getMessage());
			}
		});
	}

	private void disconnect(SocketIOClient client) {
		clients.remove(client).ifPresent(state -> {
			try {
				leaveCurrentSession(client, state);
			} catch (RuntimeException error) {
				log.warn("Failed to leave dedicated session during socket disconnect.", error);
			}
		});
	}

	private void leaveCurrentSession(SocketIOClient client, ClientState state) {
		if (state.sessionId() == null) return;
		String sessionId = state.sessionId();
		sessions.leave(state.playerId(), sessionId);
		client.leaveRoom(sessionId);
		runtime.removePlayer(sessionId, state.playerId());
		if (!sessions.exists(sessionId)) {
			runtime.removeRoom(sessionId);
		}
		server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.PLAYER_LEFT, Map.of("playerId", state.playerId()));
		client.sendEvent(DedicatedSocketEvents.SESSION_LEFT, Map.of("sessionId", sessionId));
		broadcastSessionList();
	}

	private void sendSessionList(SocketIOClient client) {
		client.sendEvent(DedicatedSocketEvents.SESSION_LIST, Map.of("sessions", sessions.list()));
	}

	private void broadcastSessionList() {
		server.getBroadcastOperations().sendEvent(DedicatedSocketEvents.SESSIONS_UPDATED, Map.of("sessions", sessions.list()));
	}

	private void flushWorldStates() {
		for (String sessionId : runtime.sessionIds()) {
			Map<String, Object> state = runtime.drainWorldState(sessionId);
			if (state != null) server.getRoomOperations(sessionId).sendEvent(DedicatedSocketEvents.WORLD_STATE, state);
		}
	}

	private ClientState requireClient(SocketIOClient client) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null) error(client, "UNAUTHORIZED", "Authentication is required.");
		return state;
	}

	private String authToken(SocketIOClient client) {
		String urlToken = client.getHandshakeData().getSingleUrlParam("token");
		if (urlToken != null && !urlToken.isBlank()) return urlToken;
		Object auth = client.getHandshakeData().getAuthToken();
		if (auth instanceof Map<?, ?> values) {
			Object token = values.get("token");
			return token == null ? null : token.toString();
		}
		return auth instanceof String token ? token : null;
	}

	private void error(SocketIOClient client, String code, String message) {
		client.sendEvent(DedicatedSocketEvents.SESSION_ERROR, Map.of("code", code, "message", message));
	}

	private String sessionErrorCode(AuthApiException error) {
		HttpStatus status = error.getStatus();
		if (status == HttpStatus.NOT_FOUND) return "SESSION_NOT_FOUND";
		if (status == HttpStatus.CONFLICT) return "SESSION_CONFLICT";
		if (status == HttpStatus.FORBIDDEN) return "SESSION_FORBIDDEN";
		if (status == HttpStatus.BAD_REQUEST) return "INVALID_PAYLOAD";
		if (status == HttpStatus.UNAUTHORIZED) return "UNAUTHORIZED";
		return "SESSION_STORE_UNAVAILABLE";
	}

	@PreDestroy
	void shutdown() {
		broadcaster.shutdownNow();
	}
}
