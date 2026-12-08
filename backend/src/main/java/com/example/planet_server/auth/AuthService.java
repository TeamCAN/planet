package com.example.planet_server.auth;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import com.example.planet_server.auth.AuthResponse.AuthUser;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.example.planet_server.user.UserProfileService;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.UserRecord;

@Service
public class AuthService {

	private final FirebaseAdminProvider firebaseAdminProvider;
	private final UserProfileService userProfileService;
	private final AdminAccounts adminAccounts;
	private final RestClient identityToolkitClient;
	private final String firebaseWebApiKey;

	public AuthService(
			FirebaseAdminProvider firebaseAdminProvider,
			UserProfileService userProfileService,
			AdminAccounts adminAccounts,
			@Value("${firebase.web-api-key}") String firebaseWebApiKey) {
		this.firebaseAdminProvider = firebaseAdminProvider;
		this.userProfileService = userProfileService;
		this.adminAccounts = adminAccounts;
		this.firebaseWebApiKey = firebaseWebApiKey;
		this.identityToolkitClient = RestClient.create("https://identitytoolkit.googleapis.com");
	}

	public AuthResponse signUp(AuthRequest request) {
		UserRecord user;
		try {
			String displayName = request.email().substring(0, request.email().indexOf("@"));
			user = getFirebaseAuth().createUser(new UserRecord.CreateRequest()
					.setEmail(request.email())
					.setPassword(request.password())
					.setDisplayName(displayName));
		} catch (FirebaseAuthException error) {
			throw new AuthApiException(HttpStatus.BAD_REQUEST, "Unable to create account. The email may already be in use.");
		}
		userProfileService.initializeProfile(user);
		return createResponse(user);
	}

	public AuthResponse login(AuthRequest request) {
		requireWebApiKey();

		try {
			PasswordLoginResponse loginResponse = identityToolkitClient.post()
					.uri("/v1/accounts:signInWithPassword?key={key}", firebaseWebApiKey)
					.body(Map.of(
							"email", request.email(),
							"password", request.password(),
							"returnSecureToken", true))
					.retrieve()
					.body(PasswordLoginResponse.class);

			if (loginResponse == null || loginResponse.localId() == null) {
				throw new AuthApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
			}

			UserRecord user = getFirebaseAuth().getUser(loginResponse.localId());
			requireNotBanned(user.getUid());
			userProfileService.initializeProfile(user);
			return createResponse(user);
		} catch (RestClientResponseException error) {
			throw new AuthApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
		} catch (FirebaseAuthException error) {
			throw new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to access Firebase Authentication from the server.");
		}
	}

	public void resetPassword(EmailRequest request) {
		requireWebApiKey();
		try {
			identityToolkitClient.post()
					.uri("/v1/accounts:sendOobCode?key={key}", firebaseWebApiKey)
					.body(Map.of(
							"requestType", "PASSWORD_RESET",
							"email", request.email()))
					.retrieve()
					.toBodilessEntity();
		} catch (RestClientResponseException error) {
			throw new AuthApiException(HttpStatus.BAD_REQUEST, "Unable to send password reset email.");
		}
	}

	public AuthResponse currentUser(String uid) {
		try {
			requireNotBanned(uid);
			return createResponse(getFirebaseAuth().getUser(uid));
		} catch (FirebaseAuthException error) {
			throw new AuthApiException(HttpStatus.UNAUTHORIZED, "Unable to load authenticated user.");
		}
	}

	private void requireNotBanned(String uid) {
		try {
			var snapshot = com.google.firebase.cloud.FirestoreClient.getFirestore().collection("users").document(uid).get().get();
			if (!snapshot.exists() || !(snapshot.get("moderation") instanceof Map<?, ?> moderation) || !Boolean.TRUE.equals(moderation.get("banned"))) return;
			Object expires = moderation.get("expiresAt");
			if (expires instanceof Number number && number.longValue() > 0 && number.longValue() <= System.currentTimeMillis()) {
				snapshot.getReference().update("moderation", Map.of("banned", false)).get();
				return;
			}
			throw new AuthApiException(HttpStatus.FORBIDDEN, "This account is suspended.");
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to verify account status.");
		} catch (java.util.concurrent.ExecutionException error) {
			throw new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to verify account status.");
		}
	}

	private AuthResponse createResponse(UserRecord user) {
		return new AuthResponse(new AuthUser(
				user.getUid(),
				user.getEmail(),
				user.getDisplayName(),
				user.getPhotoUrl(),
				adminAccounts.roleFor(user.getUid())), adminAccounts.useAdmin());
	}

	private FirebaseAuth getFirebaseAuth() {
		try {
			return firebaseAdminProvider.getAuth();
		} catch (RuntimeException error) {
			throw new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Firebase Admin credentials are not configured on the server.");
		}
	}

	private void requireWebApiKey() {
		if (firebaseWebApiKey.isBlank()) {
			throw new AuthApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Firebase Web API key is not configured on the server.");
		}
	}

	private record PasswordLoginResponse(String localId) {
	}
}
