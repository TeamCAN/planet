import { useEffect, useState } from "react";
import HtmlButton from "@/features/ui/components/HtmlButton";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore, TRANSITION_MS } from "@/scenes/stores/useEntryUiStore";
import "@/features/ui/styles/planet-select-screen.css";
import { setEntryPlanetMotionTarget } from "@/scenes/entry/entryPlanetTransitionState";

type PlanetOption = {
  scene: string;
  name: string;
  subtitle: string;
  description: string;
  theme: "snow" | "ember" | "violet";
  locked: boolean;
};

const PLANETS: readonly PlanetOption[] = [
  {
    scene: "PLANET",
    name: "Snow Planet",
    subtitle: "Open World",
    description: "A wide snowy planet with water, terrain, and free exploration.",
    theme: "snow",
    locked: false,
  },
  {
    scene: "EMBER_PLANET",
    name: "Ember Planet",
    subtitle: "Coming Soon",
    description: "This destination is still being formed in orbit.",
    theme: "ember",
    locked: true,
  },
  {
    scene: "VIOLET_PLANET",
    name: "Violet Planet",
    subtitle: "Locked",
    description: "Planet access is currently locked.",
    theme: "violet",
    locked: true,
  },
];

export default function PlanetSelectScreen({ active = true }: { active?: boolean }) {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const selectedIndex = useEntryUiStore((state) => state.selectedPlanetIndex);
  const setSelectedIndex = useEntryUiStore((state) => state.setSelectedPlanetIndex);
  const beginTransition = useEntryUiStore((state) => state.beginTransition);
  const resetTransition = useEntryUiStore((state) => state.resetTransition);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const selectedPlanet = PLANETS[selectedIndex] ?? PLANETS[0];
  const busy = isLaunching || isLeaving;

  useEffect(() => {
    if (!active) return;
    const resetTimer = window.setTimeout(() => {
      setIsLeaving(false);
      setIsLaunching(false);
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [active]);

  const moveSelection = (direction: -1 | 1) => {
    if (busy) return;
    setSelectedIndex((selectedIndex + direction + PLANETS.length) % PLANETS.length);
  };

  const handleSelect = () => {
    if (selectedPlanet.locked || busy) return;
    setIsLaunching(true);
    setEntryPlanetMotionTarget("launch");
    window.setTimeout(
      () => setCurrentScene(selectedPlanet.scene),
      TRANSITION_MS.planetLaunch,
    );
  };

  const handleBackToEntry = () => {
    if (busy) return;
    setIsLeaving(true);
    setEntryPlanetMotionTarget("entry");
    beginTransition("selectToEnter");
    window.setTimeout(() => {
      resetTransition();
      setCurrentScene("ENTRY");
    }, TRANSITION_MS.selectLeave);
  };

  return (
    <div
      className={`ps ps--${selectedPlanet.theme}${isLaunching ? " ps--launching" : ""} ${active ? "ps--active" : "ps--inactive"}`}
      aria-hidden={!active}
      inert={!active ? true : undefined}
    >
      <div className="ps__vignette" />
      <div className="ps__warp" />
      <div className="ps__cloud-transition" aria-hidden="true">
        <div className="ps__cloud-field">
          {Array.from({ length: 12 }, (_, index) => (
            <span className={`ps__cloud-puff ps__cloud-puff--${index + 1}`} key={index} />
          ))}
        </div>
        <span className="ps__cloud-transition-mist" />
      </div>

      <main className={`ps__overlay${isLeaving ? " ps__overlay--leaving" : ""}`}>
        <header className="ps__header">
          <h1 className="ps__title">Choose Your Planet</h1>
        </header>

        <section className="ps__selector" aria-label="Planet destinations">
          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(-1)}
            aria-label="Previous planet"
            disabled={busy}
          >
            <svg className="ps__arrow-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
            </svg>
          </button>

          <div className="ps__planet-info">
            <p className="ps__kicker">{selectedPlanet.subtitle}</p>
            <h2 className="ps__planet-name">{selectedPlanet.name}</h2>
            <p className="ps__description">{selectedPlanet.description}</p>

            <div className="ps__dots" aria-hidden="true">
              {PLANETS.map((planet, index) => (
                <span
                  className={`ps__dot${index === selectedIndex ? " ps__dot--active" : ""}${planet.locked ? " ps__dot--locked" : ""}`}
                  key={planet.name}
                />
              ))}
            </div>
          </div>

          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(1)}
            aria-label="Next planet"
            disabled={busy}
          >
            <svg className="ps__arrow-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
            </svg>
          </button>
        </section>

        <div className="ps__actions">
          <HtmlButton
            variant="primary"
            size="md"
            type="button"
            onClick={handleSelect}
            disabled={selectedPlanet.locked || busy}
          >
            {selectedPlanet.locked ? "Coming Soon" : isLaunching ? "Launching" : "Select Planet"}
          </HtmlButton>

          <HtmlButton
            variant="text"
            size="sm"
            type="button"
            onClick={handleBackToEntry}
            disabled={busy}
          >
            Back to Entry
          </HtmlButton>
        </div>
      </main>

      {selectedPlanet.locked && <span className="ps__lock">LOCKED</span>}
      <span className="ps__version">v0.1.0 alpha</span>
    </div>
  );
}
