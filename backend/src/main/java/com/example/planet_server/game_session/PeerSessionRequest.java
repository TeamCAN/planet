package com.example.planet_server.game_session;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PeerSessionRequest(
		@NotBlank String peerId,
		@Size(max = 64) String invitePassword) {
}
