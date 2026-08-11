package com.example.planet_server.dedicated;

import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import com.corundumstudio.socketio.SocketIOServer;

@Component
public class SocketIoLifecycle implements SmartLifecycle {
	private final SocketIOServer server;
	private volatile boolean running;

	public SocketIoLifecycle(SocketIOServer server) {
		this.server = server;
	}

	@Override
	public void start() {
		server.start();
		running = true;
	}

	@Override
	public void stop() {
		server.stop();
		running = false;
	}

	@Override
	public boolean isRunning() {
		return running;
	}
}
