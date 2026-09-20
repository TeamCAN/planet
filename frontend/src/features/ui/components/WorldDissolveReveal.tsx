type WorldDissolveRevealProps = {
  active: boolean;
};

/** Screen-space version of the player's dissolve-in edge used for world arrival. */
export default function WorldDissolveReveal({ active }: WorldDissolveRevealProps) {
  return (
    <div
      className={`world-dissolve-reveal${active ? ' world-dissolve-reveal--active' : ''}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id="world-dissolve-noise" x="-40%" y="-40%" width="180%" height="180%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.055 0.09"
              numOctaves="3"
              seed="17"
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="7" />
          </filter>
          <filter id="world-dissolve-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="1.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <mask id="world-dissolve-mask">
            <rect width="100" height="100" fill="white" />
            <circle
              className="world-dissolve-reveal__cutout"
              cx="50"
              cy="50"
              r="31"
              fill="black"
              filter="url(#world-dissolve-noise)"
            />
          </mask>
        </defs>

        <rect
          className="world-dissolve-reveal__veil"
          width="100"
          height="100"
          mask="url(#world-dissolve-mask)"
        />
        <circle
          className="world-dissolve-reveal__edge world-dissolve-reveal__edge--soft"
          cx="50"
          cy="50"
          r="31"
          filter="url(#world-dissolve-noise)"
        />
        <circle
          className="world-dissolve-reveal__edge world-dissolve-reveal__edge--core"
          cx="50"
          cy="50"
          r="31"
          filter="url(#world-dissolve-glow)"
        />
      </svg>
    </div>
  );
}
