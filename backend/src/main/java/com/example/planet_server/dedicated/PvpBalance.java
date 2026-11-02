package com.example.planet_server.dedicated;

/**
 * Player-versus-player tuning, kept apart from the enemy numbers so one can move without the other.
 * Secondary weapon base damage against players lives with each weapon in PlayerProgression.Secondary.
 */
final class PvpBalance {
    private PvpBalance() {}

    /** Scales every hit one player lands on another; the single dial for overall time-to-kill. */
    static final double DAMAGE_SCALE = 0.5;
    static final double RIFLE_DAMAGE = 18;
    /**
     * Armor against players is a share of the hit, not the flat point it is against enemies:
     * a flat point would erase a 6-damage laser tick and barely touch a 100-damage sniper round.
     */
    static final double ARMOR_REDUCTION_PER_RANK = 0.06;
    /** Grenade damage to a player at the centre and at the edge of the blast, before the grenade upgrade. */
    static final double GRENADE_MAX_DAMAGE = 75, GRENADE_MIN_DAMAGE = 15;
}
