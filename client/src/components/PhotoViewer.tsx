import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export type Photo = { imageUrl: string; thumbUrl?: string | null; title?: string | null };

const arrow =
  "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(2,7,13,0.72)] text-white transition hover:bg-[#02070d] hover:text-[var(--cyan)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--cyan)]";

function Arrows({ onMove }: { onMove: (by: number) => void }) {
  return (
    <>
      <button type="button" aria-label="Back" onClick={() => onMove(-1)} className={`${arrow} left-3`}>
        <ChevronLeft size={22} />
      </button>
      <button type="button" aria-label="Next" onClick={() => onMove(1)} className={`${arrow} right-3`}>
        <ChevronRight size={22} />
      </button>
    </>
  );
}

/** The small copy of a photo, or the photo itself while there is no copy yet. */
export function Thumb({ photo, className }: { photo: Photo; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={(!failed && photo.thumbUrl) || photo.imageUrl}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/** A small box showing one photo at a time. */
export function PhotoBox({ photos }: { photos: Photo[] }) {
  const [index, setIndex] = useState(0);
  const photo = photos[index];
  if (!photo) return null;
  return (
    <section aria-label="Photos" className="flex flex-col overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--panel)]">
      <div className="relative aspect-[3/2]">
        <img src={photo.imageUrl} alt={photo.title || "Event photo"} className="absolute inset-0 h-full w-full object-cover" />
        {photos.length > 1 && <Arrows onMove={(by) => setIndex((i) => (i + by + photos.length) % photos.length)} />}
      </div>
      {(photo.title || photos.length > 1) && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm" aria-live="polite">
          <span className="truncate text-white">{photo.title}</span>
          {photos.length > 1 && (
            <span className="shrink-0 tabular-nums text-[var(--muted)]">
              {index + 1} / {photos.length}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/** Photos over the whole page, with back and next. */
export function Lightbox({ photos, start, onClose }: { photos: Photo[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const photo = photos[index];
  const move = (by: number) => setIndex((i) => (i + by + photos.length) % photos.length);

  useEffect(() => {
    ref.current?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={photo.title || "Photo"}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") move(-1);
        if (e.key === "ArrowRight") move(1);
      }}
      className="m-auto h-[94dvh] max-h-none w-[96vw] max-w-6xl overflow-hidden rounded-2xl bg-[#02070d] p-0 text-white backdrop:bg-black/80"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 px-4 py-2">
          <p className="truncate text-sm">
            {photo.title}
            <span className="ml-3 tabular-nums text-[var(--muted)]">
              {index + 1} / {photos.length}
            </span>
          </p>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="rounded-lg p-2 text-[#d8e1e8] hover:text-[var(--cyan)]"
          >
            <X size={22} />
          </button>
        </div>
        <div className="relative min-h-0 flex-1">
          {/* The key drops the previous photo while the next one loads. */}
          <img key={photo.imageUrl} src={photo.imageUrl} alt={photo.title || "Event photo"} className="h-full w-full object-contain" />
          {photos.length > 1 && <Arrows onMove={move} />}
        </div>
      </div>
    </dialog>
  );
}
