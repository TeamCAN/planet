package com.example.planet_server.user;

import jakarta.validation.constraints.NotBlank;

public record PeerIdRequest(@NotBlank String peerId) {
}
