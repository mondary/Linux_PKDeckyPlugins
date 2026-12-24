import { callable } from "@decky/api";
import { Focusable, GamepadButton, getGamepadNavigationTrees, showModal, type ShowModalResult } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useGallerySettings } from "./settings";

type Screenshot = { thumbnail: string; full: string };
type GalleryResponse = { ok: boolean; screenshots: Screenshot[]; error?: string };
type InsertionPoint = { container: HTMLElement; before: HTMLElement };
type NavTree = { id?: string; m_ID?: string; m_Root?: NavNode };
type NavNode = {
  m_element?: Element | null;
  m_Parent?: NavNode | null;
  m_rgChildren?: NavNode[];
  m_nDepth?: number;
  AddChild?: (node: NavNode) => void;
  RemoveChild?: (node: NavNode) => void;
  EnsureChildrenSorted?: (force?: boolean) => void;
};

const getGallery = callable<[number], GalleryResponse>("get_gallery");
const GALLERY_ROW = ".pk-galerie-row";
const INFO_TAB = /informations?\s+sur\s+le\s+jeu|game\s+info/i;
const PLAY_BUTTON = /^(installer|jouer|play|stop|arrêter|arreter|reprendre|lancer|pause|mettre en pause)\b/i;
const focusStyle = `
  .pk-galerie-focus { outline: 2px solid #ffffff; outline-offset: 2px; border-radius: 8px; }
  .pk-galerie-viewer:focus { outline: none !important; }
`;

// A portal keeps the gallery's React position under the game page stack, but
// Steam's D-pad tree follows React context. Move the gallery row (and its
// nested thumbnails) under the play/tab panel as one vertical child: left/right
// navigate inside the row, down exits to the tabs.
function adoptGalleryFocusNodes(container: HTMLElement, scope: HTMLElement): boolean {
  const trees = (getGamepadNavigationTrees() ?? []) as NavTree[];
  const tree = trees.find((candidate) => (candidate.id ?? candidate.m_ID) === "GamepadUI_Full_Root");
  const root = tree?.m_Root;
  if (!root) return false;
  const row = scope.querySelector<HTMLElement>(GALLERY_ROW);
  if (!row) return false;
  const nodes: NavNode[] = [];
  let parent: NavNode | null = null;
  const stack: NavNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as NavNode;
    nodes.push(node);
    if (node.m_element === container) parent = node;
    const children = node.m_rgChildren;
    if (children) {
      for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
    }
  }
  if (!parent) return false;
  const node = nodes.find((candidate) => candidate.m_element === row);
  if (!node) return false;
  if (node.m_Parent === parent) return true;
  const previous = node.m_Parent;
  if (previous?.m_rgChildren?.includes(node)) previous.RemoveChild?.(node);
  node.m_Parent = parent;
  node.m_nDepth = (parent.m_nDepth ?? 0) + 1;
  if (!parent.m_rgChildren?.includes(node)) parent.AddChild?.(node);
  parent.EnsureChildrenSorted?.(true);
  return true;
}

function findInsertionPoint(scope: Element): InsertionPoint | null {
  for (const tablist of Array.from(scope.querySelectorAll('[role="tablist"]'))) {
    let node: HTMLElement | null = tablist as HTMLElement;
    while (node?.parentElement) {
      const parent: HTMLElement = node.parentElement;
      const hasPlayButton = Array.from(parent.querySelectorAll<HTMLElement>('[role="button"]')).some((button) =>
        PLAY_BUTTON.test((button.textContent || "").replace(/\s+/g, " ").trim()),
      );
      if (hasPlayButton && parent.querySelectorAll('[role="tablist"]').length === 1) {
        return { container: parent, before: node };
      }
      node = parent;
    }
  }
  return null;
}

function fixModalOverlay(doc: Document): boolean {
  const overlays = Array.from(doc.querySelectorAll<HTMLElement>(".FullModalOverlay"));
  const overlay = overlays[overlays.length - 1];
  if (!overlay) return false;
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "9000";
  overlay.style.background = "#000";
  const content = overlay.querySelector<HTMLElement>(".ModalOverlayContent.active");
  if (content) {
    content.style.display = "flex";
    content.style.alignItems = "center";
    content.style.justifyContent = "center";
    content.style.width = "100vw";
    content.style.height = "100vh";
    content.style.padding = "0";
    content.style.margin = "0";
    content.style.background = "#000";
    content.style.boxSizing = "border-box";
    content.style.overflow = "hidden";
  }
  return true;
}

function selectGameInfoTab(scope: Element): boolean {
  for (const tablist of Array.from(scope.querySelectorAll('[role="tablist"]'))) {
    const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
    if (tabs.length < 2) continue;
    const info = tabs.find((tab) => INFO_TAB.test((tab.textContent || "").replace(/\s+/g, " ").trim())) ?? tabs[tabs.length - 1];
    if (info.getAttribute("aria-selected") !== "true") info.click();
    return true;
  }
  return false;
}

function GalleryModal({ shots, initialIndex, onClose, doc }: { shots: Screenshot[]; initialIndex: number; onClose: () => void; doc?: Document }) {
  const [index, setIndex] = useState(initialIndex);
  const shot = shots[index];
  const move = (delta: number) => setIndex((current) => (current + delta + shots.length) % shots.length);
  useEffect(() => {
    const targetDoc = doc ?? document;
    let timer: number | undefined;
    if (!fixModalOverlay(targetDoc)) {
      timer = window.setInterval(() => {
        if (fixModalOverlay(targetDoc) && timer !== undefined) window.clearInterval(timer);
      }, 30);
    }
    const view = targetDoc.defaultView;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
      else if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
      else if (event.key === "Escape") { event.preventDefault(); onClose(); }
    };
    view?.addEventListener("keydown", onKey);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      view?.removeEventListener("keydown", onKey);
    };
  }, [doc, onClose, shots.length]);
  const handleButton = (event: CustomEvent<{ button: GamepadButton }>) => {
    const button = event.detail?.button;
    if (button === GamepadButton.DIR_LEFT) { event.preventDefault(); event.stopPropagation(); move(-1); }
    else if (button === GamepadButton.DIR_RIGHT) { event.preventDefault(); event.stopPropagation(); move(1); }
    else if (button === GamepadButton.CANCEL) { event.preventDefault(); event.stopPropagation(); onClose(); }
  };
  return (
    <Focusable
      className="pk-galerie-viewer"
      onActivate={() => {}}
      onButtonDown={handleButton}
      style={{ width: "100vw", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#000", overflow: "hidden", outline: "none" }}
    >
      <style>{focusStyle}</style>
      <img
        src={shot.full}
        alt={`Capture ${index + 1}`}
        draggable={false}
        style={{ width: "100%", height: "100%", maxWidth: "100vw", maxHeight: "100vh", objectFit: "contain", display: "block" }}
      />
    </Focusable>
  );
}

let activeModal: ShowModalResult | null = null;
let lastModalOpen = 0;
function openGallery(shots: Screenshot[], index: number, doc?: Document) {
  const now = Date.now();
  if (now - lastModalOpen < 250) return;
  lastModalOpen = now;
  activeModal?.Close();
  activeModal = showModal(
    <GalleryModal shots={shots} initialIndex={index} onClose={() => activeModal?.Close()} doc={doc} />,
    undefined,
    { strTitle: "Galerie", bNeverPopOut: true, bHideActionIcons: true, fnOnClose: () => { activeModal = null; } },
  );
}

function GameGallery({ appId, visibleCount }: { appId: number; visibleCount: number }) {
  const [response, setResponse] = useState<GalleryResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setResponse(null);
    setFailed(false);
    getGallery(appId)
      .then((result) => { if (active) setResponse(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [appId]);

  if (failed || (response && (!response.ok || response.screenshots.length === 0))) return null;
  const shots = response?.screenshots ?? [];
  const visible = shots.slice(0, visibleCount);
  const open = (index: number) => openGallery(shots, index, rootRef.current?.ownerDocument);
  const thumbHeight = visibleCount >= 8 ? 44 : 54;

  return (
    <div ref={rootRef} style={{ height: `${thumbHeight + 8}px`, padding: "4px 16px", boxSizing: "border-box", width: "100%", display: "flex", alignItems: "center", gap: "10px" }}>
      <style>{focusStyle}</style>
      <Focusable
        className="pk-galerie-row"
        flow-children="row"
        style={{ display: "flex", alignItems: "center", gap: "6px", height: `${thumbHeight}px`, flex: "1 1 auto", minWidth: 0, overflow: "hidden" }}
      >
        {response === null ? (
          <span style={{ fontSize: "13px", color: "rgba(255,255,255,0.6)" }}>Chargement de la galerie…</span>
        ) : visible.map((shot, index) => (
          <Focusable
            key={shot.full}
            className="pk-galerie-thumb"
            focusClassName="pk-galerie-focus"
            onClick={() => open(index)}
            onActivate={() => open(index)}
            style={{ height: `${thumbHeight}px`, aspectRatio: "16 / 9", flex: "0 0 auto", borderRadius: "8px", overflow: "hidden", border: "1px solid rgba(255,255,255,0.16)", background: "#111827", padding: 0, boxSizing: "border-box" }}
          >
            <img
              src={shot.thumbnail}
              alt={`Capture ${index + 1}`}
              loading="lazy"
              draggable={false}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          </Focusable>
        ))}
      </Focusable>
      {shots.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: "0 1 auto", lineHeight: 1.25, overflow: "hidden" }}>
          <span style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Galerie</span>
          <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.55)", whiteSpace: "nowrap" }}>{shots.length} captures</span>
        </div>
      ) : null}
    </div>
  );
}

export function GalleryHost({ appId }: { appId: number }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const { enabled, visibleCount, autoInfoTab } = useGallerySettings();

  useEffect(() => {
    if (!autoInfoTab) return undefined;
    const scope = marker.current?.parentElement;
    if (!scope) return undefined;
    let done = false;
    const select = () => {
      if (done) return;
      done = selectGameInfoTab(scope);
    };
    select();
    const observer = new MutationObserver(select);
    observer.observe(scope, { childList: true, subtree: true });
    return () => { observer.disconnect(); };
  }, [appId, autoInfoTab]);

  useEffect(() => {
    if (!enabled) {
      setTarget(null);
      return undefined;
    }
    const scope = marker.current?.parentElement;
    if (!scope) return undefined;
    const doc = scope.ownerDocument;
    const slot = doc.createElement("div");
    slot.className = "pk-galerie-slot";
    slot.style.width = "100%";
    let scheduled = false;
    let adoptionTimer: number | undefined;
    let adoptionContainer: HTMLElement | null = null;
    let styledPlayRow: HTMLElement | null = null;
    let styledCloudRow: HTMLElement | null = null;
    let playPaddingTop = "";
    let playPaddingBottom = "";
    let cloudDisplay = "";

    const restoreCompactLayout = () => {
      if (styledPlayRow) {
        styledPlayRow.style.paddingTop = playPaddingTop;
        styledPlayRow.style.paddingBottom = playPaddingBottom;
        styledPlayRow = null;
      }
      if (styledCloudRow) {
        styledCloudRow.style.display = cloudDisplay;
        styledCloudRow = null;
      }
    };
    const applyCompactLayout = (container: HTMLElement) => {
      const rows = Array.from(container.children);
      const playRow = rows.find((row) => row !== slot && Array.from(row.querySelectorAll('[role="button"]')).some((button) =>
        PLAY_BUTTON.test((button.textContent || "").replace(/\s+/g, " ").trim()),
      )) as HTMLElement | undefined;
      const cloudRow = rows.find((row) => row !== slot && row !== playRow && /Steam Cloud/i.test(row.textContent || "")) as HTMLElement | undefined;
      if (playRow !== styledPlayRow || cloudRow !== styledCloudRow) {
        restoreCompactLayout();
        if (playRow) {
          playPaddingTop = playRow.style.paddingTop;
          playPaddingBottom = playRow.style.paddingBottom;
          playRow.style.paddingTop = "6px";
          playRow.style.paddingBottom = "6px";
          styledPlayRow = playRow;
        }
        if (cloudRow) {
          cloudDisplay = cloudRow.style.display;
          cloudRow.style.display = "none";
          styledCloudRow = cloudRow;
        }
      }
    };

    const adopt = () => {
      const container = adoptionContainer ?? slot.parentElement;
      if (!container || !slot.isConnected) return false;
      adoptionContainer = container;
      const complete = adoptGalleryFocusNodes(container, slot);
      if (complete && adoptionTimer !== undefined) {
        window.clearInterval(adoptionTimer);
        adoptionTimer = undefined;
      }
      return complete;
    };
    const ensureAdoption = (container: HTMLElement) => {
      adoptionContainer = container;
      const complete = adopt();
      if (!complete && adoptionTimer === undefined) {
        adoptionTimer = window.setInterval(adopt, 200);
      }
    };

    const sync = () => {
      const point = findInsertionPoint(scope);
      if (!point) return;
      if (slot.parentElement !== point.container || slot.nextSibling !== point.before) {
        point.container.insertBefore(slot, point.before);
      }
      applyCompactLayout(point.container);
      ensureAdoption(point.container);
      setTarget((current) => { return current === slot ? current : slot; });
    };
    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; sync(); });
    });

    sync();
    observer.observe(scope, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (adoptionTimer !== undefined) window.clearInterval(adoptionTimer);
      restoreCompactLayout();
      slot.remove();
      setTarget(null);
    };
  }, [enabled, appId]);

  return (
    <>
      <span hidden ref={marker} />
      {enabled && target ? createPortal(<GameGallery appId={appId} visibleCount={visibleCount} />, target) : null}
    </>
  );
}
