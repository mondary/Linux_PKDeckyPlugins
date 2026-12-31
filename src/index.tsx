import { cloneElement, isValidElement, useEffect, useRef, useState } from "react";
import { definePlugin, routerHook } from "@decky/api";
import {
  ButtonItem,
  DropdownItem,
  Navigation,
  PanelSection,
  PanelSectionRow,
  ToggleField,
  appDetailsClasses,
  createReactTreePatcher,
  findInReactTree,
  staticClasses,
} from "@decky/ui";
import { getAppCollections, getBadgeStyles, positions, shapes, updateBadgeSettings, useBadgeSettings } from "./badges";
import { observeCoverBadges } from "./covers";
import iconUrl from "../icon.png";

const APP_ROUTE = "/library/app/:appid";
const BADGE_ELEMENT_KEY = "decky-collection-badges";
const COVER_COMPONENT_NAME = "PK Tags Covers";

function HeroBadges({ appId }: { appId: number }) {
  const settings = useBadgeSettings();
  if (!settings.masterEnabled || !settings.enabled) return null;

  const badges = getAppCollections(appId, settings.includeFavorites);
  if (badges.length === 0) return null;
  const styles = getBadgeStyles(settings, false);
  return (
    <div className="decky-collection-badges" style={styles.row}>
      {badges.map(({ id, name }) => (
        <span key={id} className="decky-collection-badge" style={styles.badge}>{name}</span>
      ))}
    </div>
  );
}

type CoverSurface = "home" | "library";

function surfaceFromPath(pathname: string): CoverSurface | null {
  const path = pathname.replace(/\/+$/, "");
  const libraryIndex = path.lastIndexOf("/library");
  if (libraryIndex === -1) return null;
  const libraryPath = path.slice(libraryIndex);
  if (libraryPath === "/library/home") return "home";
  if (libraryPath === "/library" || (libraryPath.startsWith("/library/") && !libraryPath.startsWith("/library/app/"))) return "library";
  return null;
}

function currentPath(): string {
  const instance = window.SteamUIStore?.GetFocusedWindowInstance?.();
  return instance?.m_locationPathname || window.location.pathname;
}

function CoverBadgeLayer() {
  const marker = useRef<HTMLSpanElement>(null);
  const { masterEnabled, showOnHome, showInLibrary, position, shape, includeFavorites } = useBadgeSettings();
  const [surface, setSurface] = useState<CoverSurface | null>(() => surfaceFromPath(currentPath()));

  // Steam pushes routes through its own history, so poll instead of relying on
  // popstate events reaching this plugin's context.
  useEffect(() => {
    const sync = () => setSurface(surfaceFromPath(currentPath()));
    const interval = window.setInterval(sync, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const enabled = masterEnabled && (surface === "home" ? showOnHome : surface === "library" ? showInLibrary : false);

  useEffect(() => {
    // Global components render beside the router, so observe the whole UI
    // document rather than a route subtree that may already be mounted.
    const scope = marker.current?.ownerDocument.body;
    if (!enabled || !scope) return undefined;
    return observeCoverBadges(scope, { position, shape, includeFavorites });
  }, [enabled, position, shape, includeFavorites]);

  return <span hidden ref={marker} />;
}

const POSITION_ARROW: Record<string, string> = {
  "top-left": "↖",
  "top-right": "↗",
  "bottom-left": "↙",
  "bottom-right": "↘",
};

const SHAPE_SHORT: Record<string, string> = {
  pill: "Pilule",
  rounded: "Arrondi",
  square: "Rectangle",
  tag: "Étiquette",
};

function SettingsPanel() {
  const settings = useBadgeSettings();
    return (
    <PanelSection title="Badges de collections">
      <PanelSectionRow>
        <ToggleField label="Activer PK Tags" description="Badges partout (fiche jeu, accueil, bibliothèque)"
          checked={settings.masterEnabled}
          onChange={(masterEnabled) => updateBadgeSettings({ masterEnabled })} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField label="En-tête de la fiche du jeu" checked={settings.enabled}
          onChange={(enabled) => updateBadgeSettings({ enabled })} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField label="Jaquettes de l’accueil" checked={settings.showOnHome}
          onChange={(showOnHome) => updateBadgeSettings({ showOnHome })} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField label="Jaquettes de la bibliothèque" checked={settings.showInLibrary}
          onChange={(showInLibrary) => updateBadgeSettings({ showInLibrary })} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField label="Inclure les Favoris" checked={settings.includeFavorites}
          onChange={(includeFavorites) => updateBadgeSettings({ includeFavorites })} />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem label="Position" menuLabel="Position des badges"
          rgOptions={positions} selectedOption={settings.position}
          renderButtonValue={() => <span style={{ fontSize: "1.2em" }}>{POSITION_ARROW[settings.position]}</span>}
          onChange={({ data }) => {
            const option = positions.find(({ data: value }) => value === data);
            if (option) updateBadgeSettings({ position: option.data });
          }} />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem label="Forme" menuLabel="Forme des badges"
          rgOptions={shapes} selectedOption={settings.shape}
          renderButtonValue={() => <span>{SHAPE_SHORT[settings.shape]}</span>}
          onChange={({ data }) => {
            const option = shapes.find(({ data: value }) => value === data);
            if (option) updateBadgeSettings({ shape: option.data });
          }} />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => Navigation.NavigateToExternalWeb("https://ko-fi.com/pouark")}>
          ☕ Soutenir sur Ko-fi
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}

function patchAppPage() {
  type PageProps = { overview?: { appid?: unknown }; className?: unknown; children?: unknown };
  const patcher = createReactTreePatcher(
    [
      (tree: unknown) => {
        const wrapper: unknown = findInReactTree(tree, (node: unknown) => {
          if (!isValidElement<PageProps>(node)) return false;
          const child = node.props.children;
          return isValidElement<PageProps>(child) && typeof child.props.overview?.appid === "number";
        });
        return isValidElement<PageProps>(wrapper) ? wrapper.props.children : null;
      },
    ],
    (_args: unknown[], rendered: unknown) => {
      const inner: unknown = findInReactTree(rendered, (node: unknown) =>
        isValidElement<PageProps>(node) && Array.isArray(node.props.children) &&
        typeof node.props.className === "string" && node.props.className.split(" ").includes(appDetailsClasses.InnerContainer),
      );
      if (!isValidElement<PageProps>(inner) || !Array.isArray(inner.props.children)) return rendered;
      const children: unknown[] = inner.props.children;
      const headerIndex = children.findIndex((child) =>
        isValidElement<PageProps>(child) && typeof child.props.overview?.appid === "number" &&
        typeof child.props.className === "string" && child.props.className.split(" ").includes(appDetailsClasses.Header),
      );
      const header = children[headerIndex];
      if (!isValidElement<PageProps>(header)) return rendered;
      const appId = header.props.overview?.appid;
      if (typeof appId !== "number") return rendered;

      children[headerIndex] = (
        <div key={BADGE_ELEMENT_KEY} style={{ position: "relative" }}>
          {header}
          <HeroBadges appId={appId} />
        </div>
      );
      return rendered;
    },
  );

  return routerHook.addPatch(APP_ROUTE, (route) => {
    const original = route.children;
    if (!isValidElement<{ renderFunc?: unknown }>(original) || typeof original.props.renderFunc !== "function") return route;
    const render = original.props.renderFunc;
    return {
      ...route,
      children: cloneElement(original, {
        renderFunc(this: unknown, ...args: unknown[]) {
          return patcher(args, Reflect.apply(render, this, args));
        },
      }),
    };
  });
}

function PluginIcon() {
  return <img src={iconUrl} alt="" aria-hidden="true" draggable={false} style={{ width: "1em", height: "1em", objectFit: "contain", display: "block" }} />;
}

export default definePlugin(() => {
  const hero = patchAppPage();
  routerHook.addGlobalComponent(COVER_COMPONENT_NAME, CoverBadgeLayer);
  return {
    name: "PK Tags",
    titleView: <div className={staticClasses.Title}>PK Tags</div>,
    content: <SettingsPanel />,
    icon: <PluginIcon />,
    onDismount() {
      routerHook.removeGlobalComponent(COVER_COMPONENT_NAME);
      routerHook.removePatch(APP_ROUTE, hero);
    },
  };
});
