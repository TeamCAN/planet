package com.example.planet_server.realtime;

import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.springframework.stereotype.Component;
import org.springframework.context.annotation.Profile;

import com.corundumstudio.socketio.SocketIOClient;
import com.corundumstudio.socketio.SocketIOServer;
import com.example.planet_server.auth.AuthApiException;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.example.planet_server.game_session.CreateGameSessionRequest;
import com.example.planet_server.game_session.GameSession;
import com.example.planet_server.game_session.GameSessionService;
import com.example.planet_server.realtime.GameClientRegistry.ClientState;
import com.example.planet_server.realtime.dto.JoinSessionPayload;
import com.example.planet_server.realtime.dto.NetworkMessage;
import com.example.planet_server.realtime.event.SocketEventNames;
import com.google.firebase.auth.FirebaseAuthException;
import com.fasterxml.jackson.databind.node.ObjectNode;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

@Component
@Profile("legacy-session")
public class GameSocketHandler {
	private final SocketIOServer server;
	private final FirebaseAdminProvider firebase;
	private final GameSessionService sessions;
	private final GameClientRegistry clients;
	private final GameRoomRuntimeService runtime;
	private final ScheduledExecutorService broadcaster = Executors.newSingleThreadScheduledExecutor();

	public GameSocketHandler(SocketIOServer server, FirebaseAdminProvider firebase, GameSessionService sessions,
			GameClientRegistry clients, GameRoomRuntimeService runtime) {
		this.server = server; this.firebase = firebase; this.sessions = sessions; this.clients = clients; this.runtime = runtime;
	}

	@PostConstruct
	void register() {
		server.addConnectListener(this::connect);
		server.addDisconnectListener(this::disconnect);
		server.addEventListener(SocketEventNames.CREATE_SESSION, CreateGameSessionRequest.class, (client, payload, ack) -> create(client, payload));
		server.addEventListener(SocketEventNames.JOIN_SESSION, JoinSessionPayload.class, (client, payload, ack) -> join(client, payload));
		server.addEventListener(SocketEventNames.LEAVE_SESSION, Object.class, (client, ignored, ack) -> leave(client));
		server.addEventListener(SocketEventNames.REQUEST_INITIAL_SYNC, Object.class, (client, ignored, ack) -> sendInitialSync(client));
		server.addEventListener(SocketEventNames.NETWORK_MESSAGE, NetworkMessage.class, (client, message, ack) -> message(client, message));
		broadcaster.scheduleAtFixedRate(this::flushWorldStates, 34, 34, TimeUnit.MILLISECONDS);
	}

	private void connect(SocketIOClient client) {
		String token = authToken(client);
		try {
			if (token == null || token.isBlank()) throw new IllegalArgumentException();
			String uid = firebase.getAuth().verifyIdToken(token).getUid();
			clients.authenticate(client, uid).map(server::getClient).filter(java.util.Objects::nonNull).ifPresent(SocketIOClient::disconnect);
		} catch (FirebaseAuthException | IllegalArgumentException error) {
			error(client, "UNAUTHORIZED", "Firebase authentication is required.");
			client.disconnect();
		}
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

	private void join(SocketIOClient client, JoinSessionPayload payload) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null) { error(client, "UNAUTHORIZED", "Authentication is required."); return; }
		if (payload == null || payload.sessionId() == null || payload.sessionId().isBlank()) { error(client, "INVALID_PAYLOAD", "sessionId is required."); return; }
		try {
			GameSession session = sessions.joinSession(state.playerId(), payload.sessionId(), payload.invitePassword());
			enterSession(client, state, session);
		} catch (AuthApiException error) { error(client, "SESSION_JOIN_FAILED", error.getMessage()); }
	}

	private void create(SocketIOClient client, CreateGameSessionRequest payload) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null) { error(client, "UNAUTHORIZED", "Authentication is required."); return; }
		try {
			GameSession session = sessions.createSession(state.playerId(), payload == null
					? new CreateGameSessionRequest(null, null, null, null, null)
					: payload);
			enterSession(client, state, session);
		} catch (AuthApiException error) { error(client, "SESSION_CREATE_FAILED", error.getMessage()); }
	}

	private void enterSession(SocketIOClient client, ClientState state, GameSession session) {
		String previousSessionId = state.sessionId();
		if (previousSessionId != null && !previousSessionId.equals(session.sessionId())) {
			removeFromRuntime(client, state);
			sessions.leaveSession(previousSessionId, state.playerId());
			clients.leave(client);
		}
		client.joinRoom(session.sessionId());
		clients.join(client, session.sessionId());
		client.sendEvent(SocketEventNames.JOINED_SESSION, Map.of(
				"sessionId", session.sessionId(),
				"playerId", state.playerId(),
				"session", session));
		client.sendEvent(SocketEventNames.INITIAL_SYNC, runtime.initialSync(session.sessionId()));
	}

	private void message(SocketIOClient client, NetworkMessage message) {
		ClientState state = clients.get(client).orElse(null);
		if (state == null || state.sessionId() == null) { error(client, "NOT_A_MEMBER", "Join a session first."); return; }
		if (message == null || message.type() == null || (message.data() == null && !message.type().equals("playerLeave"))) { error(client, "INVALID_PAYLOAD", "Message type and data are required."); return; }
		if (!switch (message.type()) { case "transform", "snowballSync", "snowImpactHill", "snowTrail", "chat", "nameTagSync", "playerLeave" -> true; default -> false; }) {
			error(client, "INVALID_PAYLOAD", "Unsupported message type."); return;
		}
		NetworkMessage trusted = sanitize(message, state.playerId());
		runtime.apply(state.sessionId(), state.playerId(), trusted);
		if (message.type().equals("transform") || message.type().equals("snowballSync")) return;
		if (message.type().equals("chat") && "whisper".equals(message.data().path("channel").asText())) {
			String target = message.data().path("targetId").asText();
			server.getRoomOperations(state.sessionId()).getClients().stream()
					.filter(targetClient -> clients.get(targetClient).map(s -> s.playerId().equals(target) || s.playerId().equals(state.playerId())).orElse(false))
					.forEach(targetClient -> targetClient.sendEvent(SocketEventNames.NETWORK_MESSAGE, trusted));
			return;
		}
		server.getRoomOperations(state.sessionId()).sendEvent(SocketEventNames.NETWORK_MESSAGE, trusted);
	}

	private NetworkMessage sanitize(NetworkMessage message, String playerId) {
		if (!(message.data() instanceof ObjectNode object)) return message.withSender(playerId);
		ObjectNode data = object.deepCopy();
		switch (message.type()) {
			case "snowballSync" -> data.put("ownerPeerId", playerId);
			case "snowImpactHill", "snowTrail" -> data.put("sourcePeerId", playerId);
			case "nameTagSync" -> data.put("peerId", playerId);
			case "chat" -> data.put("senderId", playerId);
			default -> { }
		}
		return new NetworkMessage(message.type(), data, playerId);
	}

	private void sendInitialSync(SocketIOClient client) { clients.get(client).filter(s -> s.sessionId() != null).ifPresent(s -> client.sendEvent(SocketEventNames.INITIAL_SYNC, runtime.initialSync(s.sessionId()))); }
	private void leave(SocketIOClient client) { clients.get(client).filter(s -> s.sessionId() != null).ifPresent(s -> { removeFromRuntime(client, s); sessions.leaveSession(s.sessionId(), s.playerId()); clients.leave(client); }); }
	private void disconnect(SocketIOClient client) { clients.remove(client).filter(s -> s.sessionId() != null).ifPresent(s -> { removeFromRuntime(client, s); sessions.leaveSession(s.sessionId(), s.playerId()); }); }
	private void removeFromRuntime(SocketIOClient client, ClientState state) {
		client.leaveRoom(state.sessionId()); runtime.removePlayer(state.sessionId(), state.playerId());
		server.getRoomOperations(state.sessionId()).sendEvent(SocketEventNames.PLAYER_LEAVE, Map.of("playerId", state.playerId()));
	}
	private void flushWorldStates() {
		for (String roomId : runtime.roomIds()) {
			Map<String, Object> state = runtime.drainWorldState(roomId);
			if (state != null) server.getRoomOperations(roomId).sendEvent(SocketEventNames.WORLD_STATE, state);
		}
	}
	private void error(SocketIOClient client, String code, String message) { client.sendEvent(SocketEventNames.SESSION_ERROR, Map.of("code", code, "message", message)); }
	@PreDestroy void shutdown() { broadcaster.shutdownNow(); }
}
