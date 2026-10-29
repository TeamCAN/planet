package com.example.planet_server.firebase;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.Base64;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.database.FirebaseDatabase;

@Component
public class FirebaseAdminProvider implements InitializingBean, DisposableBean {

	private final ResourceLoader resourceLoader;
	private final String serviceAccountBase64;
	private final String serviceAccountPath;
	private final String databaseUrl;
	private FirebaseAuth firebaseAuth;
	private FirebaseDatabase firebaseDatabase;
	private FirebaseDatabaseConnectionMonitor connectionMonitor;

	public FirebaseAdminProvider(
			ResourceLoader resourceLoader,
			@Value("${firebase.service-account-base64}") String serviceAccountBase64,
			@Value("${firebase.service-account-path}") String serviceAccountPath,
			@Value("${firebase.database-url}") String databaseUrl) {
		this.resourceLoader = resourceLoader;
		this.serviceAccountBase64 = serviceAccountBase64;
		this.serviceAccountPath = serviceAccountPath;
		this.databaseUrl = databaseUrl;
	}

	@Override
	public void afterPropertiesSet() {
		requireDatabaseUrl();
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

	public synchronized FirebaseDatabase getDatabase() {
		if (firebaseDatabase == null) {
			FirebaseApp app = FirebaseApp.getApps().isEmpty()
					? initializeApp()
					: FirebaseApp.getInstance();
			firebaseDatabase = FirebaseDatabase.getInstance(app);
			connectionMonitor = new FirebaseDatabaseConnectionMonitor(URI.create(requireDatabaseUrl()).getHost());
			firebaseDatabase.getReference(".info/connected").addValueEventListener(connectionMonitor);
		}
		return firebaseDatabase;
	}

	public void requireDatabaseConnection() {
		getDatabase();
		connectionMonitor.requireConnected();
	}

	@Override
	public synchronized void destroy() {
		if (firebaseDatabase != null && connectionMonitor != null) {
			firebaseDatabase.getReference(".info/connected").removeEventListener(connectionMonitor);
		}
	}

	private FirebaseApp initializeApp() {
		if (!serviceAccountBase64.isBlank()) {
			try {
				byte[] serviceAccountBytes = Base64.getDecoder().decode(serviceAccountBase64);
				try (InputStream input = new ByteArrayInputStream(serviceAccountBytes)) {
					FirebaseOptions options = FirebaseOptions.builder()
							.setCredentials(GoogleCredentials.fromStream(input))
							.setDatabaseUrl(requireDatabaseUrl())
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
			FirebaseOptions options = FirebaseOptions.builder()
					.setDatabaseUrl(requireDatabaseUrl())
					.build();
			return FirebaseApp.initializeApp(options);
		}

		Resource serviceAccount = resourceLoader.getResource(serviceAccountPath);
		if (!serviceAccount.exists()) {
			FirebaseOptions options = FirebaseOptions.builder()
					.setDatabaseUrl(requireDatabaseUrl())
					.build();
			return FirebaseApp.initializeApp(options);
		}

		try (InputStream input = serviceAccount.getInputStream()) {
			FirebaseOptions options = FirebaseOptions.builder()
					.setCredentials(GoogleCredentials.fromStream(input))
					.setDatabaseUrl(requireDatabaseUrl())
					.build();
			return FirebaseApp.initializeApp(options);
		} catch (IOException error) {
			throw new IllegalStateException("Unable to read Firebase service account file: " + serviceAccountPath, error);
		}
	}

	private String requireDatabaseUrl() {
		if (databaseUrl == null || databaseUrl.isBlank()) {
			throw new IllegalStateException("firebase.database-url must be configured for Firebase Realtime Database");
		}
		return databaseUrl;
	}
}
