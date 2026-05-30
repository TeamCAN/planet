package com.example.planet_server.firebase;

import java.io.IOException;
import java.io.InputStream;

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
	private final String serviceAccountPath;
	private FirebaseAuth firebaseAuth;

	public FirebaseAdminProvider(
			ResourceLoader resourceLoader,
			@Value("${firebase.service-account-path}") String serviceAccountPath) {
		this.resourceLoader = resourceLoader;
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
