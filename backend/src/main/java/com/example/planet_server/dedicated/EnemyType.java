package com.example.planet_server.dedicated;

/** Enemy behaviour family. Elite is a separate modifier that applies to every type. */
public enum EnemyType {
	MELEE,
	RANGED,
	/** A single melee hunter that tracks the highest-level player in the room. */
	BOSS,
}
