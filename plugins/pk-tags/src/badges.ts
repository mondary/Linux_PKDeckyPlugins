import { useSyncExternalStore } from "react";
import type { CSSProperties } from "react";

type Position = "top-left" | "top-right" | "bottom-left" | "bottom-right";
type Shape = "pill" | "rounded" | "square" | "tag";

export const positions: { data: Position; label: string }[] = [
  { data: "top-left", label: "↖ Haut-gauche" },
  { data: "top-right", label: "↗ Haut-droite" },
  { data: "bottom-left", label: "↙ Bas-gauche" },
  { data: "bottom-right", label: "↘ Bas-droite" },
];

export const shapes: { data: Shape; label: string }[] = [
  { data: "pill", label: "Pilule" },
  { data: "rounded", label: "Rectangle arrondi" },
  { data: "square", label: "Rectangle" },
  { data: "tag", label: "Étiquette" },
];

export type BadgeOptions = {
  position: Position;
  shape: Shape;
  includeFavorites: boolean;
};

type Settings = BadgeOptions & {
  masterEnabled: boolean;
  enabled: boolean;
  showOnHome: boolean;
  showInLibrary: boolean;
};

const defaults: Settings = {
  masterEnabled: true,
  enabled: true,
  showOnHome: true,
  showInLibrary: true,
  includeFavorites: false,
  position: "bottom-left",
  shape: "pill",
};
const storageKey = "pk-tags.settings.v1";
const legacyStorageKey = "collection-badges.settings.v1";
const listeners = new Set<() => void>();

function readSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(storageKey) ?? window.localStorage.getItem(legacyStorageKey);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaults;

    const combined = "showOnCovers" in parsed && typeof parsed.showOnCovers === "boolean" ? parsed.showOnCovers : true;
    const position = "position" in parsed ? parsed.position : undefined;
    const shape = "shape" in parsed ? parsed.shape : undefined;
    return {
      masterEnabled: "masterEnabled" in parsed && typeof parsed.masterEnabled === "boolean" ? parsed.masterEnabled : defaults.masterEnabled,
      enabled: "enabled" in parsed && typeof parsed.enabled === "boolean" ? parsed.enabled : defaults.enabled,
      includeFavorites: "includeFavorites" in parsed && parsed.includeFavorites === true,
      showOnHome: "showOnHome" in parsed && typeof parsed.showOnHome === "boolean" ? parsed.showOnHome : combined,
      showInLibrary: "showInLibrary" in parsed && typeof parsed.showInLibrary === "boolean" ? parsed.showInLibrary : combined,
      position: positions.find((option) => option.data === position)?.data ?? defaults.position,
      shape: shapes.find((option) => option.data === shape)?.data ?? defaults.shape,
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

export function useBadgeSettings() {
  return useSyncExternalStore(subscribe, () => settings);
}

export function updateBadgeSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Keep the new settings for this session if disk storage is unavailable.
  }
  for (const listener of listeners) listener();
}

export function getAppCollections(appId: number, includeFavorites: boolean) {
  const badges: { id: string; name: string }[] = [];
  const collections = window.collectionStore?.collectionsFromStorage;
  if (!collections) return badges;

  for (const collection of collections.values()) {
    const id = collection?.id;
    if (!id || id === "hidden" || (id === "favorite" && !includeFavorites)) continue;
    if (!collection.apps?.has(appId)) continue;
    const name = collection.displayName;
    if (name) badges.push({ id, name });
  }
  return badges;
}

export function getBadgeStyles({ position, shape }: BadgeOptions, compact: boolean) {
  const top = position.startsWith("top");
  const right = position.endsWith("right");
  const sideInset = compact ? "4px" : "24px";
  const topInset = compact ? "4px" : "48px"; // Clear Big Picture's status bar.
  const bottomInset = compact ? "4px" : right ? "70px" : "14px"; // Clear Steam's compatibility chip.
  const row: CSSProperties = {
    position: "absolute",
    [top ? "top" : "bottom"]: top ? topInset : bottomInset,
    [right ? "right" : "left"]: sideInset,
    display: "flex",
    flexWrap: "wrap",
    justifyContent: right ? "flex-end" : "flex-start",
    gap: compact ? "4px" : "8px",
    maxWidth: compact ? "calc(100% - 8px)" : !top && !right ? "calc(100% - 244px)" : "calc(100% - 48px)",
    zIndex: compact ? "4" : "10",
    pointerEvents: "none",
    userSelect: "none",
  };
  const tagCut = compact ? "6px" : "10px";
  const badge: CSSProperties = {
    display: "block",
    maxWidth: "100%",
    padding: compact ? "0 6px" : "0 12px",
    borderRadius: shape === "pill" ? "999px" : shape === "rounded" ? (compact ? "5px" : "8px") : "0",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    background: compact ? "rgba(11, 14, 19, 0.88)" : "rgba(11, 14, 19, 0.78)",
    color: "#fff",
    fontSize: compact ? "10px" : "13px",
    fontWeight: "600",
    lineHeight: compact ? "18px" : "28px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    boxSizing: "border-box",
    boxShadow: compact ? "0 1px 4px rgba(0, 0, 0, 0.4)" : "0 2px 8px rgba(0, 0, 0, 0.35)",
  };
  if (shape === "tag") {
    badge.paddingLeft = compact ? "11px" : "18px";
    badge.clipPath = `polygon(${tagCut} 0, 100% 0, 100% 100%, ${tagCut} 100%, 0 50%)`;
  }
  return { row, badge };
}
