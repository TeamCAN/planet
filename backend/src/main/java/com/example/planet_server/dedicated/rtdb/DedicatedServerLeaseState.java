package com.example.planet_server.dedicated.rtdb;

public record DedicatedServerLeaseState(
		String leaseId,
		String ownerId,
		String ownerSecretHash,
		String previousServerId) {

	public String serverId() {
		return leaseId;
	}
}
