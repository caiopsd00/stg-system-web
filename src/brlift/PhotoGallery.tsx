import { useLayoutEffect, useRef, useState } from "react";
import type { Media } from "../contracts/domain";
import { mediaUrl } from "./api";
import "./PhotoGallery.css";

export function PhotoGallery({ photos, start, title, onClose }: {
  photos: Media[]; start: number; title: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const slides = track.current;
    if (slides) slides.scrollLeft = slides.clientWidth * start;
    return () => { if (element?.open) element.close(); };
  }, [start]);

  function go(next: number) {
    const slides = track.current;
    if (slides && next >= 0 && next < photos.length)
      slides.scrollTo({ left: slides.clientWidth * next, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <dialog ref={dialog} className="br-photo-viewer" aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          go(index + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}>
      <div className="br-photo-viewer-content">
        <header>
          <div><strong>{title}</strong><div aria-live="polite">{index + 1} de {photos.length}</div></div>
          <button type="button" autoFocus onClick={onClose}>Fechar</button>
        </header>
        <div className="br-photo-track" ref={track} onScroll={(event) => {
          const slides = event.currentTarget;
          if (slides.clientWidth) setIndex(Math.max(0, Math.min(photos.length - 1, Math.round(slides.scrollLeft / slides.clientWidth))));
        }}>
          {photos.map((photo, i) => (
            <div key={photo.uri + ":" + i}>
              <img src={mediaUrl(photo.uri)} alt={photo.name || `Foto ${i + 1}`} loading={i === start ? "eager" : "lazy"} />
            </div>
          ))}
        </div>
        {photos.length > 1 && <footer>
          <button type="button" onClick={() => go(index - 1)} aria-disabled={index === 0}>← Anterior</button>
          <button type="button" onClick={() => go(index + 1)} aria-disabled={index === photos.length - 1}>Próxima →</button>
        </footer>}
      </div>
    </dialog>
  );
}
