package com.example.planet_server.dedicated.rtdb;

public interface DedicatedServerLease {

	DedicatedServerLeaseState acquire();

	void startHeartbeat();

	void verifyActive();

	void stopHeartbeat();
}
