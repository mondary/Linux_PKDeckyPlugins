import { useSyncExternalStore } from "react";
import { definePlugin } from "@decky/api";
import {
  ButtonItem,
  Navigation,
  PanelSection,
  PanelSectionRow,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import { applyR4Screenshot, installedApps, runningAppIds } from "./steamInput";
import type { CaptureSettings } from "./steamInput";
import iconUrl from "../icon.png";

type CaptureStatus = {
  state: "idle" | "applying" | "done" | "error";
  applied: number;
  total: number;
  currentAppId: number | null;
  lastOutcome: string;
  lastError: string;
};

const settingsKey = "pk-capture.settings.v1";
const defaults: CaptureSettings = { enabled: true, applyOnLaunch: true };
const settingsListeners = new Set<() => void>();
const statusListeners = new Set<() => void>();
let status: CaptureStatus = { state: "idle", applied: 0, total: 0, currentAppId: null, lastOutcome: "", lastError: "" };

function readSettings(): CaptureSettings {
  try {
    const raw = window.localStorage.getItem(settingsKey);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CaptureSettings>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : defaults.enabled,
      applyOnLaunch: typeof parsed.applyOnLaunch === "boolean" ? parsed.applyOnLaunch : defaults.applyOnLaunch,
    };
  } catch {
    return defaults;
  }
}

let settings = readSettings();

function updateCaptureSettings(patch: Partial<CaptureSettings>) {
  settings = { ...settings, ...patch };
  try {
    window.localStorage.setItem(settingsKey, JSON.stringify(settings));
  } catch {
    // Keep the new settings for this session when storage is unavailable.
  }
  for (const listener of settingsListeners) listener();
}

function useCaptureSettings() {
  return useSyncExternalStore((listener) => {
    settingsListeners.add(listener);
    return () => { settingsListeners.delete(listener); };
  }, () => settings);
}

function setCaptureStatus(patch: Partial<CaptureStatus>) {
  status = { ...status, ...patch };
  for (const listener of statusListeners) listener();
}

function useCaptureStatus() {
  return useSyncExternalStore((listener) => {
    statusListeners.add(listener);
    return () => { statusListeners.delete(listener); };
  }, () => status);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const launchAttempts = new Map<number, { at: number; ok: boolean }>();
let launchTimer: ReturnType<typeof setInterval> | undefined;
let applyingAll = false;

async function applyRunningGame() {
  if (applyingAll || !settings.enabled || !settings.applyOnLaunch) return;
  const running = runningAppIds();
  const active = running[0];
  for (const [appid, attempt] of launchAttempts) {
    if (attempt.ok && !running.includes(appid)) launchAttempts.delete(appid);
  }
  if (!active) return;
  const previous = launchAttempts.get(active);
  if (previous?.ok || (previous && Date.now() - previous.at < 10000)) return;
  launchAttempts.set(active, { at: Date.now(), ok: false });
  try {
    const outcome = await applyR4Screenshot(active);
    launchAttempts.set(active, { at: Date.now(), ok: true });
    setCaptureStatus({
      state: "done",
      currentAppId: active,
      lastOutcome: outcome === "already" ? "déjà configuré" : "R4 = capture configuré",
      lastError: "",
    });
  } catch (error) {
    launchAttempts.set(active, { at: Date.now(), ok: false });
    setCaptureStatus({
      state: "error",
      currentAppId: active,
      lastError: `Jeu ${active} : ${errorMessage(error)}`,
    });
  }
}

function startCaptureWatcher() {
  if (launchTimer !== undefined) return;
  void applyRunningGame();
  launchTimer = setInterval(() => { void applyRunningGame(); }, 2000);
}

function stopCaptureWatcher() {
  if (launchTimer !== undefined) clearInterval(launchTimer);
  launchTimer = undefined;
}

async function applyAllInstalledGames() {
  if (applyingAll) return;
  const apps = installedApps();
  if (apps.length === 0) {
    setCaptureStatus({ state: "error", lastError: "Aucun jeu installé détecté", applied: 0, total: 0 });
    return;
  }
  applyingAll = true;
  setCaptureStatus({ state: "applying", applied: 0, total: apps.length, lastError: "" });
  let errors = 0;
  let lastError = "";
  for (let index = 0; index < apps.length; index += 1) {
    const app = apps[index];
    try {
      await applyR4Screenshot(app.appid);
    } catch (error) {
      errors += 1;
      lastError = `${app.display_name || app.appid} : ${errorMessage(error)}`;
    }
    setCaptureStatus({ state: "applying", applied: index + 1, total: apps.length, lastError });
  }
  applyingAll = false;
  setCaptureStatus({
    state: errors > 0 ? "error" : "done",
    lastOutcome: `${apps.length - errors}/${apps.length} jeux configurés`,
    lastError,
  });
}

function SettingsPanel() {
  const current = useCaptureSettings();
  const currentStatus = useCaptureStatus();
  const busy = currentStatus.state === "applying";
  return (
    <PanelSection title="R4 = capture d’écran">
      <PanelSectionRow>
        <ToggleField
          label="Activer R4 = capture d’écran"
          description="Ajoute l’action Steam Screenshot sur le bouton arrière R4"
          checked={current.enabled}
          onChange={(enabled) => updateCaptureSettings({ enabled })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Appliquer au lancement du jeu"
          description="Configure le jeu dès qu’il démarre"
          checked={current.applyOnLaunch}
          onChange={(applyOnLaunch) => updateCaptureSettings({ applyOnLaunch })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy || !current.enabled} onClick={() => { void applyAllInstalledGames(); }}>
          {busy ? `Application… ${currentStatus.applied}/${currentStatus.total}` : "Appliquer à tous les jeux installés"}
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ fontSize: "0.8em", opacity: 0.85 }}>
          {currentStatus.lastOutcome || "Prêt"}
        </div>
      </PanelSectionRow>
      {currentStatus.currentAppId && currentStatus.state !== "error" ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.8em", opacity: 0.75 }}>Jeu actif : {currentStatus.currentAppId}</div>
        </PanelSectionRow>
      ) : null}
      {currentStatus.lastError ? (
        <PanelSectionRow>
          <div style={{ fontSize: "0.8em", color: "#ff8a80" }}>{currentStatus.lastError}</div>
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
  startCaptureWatcher();
  return {
    name: "PK Capture",
    titleView: <div className={staticClasses.Title}>PK Capture</div>,
    content: <SettingsPanel />,
    icon: <PluginIcon />,
    onDismount() {
      stopCaptureWatcher();
    },
  };
});
