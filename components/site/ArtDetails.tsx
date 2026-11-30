"use client";

import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Images, Play, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EASE, isVideo, metaOf, posterOf, previewOf, type CinemaItem } from "./ArtCinema";

/* =====================================================================
   "More info": a large sheet with the piece, a play button and more like it.
   Centered modal on larger screens, a full-height sheet on phones.
   ===================================================================== */
export function ArtDetails({
  item,
  items,
  catLabel,
  onClose,
  onOpen,
  onPlay,
}: {
  item: CinemaItem;
  items: CinemaItem[];
  catLabel: (id: string) => string;
  onClose: () => void;
  onOpen: (x: CinemaItem) => void;
  onPlay: (x: CinemaItem) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(true);
  const [photo, setPhoto] = useState(0);
  const [ready, setReady] = useState(false);
  const video = isVideo(item);
  const preview = previewOf(item);
  const photos = item.media.filter((m) => m.type === "image");
  const more = items.filter((x) => x.id !== item.id && x.category === item.category).slice(0, 12);

  // A new piece: back to the top, first photo, poster first.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
    setPhoto(0);
    setReady(false);
  }, [item.id]);

  useEffect(() => {
    window.__lenis?.stop();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (!video && photos.length > 1) {
        if (e.key === "ArrowRight") setPhoto((p) => (p + 1) % photos.length);
        if (e.key === "ArrowLeft") setPhoto((p) => (p - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.__lenis?.start();
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, video, photos.length]);

  const shown = video ? posterOf(item) : photos[photo]?.src || posterOf(item);

  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={item.title || "Details"}
      data-lenis-prevent
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      transition={{ duration: 0.3 }}
      className="art-side fixed inset-0 z-[85] bg-black/75 text-white backdrop-blur-[2px]"
      style={{ fontFamily: "var(--font-sans)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={scroller} className="h-full overflow-y-auto overscroll-contain" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <motion.article
          initial={{ opacity: 0, y: 60, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.97, transition: { duration: 0.22 } }}
          transition={{ duration: 0.45, ease: EASE }}
          className="relative mx-auto min-h-full w-full max-w-[880px] overflow-hidden bg-[var(--art-card)] shadow-[0_40px_100px_rgba(0,0,0,0.8)] md:my-8 md:min-h-0 md:rounded-xl"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--art-card)]/90 text-white ring-1 ring-white/15 backdrop-blur-md transition hover:bg-black"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Media */}
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-black sm:aspect-video">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <motion.img
                key={shown}
                src={shown}
                alt={video ? "" : item.title}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : null}
            {video && preview ? (
              <video
                key={preview}
                src={preview}
                muted={muted}
                loop
                playsInline
                autoPlay
                onPlaying={() => setReady(true)}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
              />
            ) : null}
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[var(--art-card)] via-[var(--art-card)]/40 to-transparent" />

            {!video && photos.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => setPhoto((p) => (p - 1 + photos.length) % photos.length)}
                  className="absolute top-1/2 left-3 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 backdrop-blur-md transition hover:bg-black/70"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => setPhoto((p) => (p + 1) % photos.length)}
                  className="absolute top-1/2 right-3 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 backdrop-blur-md transition hover:bg-black/70"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            ) : null}

            <div className="absolute inset-x-0 bottom-0 px-5 pb-5 sm:px-10 sm:pb-8">
              <h2 className="max-w-[85%] text-[clamp(1.9rem,6vw,3.25rem)] font-black leading-[0.95] tracking-[-0.02em] text-balance">{item.title || "Untitled"}</h2>
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onPlay(item)}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-white px-6 text-[15px] font-bold text-black transition hover:bg-white/85 active:scale-95 sm:h-12 sm:px-8 sm:text-base"
                >
                  {video ? <Play className="h-5 w-5 fill-current" /> : <Images className="h-5 w-5" />} {video ? "Play" : "View photos"}
                </button>
                {video && preview ? (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    aria-label={muted ? "Sound on" : "Sound off"}
                    className="ml-auto flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/40 bg-black/20 transition hover:border-white"
                  >
                    {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                  </button>
                ) : null}
                {!video && photos.length > 1 ? (
                  <span className="ml-auto font-mono text-xs tracking-widest text-white/70">
                    {String(photo + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Facts */}
          <div className="grid gap-4 px-5 pt-2 pb-6 sm:grid-cols-[2fr_1fr] sm:gap-8 sm:px-10">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold">
              <span className="text-[var(--art-accent)]">{metaOf(item)}</span>
              {item.kind === "film" ? <span className="rounded border border-white/40 px-1.5 text-[11px] font-bold text-white/80">HD</span> : null}
              <span className="text-white/60">Shot and edited by me</span>
            </p>
            <p className="text-sm text-white/60">
              <span className="text-white/40">Collection: </span>
              <span className="text-white/90">{catLabel(item.category) || "Art"}</span>
            </p>
          </div>

          {/* More like this */}
          {more.length ? (
            <div className="px-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-10 sm:pb-10">
              <h3 className="text-xl font-bold tracking-tight sm:text-2xl">More like this</h3>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                {more.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => onOpen(x)}
                    className="group overflow-hidden rounded-md bg-white/[0.06] text-left ring-1 ring-white/5 transition hover:ring-white/25"
                  >
                    <span className="relative block aspect-video overflow-hidden bg-black">
                      {posterOf(x) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={posterOf(x)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                      ) : null}
                      <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-black/40">
                          <Play className="h-4 w-4 translate-x-px fill-current" />
                        </span>
                      </span>
                    </span>
                    <span className="block p-2.5 sm:p-3">
                      <span className="line-clamp-1 text-[13px] font-bold sm:text-sm">{x.title || "Untitled"}</span>
                      <span className="mt-0.5 block text-[12px] text-[var(--art-accent)]">{metaOf(x)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="pb-[max(2rem,env(safe-area-inset-bottom))]" />
          )}
        </motion.article>
      </div>
    </motion.div>,
    document.body,
  );
}
