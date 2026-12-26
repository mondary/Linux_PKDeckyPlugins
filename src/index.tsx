import { useEffect, useState } from "react";
import { callable, definePlugin } from "@decky/api";
import {
  ButtonItem,
  DropdownItem,
  Navigation,
  PanelSection,
  PanelSectionRow,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import iconUrl from "../icon.png";

type DictationMode = "toggle" | "hold";

type DictationState = {
  enabled: boolean;
  mode: DictationMode;
  api_available: boolean;
  api_url: string;
  api_error: string;
  dictation_state: string;
  recording: boolean;
  last_action: string;
  last_error: string;
  hidraw: {
    connected: boolean;
    devices: string[];
    error: string;
  };
};

type SettingsPatch = {
  enabled?: boolean;
  mode?: DictationMode;
};

const getState = callable<[], DictationState>("get_state");
const setSettings = callable<[SettingsPatch], DictationState>("set_settings");
const toggleDictation = callable<[], DictationState>("toggle_dictation");

const modeOptions: { data: DictationMode; label: string }[] = [
  { data: "toggle", label: "Basculer" },
  { data: "hold", label: "Maintenir" },
];

function SettingsPanel() {
  const [state, setState] = useState<DictationState | null>(null);
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const next = await getState();
        if (active) setState(next);
      } catch (error) {
        if (active) setPanelError(error instanceof Error ? error.message : String(error));
      }
    };
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  async function update(patch: SettingsPatch) {
    setBusy(true);
    try {
      setState(await setSettings(patch));
      setPanelError("");
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function testDictation() {
    setBusy(true);
    try {
      setState(await toggleDictation());
      setPanelError("");
    } catch (error) {
      setPanelError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <PanelSection title="R5 → TypeWhisper">
        <PanelSectionRow>{panelError || "Chargement…"}</PanelSectionRow>
      </PanelSection>
    );
  }

  const modeLabel = modeOptions.find((option) => option.data === state.mode)?.label ?? state.mode;
  return (
    <PanelSection title="R5 → TypeWhisper">
      <PanelSectionRow>
        <ToggleField
          label="Activer R5 = dictée"
          description="Le bouton arrière R5 pilote TypeWhisper"
          checked={state.enabled}
          onChange={(enabled) => { void update({ enabled }); }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Mode"
          menuLabel="Mode du bouton R5"
          rgOptions={modeOptions}
          selectedOption={state.mode}
          renderButtonValue={() => <span>{modeLabel}</span>}
          onChange={({ data }) => {
            const option = modeOptions.find((candidate) => candidate.data === data);
            if (option) void update({ mode: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {state.mode === "toggle" ? "Un appui démarre, un autre arrête." : "Maintenez R5 pendant que vous parlez."}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {state.api_available ? `TypeWhisper prêt${state.api_url ? ` (${state.api_url})` : ""}` : "TypeWhisper non détecté"}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {state.recording ? "Dictée en cours…" : "Prêt — R5 pour dicter"}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.75 }}>
          {state.hidraw.connected ? `Contrôleur prêt (${state.hidraw.devices.length} hidraw)` : "Contrôleur Steam Deck non détecté"}
        </div>
      </PanelSectionRow>
      {!state.api_available ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.8em", color: "#ffd180" }}>
            Lancez TypeWhisper et activez le serveur API dans Avancé.
          </div>
        </PanelSectionRow>
      ) : null}
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy || !state.api_available} onClick={() => { void testDictation(); }}>
          Démarrer / arrêter la dictée
        </ButtonItem>
      </PanelSectionRow>
      {state.api_error ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.75em", color: "#ff8a80" }}>{state.api_error}</div>
        </PanelSectionRow>
      ) : null}
      {state.last_error ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.75em", color: "#ff8a80" }}>{state.last_error}</div>
        </PanelSectionRow>
      ) : null}
      {panelError ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.75em", color: "#ff8a80" }}>{panelError}</div>
        </PanelSectionRow>
      ) : null}
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => Navigation.NavigateToExternalWeb("https://github.com/TypeWhisper/typewhisper-linux")}>
          Ouvrir TypeWhisper
        </ButtonItem>
      </PanelSectionRow>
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

export default definePlugin(() => {
  return {
    name: "PK Dictée",
    titleView: <div className={staticClasses.Title}>PK Dictée</div>,
    content: <SettingsPanel />,
    icon: <PluginIcon />,
  };
});
