package com.example.planet_server.game_session;

import jakarta.validation.constraints.Size;

public record JoinSessionRequest(@Size(max = 64) String invitePassword) {
}
