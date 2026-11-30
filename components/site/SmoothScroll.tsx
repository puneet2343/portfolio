"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

declare global {
  interface Window {
    __lenis?: Lenis;
  }
}

/** Scroll to an element id (or the top), smoothly through Lenis when it's running. */
export function scrollToId(id: string, offset = -84) {
  if (id === "top") {
    if (window.__lenis) window.__lenis.scrollTo(0);
    else window.scrollTo({ top: 0, behavior: "smooth" });
    return true;
  }
  const el = document.getElementById(id);
  if (!el) return false;
  if (window.__lenis) window.__lenis.scrollTo(el, { offset });
  else el.scrollIntoView({ behavior: "smooth", block: "start" });
  return true;
}

const HEADER = 72;
const glideEase = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * Butter auto-scroll on top of Lenis:
 * - From the opening screen, a small scroll down glides all the way to the first section,
 *   and a small scroll up near the top glides back to the very top (phones too).
 * - On laptops and desktops, stopping close to the start of a section settles neatly onto it.
 * Only reacts to the visitor's own wheel, touch or keys; nav clicks and pop-ups are left alone.
 */
function sectionGlide(lenis: Lenis) {
  let lastInput = 0;
  let lastClick = 0;
  let touching = false;
  let movedInTouch = false;
  let gliding = false;
  let dir = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const isArt = () => !!document.querySelector("#browse");
  // Where each section "starts" on screen.
  const targets = () => {
    const art = isArt();
    const top = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
    const all = [...document.querySelectorAll<HTMLElement>("main section")].filter((s) => !s.parentElement?.closest("main section"));
    if (!all.length) return { first: 0, rest: [] as number[] };
    if (art) {
      const firstRow = all.find((s) => s.id.startsWith("row-"));
      const browse = document.getElementById("browse");
      return { first: firstRow ? top(firstRow) - HEADER : top(all[0]) + all[0].offsetHeight, rest: browse ? [top(browse) - HEADER + 8] : [] };
    }
    const secs = all.filter((s) => s.id && s.id !== "hero");
    return { first: secs[0] ? top(secs[0]) : all[0].offsetHeight, rest: secs.map(top) };
  };

  const glide = (to: number) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    to = Math.max(0, Math.min(Math.round(to), max));
    if (Math.abs(to - window.scrollY) < 4) return;
    gliding = true;
    const done = () => {
      gliding = false;
    };
    lenis.scrollTo(to, { duration: 1.15, easing: glideEase, onComplete: done });
    setTimeout(done, 1500);
  };

  const settle = () => {
    if (gliding || touching || lenis.isStopped) return;
    const now = performance.now();
    if (now - lastInput > 4000 || lastClick > lastInput) return;
    if (document.querySelector("[role='dialog'][aria-modal='true']")) return;
    const y = window.scrollY;
    const vh = window.innerHeight;
    const { first, rest } = targets();

    // Opening screen: any small move decides the direction.
    if (y > 2 && y < first - 2) {
      if (dir > 0) return glide(first);
      if (dir < 0) return glide(0);
    }
    // Section starts, laptops and desktops only.
    if (window.innerWidth < 768) return;
    let best: number | undefined;
    for (const t of rest) {
      const d = t - y;
      if (Math.abs(d) > vh * 0.2) continue;
      // Only settle forward in the direction they were already going (or to a very close start).
      if (Math.abs(d) > 24 && Math.sign(d) !== dir) continue;
      if (best === undefined || Math.abs(d) < Math.abs(best - y)) best = t;
    }
    if (best !== undefined) glide(best);
  };

  const onScroll = () => {
    if (lenis.direction) dir = lenis.direction;
    if (touching) movedInTouch = true;
    if (gliding) return;
    clearTimeout(timer);
    // Opening screen: start gliding right away. Elsewhere: once the scroll has nearly come to rest.
    const y = window.scrollY;
    const nearRest = Math.abs(lenis.targetScroll - lenis.animatedScroll) < 3;
    if (!touching && (nearRest || (y > 2 && y < targets().first - 2))) settle();
    else timer = setTimeout(settle, 140);
  };
  const markInput = () => {
    lastInput = performance.now();
  };
  const onKey = (e: KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"].includes(e.key)) markInput();
  };
  const onClick = () => {
    lastClick = performance.now();
  };
  const onTouchStart = () => {
    touching = true;
    movedInTouch = false;
    markInput();
  };
  const onTouchEnd = () => {
    touching = false;
    // Sideways swipes (rows, carousels) never trigger a glide.
    if (!movedInTouch) return;
    markInput();
    clearTimeout(timer);
    timer = setTimeout(settle, 220);
  };

  const offScroll = lenis.on("scroll", onScroll);
  window.addEventListener("wheel", markInput, { passive: true });
  window.addEventListener("keydown", onKey);
  window.addEventListener("click", onClick, true);
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: true });
  return () => {
    clearTimeout(timer);
    offScroll();
    window.removeEventListener("wheel", markInput);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchend", onTouchEnd);
  };
}

/**
 * Lenis smooth scroll with the original site's feel, driven by the GSAP ticker so
 * ScrollTrigger pins stay in sync. Stays on with reduced motion, just snappier.
 */
export default function SmoothScroll() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    // Lenis stays on even with "reduce motion" (Windows with animations off reports that), the owner wants it.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const lenis = new Lenis({
      lerp: reduce ? 0.07 : 0.06,
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      wheelMultiplier: 0.9,
      // Phones keep their own native momentum scrolling: it is the smoothest there is on touch.
      syncTouch: false,
      infinite: false,
      autoRaf: false,
      anchors: { offset: -84 },
    });
    window.__lenis = lenis;

    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const stopGlide = sectionGlide(lenis);

    // Arriving with a #hash (e.g. from /films to /#contact): settle there after layout.
    const hash = decodeURIComponent(window.location.hash.slice(1));
    let t: ReturnType<typeof setTimeout> | undefined;
    if (hash) t = setTimeout(() => scrollToId(hash), 350);

    return () => {
      if (t) clearTimeout(t);
      stopGlide();
      gsap.ticker.remove(tick);
      lenis.destroy();
      delete window.__lenis;
    };
  }, []);

  return null;
}
