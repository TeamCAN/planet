package com.example.planet_server.realtime.event;

public final class SocketEventNames {
	public static final String JOIN_SESSION = "joinSession";
	public static final String CREATE_SESSION = "createSession";
	public static final String LEAVE_SESSION = "leaveSession";
	public static final String NETWORK_MESSAGE = "networkMessage";
	public static final String REQUEST_INITIAL_SYNC = "requestInitialSync";
	public static final String JOINED_SESSION = "joinedSession";
	public static final String INITIAL_SYNC = "initialSync";
	public static final String WORLD_STATE = "worldState";
	public static final String PLAYER_LEAVE = "playerLeave";
	public static final String SESSION_ERROR = "sessionError";
	private SocketEventNames() {}
}
