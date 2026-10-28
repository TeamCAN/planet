package com.example.planet_server.dedicated.dto;

public record DedicatedCreateSessionPayload(
		String sessionName,
		Integer maxPlayers,
		Boolean autoMatch,
		Boolean inviteOnly,
		String invitePassword,
        String planet,
        String requestId) {
    public DedicatedCreateSessionPayload(String sessionName, Integer maxPlayers, Boolean autoMatch, Boolean inviteOnly, String invitePassword, String planet) {
        this(sessionName, maxPlayers, autoMatch, inviteOnly, invitePassword, planet, null);
    }

    public DedicatedCreateSessionPayload(String sessionName, Integer maxPlayers, Boolean autoMatch, Boolean inviteOnly, String invitePassword) {
        this(sessionName, maxPlayers, autoMatch, inviteOnly, invitePassword, "PLANET", null);
    }
}
