import { callable } from "@decky/api";
import { Focusable, showModal, type ShowModalResult } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useGallerySettings } from "./settings";

type Screenshot = { thumbnail: string; full: string };
type GalleryResponse = { ok: boolean; screenshots: Screenshot[]; error?: string };
type InsertionPoint = { container: HTMLElement; before: HTMLElement };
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
const GALLERY_FOCUSABLE = ".pk-galerie-more, .pk-galerie-thumb";
const INFO_TAB = /informations?\s+sur\s+le\s+jeu|game\s+info/i;
const PLAY_BUTTON = /^(installer|jouer|play|stop|arrêter|arreter|reprendre|lancer|pause|mettre en pause)\b/i;
const focusStyle = `
  .pk-galerie-focus { outline: 2px solid #ffffff; outline-offset: 2px; border-radius: 8px; }
`;
const galleryModalButton: CSSProperties = {
  minWidth: "120px",
  padding: "10px 18px",
  borderRadius: "10px",
  border: "1px solid rgba(255,255,255,0.18)",
  background: "rgba(255,255,255,0.12)",
  fontSize: "15px",
  fontWeight: 600,
  textAlign: "center",
  boxSizing: "border-box",
};

// A portal keeps the gallery's React position under the game page stack, but
// Steam's D-pad tree follows React context. Move these focus nodes under the
// play/tab panel so they are reachable before the tabs instead of at page end.
function adoptGalleryFocusNodes(container: HTMLElement, scope: HTMLElement): boolean {
  const controller = (window as unknown as { FocusNavController?: { GetActiveNavTree?: () => { m_Root?: NavNode } } }).FocusNavController;
  const root = controller?.GetActiveNavTree?.()?.m_Root;
  if (!root) return false;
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
  const elements = Array.from(scope.querySelectorAll<HTMLElement>(GALLERY_FOCUSABLE));
  if (elements.length === 0) return false;
  let changed = false;
  let complete = true;
  for (const element of elements) {
    const node = nodes.find((candidate) => candidate.m_element === element);
    if (!node) {
      complete = false;
      continue;
    }
    if (node.m_Parent === parent) continue;
    const previous = node.m_Parent;
    if (previous?.m_rgChildren?.includes(node)) previous.RemoveChild?.(node);
    node.m_Parent = parent;
    node.m_nDepth = (parent.m_nDepth ?? 0) + 1;
    if (!parent.m_rgChildren?.includes(node)) parent.AddChild?.(node);
    changed = true;
  }
  if (changed) parent.EnsureChildrenSorted?.(true);
  return complete;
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
  const content = overlay.querySelector<HTMLElement>(".ModalOverlayContent.active");
  if (content) {
    content.style.display = "flex";
    content.style.alignItems = "center";
    content.style.justifyContent = "center";
    content.style.padding = "12px";
    content.style.boxSizing = "border-box";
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
    if (fixModalOverlay(targetDoc)) return undefined;
    const timer = window.setInterval(() => {
      if (fixModalOverlay(targetDoc)) window.clearInterval(timer);
    }, 30);
    return () => window.clearInterval(timer);
  }, [doc]);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", width: "100%", maxWidth: "960px" }}>
      <style>{focusStyle}</style>
      <div style={{ width: "100%", height: "min(58vh, 420px)", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.62)", borderRadius: "12px", overflow: "hidden", border: "1px solid rgba(255,255,255,0.12)" }}>
        <img
          src={shot.full}
          alt={`Capture ${index + 1} sur ${shots.length}`}
          draggable={false}
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", display: "block" }}
        />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "12px", width: "100%" }}>
        <Focusable className="pk-galerie-nav" focusClassName="pk-galerie-focus" onActivate={() => move(-1)} onClick={() => move(-1)} style={galleryModalButton}>‹ Précédent</Focusable>
        <div style={{ minWidth: "72px", textAlign: "center", fontSize: "15px", fontWeight: 600 }}>{index + 1} / {shots.length}</div>
        <Focusable className="pk-galerie-nav" focusClassName="pk-galerie-focus" onActivate={() => move(1)} onClick={() => move(1)} style={galleryModalButton}>Suivant ›</Focusable>
      </div>
      <Focusable className="pk-galerie-close" focusClassName="pk-galerie-focus" onActivate={onClose} onClick={onClose} style={{ ...galleryModalButton, minWidth: "100px" }}>Fermer</Focusable>
    </div>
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
      <div style={{ display: "flex", alignItems: "center", gap: "6px", height: `${thumbHeight}px`, flex: "0 0 auto" }}>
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
      </div>
      {shots.length > 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: "1 1 auto", minWidth: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0, lineHeight: 1.25 }}>
            <span style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Galerie</span>
            <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.55)", whiteSpace: "nowrap" }}>{shots.length} captures</span>
          </div>
          {shots.length > visibleCount ? (
            <Focusable
              className="pk-galerie-more"
              focusClassName="pk-galerie-focus"
              onClick={() => open(0)}
              onActivate={() => open(0)}
              style={{ flex: "0 0 auto", padding: "4px 8px", borderRadius: "8px", background: "rgba(255,255,255,0.1)", fontSize: "12px", fontWeight: 600 }}
            >
              Voir tout
            </Focusable>
          ) : null}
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
