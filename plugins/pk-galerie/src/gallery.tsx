import { callable } from "@decky/api";
import { ButtonItem, Focusable, showModal, type ShowModalResult } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useGallerySettings } from "./settings";

type Screenshot = { thumbnail: string; full: string };
type GalleryResponse = { ok: boolean; screenshots: Screenshot[]; error?: string };
type InsertionPoint = { container: HTMLElement; before: HTMLElement };

const getGallery = callable<[number], GalleryResponse>("get_gallery");
const PLAY_BUTTON = /^(installer|jouer|play|stop|arrêter|arreter|reprendre|lancer|pause|mettre en pause)\b/i;
const focusStyle = `
  .pk-galerie-focus { outline: 2px solid #ffffff; outline-offset: 2px; border-radius: 8px; }
`;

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

function GalleryModal({ shots, initialIndex, onClose }: { shots: Screenshot[]; initialIndex: number; onClose: () => void }) {
  const [index, setIndex] = useState(initialIndex);
  const shot = shots[index];
  const move = (delta: number) => setIndex((current) => (current + delta + shots.length) % shots.length);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", width: "100%", maxWidth: "860px" }}>
      <img
        src={shot.full}
        alt={`Capture ${index + 1}`}
        draggable={false}
        style={{ maxWidth: "100%", maxHeight: "55vh", objectFit: "contain", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.15)" }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", justifyContent: "center" }}>
        <ButtonItem layout="inline" onClick={() => move(-1)}>‹ Précédent</ButtonItem>
        <div style={{ minWidth: "64px", textAlign: "center" }}>{index + 1} / {shots.length}</div>
        <ButtonItem layout="inline" onClick={() => move(1)}>Suivant ›</ButtonItem>
        <ButtonItem layout="inline" onClick={onClose}>Fermer</ButtonItem>
      </div>
    </div>
  );
}

let activeModal: ShowModalResult | null = null;
let lastModalOpen = 0;
function openGallery(shots: Screenshot[], index: number) {
  const now = Date.now();
  if (now - lastModalOpen < 250) return;
  lastModalOpen = now;
  activeModal?.Close();
  activeModal = showModal(
    <GalleryModal shots={shots} initialIndex={index} onClose={() => activeModal?.Close()} />,
    undefined,
    { strTitle: "Galerie", bNeverPopOut: true, fnOnClose: () => { activeModal = null; } },
  );
}

function GameGallery({ appId, visibleCount }: { appId: number; visibleCount: number }) {
  const [response, setResponse] = useState<GalleryResponse | null>(null);
  const [failed, setFailed] = useState(false);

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
  const open = (index: number) => openGallery(shots, index);

  return (
    <div style={{ padding: "4px 24px 14px", boxSizing: "border-box" }}>
      <style>{focusStyle}</style>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
          <span style={{ fontSize: "15px", fontWeight: 700 }}>Galerie</span>
          {shots.length > 0 ? <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.55)" }}>{shots.length} captures</span> : null}
        </div>
        {shots.length > visibleCount ? (
          <Focusable
            className="pk-galerie-more"
            focusClassName="pk-galerie-focus"
            onClick={() => open(0)}
            onActivate={() => open(0)}
            style={{ padding: "4px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.1)", fontSize: "13px", fontWeight: 600 }}
          >
            Voir tout
          </Focusable>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" }}>
        {response === null ? (
          <div style={{ fontSize: "13px", color: "rgba(255,255,255,0.6)", padding: "20px 0" }}>Chargement de la galerie…</div>
        ) : visible.map((shot, index) => (
          <Focusable
            key={shot.full}
            className="pk-galerie-thumb"
            focusClassName="pk-galerie-focus"
            onClick={() => open(index)}
            onActivate={() => open(index)}
            style={{ flex: "0 0 124px", width: "124px", height: "70px", borderRadius: "8px", overflow: "hidden", border: "1px solid rgba(255,255,255,0.16)", background: "#111827" }}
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
    </div>
  );
}

export function GalleryHost({ appId }: { appId: number }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const { enabled, visibleCount } = useGallerySettings();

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

    const sync = () => {
      const point = findInsertionPoint(scope);
      if (!point) return;
      if (slot.parentElement !== point.container || slot.nextSibling !== point.before) {
        point.container.insertBefore(slot, point.before);
      }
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
