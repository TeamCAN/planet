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
	public static final String ACTIVITY_PROBE = "network:activityProbe";
	public static final String SNOW_SUBSCRIBE = "snow:subscribe";
	public static final String SNOW_SNAPSHOT = "snow:snapshot";
	public static final String SNOW_DELTA_BATCH = "snow:deltaBatch";
	public static final String SYNC_INITIAL_REQUEST = "sync:initial:request";
	public static final String SYNC_INITIAL = "sync:initial";
	public static final String WORLD_STATE = "world:state";
	public static final String PLAYER_LEFT = "player:left";
	public static final String ENEMY_STATE = "enemy:state";
	public static final String ENEMY_DEATH = "enemy:death";
	public static final String ITEM_STATE = "item:state";
	public static final String ITEM_PICKUP_RESULT = "item:pickupResult";
	public static final String ENEMY_HIT = "enemy:hit";
	public static final String ENEMY_PROJECTILES = "enemy:projectiles";
	public static final String BALANCE_SYNC = "balance:sync";
	public static final String BALANCE_UPDATE = "balance:update";
	public static final String BALANCE_STATE = "balance:state";
	public static final String HITSCAN_RESULT = "weapon:hitscanResult";
	public static final String PLAYER_DAMAGE = "player:damage";
    public static final String PROGRESSION_STATE = "progression:state";
    public static final String SKILL_CAST = "skill:cast";

	private DedicatedSocketEvents() {}
}
