package com.example.planet_server.realtime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.corundumstudio.socketio.SocketIOServer;

@Configuration
public class SocketIoConfig {
	@Bean
	SocketIOServer socketIOServer(@Value("${app.socket.host}") String host, @Value("${app.socket.port}") int port,
			@Value("${app.cors.allowed-origin}") String origin) {
		com.corundumstudio.socketio.Configuration config = new com.corundumstudio.socketio.Configuration();
		config.setHostname(host); config.setPort(port); config.setOrigin(origin);
		return new SocketIOServer(config);
	}
}
