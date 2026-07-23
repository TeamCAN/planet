package com.example.planet_server.game_session;

import jakarta.validation.constraints.NotBlank;

public record PromoteHostRequest(
		@NotBlank String oldHostPeerId,
		@NotBlank String peerId) {
}
