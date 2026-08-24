package com.example.planet_server.firebase;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;

class FirebaseAdminProviderTest {

	@Test
	void afterPropertiesSetFailsWhenDatabaseUrlIsMissing() {
		FirebaseAdminProvider provider = new FirebaseAdminProvider(
				new DefaultResourceLoader(),
				"",
				"",
				"");

		assertThrows(IllegalStateException.class, provider::afterPropertiesSet);
	}

	@Test
	void afterPropertiesSetAcceptsDatabaseUrl() {
		FirebaseAdminProvider provider = new FirebaseAdminProvider(
				new DefaultResourceLoader(),
				"",
				"",
				"https://planet-test.firebaseio.com");

		assertDoesNotThrow(provider::afterPropertiesSet);
	}
}
