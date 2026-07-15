package com.example.planet_server.game_session;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateGameSessionRequest(
		@Size(max = 40) String sessionName,
		@NotBlank String hostPeerId,
		@Min(2) @Max(32) Integer maxPlayers,
		Boolean autoMatch,
		Boolean inviteOnly,
		@Size(max = 64) String invitePassword) {
}
