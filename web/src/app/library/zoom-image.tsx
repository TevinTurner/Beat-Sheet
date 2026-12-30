"use client";

/* eslint-disable @next/next/no-img-element -- a signed, short-lived link: next/image can't fetch or cache it */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import s from "./library.module.css";

const MAX = 8;
const STEP = 1.5;
type View = { scale: number; x: number; y: number };
const FIT: View = { scale: 1, x: 0, y: 0 };

/**
 * A still that zooms. Scroll or pinch on a trackpad, pinch on a phone, the + and − buttons, or
 * double-click to zoom toward a spot; drag to move around while zoomed in. Fit shows the whole
 * picture; 100% shows it pixel for pixel. Keys: + and − zoom, 0 fits.
 */
export function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const area = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<View>(FIT);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; view: View; mid: { x: number; y: number } } | null>(null);
  // How much to zoom for 100% (one picture pixel per screen pixel), worked out when it loads.
  const [actual, setActual] = useState<number | null>(null);
  const measure = useCallback(() => {
    const el = img.current;
    if (el?.naturalWidth && el.offsetWidth) setActual(el.naturalWidth / el.offsetWidth);
  }, []);

  /** Keeps the picture covering the area: no panning past its edges. */
  const clamp = useCallback((v: View): View => {
    const el = img.current;
    const box = area.current;
    if (!el || !box) return v;
    const scale = Math.min(MAX, Math.max(1, v.scale));
    const room = (size: number, space: number) => Math.max(0, (size * scale - space) / 2);
    const rx = room(el.offsetWidth, box.clientWidth);
    const ry = room(el.offsetHeight, box.clientHeight);
    return { scale, x: Math.min(rx, Math.max(-rx, v.x)), y: Math.min(ry, Math.max(-ry, v.y)) };
  }, []);

  /** Zooms to `scale`, keeping the point under (px, py) (relative to the area's centre) still. */
  const zoomAt = useCallback(
    (from: View, scale: number, px = 0, py = 0): View => {
      const next = Math.min(MAX, Math.max(1, scale));
      const k = next / from.scale;
      return clamp({ scale: next, x: px - (px - from.x) * k, y: py - (py - from.y) * k });
    },
    [clamp],
  );

  const centreOf = (clientX: number, clientY: number) => {
    const r = area.current!.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  };

  // The wheel needs a non-passive listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = centreOf(e.clientX, e.clientY);
      // Trackpad pinches arrive as wheel events with ctrlKey and small deltas.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      setView((v) => zoomAt(v, v.scale * factor, p.x, p.y));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      if (e.key === "+" || e.key === "=") setView((v) => zoomAt(v, v.scale * STEP));
      if (e.key === "-" || e.key === "_") setView((v) => zoomAt(v, v.scale / STEP));
      if (e.key === "0") setView(FIT);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomAt]);

  // Re-fit if the window changes size, so the picture never ends up off to one side.
  useEffect(() => {
    const onResize = () => {
      measure();
      setView((v) => clamp(v));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clamp, measure]);

  function down(e: ReactPointerEvent) {
    area.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        view,
        mid: centreOf((a.x + b.x) / 2, (a.y + b.y) / 2),
      };
    }
  }

  function move(e: ReactPointerEvent) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const g = gesture.current;
      const mid = centreOf((a.x + b.x) / 2, (a.y + b.y) / 2);
      const zoomed = zoomAt(g.view, (g.view.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist, g.mid.x, g.mid.y);
      setView(clamp({ ...zoomed, x: zoomed.x + mid.x - g.mid.x, y: zoomed.y + mid.y - g.mid.y }));
    } else if (pointers.current.size === 1) {
      setView((v) => (v.scale > 1 ? clamp({ ...v, x: v.x + e.clientX - last.x, y: v.y + e.clientY - last.y }) : v));
    }
  }

  function up(e: ReactPointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
  }

  const percent = actual ? Math.round((view.scale / actual) * 100) : null;

  return (
    <div className={s.zoom}>
      <div
        ref={area}
        className={`${s.zoomArea} ${view.scale > 1 ? s.zoomed : ""}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          const p = centreOf(e.clientX, e.clientY);
          setView((v) => (v.scale > 1 ? FIT : zoomAt(v, 2.5, p.x, p.y)));
        }}
      >
        <img
          ref={img}
          className={s.viewerImage}
          src={src}
          alt={alt}
          draggable={false}
          onLoad={measure}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
      </div>
      <div className={s.zoomBar} role="group" aria-label="Zoom">
        <button
          onClick={() => setView((v) => zoomAt(v, v.scale / STEP))}
          disabled={view.scale <= 1}
          aria-label="Zoom out"
        >
          −
        </button>
        <span className={s.zoomLevel} aria-live="polite">
          {percent ? `${percent}%` : `${view.scale.toFixed(1)}×`}
        </span>
        <button
          onClick={() => setView((v) => zoomAt(v, v.scale * STEP))}
          disabled={view.scale >= MAX}
          aria-label="Zoom in"
        >
          +
        </button>
        <button onClick={() => setView(FIT)} aria-pressed={view.scale === 1}>
          Fit
        </button>
        {actual && actual > 1 && actual <= MAX && (
          <button onClick={() => setView((v) => zoomAt(v, actual))} aria-pressed={Math.abs(view.scale - actual) < 0.01}>
            100%
          </button>
        )}
      </div>
    </div>
  );
}
