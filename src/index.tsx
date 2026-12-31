import { useSyncExternalStore } from "react";
import { callable, definePlugin } from "@decky/api";
import {
  ButtonItem,
  PanelSection,
  PanelSectionRow,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import iconUrl from "../icon.png";

type CaptureSettings = { enabled: boolean; applyOnLaunch: boolean };
type CaptureStatus = {
  state: "idle" | "applying" | "done" | "error";
  applied: number;
  total: number;
  currentAppId: number | null;
  lastOutcome: string;
  lastError: string;
};
type InstalledApp = { appid: number; display_name: string; per_client_data?: { clientid?: string; installed?: boolean }[] };

const applyOne = callable<[number], string>("apply_one");

const settingsKey = "pk-capture.settings.v1";
const defaults: CaptureSettings = { enabled: true, applyOnLaunch: true };
const settingsListeners = new Set<() => void>();
const statusListeners = new Set<() => void>();
let status: CaptureStatus = { state: "idle", applied: 0, total: 0, currentAppId: null, lastOutcome: "", lastError: "" };

function readSettings(): CaptureSettings {
  try {
    const raw = window.localStorage.getItem(settingsKey);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaults;
    return {
      enabled: "enabled" in parsed && typeof parsed.enabled === "boolean" ? parsed.enabled : defaults.enabled,
      applyOnLaunch: "applyOnLaunch" in parsed && typeof parsed.applyOnLaunch === "boolean" ? parsed.applyOnLaunch : defaults.applyOnLaunch,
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
    // Keep the new settings for this session if disk storage is unavailable.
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

function installedApps(): InstalledApp[] {
  return ((globalThis as { appStore?: { allApps?: InstalledApp[] } }).appStore?.allApps ?? []).filter((app) => {
    if (app.appid <= 0) return false;
    const client = (app.per_client_data ?? []).find((entry) => entry.clientid === "0") ?? app.per_client_data?.[0];
    return !!client?.installed;
  });
}

function runningAppIds(): number[] {
  const running = (globalThis as { SteamUIStore?: { RunningApps?: (number | { appid?: number })[] } }).SteamUIStore?.RunningApps ?? [];
  return running.map((entry) => (typeof entry === "number" ? entry : entry.appid ?? 0)).filter((appid) => appid > 0);
}

const launchAttempts = new Map<number, { at: number; ok: boolean }>();
let launchTimer: ReturnType<typeof setInterval> | undefined;
let applyingAll = false;

async function applyOneGame(appid: number) {
  const outcome = await applyOne(appid);
  return outcome;
}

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
    await applyOneGame(active);
    launchAttempts.set(active, { at: Date.now(), ok: true });
  } catch (error) {
    setCaptureStatus({ state: "error", lastError: `Jeu ${active} : ${errorMessage(error)}` });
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
    setCaptureStatus({ state: "applying", applied: index, total: apps.length, currentAppId: app.appid, lastError });
    try {
      await applyOneGame(app.appid);
    } catch (error) {
      errors += 1;
      lastError = `${app.display_name || app.appid} : ${errorMessage(error)}`;
    }
    setCaptureStatus({ state: "applying", applied: index + 1, total: apps.length, currentAppId: null, lastError });
  }
  applyingAll = false;
  setCaptureStatus({
    state: errors > 0 ? "error" : "done",
    lastOutcome: `${apps.length - errors}/${apps.length} jeux configurés (effectif au prochain lancement)`,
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
          description="Ajoute l’action Steam Screenshot sur la palette arrière R4"
          checked={current.enabled}
          onChange={(enabled) => updateCaptureSettings({ enabled })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Appliquer au lancement du jeu"
          description="Vérifie la liaison quand un jeu démarre"
          checked={current.applyOnLaunch}
          onChange={(applyOnLaunch) => updateCaptureSettings({ applyOnLaunch })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem
          layout="below"
          disabled={busy || !current.enabled}
          onClick={() => { void applyAllInstalledGames(); }}
        >
          {busy && currentStatus.total > 0
            ? `Configuration ${currentStatus.applied}/${currentStatus.total}…`
            : "Appliquer à tous les jeux installés"}
        </ButtonItem>
      </PanelSectionRow>
      {currentStatus.lastOutcome ? (
        <PanelSectionRow>
          <span style={{ fontSize: "0.85em" }}>{currentStatus.lastOutcome}</span>
        </PanelSectionRow>
      ) : null}
      {currentStatus.lastError ? (
        <PanelSectionRow>
          <span style={{ fontSize: "0.85em", color: "#e05a4e" }}>{currentStatus.lastError}</span>
        </PanelSectionRow>
      ) : null}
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
    titleView: <div className={staticClasses.Title}>R4 = capture d’écran</div>,
    content: <SettingsPanel />,
    icon: <PluginIcon />,
    onDismount() {
      stopCaptureWatcher();
    },
  };
});
