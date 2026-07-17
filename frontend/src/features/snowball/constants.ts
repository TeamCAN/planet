// Tunable gameplay parameters shared by snowball growth, movement and combat systems
export const snowballSettings = {
    initialRadius: 0.5,
    growthFactor: 0.03, // Growth per second (radius/s)
    maxRadius: 3.0,
    pushOffset: 1.5, // Distance from player center
    energyThreshold: 2.0,
    baseDamage: 0.09,
    energyScale: 0.05,
    maxDamage: 10,
    collisionCooldown: 0.5,
}
