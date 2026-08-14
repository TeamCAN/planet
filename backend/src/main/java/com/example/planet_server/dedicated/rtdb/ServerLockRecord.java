package com.example.planet_server.dedicated.rtdb;

public class ServerLockRecord {

	private String serverId;
	private long leaseVersion;
	private long lastHeartbeatAt;

	public ServerLockRecord() {
	}

	public ServerLockRecord(String serverId, long leaseVersion, long lastHeartbeatAt) {
		this.serverId = serverId;
		this.leaseVersion = leaseVersion;
		this.lastHeartbeatAt = lastHeartbeatAt;
	}

	public String getServerId() {
		return serverId;
	}

	public void setServerId(String serverId) {
		this.serverId = serverId;
	}

	public long getLeaseVersion() {
		return leaseVersion;
	}

	public void setLeaseVersion(long leaseVersion) {
		this.leaseVersion = leaseVersion;
	}

	public long getLastHeartbeatAt() {
		return lastHeartbeatAt;
	}

	public void setLastHeartbeatAt(long lastHeartbeatAt) {
		this.lastHeartbeatAt = lastHeartbeatAt;
	}
}
