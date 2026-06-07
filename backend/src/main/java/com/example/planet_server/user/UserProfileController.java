package com.example.planet_server.user;

import java.security.Principal;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/users")
public class UserProfileController {

	private final UserProfileService userProfileService;

	public UserProfileController(UserProfileService userProfileService) {
		this.userProfileService = userProfileService;
	}

	@GetMapping("/{uid}")
	UserProfile getProfile(@PathVariable String uid) {
		return userProfileService.getProfile(uid);
	}

	@PatchMapping("/me")
	UserProfile updateProfile(
			Principal principal,
			@Valid @RequestBody UpdateProfileRequest request) {
		return userProfileService.updateProfile(principal.getName(), request);
	}

	@DeleteMapping("/me")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void removeProfile(Principal principal) {
		userProfileService.removeProfile(principal.getName());
	}

	@GetMapping("/search/email")
	UserProfile searchByEmail(@RequestParam String email) {
		return userProfileService.searchByEmail(email);
	}

	@GetMapping("/search/display-name")
	List<UserProfile> searchByDisplayName(@RequestParam String displayName) {
		return userProfileService.searchByDisplayName(displayName);
	}

	@PatchMapping("/me/peer-id")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void updatePeerId(Principal principal, @Valid @RequestBody PeerIdRequest request) {
		userProfileService.updatePeerId(principal.getName(), request.peerId());
	}

	@GetMapping("/{uid}/peer-id")
	Map<String, String> getPeerId(@PathVariable String uid) {
		String peerId = userProfileService.getPeerId(uid);
		return peerId == null ? Map.of() : Map.of("peerId", peerId);
	}
}
