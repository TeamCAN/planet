package com.example.planet_server.dedicated.rtdb;

public record DedicatedServerLeaseState(
		String serverId,
		long leaseVersion,
		String previousServerId) {
}
