package com.example.planet_server.dedicated.rtdb;

import java.util.Map;
import java.util.function.Function;

public interface DedicatedSessionStore {

	Map<String, DedicatedSessionRecord> loadAll();

	DedicatedSessionRecord create(String sessionId, DedicatedSessionRecord record);

	void update(String sessionId, DedicatedSessionRecord record);

	DedicatedSessionRecord transaction(String sessionId, Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation);

	void deleteByOwnerServerId(String ownerServerId, Map<String, DedicatedSessionRecord> sessions);

	void delete(String sessionId);
}
