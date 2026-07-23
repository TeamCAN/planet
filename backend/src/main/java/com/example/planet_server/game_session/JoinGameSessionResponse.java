package com.example.planet_server.game_session;

public record JoinGameSessionResponse(GameSession session, String hostPeerId) {
}
