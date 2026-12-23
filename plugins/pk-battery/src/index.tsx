import { callable, definePlugin } from "@decky/api";
import {
  ButtonItem,
  DropdownItem,
  Field,
  Navigation,
  PanelSection,
  PanelSectionRow,
  SliderField,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import iconUrl from "../icon.png";

type Position = "top-left" | "top-right" | "bottom-left" | "bottom-right";
type Display = "games" | "outside" | "both";
type Battery = { percent: number; status: string } | null;
type HudState = {
  enabled: boolean;
  display: Display;
  position: Position;
  opacity: number;
  battery: Battery;
  renderer_alive: boolean;
  error?: string;
};

const getState = callable<[], HudState>("get_state");
const setSettings = callable<[Record<string, unknown>], HudState>("set_settings");
const previewHud = callable<[], HudState>("preview");

const POSITIONS: { data: Position; label: string }[] = [
  { data: "top-left", label: "↖ Haut-gauche" },
  { data: "top-right", label: "↗ Haut-droite" },
  { data: "bottom-left", label: "↙ Bas-gauche" },
  { data: "bottom-right", label: "↘ Bas-droite" },
];

const DISPLAY_MODES: { data: Display; label: string }[] = [
  { data: "games", label: "Dans les jeux uniquement" },
  { data: "outside", label: "Hors jeu uniquement" },
  { data: "both", label: "Partout" },
];

// Steam's collapsed dropdown value column is narrow (~78px): show a short form.
const DISPLAY_SHORT: Record<Display, string> = {
  games: "Jeux",
  outside: "Hors jeu",
  both: "Partout",
};

const POSITION_ARROW: Record<Position, string> = {
  "top-left": "↖",
  "top-right": "↗",
  "bottom-left": "↙",
  "bottom-right": "↘",
};

const STATUS_LABELS: Record<string, string> = {
  Charging: "en charge",
  Discharging: "en décharge",
  Full: "pleine",
  "Not charging": "arrêtée",
};

function batteryDescription(state: HudState): string {
  if (!state.battery) return "Batterie introuvable";
  const { percent, status } = state.battery;
  const label = STATUS_LABELS[status] ?? status.toLowerCase();
  const overlay = state.renderer_alive ? "overlay actif" : "overlay arrêté";
  return `${percent}% · ${label} · ${overlay}`;
}

function BatteryPanel() {
  const [state, setState] = useState<HudState | null>(null);
  const [opacity, setOpacity] = useState<number | null>(null);
  const commitTimer = useRef<number | null>(null);

  const refresh = useCallback(() => {
    getState().then(setState).catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, 5000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  useEffect(() => () => {
    if (commitTimer.current !== null) window.clearTimeout(commitTimer.current);
  }, []);

  const update = (patch: Record<string, unknown>) => {
    setSettings(patch).then(setState).catch(() => undefined);
  };

  // SliderField only reports onChange, so debounce to avoid one settings
  // write (and renderer message) per pixel of drag.
  const changeOpacity = (value: number) => {
    setOpacity(value);
    if (commitTimer.current !== null) window.clearTimeout(commitTimer.current);
    commitTimer.current = window.setTimeout(() => {
      commitTimer.current = null;
      update({ opacity: value });
    }, 250);
  };

  return (
    <PanelSection title="Batterie en jeu">
      <PanelSectionRow>
        <ToggleField
          label="Activer le pourcentage"
          description="Batterie dans un coin de l’écran"
          checked={state?.enabled ?? true}
          onChange={(enabled) => update({ enabled })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Affichage"
          menuLabel="Où afficher le pourcentage"
          rgOptions={DISPLAY_MODES}
          selectedOption={state?.display ?? "games"}
          renderButtonValue={() => <span>{DISPLAY_SHORT[state?.display ?? "games"]}</span>}
          onChange={({ data }) => {
            const option = DISPLAY_MODES.find((candidate) => candidate.data === data);
            if (option) update({ display: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Position"
          menuLabel="Position du pourcentage"
          rgOptions={POSITIONS}
          selectedOption={state?.position ?? "top-right"}
          renderButtonValue={() => <span style={{ fontSize: "1.2em" }}>{POSITION_ARROW[state?.position ?? "top-right"]}</span>}
          onChange={({ data }) => {
            const option = POSITIONS.find((candidate) => candidate.data === data);
            if (option) update({ position: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <SliderField
          label="Opacité"
          min={0.3}
          max={1}
          step={0.05}
          value={opacity ?? state?.opacity ?? 0.85}
          onChange={changeOpacity}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <Field label="Batterie" description={state ? batteryDescription(state) : "Lecture…"} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => { previewHud().then(setState).catch(() => undefined); }}>
          Aperçu 10 secondes
        </ButtonItem>
      </PanelSectionRow>
      {state?.error ? (
        <PanelSectionRow>
          <Field label="Erreur" description={state.error} />
        </PanelSectionRow>
      ) : null}
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => Navigation.NavigateToExternalWeb("https://ko-fi.com/pouark")}>
          ☕ Soutenir sur Ko-fi
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}

function PluginIcon() {
  return <img src={iconUrl} alt="" aria-hidden="true" draggable={false} style={{ width: "1em", height: "1em", objectFit: "contain", display: "block" }} />;
}

export default definePlugin(() => ({
  name: "PK Batterie",
  titleView: <div className={staticClasses.Title}>PK Batterie</div>,
  content: <BatteryPanel />,
  icon: <PluginIcon />,
}));
