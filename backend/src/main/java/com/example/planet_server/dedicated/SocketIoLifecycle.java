package com.example.planet_server.dedicated;

import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import com.corundumstudio.socketio.SocketIOServer;

@Component
public class SocketIoLifecycle implements SmartLifecycle {
	private final SocketIOServer server;
	private final DedicatedSessionRegistry sessions;
	private volatile boolean running;

	public SocketIoLifecycle(SocketIOServer server, DedicatedSessionRegistry sessions) {
		this.server = server;
		this.sessions = sessions;
	}

	@Override
	public void start() {
		if (!sessions.isReady()) {
			throw new IllegalStateException("Dedicated session registry must be ready before Socket.IO starts");
		}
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
