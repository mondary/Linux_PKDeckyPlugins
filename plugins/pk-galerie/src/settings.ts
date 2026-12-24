import { useSyncExternalStore } from "react";

export type GallerySettings = {
  enabled: boolean;
  visibleCount: number;
  autoInfoTab: boolean;
};

export const countOptions: { data: number; label: string }[] = [
  { data: 4, label: "4 vignettes" },
  { data: 6, label: "6 vignettes" },
  { data: 8, label: "8 vignettes" },
];

const defaults: GallerySettings = { enabled: true, visibleCount: 6, autoInfoTab: true };
const storageKey = "pk-galerie.settings.v2";
const listeners = new Set<() => void>();

function readSettings(): GallerySettings {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaults;
    const count = "visibleCount" in parsed ? parsed.visibleCount : undefined;
    return {
      enabled: "enabled" in parsed && typeof parsed.enabled === "boolean" ? parsed.enabled : defaults.enabled,
      autoInfoTab: "autoInfoTab" in parsed && typeof parsed.autoInfoTab === "boolean" ? parsed.autoInfoTab : defaults.autoInfoTab,
      visibleCount: countOptions.find((option) => option.data === count)?.data ?? defaults.visibleCount,
    };
  } catch {
    return defaults;
  }
}

let settings = readSettings();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useGallerySettings() {
  return useSyncExternalStore(subscribe, () => settings);
}

export function updateGallerySettings(patch: Partial<GallerySettings>) {
  settings = { ...settings, ...patch };
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Keep the settings for this session if disk storage is unavailable.
  }
  for (const listener of listeners) listener();
}
