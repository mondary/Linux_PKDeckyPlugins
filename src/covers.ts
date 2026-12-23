import { getReactInstance, libraryAssetImageClasses } from "@decky/ui";
import { getAppCollections, getBadgeStyles } from "./badges";
import type { BadgeOptions } from "./badges";

// The native LibraryAssetImage owns the host div. The app ID comes from its
// props, not the artwork URL (which can point to custom or non-Steam artwork).
type AssetHostFiber = {
  return?: { memoizedProps?: { app?: { appid?: unknown } } };
};

export function observeCoverBadges(scope: Element, options: BadgeOptions): (() => void) | undefined {
  const doc = scope.ownerDocument;
  const view = doc.defaultView;
  const { Container, PortraitImage, LandscapeImage } = libraryAssetImageClasses ?? {};
  if (!view || !Container || !PortraitImage || !LandscapeImage) return;

  // Home uses a landscape capsule for its featured game; the grid uses portraits.
  // Restrict both to clickable game tiles, not Steam's decorative duplicate art.
  const assets = `[role="link"] .${CSS.escape(Container)}:is(.${CSS.escape(PortraitImage)}, .${CSS.escape(LandscapeImage)})`;
  const styles = getBadgeStyles(options, true);
  const overlays = new Map<Element, { row: HTMLElement; labels: string[] }>();
  let frame: number | undefined;

  function sync() {
    observer.disconnect(); // Do not schedule another pass for our own DOM changes.
    const seen = new Set<Element>();
    const cards = new Set<Element>();
    for (const asset of scope.querySelectorAll(assets)) {
      const card = asset.closest('[role="link"]');
      if (!card || cards.has(card)) continue;
      const fiber: AssetHostFiber | undefined = getReactInstance(asset);
      const appId = fiber?.return?.memoizedProps?.app?.appid;
      if (typeof appId !== "number") continue;
      cards.add(card);

      const badges = getAppCollections(appId, options.includeFavorites);
      if (badges.length === 0) continue;
      seen.add(asset);
      const existing = overlays.get(asset);
      if (existing?.row.parentElement === asset && existing.labels.length === badges.length &&
          badges.every(({ name }, index) => name === existing.labels[index])) continue;

      const row = doc.createElement("div");
      row.className = "decky-cover-badges";
      Object.assign(row.style, styles.row);
      for (const { name } of badges) {
        const badge = doc.createElement("span");
        badge.className = "decky-cover-badge";
        badge.textContent = name;
        Object.assign(badge.style, styles.badge);
        row.appendChild(badge);
      }
      existing?.row.remove();
      asset.appendChild(row);
      overlays.set(asset, { row, labels: badges.map(({ name }) => name) });
    }

    for (const [asset, { row }] of overlays) {
      if (seen.has(asset)) continue;
      row.remove();
      overlays.delete(asset);
    }
    observer.observe(scope, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
  }

  const observer = new MutationObserver(() => {
    if (frame !== undefined) return;
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  });
  sync();

  return () => {
    observer.disconnect();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    for (const { row } of overlays.values()) row.remove();
  };
}
