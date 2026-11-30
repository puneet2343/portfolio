"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Images, Info, Play, Volume2, VolumeX } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ArtCategory, ArtMedia } from "@/lib/types";
import { SocialGlyph } from "./bits";
import { scrollToId } from "./SmoothScroll";

// The theatre player and the details sheet only load when someone opens a piece.
const Theatre = dynamic(() => import("./Theatre").then((m) => m.Theatre), { ssr: false });
const ArtDetails = dynamic(() => import("./ArtDetails").then((m) => m.ArtDetails), { ssr: false });

export type CinemaItem = {
  id: string;
  title: string;
  category: string;
  kind?: string;
  featured?: boolean;
  media: ArtMedia[];
  thumb: string;
};

export type Shape = "landscape" | "portrait";
export type CinemaRow = { id: string; label: string; shape: Shape; ranked?: boolean; items: CinemaItem[] };

export const EASE = [0.22, 1, 0.36, 1] as const;

export function posterOf(x: CinemaItem) {
  const m = x.media[0];
  return x.thumb || m?.poster || (m?.type === "image" ? m.src : "");
}
export function ratioOf(m?: ArtMedia) {
  return m && m.width > 0 && m.height > 0 ? m.width / m.height : m?.type === "video" ? 9 / 16 : 4 / 5;
}
export const isVideo = (x: CinemaItem) => x.media[0]?.type === "video";
const isTall = (x: CinemaItem) => ratioOf(x.media[0]) < 0.95;

/** "Film", "Reel", "12 photos" ... */
export function metaOf(x: CinemaItem) {
  if (x.kind === "film") return "Short film";
  if (isVideo(x)) return "Reel";
  return x.media.length > 1 ? `${x.media.length} photos` : "Photo";
}

/** Low-cost preview clip for a piece, if it is a video. */
export function previewOf(x: CinemaItem) {
  const m = x.media[0];
  return m?.type === "video" ? m.preview || m.src : "";
}

/* =====================================================================
   Billboard: the featured piece, full bleed, like a streaming home page
   ===================================================================== */
function Billboard({
  kicker,
  heading,
  accent,
  intro,
  list,
  rows,
  catLabel,
  fallbackVideo,
  fallbackPoster,
  onPlay,
  onInfo,
  paused,
}: {
  kicker: string;
  heading: string;
  accent: string;
  intro: string;
  list: CinemaItem[];
  rows: CinemaRow[];
  catLabel: (id: string) => string;
  fallbackVideo: string;
  fallbackPoster: string;
  onPlay: (x: CinemaItem) => void;
  onInfo: (x: CinemaItem) => void;
  paused: boolean;
}) {
  const [i, setI] = useState(0);
  // Sound is on by default and stays on until the visitor turns it off.
  const [wantSound, setWantSound] = useState(true);
  // Browsers refuse sound before the first click or key press; until then play silently, then unmute.
  const [blocked, setBlocked] = useState(false);
  const muted = !wantSound || blocked;
  const setMuted = (f: (m: boolean) => boolean) => {
    const next = f(muted);
    setWantSound(!next);
    if (!next) setBlocked(false);
  };
  const [load, setLoad] = useState(false);
  const [wide, setWide] = useState(false);
  const [visible, setVisible] = useState(true);
  const root = useRef<HTMLElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const item = list[i] as CinemaItem | undefined;
  const n = list.length;

  // Poster paints first; the moving picture only loads once the page is idle, on larger screens.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const set = () => setWide(mq.matches);
    set();
    mq.addEventListener("change", set);
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => setLoad(true), { timeout: 1800 });
    else setTimeout(() => setLoad(true), 800);
    return () => mq.removeEventListener("change", set);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Rotate through the featured pieces; videos get a little longer.
  // While sound is playing, a video is never cut off: it moves on when it ends.
  useEffect(() => {
    if (n < 2 || paused || !visible) return;
    if (!muted && item && isVideo(item) && wide) return;
    const t = setTimeout(() => setI((v) => (v + 1) % n), item && isVideo(item) && wide ? 16000 : 8000);
    return () => clearTimeout(t);
  }, [i, n, paused, visible, item, wide, muted]);

  const src = item ? (item.kind === "film" ? item.media[0]?.src : previewOf(item)) || "" : fallbackVideo;
  const poster = item ? posterOf(item) : fallbackPoster;
  const playVideo = load && wide && !!src && (!item || isVideo(item));

  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    v.muted = muted;
    // With sound on it keeps playing even when scrolled past; only the visitor (or the player opening) stops it.
    if ((visible || !muted) && !paused) {
      void v.play().catch(() => {
        if (v.muted) return;
        v.muted = true;
        setBlocked(true);
        void v.play().catch(() => undefined);
      });
    } else v.pause();
  }, [visible, paused, muted, src, playVideo]);

  // First click, tap or key press anywhere turns the blocked sound on.
  useEffect(() => {
    if (!blocked || !wantSound) return;
    const on = () => setBlocked(false);
    const opts = { once: true, capture: true } as const;
    window.addEventListener("pointerdown", on, opts);
    window.addEventListener("keydown", on, opts);
    window.addEventListener("touchend", on, opts);
    return () => {
      window.removeEventListener("pointerdown", on, opts);
      window.removeEventListener("keydown", on, opts);
      window.removeEventListener("touchend", on, opts);
    };
  }, [blocked, wantSound]);

  const row = item ? rows.find((r) => r.items.some((x) => x.id === item.id)) : undefined;
  const tags = item ? [metaOf(item), catLabel(item.category)].filter(Boolean) : [];

  return (
    <section ref={root} aria-labelledby="art-title" className="relative isolate w-full overflow-hidden bg-[var(--art-bg)] text-white">
      <h1 id="art-title" className="sr-only">
        {heading} {accent}
      </h1>

      {/* ---------- Phone: a swipeable featured carousel, like a streaming app ---------- */}
      <PhoneFeatured
        list={list}
        rows={rows}
        catLabel={catLabel}
        title={`${heading} ${accent}`}
        intro={intro}
        onPlay={onPlay}
        onInfo={onInfo}
        paused={paused}
      />

      {/* ---------- Tablet and desktop: full-bleed billboard ---------- */}
      <div className="relative hidden h-[min(56.25vw,92svh)] min-h-[520px] md:block">
        <div aria-hidden className="absolute inset-0 -z-20">
          <AnimatePresence initial={false}>
            <motion.div
              key={item?.id ?? "fallback"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, ease: "easeInOut" }}
              className="absolute inset-0"
            >
              {poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={poster} alt="" fetchPriority="high" className="art-drift absolute inset-0 h-full w-full object-cover" />
              ) : null}
              {playVideo ? (
                <video
                  ref={vid}
                  src={src}
                  poster={poster || undefined}
                  muted={muted}
                  loop={muted || n < 2}
                  playsInline
                  preload="metadata"
                  onEnded={() => setI((v) => (v + 1) % Math.max(n, 1))}
                  className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-1000 [&.on]:opacity-100"
                  onPlaying={(e) => e.currentTarget.classList.add("on")}
                />
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>
        {/* Shade: left for the title, bottom so the first row sits on it */}
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(77deg,rgba(5,6,11,0.92)_0%,rgba(5,6,11,0.55)_32%,rgba(5,6,11,0)_62%)]" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[38%] bg-gradient-to-t from-[var(--art-bg)] via-[var(--art-bg)]/60 to-transparent" />
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-black/60 to-transparent" />

        <div className="absolute inset-x-0 bottom-[19%] px-[4vw] lg:bottom-[30%]">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.35em] text-[var(--art-accent)]">
            <span className="inline-block h-[3px] w-6 rounded-full bg-[var(--art-accent)]" aria-hidden />
            {kicker || "The art side"}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={item?.id ?? "x"} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.6, ease: EASE }}>
              <h2 className="mt-4 max-w-[min(46vw,780px)] text-[clamp(2.6rem,5.6vw,5.75rem)] font-black leading-[0.92] tracking-[-0.03em] text-balance drop-shadow-[0_4px_24px_rgba(0,0,0,0.5)]">
                {item?.title || `${heading} ${accent}`}
              </h2>
              {tags.length ? (
                <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-white/85 lg:text-base">
                  {item?.kind === "film" ? <span className="rounded border border-white/40 px-1.5 py-px text-[11px] font-bold tracking-wider">HD</span> : null}
                  {tags.map((t, k) => (
                    <span key={t} className="flex items-center gap-3">
                      {k ? <span className="h-1 w-1 rounded-full bg-white/50" aria-hidden /> : null}
                      {t}
                    </span>
                  ))}
                </p>
              ) : null}
            </motion.div>
          </AnimatePresence>
          {intro ? <p className="mt-4 hidden max-w-[min(38vw,520px)] lg:block text-[15px] leading-relaxed text-white/75 lg:text-lg">{intro}</p> : null}
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => item && onPlay(item)}
              disabled={!item}
              className="inline-flex h-12 items-center gap-2.5 rounded-md bg-white px-6 text-base font-bold text-black transition-[background-color,transform] hover:bg-white/80 active:scale-95 lg:h-14 lg:px-8 lg:text-lg"
            >
              <Play className="h-6 w-6 fill-current" aria-hidden /> Play
            </button>
            <button
              type="button"
              onClick={() => item && onInfo(item)}
              disabled={!item}
              className="inline-flex h-12 items-center gap-2.5 rounded-md bg-[rgba(109,109,110,0.7)] px-6 text-base font-bold text-white backdrop-blur-sm transition-[background-color,transform] hover:bg-[rgba(109,109,110,0.45)] active:scale-95 lg:h-14 lg:px-8 lg:text-lg"
            >
              <Info className="h-6 w-6" aria-hidden /> More info
            </button>
          </div>
        </div>

        <div className="absolute right-[4vw] bottom-[19%] flex items-center gap-4 lg:bottom-[30%]">
          {n > 1 ? <Dots n={n} i={i} onPick={setI} /> : null}
          {playVideo ? (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Sound on" : "Sound off"}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/60 bg-black/20 text-white transition hover:bg-white/15"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          ) : null}
          {playVideo && blocked && wantSound ? (
            <span className="text-sm font-semibold text-white/80">Click for sound</span>
          ) : null}
          <span className="flex h-9 items-center rounded-r-md border-l-[3px] border-[var(--art-accent)] bg-black/40 px-3 text-sm font-semibold text-white/90 backdrop-blur-sm">
            {row ? row.label : "Featured"}
          </span>
        </div>
      </div>
    </section>
  );
}

/** Phones: featured pieces as swipeable cards. The next card peeks in so it is obvious you can swipe. */
function PhoneFeatured({
  list,
  rows,
  catLabel,
  title,
  intro,
  onPlay,
  onInfo,
  paused,
}: {
  list: CinemaItem[];
  rows: CinemaRow[];
  catLabel: (id: string) => string;
  title: string;
  intro: string;
  onPlay: (x: CinemaItem) => void;
  onInfo: (x: CinemaItem) => void;
  paused: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [touched, setTouched] = useState(0);
  const n = list.length;
  const bg = list[i] ? posterOf(list[i]) : "";

  const go = useCallback((k: number) => {
    const t = track.current;
    const el = t?.children[k] as HTMLElement | undefined;
    if (t && el) t.scrollTo({ left: el.offsetLeft - (t.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, []);

  const onScroll = () => {
    const t = track.current;
    if (!t) return;
    const kids = Array.from(t.children) as HTMLElement[];
    const mid = t.scrollLeft + t.clientWidth / 2;
    let best = 0;
    kids.forEach((el, k) => {
      if (Math.abs(el.offsetLeft + el.clientWidth / 2 - mid) < Math.abs(kids[best].offsetLeft + kids[best].clientWidth / 2 - mid)) best = k;
    });
    if (best !== i) setI(best);
  };

  // Auto-advance, but never while the visitor is swiping or has just swiped.
  useEffect(() => {
    if (n < 2 || paused) return;
    const wait = Date.now() - touched < 12000 ? 12000 : 6500;
    const t = setTimeout(() => go((i + 1) % n), wait);
    return () => clearTimeout(t);
  }, [i, n, paused, touched, go]);

  return (
    <div className="relative pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-4 md:hidden">
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        <AnimatePresence initial={false}>
          {bg ? (
            <motion.img
              key={bg}
              src={bg}
              alt=""
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.9 }}
              className="absolute inset-0 h-full w-full scale-125 object-cover blur-3xl saturate-150"
            />
          ) : null}
        </AnimatePresence>
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--art-bg)]/30 via-[var(--art-bg)]/65 to-[var(--art-bg)]" />
      </div>

      <div className="px-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[var(--art-accent)]">Films &amp; photography</p>
        <p className="mt-1.5 text-[26px] font-black leading-[1.05] tracking-tight">{title}</p>
        {intro ? <p className="mt-2 text-[14px] leading-relaxed text-white/70">{intro}</p> : null}
      </div>

      <div className="mt-4 px-4">
        <CategoryChips rows={rows} />
      </div>

      {n ? (
        <>
          <div className="mt-5 flex items-center justify-between px-4">
            <p className="text-[15px] font-bold">Featured</p>
            {n > 1 ? (
              <p className="flex items-center gap-1 text-[12px] font-semibold text-white/60">
                {i + 1} / {n}
                <span className="ml-1.5 inline-flex items-center gap-0.5 text-[var(--art-accent)]">
                  Swipe <ChevronRight className="art-nudge h-3.5 w-3.5" aria-hidden />
                </span>
              </p>
            ) : null}
          </div>
          <div
            ref={track}
            onScroll={onScroll}
            onTouchStart={() => setTouched(Date.now())}
            className="no-scrollbar mt-2.5 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2"
          >
            {list.map((x, k) => {
              const tags = [metaOf(x), catLabel(x.category)].filter(Boolean);
              return (
                <article
                  key={x.id}
                  aria-label={x.title}
                  className="w-[86%] max-w-[420px] shrink-0 snap-center overflow-hidden rounded-2xl bg-[var(--art-card)] shadow-[0_24px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
                >
                  <button type="button" onClick={() => onInfo(x)} aria-label={`More info about ${x.title}`} className="relative block aspect-video w-full bg-black">
                    {posterOf(x) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={posterOf(x)} alt="" fetchPriority={k === 0 ? "high" : undefined} loading={k === 0 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover" />
                    ) : null}
                    {x.kind === "film" ? (
                      <span className="absolute top-2 left-2 rounded-sm bg-[var(--art-accent)] px-1.5 py-0.5 text-[10px] font-black tracking-[0.15em] text-[#0b0d1a]">FILM</span>
                    ) : null}
                    {isVideo(x) ? (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45 ring-1 ring-white/40 backdrop-blur-sm">
                          <Play className="h-5 w-5 translate-x-px fill-current" aria-hidden />
                        </span>
                      </span>
                    ) : null}
                  </button>
                  <div className="p-3.5">
                    <p className="line-clamp-2 text-[19px] font-extrabold leading-tight tracking-tight">{x.title || "Untitled"}</p>
                    {tags.length ? <p className="mt-1 text-[12.5px] font-medium text-white/60">{tags.join("  •  ")}</p> : null}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onPlay(x)}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-white text-[15px] font-bold text-black active:scale-[0.97]"
                      >
                        {isVideo(x) ? <Play className="h-5 w-5 fill-current" aria-hidden /> : <Images className="h-5 w-5" aria-hidden />}
                        {isVideo(x) ? "Play" : "View"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onInfo(x)}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-white/15 text-[15px] font-bold text-white active:scale-[0.97]"
                      >
                        <Info className="h-5 w-5" aria-hidden /> Details
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {n > 1 ? <Dots n={n} i={i} onPick={go} className="mt-2 justify-center" /> : null}
        </>
      ) : null}
    </div>
  );
}

function Dots({ n, i, onPick, className = "" }: { n: number; i: number; onPick: (i: number) => void; className?: string }) {
  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      {Array.from({ length: n }, (_, k) => (
        <button key={k} type="button" aria-label={`Show featured ${k + 1}`} aria-current={k === i} onClick={() => onPick(k)} className="flex h-6 items-center">
          <span className={`block h-[3px] rounded-full transition-all duration-500 ${k === i ? "w-6 bg-white" : "w-3 bg-white/35"}`} />
        </button>
      ))}
    </div>
  );
}

function CategoryChips({ rows }: { rows: CinemaRow[] }) {
  if (rows.length < 2) return null;
  return (
    <nav aria-label="Jump to a row" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {rows.map((r) => (
        <a
          key={r.id}
          href={`#row-${r.id}`}
          onClick={(e) => {
            if (scrollToId(`row-${r.id}`, -72)) e.preventDefault();
          }}
          className="inline-flex h-9 shrink-0 items-center rounded-full border border-white/25 bg-black/20 px-4 text-[13px] font-semibold text-white/90 backdrop-blur-md active:bg-white/20"
        >
          {r.label}
        </a>
      ))}
    </nav>
  );
}

/* =====================================================================
   Hover preview (mouse only): the card grows into a mini player
   ===================================================================== */
type HoverState = { item: CinemaItem; rect: DOMRect; row: CinemaRow; index: number };

function HoverPreview({
  state,
  catLabel,
  onClose,
  onPlay,
  onInfo,
}: {
  state: HoverState;
  catLabel: (id: string) => string;
  onClose: () => void;
  onPlay: () => void;
  onInfo: () => void;
}) {
  const { item, rect } = state;
  const vw = window.innerWidth;
  const width = Math.min(Math.max(rect.width * 1.5, 300), 440);
  const mediaH = (width * 9) / 16;
  let left = rect.left + rect.width / 2 - width / 2;
  const pad = vw * 0.03;
  let origin = "center";
  if (left < pad) {
    left = Math.max(pad, rect.left);
    origin = "left";
  } else if (left + width > vw - pad) {
    left = Math.min(vw - pad, rect.right) - width;
    origin = "right";
  }
  const top = Math.max(8, rect.top + rect.height / 2 - mediaH / 2 - 24);
  const preview = previewOf(item);
  const poster = posterOf(item);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [onClose]);

  return createPortal(
    <motion.div
      role="dialog"
      aria-label={item.title}
      initial={{ opacity: 0, scale: rect.width / width, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: (rect.width / width) * 1.05, transition: { duration: 0.18 } }}
      transition={{ duration: 0.32, ease: EASE }}
      onPointerLeave={onClose}
      style={{ position: "fixed", left, top, width, transformOrigin: `${origin} center`, fontFamily: "var(--font-sans)" }}
      className="art-side z-[80] overflow-hidden rounded-lg bg-[var(--art-card)] text-white shadow-[0_24px_60px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
    >
      <button type="button" onClick={onInfo} aria-label={`More info about ${item.title}`} className="relative block w-full" style={{ height: mediaH }}>
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : null}
        {preview ? (
          <video
            src={preview}
            muted
            loop
            playsInline
            autoPlay
            onPlaying={() => setReady(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[var(--art-card)] to-transparent" />
        <span className="absolute bottom-2 left-3 right-3 line-clamp-1 text-left text-base font-bold tracking-tight">{item.title || "Untitled"}</span>
      </button>
      <div className="p-3.5 pt-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onPlay} aria-label={`Play ${item.title}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black transition hover:bg-white/85">
            <Play className="h-[18px] w-[18px] translate-x-px fill-current" />
          </button>
          <button type="button" onClick={onInfo} aria-label="More info" className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border-2 border-white/40 text-white transition hover:border-white">
            <ChevronRight className="h-5 w-5 rotate-90" />
          </button>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold">
          <span className="text-[var(--art-accent)]">{metaOf(item)}</span>
          {item.kind === "film" ? <span className="rounded border border-white/40 px-1 text-[10px] font-bold text-white/80">HD</span> : null}
        </p>
        <p className="mt-1.5 text-[13px] text-white/70">{catLabel(item.category)}</p>
      </div>
    </motion.div>,
    document.body,
  );
}

/* =====================================================================
   Cards and rows
   ===================================================================== */
function Card({
  item,
  shape,
  rank,
  onOpen,
  onHover,
  onUnhover,
}: {
  item: CinemaItem;
  shape: Shape;
  rank?: number;
  onOpen: () => void;
  onHover: (el: HTMLElement) => void;
  onUnhover: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const poster = posterOf(item);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const tile = (
    <span className={`relative block overflow-hidden rounded-md bg-[var(--art-card)] ${shape === "portrait" ? "aspect-[2/3]" : "aspect-video"}`}>
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={poster}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          ref={(el) => {
            if (el?.complete && el.naturalWidth) setLoaded(true);
          }}
          className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04] ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      ) : null}
      {!loaded ? <span aria-hidden className="art-shimmer absolute inset-0" /> : null}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
      {isVideo(item) || item.media.length > 1 ? (
        <span className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white/90 backdrop-blur-sm">
          {item.media.length > 1 ? <Images className="h-3 w-3" aria-hidden /> : <Play className="h-2.5 w-2.5 translate-x-px fill-current" aria-hidden />}
        </span>
      ) : null}
      {item.kind === "film" ? (
        <span className="absolute top-1.5 left-1.5 rounded-sm bg-[var(--art-accent)] px-1.5 py-0.5 text-[9px] font-black tracking-[0.15em] text-[#0b0d1a]">FILM</span>
      ) : null}
      <span className="absolute inset-x-0 bottom-0 hidden p-2.5 md:block">
        <span className="line-clamp-2 text-left text-[13px] font-bold leading-tight tracking-tight text-white">{item.title || "Untitled"}</span>
      </span>
    </span>
  );
  // Phones: the title and what it is sit under the poster, easy to read.
  const caption = (
    <span className="mt-2 block md:hidden">
      <span className="line-clamp-2 text-left text-[13.5px] font-semibold leading-snug text-white">{item.title || "Untitled"}</span>
      <span className="mt-0.5 block text-left text-[12px] font-medium text-[var(--art-accent)]">{metaOf(item)}</span>
    </span>
  );

  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => ref.current && onHover(ref.current), 420);
      }}
      onPointerLeave={() => {
        clearTimeout(timer.current);
        onUnhover();
      }}
      aria-label={`${item.title || "Untitled"}, ${metaOf(item)}`}
      className={`art-card group relative shrink-0 snap-start text-left outline-none focus-visible:ring-2 focus-visible:ring-white ${rank ? "art-card--ranked flex flex-col" : ""}`}
      data-shape={shape}
    >
      {rank ? (
        <>
          <span className="flex w-full items-end">
            <span aria-hidden className="art-rank -mr-[0.12em] select-none leading-[0.8]">
              {rank}
            </span>
            <span className="relative z-[1] w-[58%] shrink-0">{tile}</span>
          </span>
          <span className="ml-auto block w-[58%]">{caption}</span>
        </>
      ) : (
        <>
          {tile}
          {caption}
        </>
      )}
    </button>
  );
}

function Row({
  row,
  index,
  onOpen,
  onHover,
  onUnhover,
  onSeeAll,
}: {
  row: CinemaRow;
  index: number;
  onOpen: (i: number) => void;
  onHover: (i: number, el: HTMLElement) => void;
  onUnhover: () => void;
  onSeeAll: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = useCallback(() => {
    const t = track.current;
    if (!t) return;
    setEdges({ start: t.scrollLeft < 8, end: t.scrollLeft + t.clientWidth > t.scrollWidth - 8 });
  }, []);
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update]);
  const by = (d: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    onUnhover();
    t.scrollBy({ left: d * (t.clientWidth - t.clientWidth * 0.08), behavior: "smooth" });
  };

  // Touch screens: the first row gives a little sideways nudge once, so people learn the rows slide.
  useEffect(() => {
    const t = track.current;
    if (!t || index !== 0 || !window.matchMedia("(hover: none)").matches) return;
    try {
      if (sessionStorage.getItem("art-nudged")) return;
    } catch {}
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || t.scrollLeft > 4) return;
        io.disconnect();
        try {
          sessionStorage.setItem("art-nudged", "1");
        } catch {}
        timer = setTimeout(() => {
          t.scrollTo({ left: Math.min(110, t.scrollWidth - t.clientWidth), behavior: "smooth" });
          timer = setTimeout(() => t.scrollLeft < 130 && t.scrollTo({ left: 0, behavior: "smooth" }), 750);
        }, 500);
      },
      { threshold: 0.9 },
    );
    io.observe(t);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [index]);

  return (
    <motion.section
      id={`row-${row.id}`}
      aria-label={row.label}
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.75, ease: EASE, delay: index < 2 ? 0.1 : 0 }}
      className="art-row group/row relative scroll-mt-20"
      data-shape={row.shape}
      data-ranked={row.ranked ? "" : undefined}
    >
      <div className="flex items-center justify-between gap-3 px-[var(--gut)]">
        <h2 className="flex min-w-0 items-baseline gap-2 text-[18px] font-bold tracking-tight text-white/95 sm:text-lg md:text-xl lg:text-[1.4rem]">
          <span className="truncate">{row.label}</span>
          <span className="shrink-0 text-[12px] font-semibold text-white/45 md:text-[var(--art-accent)] md:opacity-0 md:transition-opacity md:duration-300 md:group-hover/row:opacity-100">
            {row.items.length}
          </span>
        </h2>
        {row.items.length > 1 ? (
          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full pr-1 pl-3 text-[13px] font-semibold text-[var(--art-accent)] transition-colors hover:text-white active:bg-white/10"
          >
            See all <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="relative mt-2 md:mt-3">
        <div
          ref={track}
          onScroll={update}
          className="art-track no-scrollbar flex snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-smooth px-[var(--gut)] pt-1 pb-3 scroll-px-[var(--gut)]"
        >
          {row.items.map((x, i) => (
            <Card
              key={x.id}
              item={x}
              shape={row.shape}
              rank={row.ranked ? i + 1 : undefined}
              onOpen={() => onOpen(i)}
              onHover={(el) => onHover(i, el)}
              onUnhover={onUnhover}
            />
          ))}
          <span aria-hidden className="w-px shrink-0" />
        </div>
        {/* Phones: a fade on the right edge says "there is more this way" */}
        {!edges.end ? <span aria-hidden className="pointer-events-none absolute top-1 right-0 bottom-3 z-[2] w-10 bg-gradient-to-l from-[var(--art-bg)] to-transparent md:hidden" /> : null}
        {/* Edge arrows (mouse screens) */}
        {!edges.start ? (
          <button
            type="button"
            onClick={() => by(-1)}
            aria-label={`Scroll ${row.label} left`}
            className="absolute top-1 bottom-3 left-0 z-[2] hidden w-[var(--gut)] items-center justify-center bg-[var(--art-bg)]/60 text-white opacity-0 transition-opacity duration-300 group-hover/row:opacity-100 hover:bg-[var(--art-bg)]/80 md:flex"
          >
            <ChevronLeft className="h-9 w-9 transition-transform hover:scale-125" />
          </button>
        ) : null}
        {!edges.end ? (
          <button
            type="button"
            onClick={() => by(1)}
            aria-label={`Scroll ${row.label} right`}
            className="absolute top-1 right-0 bottom-3 z-[2] hidden w-[var(--gut)] items-center justify-center bg-[var(--art-bg)]/60 text-white opacity-0 transition-opacity duration-300 group-hover/row:opacity-100 hover:bg-[var(--art-bg)]/80 md:flex"
          >
            <ChevronRight className="h-9 w-9 transition-transform hover:scale-125" />
          </button>
        ) : null}
      </div>
    </motion.section>
  );
}

/* =====================================================================
   Browse everything: filter chips + a grid of every piece at its own shape.
   Gives the page a real "library" after the rows, so it never just ends.
   ===================================================================== */
type Filter = { id: string; label: string; items: CinemaItem[] };

function Browse({
  filters,
  active,
  onPick,
  onOpen,
}: {
  filters: Filter[];
  active: string;
  onPick: (id: string) => void;
  onOpen: (x: CinemaItem) => void;
}) {
  const current = filters.find((f) => f.id === active) ?? filters[0];
  const chips = useRef<HTMLDivElement>(null);

  // Keep the chosen chip in view inside the chip bar.
  useEffect(() => {
    const bar = chips.current;
    const el = bar?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (bar && el) bar.scrollTo({ left: el.offsetLeft - bar.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  if (!current) return null;
  return (
    <section id="browse" aria-labelledby="browse-title" className="mt-12 scroll-mt-16 md:mt-20">
      <div className="px-[var(--gut,16px)] [--gut:16px] sm:[--gut:24px] md:[--gut:4vw]">
        <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[var(--art-accent)]">The library</p>
        <h2 id="browse-title" className="mt-1.5 text-[26px] font-black tracking-tight md:text-4xl">
          Browse everything
        </h2>
        <p className="mt-1 text-[14px] text-white/60 md:text-base">Pick a collection and tap any piece to open it.</p>
      </div>

      {/* Sticky chip bar: always know what you are looking at */}
      <div className="sticky top-[calc(env(safe-area-inset-top)+3.6rem)] z-[5] mt-4 bg-[var(--art-bg)]/92 py-2.5 backdrop-blur-md md:top-[60px]">
        <div ref={chips} role="tablist" aria-label="Collections" className="no-scrollbar flex gap-2 overflow-x-auto px-4 sm:px-6 md:px-[4vw]">
          {filters.map((f) => {
            const on = f.id === current.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                data-id={f.id}
                onClick={() => onPick(f.id)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors ${
                  on ? "bg-white text-black" : "border border-white/20 text-white/85 hover:border-white/50 active:bg-white/10"
                }`}
              >
                {f.label}
                <span className={on ? "text-black/50" : "text-white/40"}>{f.items.length}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
          transition={{ duration: 0.35, ease: EASE }}
          className="mt-3 columns-2 gap-3 px-4 sm:columns-3 sm:gap-4 sm:px-6 md:px-[4vw] lg:columns-4 2xl:columns-5"
        >
          {current.items.map((x) => (
            <BrowseTile key={x.id} item={x} onOpen={() => onOpen(x)} />
          ))}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

function BrowseTile({ item, onOpen }: { item: CinemaItem; onOpen: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const poster = posterOf(item);
  const r = Math.min(Math.max(ratioOf(item.media[0]), 0.62), 1.78);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${item.title || "Untitled"}, ${metaOf(item)}`}
      className="group mb-3 block w-full break-inside-avoid text-left outline-none focus-visible:ring-2 focus-visible:ring-white sm:mb-4"
    >
      <span className="relative block overflow-hidden rounded-lg bg-[var(--art-card)] ring-1 ring-white/5" style={{ aspectRatio: r }}>
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            ref={(el) => {
              if (el?.complete && el.naturalWidth) setLoaded(true);
            }}
            className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-700 group-hover:scale-[1.04] ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        {!loaded ? <span aria-hidden className="art-shimmer absolute inset-0" /> : null}
        {isVideo(item) || item.media.length > 1 ? (
          <span className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
            {item.media.length > 1 ? <Images className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3 w-3 translate-x-px fill-current" aria-hidden />}
          </span>
        ) : null}
        {item.kind === "film" ? (
          <span className="absolute top-2 left-2 rounded-sm bg-[var(--art-accent)] px-1.5 py-0.5 text-[9px] font-black tracking-[0.15em] text-[#0b0d1a]">FILM</span>
        ) : null}
      </span>
      <span className="mt-2 block line-clamp-2 text-[13.5px] font-semibold leading-snug text-white md:text-[15px]">{item.title || "Untitled"}</span>
      <span className="mt-0.5 block text-[12px] font-medium text-[var(--art-accent)]">{metaOf(item)}</span>
    </button>
  );
}

/* =====================================================================
   Page: billboard + rows + hover previews + details + theatre
   ===================================================================== */
export function ArtCinema({
  kicker,
  heading,
  accent,
  intro,
  heroVideo,
  heroPoster,
  galleryHeading,
  instagramUrl,
  categories,
  items,
}: {
  kicker: string;
  heading: string;
  accent: string;
  intro: string;
  heroVideo: string;
  heroPoster: string;
  galleryHeading: string;
  galleryIntro?: string;
  instagramUrl: string;
  categories: ArtCategory[];
  items: CinemaItem[];
}) {
  const [theatre, setTheatre] = useState<{ list: CinemaItem[]; start: number } | null>(null);
  const [details, setDetails] = useState<CinemaItem | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);
  const [filter, setFilter] = useState("all");

  const catLabel = useCallback((id: string) => categories.find((c) => c.id === id)?.label ?? "", [categories]);

  const rows = useMemo<CinemaRow[]>(() => {
    const out: CinemaRow[] = [];
    const films = items.filter((x) => x.kind === "film" || (isVideo(x) && !isTall(x)));
    const reels = items.filter((x) => isVideo(x) && isTall(x) && x.kind !== "film");
    const filmCat = categories.find((c) => c.id === "films-reels");
    if (films.length) out.push({ id: filmCat?.id ?? "films", label: "Short films", shape: "landscape", items: films });
    const picks = items.filter((x) => x.featured).slice(0, 10);
    if (picks.length >= 3) out.push({ id: "top", label: "Top picks", shape: "portrait", ranked: true, items: picks });
    if (reels.length) out.push({ id: "reels", label: "Reels", shape: "portrait", items: reels });
    const used = new Set([...films, ...reels].map((x) => x.id));
    for (const c of categories) {
      const list = items.filter((x) => x.category === c.id && !used.has(x.id));
      if (!list.length) continue;
      const tall = list.filter(isTall).length > list.length / 2;
      out.push({ id: c.id === filmCat?.id ? `${c.id}-more` : c.id, label: c.label, shape: tall ? "portrait" : "landscape", items: list });
      list.forEach((x) => used.add(x.id));
    }
    const rest = items.filter((x) => !used.has(x.id));
    if (rest.length) out.push({ id: "more", label: "More", shape: "landscape", items: rest });
    return out;
  }, [categories, items]);

  // Billboard: films first, then other wide featured videos, then featured photos.
  const featured = useMemo(() => {
    const f = items.filter((x) => x.featured);
    const score = (x: CinemaItem) => (x.kind === "film" ? 0 : isVideo(x) && !isTall(x) ? 1 : !isTall(x) ? 2 : 3);
    const list = [...f].sort((a, b) => score(a) - score(b)).filter((x) => score(x) < 3);
    const pool = list.length ? list : items.filter((x) => !isTall(x));
    return pool.slice(0, 5);
  }, [items]);

  // Collections for "Browse everything": all, then each row (minus the ranked one), then photos.
  const filters = useMemo<Filter[]>(() => {
    const out: Filter[] = [{ id: "all", label: "All", items }];
    for (const r of rows) if (!r.ranked) out.push({ id: r.id, label: r.label, items: r.items });
    const photos = items.filter((x) => !isVideo(x));
    if (photos.length && photos.length < items.length) out.splice(1 + rows.filter((r) => !r.ranked && r.items.every(isVideo)).length, 0, { id: "photos", label: "Photos", items: photos });
    return out;
  }, [items, rows]);

  const seeAll = useCallback((id: string) => {
    setHover(null);
    setFilter(id);
    requestAnimationFrame(() => scrollToId("browse", -56));
  }, []);

  const listFor = useCallback(
    (x: CinemaItem) => {
      const r = rows.find((row) => !row.ranked && row.items.some((y) => y.id === x.id));
      return r ? r.items : [x];
    },
    [rows],
  );
  const play = useCallback(
    (x: CinemaItem, list?: CinemaItem[]) => {
      const l = list ?? listFor(x);
      setHover(null);
      setTheatre({ list: l, start: Math.max(0, l.findIndex((y) => y.id === x.id)) });
    },
    [listFor],
  );
  const open = useCallback((x: CinemaItem) => {
    setHover(null);
    setDetails(x);
  }, []);
  const closeHover = useCallback(() => setHover(null), []);

  return (
    <>
      <Billboard
        kicker={kicker}
        heading={heading}
        accent={accent}
        intro={intro}
        list={featured}
        rows={rows}
        catLabel={catLabel}
        fallbackVideo={heroVideo}
        fallbackPoster={heroPoster}
        onPlay={(x) => play(x)}
        onInfo={open}
        paused={!!theatre || !!details}
      />

      <div id="gallery" className="relative z-[1] pb-16 md:-mt-[7vw] md:pb-24">
        <h2 className="sr-only">{galleryHeading || "Gallery"}</h2>
        {rows.length ? (
          <div className="space-y-7 sm:space-y-9 lg:space-y-11">
            {rows.map((r, ri) => (
              <Row
                key={r.id}
                row={r}
                index={ri}
                onOpen={(i) => open(r.items[i])}
                onHover={(i, el) => setHover({ item: r.items[i], rect: el.getBoundingClientRect(), row: r, index: i })}
                onUnhover={() => undefined}
                onSeeAll={() => seeAll(r.ranked ? "all" : r.id)}
              />
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl px-5 py-24 text-center">
            <p className="text-2xl font-bold tracking-tight sm:text-3xl">New reels are being cut.</p>
            {instagramUrl ? (
              <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="mt-7 inline-flex h-11 items-center gap-2 rounded-md bg-white px-5 text-sm font-bold text-black">
                <SocialGlyph icon="instagram" className="h-4 w-4" /> Watch on Instagram
              </a>
            ) : null}
          </div>
        )}

        {items.length > 3 ? <Browse filters={filters} active={filter} onPick={setFilter} onOpen={open} /> : null}

        {instagramUrl && rows.length ? (
          <div className="mt-14 px-[4vw] md:mt-20">
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[var(--art-card)] p-5 transition-colors hover:border-[var(--art-accent)]/50 sm:p-6"
            >
              <span className="flex items-center gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--art-accent)] to-[var(--art-accent-2)] text-[#0b0d1a]">
                  <SocialGlyph icon="instagram" className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-base font-bold sm:text-lg">More on Instagram</span>
                  <span className="block text-sm text-white/60">New reels and photos land there first.</span>
                </span>
              </span>
              <ChevronRight className="h-6 w-6 shrink-0 text-white/60 transition-transform group-hover:translate-x-1 group-hover:text-white" />
            </a>
          </div>
        ) : null}
      </div>

      <AnimatePresence>
        {hover ? (
          <HoverPreview
            key={hover.item.id + hover.row.id}
            state={hover}
            catLabel={catLabel}
            onClose={closeHover}
            onPlay={() => play(hover.item, hover.row.ranked ? undefined : hover.row.items)}
            onInfo={() => open(hover.item)}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {details ? (
          <ArtDetails
            key="details"
            item={details}
            items={items}
            catLabel={catLabel}
            onClose={() => setDetails(null)}
            onOpen={setDetails}
            onPlay={(x) => {
              setDetails(null);
              play(x);
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>{theatre ? <Theatre items={theatre.list} start={theatre.start} onClose={() => setTheatre(null)} /> : null}</AnimatePresence>
    </>
  );
}
