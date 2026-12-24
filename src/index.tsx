import { cloneElement, isValidElement } from "react";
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
import { GalleryHost } from "./gallery";
import { countOptions, updateGallerySettings, useGallerySettings } from "./settings";
import iconUrl from "../icon.png";

const APP_ROUTE = "/library/app/:appid";
const GALLERY_ELEMENT_KEY = "pk-galerie-host";

type PageProps = { overview?: { appid?: unknown }; className?: unknown; children?: unknown };

function settingsAppId(): number | null {
  const instance = window.SteamUIStore?.GetFocusedWindowInstance?.();
  const path = instance?.m_locationPathname || window.location.pathname;
  const match = path?.match(/\/library\/app\/(\d+)/);
  return match ? Number(match[1]) : null;
}

function findAppId(tree: unknown): number | null {
  const withOverview: unknown = findInReactTree(tree, (node: unknown) =>
    isValidElement<PageProps>(node) && typeof node.props.overview?.appid === "number",
  );
  const appId = isValidElement<PageProps>(withOverview) ? withOverview.props.overview?.appid : null;
  return typeof appId === "number" ? appId : settingsAppId();
}

function SettingsPanel() {
  const settings = useGallerySettings();
  return (
    <PanelSection title="Galerie de la fiche jeu">
      <PanelSectionRow>
        <ToggleField
          label="Afficher la galerie sous le bouton Installer"
          description="Captures du magasin Steam, avant les onglets"
          checked={settings.enabled}
          onChange={(enabled) => updateGallerySettings({ enabled })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          label="Vignettes visibles"
          menuLabel="Nombre de captures affichées"
          rgOptions={countOptions}
          selectedOption={settings.visibleCount}
          onChange={({ data }) => {
            const option = countOptions.find((candidate) => candidate.data === data);
            if (option) updateGallerySettings({ visibleCount: option.data });
          }}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Ouvrir l’onglet Informations sur le jeu"
          description="Par défaut à l’ouverture d’une fiche jeu"
          checked={settings.autoInfoTab}
          onChange={(autoInfoTab) => updateGallerySettings({ autoInfoTab })}
        />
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
      const appId = findAppId(rendered);
      if (appId === null) return rendered;
      const children = inner.props.children;
      if (children.some((child) => isValidElement(child) && child.key === GALLERY_ELEMENT_KEY)) return rendered;
      return cloneElement(inner, {}, ...children, <GalleryHost key={GALLERY_ELEMENT_KEY} appId={appId} />);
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
  const appPage = patchAppPage();
  return {
    name: "PK Galerie",
    titleView: <div className={staticClasses.Title}>PK Galerie</div>,
    content: <SettingsPanel />,
    icon: <PluginIcon />,
    onDismount() {
      routerHook.removePatch(APP_ROUTE, appPage);
    },
  };
});
