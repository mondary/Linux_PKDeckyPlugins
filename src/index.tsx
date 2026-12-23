import { callable, definePlugin } from "@decky/api";
import {
  ButtonItem,
  DropdownItem,
  Field,
  PanelSection,
  PanelSectionRow,
  SliderField,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import { useCallback, useEffect, useRef, useState } from "react";

type Position = "top-left" | "top-right" | "bottom-left" | "bottom-right";
type Battery = { percent: number; status: string } | null;
type HudState = {
  enabled: boolean;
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
  { data: "top-left", label: "En haut à gauche" },
  { data: "top-right", label: "En haut à droite" },
  { data: "bottom-left", label: "En bas à gauche" },
  { data: "bottom-right", label: "En bas à droite" },
];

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
    const interval = window.setInterval(refresh, 10000);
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
          label="Afficher pendant les jeux"
          description="Pourcentage dans un coin de l’écran"
          checked={state?.enabled ?? true}
          onChange={(enabled) => update({ enabled })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Position"
          menuLabel="Position du pourcentage"
          rgOptions={POSITIONS}
          selectedOption={state?.position ?? "top-right"}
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
    </PanelSection>
  );
}

function BatteryIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <path d="M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4z" />
    </svg>
  );
}

export default definePlugin(() => ({
  name: "PK Batterie",
  titleView: <div className={staticClasses.Title}>PK Batterie</div>,
  content: <BatteryPanel />,
  icon: <BatteryIcon />,
}));
