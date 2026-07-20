package com.example.planet_server.realtime;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.corundumstudio.socketio.SocketIOClient;

@Component
public class GameClientRegistry {
	public record ClientState(UUID socketId, String playerId, String sessionId) {}
	private final ConcurrentHashMap<UUID, ClientState> bySocket = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<String, UUID> socketByPlayer = new ConcurrentHashMap<>();

	public Optional<UUID> authenticate(SocketIOClient client, String playerId) {
		UUID oldSocket = socketByPlayer.put(playerId, client.getSessionId());
		bySocket.put(client.getSessionId(), new ClientState(client.getSessionId(), playerId, null));
		if (oldSocket != null && !oldSocket.equals(client.getSessionId())) bySocket.remove(oldSocket);
		return oldSocket == null || oldSocket.equals(client.getSessionId()) ? Optional.empty() : Optional.of(oldSocket);
	}
	public Optional<ClientState> get(SocketIOClient client) { return Optional.ofNullable(bySocket.get(client.getSessionId())); }
	public void join(SocketIOClient client, String sessionId) { get(client).ifPresent(s -> bySocket.put(s.socketId(), new ClientState(s.socketId(), s.playerId(), sessionId))); }
	public void leave(SocketIOClient client) { get(client).ifPresent(s -> bySocket.put(s.socketId(), new ClientState(s.socketId(), s.playerId(), null))); }
	public Optional<ClientState> remove(SocketIOClient client) {
		ClientState removed = bySocket.remove(client.getSessionId());
		if (removed == null || !socketByPlayer.remove(removed.playerId(), client.getSessionId())) return Optional.empty();
		return Optional.of(removed);
	}
}
