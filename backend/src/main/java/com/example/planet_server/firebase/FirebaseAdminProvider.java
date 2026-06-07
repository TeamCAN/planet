package com.example.planet_server.firebase;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Base64;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;

@Component
public class FirebaseAdminProvider {

	private final ResourceLoader resourceLoader;
	private final String serviceAccountBase64;
	private final String serviceAccountPath;
	private FirebaseAuth firebaseAuth;

	public FirebaseAdminProvider(
			ResourceLoader resourceLoader,
			@Value("${firebase.service-account-base64}") String serviceAccountBase64,
			@Value("${firebase.service-account-path}") String serviceAccountPath) {
		this.resourceLoader = resourceLoader;
		this.serviceAccountBase64 = serviceAccountBase64;
		this.serviceAccountPath = serviceAccountPath;
	}

	public synchronized FirebaseAuth getAuth() {
		if (firebaseAuth == null) {
			FirebaseApp app = FirebaseApp.getApps().isEmpty()
					? initializeApp()
					: FirebaseApp.getInstance();
			firebaseAuth = FirebaseAuth.getInstance(app);
		}
		return firebaseAuth;
	}

	private FirebaseApp initializeApp() {
		if (!serviceAccountBase64.isBlank()) {
			try {
				byte[] serviceAccountBytes = Base64.getDecoder().decode(serviceAccountBase64);
				try (InputStream input = new ByteArrayInputStream(serviceAccountBytes)) {
					FirebaseOptions options = FirebaseOptions.builder()
							.setCredentials(GoogleCredentials.fromStream(input))
							.build();
					return FirebaseApp.initializeApp(options);
				}
			} catch (IllegalArgumentException error) {
				throw new IllegalStateException("Invalid FIREBASE_SERVICE_ACCOUNT_BASE64 value", error);
			} catch (IOException error) {
				throw new IllegalStateException("Unable to read Firebase service account from environment", error);
			}
		}

		if (serviceAccountPath.isBlank()) {
			return FirebaseApp.initializeApp();
		}

		Resource serviceAccount = resourceLoader.getResource(serviceAccountPath);
		if (!serviceAccount.exists()) {
			return FirebaseApp.initializeApp();
		}

		try (InputStream input = serviceAccount.getInputStream()) {
			FirebaseOptions options = FirebaseOptions.builder()
					.setCredentials(GoogleCredentials.fromStream(input))
					.build();
			return FirebaseApp.initializeApp(options);
		} catch (IOException error) {
			throw new IllegalStateException("Unable to read Firebase service account file: " + serviceAccountPath, error);
		}
	}
}
