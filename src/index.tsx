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
type DictationModel = "auto" | "tiny" | "base" | "small";
type PillPosition = "top_left" | "top_center" | "top_right" | "bottom_left" | "bottom_right";

type DictationState = {
  enabled: boolean;
  mode: DictationMode;
  show_feedback: boolean;
  model: string;
  pill_position: PillPosition;
  partial_text: string;
  available: boolean;
  binary: string;
  engine_error: string;
  recording: boolean;
  transcribing: boolean;
  last_action: string;
  last_text: string;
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
  show_feedback?: boolean;
  model?: DictationModel;
  pill_position?: PillPosition;
};

const getState = callable<[], DictationState>("get_state");
const setSettings = callable<[SettingsPatch], DictationState>("set_settings");
const toggleDictation = callable<[], DictationState>("toggle_dictation");

const modeOptions: { data: DictationMode; label: string }[] = [
  { data: "toggle", label: "Basculer" },
  { data: "hold", label: "Maintenir" },
];

const modelOptions: { data: DictationModel; label: string }[] = [
  { data: "auto", label: "Auto (recommandé)" },
  { data: "small", label: "Small — précis" },
  { data: "base", label: "Base — équilibré" },
  { data: "tiny", label: "Tiny — rapide" },
];

const positionOptions: { data: PillPosition; label: string }[] = [
  { data: "bottom_left", label: "Bas gauche" },
  { data: "bottom_right", label: "Bas droite" },
  { data: "top_left", label: "Haut gauche" },
  { data: "top_center", label: "Haut centre" },
  { data: "top_right", label: "Haut droite" },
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
      <PanelSection title="R5 → Dictée locale">
        <PanelSectionRow>{panelError || "Chargement…"}</PanelSectionRow>
      </PanelSection>
    );
  }

  const modeLabel = modeOptions.find((option) => option.data === state.mode)?.label ?? state.mode;
  return (
    <PanelSection title="R5 → Dictée locale">
      <PanelSectionRow>
        <ToggleField
          label="Activer R5 = dictée"
          description="R5 enregistre puis transcrit en français avec Whisper local"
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
        <ToggleField
          label="Indicateur à l’écran"
          description="Pastille : enregistrement, transcription live, résultat"
          checked={state.show_feedback}
          onChange={(show_feedback) => { void update({ show_feedback }); }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Position pastille"
          menuLabel="Position de la pastille"
          rgOptions={positionOptions}
          selectedOption={state.pill_position}
          renderButtonValue={() => <span>{positionOptions.find((option) => option.data === state.pill_position)?.label ?? state.pill_position}</span>}
          onChange={({ data }) => {
            const option = positionOptions.find((candidate) => candidate.data === data);
            if (option) void update({ pill_position: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Modèle"
          menuLabel="Modèle Whisper"
          rgOptions={modelOptions}
          selectedOption={(modelOptions.find((option) => option.data === state.model)?.data ?? "auto") as DictationModel}
          renderButtonValue={() => <span>{modelOptions.find((option) => option.data === state.model)?.label ?? state.model}</span>}
          onChange={({ data }) => {
            const option = modelOptions.find((candidate) => candidate.data === data);
            if (option) void update({ model: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {state.available ? `Whisper local prêt (${state.model})` : "Whisper local indisponible"}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {state.recording ? "Enregistrement…" : state.transcribing ? "Transcription…" : "Prêt — R5 pour dicter"}
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.75 }}>
          {state.hidraw.connected ? `Contrôleur prêt (${state.hidraw.devices.length} hidraw)` : "Contrôleur Steam Deck non détecté"}
        </div>
      </PanelSectionRow>
      {!state.available && state.engine_error ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.8em", color: "#ffd180" }}>{state.engine_error}</div>
        </PanelSectionRow>
      ) : null}
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy || !state.available || state.transcribing} onClick={() => { void testDictation(); }}>
          Démarrer / arrêter la dictée
        </ButtonItem>
      </PanelSectionRow>
      {state.last_text ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.75em", opacity: 0.8 }}>Dernier texte : {state.last_text}</div>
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
