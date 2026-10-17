package com.example.planet_server.dedicated.rtdb;

public class ServerLockRecord {

	private String ownerId;
	private String ownerSecretHash;
	private String leaseId;
	private long acquiredAt;
	private long heartbeatAt;
	private String serverId;
	private long lastHeartbeatAt;

	public ServerLockRecord() {
	}

	public ServerLockRecord(String ownerId, String ownerSecretHash, String leaseId, long acquiredAt, long heartbeatAt) {
		this.ownerId = ownerId;
		this.ownerSecretHash = ownerSecretHash;
		this.leaseId = leaseId;
		this.acquiredAt = acquiredAt;
		this.heartbeatAt = heartbeatAt;
	}

	public String getOwnerId() { return ownerId; }
	public void setOwnerId(String ownerId) { this.ownerId = ownerId; }
	public String getOwnerSecretHash() { return ownerSecretHash; }
	public void setOwnerSecretHash(String ownerSecretHash) { this.ownerSecretHash = ownerSecretHash; }
	public String getLeaseId() { return leaseId; }
	public void setLeaseId(String leaseId) { this.leaseId = leaseId; }
	public long getAcquiredAt() { return acquiredAt; }
	public void setAcquiredAt(long acquiredAt) { this.acquiredAt = acquiredAt; }
	public long getHeartbeatAt() { return heartbeatAt; }
	public void setHeartbeatAt(long heartbeatAt) { this.heartbeatAt = heartbeatAt; }

	public String getServerId() {
		return serverId;
	}

	public void setServerId(String serverId) {
		this.serverId = serverId;
	}

	public long getLastHeartbeatAt() {
		return lastHeartbeatAt;
	}

	public void setLastHeartbeatAt(long lastHeartbeatAt) {
		this.lastHeartbeatAt = lastHeartbeatAt;
	}

	public String sessionOwnerId() {
		return leaseId != null ? leaseId : serverId;
	}

	public long effectiveHeartbeatAt() {
		return heartbeatAt > 0 ? heartbeatAt : lastHeartbeatAt;
	}
}
