package com.example.planet_server.dedicated.dto;

public record DedicatedCreateSessionPayload(
		String sessionName,
		Integer maxPlayers,
		Boolean autoMatch,
		Boolean inviteOnly,
		String invitePassword) {
}
