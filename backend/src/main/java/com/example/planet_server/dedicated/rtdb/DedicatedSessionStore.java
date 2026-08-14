package com.example.planet_server.dedicated.rtdb;

import java.util.Map;

public interface DedicatedSessionStore {

	Map<String, DedicatedSessionRecord> loadAll();

	void create(String sessionId, DedicatedSessionRecord record);

	void update(String sessionId, DedicatedSessionRecord record);

	void delete(String sessionId);
}
