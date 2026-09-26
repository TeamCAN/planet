package com.example.planet_server.user;

public record UserProfile(
		String uid,
		String email,
		String displayName,
		String lastEntryNickname,
		String photoURL,
		long createdAt,
		long lastLoginAt) {
}
