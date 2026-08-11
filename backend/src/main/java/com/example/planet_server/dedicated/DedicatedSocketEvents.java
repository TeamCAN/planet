package com.example.planet_server.dedicated;

public final class DedicatedSocketEvents {
	public static final String SESSION_LIST = "session:list";
	public static final String SESSION_CREATE = "session:create";
	public static final String SESSION_JOIN = "session:join";
	public static final String SESSION_AUTO_JOIN = "session:autoJoin";
	public static final String SESSION_LEAVE = "session:leave";
	public static final String SESSION_JOINED = "session:joined";
	public static final String SESSION_LEFT = "session:left";
	public static final String SESSION_UPDATED = "session:updated";
	public static final String SESSIONS_UPDATED = "sessions:updated";
	public static final String SESSION_ERROR = "session:error";
	public static final String NETWORK_MESSAGE = "network:message";
	public static final String SYNC_INITIAL_REQUEST = "sync:initial:request";
	public static final String SYNC_INITIAL = "sync:initial";
	public static final String WORLD_STATE = "world:state";
	public static final String PLAYER_LEFT = "player:left";

	private DedicatedSocketEvents() {}
}
