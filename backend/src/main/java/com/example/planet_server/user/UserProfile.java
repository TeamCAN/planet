package com.example.planet_server.user;

public record UserProfile(
		String uid,
		String email,
		String displayName,
		String photoURL,
		long createdAt,
		long lastLoginAt,
		String peerId) {
}
