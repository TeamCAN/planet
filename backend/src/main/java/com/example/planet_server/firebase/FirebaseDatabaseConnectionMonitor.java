package com.example.planet_server.firebase;

import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;
import com.google.firebase.database.ValueEventListener;

/** Observes the SDK transport without interfering with its automatic reconnect. */
final class FirebaseDatabaseConnectionMonitor implements ValueEventListener {
	private static final Logger log = LoggerFactory.getLogger(FirebaseDatabaseConnectionMonitor.class);
	private final String host;
	private boolean everConnected;
	private boolean connected;
	private long disconnectedAtNanos;
	private volatile boolean unavailable;

	FirebaseDatabaseConnectionMonitor(String host) {
		this.host = host;
	}

	@Override
	public synchronized void onDataChange(DataSnapshot snapshot) {
		boolean next = Boolean.TRUE.equals(snapshot.getValue(Boolean.class));
		if (next == connected) return;
		connected = next;
		if (next) {
			if (everConnected) {
				long offlineMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - disconnectedAtNanos);
				log.info("Firebase RTDB reconnected: host={} offlineMs={}", host, offlineMs);
			} else {
				log.info("Firebase RTDB connected: host={}", host);
			}
			everConnected = true;
			unavailable = false;
		} else {
			disconnectedAtNanos = System.nanoTime();
			unavailable = true;
			log.warn("Firebase RTDB disconnected: host={}; new dedicated operations paused until reconnect", host);
		}
	}

	@Override
	public synchronized void onCancelled(DatabaseError error) {
		connected = false;
		unavailable = true;
		disconnectedAtNanos = System.nanoTime();
		log.error("Firebase RTDB connection observer cancelled: host={} code={}", host, error.getCode());
	}

	void requireConnected() {
		// The SDK initially reports false before opening the first connection. Startup
		// operations may wait for that first handshake using their existing deadline.
		if (unavailable) {
			throw new IllegalStateException("Firebase Realtime Database is disconnected; waiting for SDK reconnection");
		}
	}
}
