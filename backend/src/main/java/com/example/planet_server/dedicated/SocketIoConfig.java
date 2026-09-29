package com.example.planet_server.dedicated;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.corundumstudio.socketio.AuthorizationResult;
import com.corundumstudio.socketio.SocketIOServer;
import com.corundumstudio.socketio.Transport;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.firebase.auth.FirebaseAuthException;

@Configuration
public class SocketIoConfig {
	@Bean
	SocketIOServer socketIOServer(@Value("${app.socket.host}") String host, @Value("${app.socket.port}") int port,
			FirebaseAdminProvider firebase) {
		com.corundumstudio.socketio.Configuration config = new com.corundumstudio.socketio.Configuration();
		config.setHostname(host);
		config.setPort(port);
		config.getSocketConfig().setReuseAddress(true);
		// Origin is not restricted here (multiple frontend origins are supported); every connection
		// still must pass Firebase ID token verification below, so this stays authenticated either way.
		config.setEnableCors(true);
		config.setTransports(Transport.WEBSOCKET);
		config.setAuthorizationListener(handshake -> {
			// netty-socketio invokes AuthorizationListener during the initial HTTP handshake, before the
			// client's CONNECT/auth packet has been received, so handshake.getAuthToken() is always null
			// at this point. The token must instead be sent as a URL query parameter so it's available
			// on the handshake request itself.
			String token = handshake.getSingleUrlParam("token");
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
