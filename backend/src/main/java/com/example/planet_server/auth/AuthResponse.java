package com.example.planet_server.auth;

public record AuthResponse(AuthUser user) {

	public record AuthUser(String uid, String email, String displayName, String photoURL) {
	}
}
