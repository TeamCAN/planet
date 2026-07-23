package com.example.planet_server.game_session;

import java.util.List;

public record GameSession(
		String sessionId,
		String sessionName,
		String hostPeerId,
		List<String> members,
		int maxPlayers,
		boolean autoMatch,
		boolean inviteOnly,
		long createdAt,
		long updatedAt) {
}
