package com.example.planet_server.dedicated;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.LongSupplier;

/** Short-lived proof that an action was created after receiving a recent server reply. */
final class ActivityLeases {
    static final int PROTOCOL_VERSION = 2;
    static final long LIFETIME_MS = 3000;
    private static final int MAX_LEASES_PER_SOCKET = 16;
    private final LongSupplier clock;
    private final Map<UUID, LinkedHashMap<String, Long>> leases = new HashMap<>();

    ActivityLeases() { this(() -> System.nanoTime() / 1_000_000); }
    ActivityLeases(LongSupplier clock) { this.clock = clock; }

    synchronized String issue(UUID socketId) {
        long now = clock.getAsLong();
        var current = leases.computeIfAbsent(socketId, ignored -> new LinkedHashMap<>());
        current.values().removeIf(expiresAt -> expiresAt <= now);
        while (current.size() >= MAX_LEASES_PER_SOCKET) current.remove(current.keySet().iterator().next());
        String token = UUID.randomUUID().toString();
        current.put(token, now + LIFETIME_MS);
        return token;
    }

    synchronized boolean accepts(UUID socketId, String token) {
        var current = leases.get(socketId);
        if (current == null || token == null) return false;
        Long expiresAt = current.get(token);
        return expiresAt != null && clock.getAsLong() < expiresAt;
    }

    synchronized void clear(UUID socketId) { leases.remove(socketId); }
}
