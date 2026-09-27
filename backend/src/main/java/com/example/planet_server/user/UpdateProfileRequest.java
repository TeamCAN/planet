package com.example.planet_server.user;

import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(@Size(max = 40) String displayName, String photoURL,
		@Size(max = 40) String lastEntryNickname) {
}
