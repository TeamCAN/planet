package com.example.planet_server.realtime;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.corundumstudio.socketio.SocketIOServer;
import com.corundumstudio.socketio.Transport;
import com.corundumstudio.socketio.AuthorizationResult;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.firebase.auth.FirebaseAuthException;

@Configuration
public class SocketIoConfig {
	@Bean
	SocketIOServer socketIOServer(@Value("${app.socket.host}") String host, @Value("${app.socket.port}") int port,
			FirebaseAdminProvider firebase) {
		com.corundumstudio.socketio.Configuration config = new com.corundumstudio.socketio.Configuration();
		config.setHostname(host); config.setPort(port);
		// Origin is not restricted here (multiple frontend origins are supported); every connection
		// still must pass Firebase ID token verification below, so this stays authenticated either way.
		config.setEnableCors(true);
		config.setTransports(Transport.WEBSOCKET);
		config.setAuthorizationListener(handshake -> {
			Object auth = handshake.getAuthToken();
			String token = auth instanceof Map<?, ?> values && values.get("token") != null
					? values.get("token").toString() : auth instanceof String value ? value : null;
			if (token == null || token.isBlank()) return AuthorizationResult.FAILED_AUTHORIZATION;
			try {
				firebase.getAuth().verifyIdToken(token);
				return AuthorizationResult.SUCCESSFUL_AUTHORIZATION;
			} catch (FirebaseAuthException | IllegalArgumentException error) {
				return AuthorizationResult.FAILED_AUTHORIZATION;
			}
		});
		return new SocketIOServer(config);
	}
}
