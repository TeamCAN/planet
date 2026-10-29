package com.example.planet_server.dedicated.rtdb;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.example.planet_server.dedicated.dto.DedicatedSessionView;

public class DedicatedSessionRecord {

	private String planet = "PLANET";
	private String sessionName;
	private String passwordHash;
	private int maxPlayers;
	private boolean autoMatch;
	private boolean inviteOnly;
	private long createdAt;
	private long updatedAt;
	private String ownerServerId;
	private Map<String, Boolean> members = new LinkedHashMap<>();

	public DedicatedSessionRecord() {
	}

	public DedicatedSessionRecord(
			String sessionName,
			String passwordHash,
			int maxPlayers,
			boolean autoMatch,
			boolean inviteOnly,
			long createdAt,
			long updatedAt,
			String ownerServerId,
			Map<String, Boolean> members) {
		this.sessionName = sessionName;
		this.passwordHash = passwordHash;
		this.maxPlayers = maxPlayers;
		this.autoMatch = autoMatch;
		this.inviteOnly = inviteOnly;
		this.createdAt = createdAt;
		this.updatedAt = updatedAt;
		this.ownerServerId = ownerServerId;
		setMembers(members);
	}

	public String getPlanet() { return planet == null ? "PLANET" : planet; }

    public void setPlanet(String planet) { this.planet = planet; }

    public DedicatedSessionRecord withPlanet(String planet) {
        setPlanet(planet);
        return this;
    }

    public DedicatedSessionView toView(String sessionId) {
		return new DedicatedSessionView(sessionId, sessionName, memberIds(), maxPlayers, autoMatch, inviteOnly, createdAt, updatedAt, getPlanet());
	}

	public List<String> memberIds() {
		if (members == null || members.isEmpty()) {
			return List.of();
		}
		return members.entrySet().stream()
				.filter(entry -> Boolean.TRUE.equals(entry.getValue()))
				.map(Map.Entry::getKey)
				.toList();
	}

	public String getSessionName() {
		return sessionName;
	}

	public void setSessionName(String sessionName) {
		this.sessionName = sessionName;
	}

	public String getPasswordHash() {
		return passwordHash;
	}

	public void setPasswordHash(String passwordHash) {
		this.passwordHash = passwordHash;
	}

	public int getMaxPlayers() {
		return maxPlayers;
	}

	public void setMaxPlayers(int maxPlayers) {
		this.maxPlayers = maxPlayers;
	}

	public boolean isAutoMatch() {
		return autoMatch;
	}

	public void setAutoMatch(boolean autoMatch) {
		this.autoMatch = autoMatch;
	}

	public boolean isInviteOnly() {
		return inviteOnly;
	}

	public void setInviteOnly(boolean inviteOnly) {
		this.inviteOnly = inviteOnly;
	}

	public long getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(long createdAt) {
		this.createdAt = createdAt;
	}

	public long getUpdatedAt() {
		return updatedAt;
	}

	public void setUpdatedAt(long updatedAt) {
		this.updatedAt = updatedAt;
	}

	public String getOwnerServerId() {
		return ownerServerId;
	}

	public void setOwnerServerId(String ownerServerId) {
		this.ownerServerId = ownerServerId;
	}

	public Map<String, Boolean> getMembers() {
		return members;
	}

	public void setMembers(Map<String, Boolean> members) {
		this.members = members == null ? new LinkedHashMap<>() : new LinkedHashMap<>(members);
	}

	public void setMemberIds(List<String> memberIds) {
		Map<String, Boolean> nextMembers = new LinkedHashMap<>();
		if (memberIds != null) {
			for (String memberId : memberIds) {
				if (memberId != null && !memberId.isBlank()) {
					nextMembers.put(memberId, true);
				}
			}
		}
		this.members = nextMembers;
	}
}
