package com.example.planet_server.dedicated;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.corundumstudio.socketio.SocketIOClient;

@Component
public class DedicatedClientRegistry {
	public record ClientState(UUID socketId, String playerId, String sessionId) {}

	private final ConcurrentHashMap<UUID, ClientState> bySocket = new ConcurrentHashMap<>();
	private final ConcurrentHashMap<String, UUID> socketByPlayer = new ConcurrentHashMap<>();

	public Optional<UUID> authenticate(SocketIOClient client, String playerId) {
		UUID oldSocket = socketByPlayer.put(playerId, client.getSessionId());
		bySocket.put(client.getSessionId(), new ClientState(client.getSessionId(), playerId, null));
		return oldSocket == null || oldSocket.equals(client.getSessionId()) ? Optional.empty() : Optional.of(oldSocket);
	}

	public Optional<ClientState> get(SocketIOClient client) {
		return Optional.ofNullable(bySocket.get(client.getSessionId()))
                .filter(state -> state.socketId().equals(socketByPlayer.get(state.playerId())));
	}

	public Optional<UUID> socketIdOf(String playerId) {
		return Optional.ofNullable(socketByPlayer.get(playerId));
	}

	public void join(SocketIOClient client, String sessionId) {
		get(client).ifPresent(state -> bySocket.put(state.socketId(), new ClientState(state.socketId(), state.playerId(), sessionId)));
	}

    public boolean hasMembers(String sessionId) {
        return bySocket.values().stream().anyMatch(state -> sessionId.equals(state.sessionId())
                && state.socketId().equals(socketByPlayer.get(state.playerId())));
    }

	public void leave(SocketIOClient client) {
		get(client).ifPresent(state -> bySocket.put(state.socketId(), new ClientState(state.socketId(), state.playerId(), null)));
	}

	public Optional<ClientState> remove(SocketIOClient client) {
		return removeSocket(client.getSessionId());
	}

	public Optional<ClientState> removeSocket(UUID socketId) {
		ClientState removed = bySocket.remove(socketId);
		if (removed == null) return Optional.empty();
		boolean current = socketByPlayer.remove(removed.playerId(), socketId);
		return current ? Optional.of(removed) : Optional.empty();
	}
}
