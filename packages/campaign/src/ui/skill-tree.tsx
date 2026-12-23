import type { Point } from '@livebench/catalog';
import { IconButton, useObservable } from '@livebench/ui';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { skillById, skills } from '../content/index.ts';
import { skillState } from '../model/progress.ts';
import { useCampaign } from './context.ts';
import { Arrival } from './map/arrival.ts';
import { type Camera, closeUp, limited, overview, type View, zoomedAt } from './map/camera.ts';
import { CENTRE, pictureSize } from './map/layout.ts';
import { groundKey, type MapScene, paintGround, paintLife } from './map/paint.ts';

/** Width of the data sheet with its margin, as in campaign.css. */
const SHEET = 372;
/** Pixels per grid unit of the layer with the buttons, before it is zoomed. */
const UNIT = 32;
const DRAG_THRESHOLD = 4;

/**
 * The skills as real parts on a bench, wired up from the battery in the middle. They are painted on
 * canvases. Each skill also has a transparent button above it, for the pointer, the keyboard and
 * screen readers.
 */
export function SkillTree() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const chosen = useObservable(campaign.selected);
  const selected = chosen ?? campaign.next().id;
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const frame = useRef<HTMLDivElement>(null);
  const groundCanvas = useRef<HTMLCanvasElement>(null);
  const lifeCanvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ width: 1, height: 1, inset: SHEET });
  const camera = useRef<Camera>({ ...CENTRE, scale: UNIT });
  const target = useRef<Camera | null>(null);
  /** Where a zoom is heading, and the pixel that stays in place meanwhile. */
  const zooming = useRef<{ scale: number; around: Point } | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const arrival = useRef<{ show: Arrival; since: number } | null>(null);
  const latest = useRef({ progress, selected, hovered, focused });
  latest.current = { progress, selected, hovered, focused };

  const place = useCallback((next: Camera) => {
    camera.current = limited(next, view.current);
    const { x, y, scale } = camera.current;
    const { width, height, inset } = view.current;
    if (!layer.current) return;
    const left = (width - inset) / 2 - x * scale;
    const top = height / 2 - y * scale;
    layer.current.style.transform = `translate(${left}px, ${top}px) scale(${scale / UNIT})`;
  }, []);

  /** Glides there. */
  const go = useCallback((next: Camera) => {
    zooming.current = null;
    target.current = limited(next, view.current);
  }, []);

  /** Glides closer or further away. Turning the wheel on before it has arrived adds to it. */
  const zoom = useCallback((factor: number, around?: Point) => {
    const { width, height, inset } = view.current;
    const from = zooming.current?.scale ?? target.current?.scale ?? camera.current.scale;
    target.current = null;
    zooming.current = {
      scale: limited({ ...camera.current, scale: from * factor }, view.current).scale,
      around: around ?? { x: (width - inset) / 2, y: height / 2 },
    };
  }, []);

  useLayoutEffect(() => {
    const element = frame.current;
    const surfaces = [groundCanvas.current, lifeCanvas.current];
    if (!element) return;
    let placed = false;
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width === 0 || height === 0) return;
      view.current = { width, height, inset: width > 2 * SHEET ? SHEET : 0 };
      for (const surface of surfaces) {
        if (!surface) continue;
        surface.width = Math.round(width * devicePixelRatio);
        surface.height = Math.round(height * devicePixelRatio);
      }
      if (placed) return place(camera.current);
      placed = true;
      const news = campaign.takeNews();
      if (news) {
        const show = new Arrival(news.skill, news.opened, campaign.progress.get());
        arrival.current = { show, since: performance.now() };
      }
      const start = news?.skill ?? skillById.get(latest.current.selected);
      // Between the centre and the skill, so that both the way and the goal are in sight.
      const at = start ? { x: start.at.x / 2, y: start.at.y / 2 } : CENTRE;
      place(closeUp(at, view.current));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [campaign, place]);

  useEffect(() => {
    const ground = groundCanvas.current?.getContext('2d');
    const life = lifeCanvas.current?.getContext('2d');
    if (!ground || !life) return;
    let painted: unknown[] = [];
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const font = getComputedStyle(document.body).fontFamily;
    let request = 0;
    let before = performance.now();
    const draw = (now: number) => {
      request = requestAnimationFrame(draw);
      const goal = target.current;
      if (goal) {
        const { current } = camera;
        const share = calm.matches ? 1 : 1 - Math.exp((before - now) / 90);
        const step = (from: number, to: number) => from + (to - from) * share;
        const near =
          Math.hypot(goal.x - current.x, goal.y - current.y) * goal.scale < 0.5 &&
          Math.abs(goal.scale - current.scale) < 0.05;
        place(
          near
            ? goal
            : {
                x: step(current.x, goal.x),
                y: step(current.y, goal.y),
                scale: step(current.scale, goal.scale),
              },
        );
        if (near) target.current = null;
      }
      const zoomTo = zooming.current;
      if (zoomTo) {
        const share = calm.matches ? 1 : 1 - Math.exp((before - now) / 70);
        const left = zoomTo.scale / camera.current.scale;
        const isNear = Math.abs(Math.log(left)) < 0.002;
        place(zoomedAt(camera.current, view.current, zoomTo.around, isNear ? left : left ** share));
        if (isNear) zooming.current = null;
      }
      before = now;

      const news = arrival.current;
      const since = news ? (now - news.since) / 1000 - 0.35 : 0;
      if (news && (since > news.show.duration || calm.matches)) arrival.current = null;
      const show = arrival.current?.show;
      const current = latest.current;
      const scene: MapScene = {
        ...current,
        font,
        time: calm.matches ? 0 : now / 1000,
        stateOf: (skill) =>
          show ? show.stateOf(skill, current.progress, since) : skillState(skill, current.progress),
        landing: (skill) => show?.landing(skill, since) ?? 1,
        light: show?.light(since) ?? new Map(),
      };
      const seen = [camera.current, view.current, groundKey(scene)];
      if (seen.some((value, i) => value !== painted[i])) {
        painted = seen;
        paintGround(ground, view.current, camera.current, devicePixelRatio, scene);
      }
      paintLife(life, view.current, camera.current, devicePixelRatio, scene);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [place]);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    // React listens passively, which cannot keep the window from scrolling.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      const pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const { deltaX, deltaY, deltaMode, ctrlKey } = event;
      // As on the bench: two fingers move the map, and pinching, which arrives with Ctrl, zooms.
      const isTouchpad = deltaMode === 0 && (deltaX !== 0 || Math.abs(deltaY) < 40);
      if (isTouchpad && !ctrlKey) {
        target.current = null;
        zooming.current = null;
        const { x, y, scale } = camera.current;
        place({ x: x + deltaX / scale, y: y + deltaY / scale, scale });
        return;
      }
      zoom(Math.exp(-pixels(event) * (isTouchpad ? 0.012 : 0.0013)), pointer);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [place, zoom]);

  /** Moves the map only if a place is hidden or close to the edge. */
  const reveal = ({ x, y }: Point) => {
    const { width, height, inset } = view.current;
    const { scale } = camera.current;
    const reachX = Math.max(0, (width - inset) / 2 / scale - 3);
    const reachY = Math.max(0, height / 2 / scale - 3);
    const away = (value: number, from: number, reach: number) =>
      from + Math.sign(value - from) * Math.max(0, Math.abs(value - from) - reach);
    go({
      ...camera.current,
      x: away(x, camera.current.x, reachX),
      y: away(y, camera.current.y, reachY),
    });
  };

  return (
    <div
      className="map"
      ref={frame}
      onPointerDown={(event) => {
        if (event.button > 1 || (event.target as Element).closest('.map-tools')) return;
        drag.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        // Only now, because capturing would keep a plain click from reaching its button.
        if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, moved: true };
        target.current = null;
        zooming.current = null;
        const { x, y, scale } = camera.current;
        place({ x: x - dx / scale, y: y - dy / scale, scale });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      // Focusing a button outside the view scrolls the frame. The map moves instead.
      onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
    >
      <canvas ref={groundCanvas} />
      <canvas ref={lifeCanvas} />
      <div className="map-places" ref={layer}>
        {skills.map((skill) => {
          const size = pictureSize(skill);
          const width = 2 * size.x + 0.4;
          const height = 2 * size.y + 1.1;
          return (
            <button
              key={skill.id}
              type="button"
              aria-pressed={skill.id === selected}
              aria-label={`${skill.title}, ${skillState(skill, progress)}`}
              style={{
                left: (skill.at.x - width / 2) * UNIT,
                top: (skill.at.y - size.y) * UNIT,
                width: width * UNIT,
                height: height * UNIT,
              }}
              onPointerEnter={() => setHovered(skill.id)}
              onPointerLeave={() => setHovered(null)}
              onFocus={(event) => {
                if (!event.currentTarget.matches(':focus-visible')) return;
                setFocused(skill.id);
                reveal(skill.at);
              }}
              onBlur={() => setFocused(null)}
              onClick={() => {
                campaign.selected.set(skill.id);
                reveal(skill.at);
              }}
              onDoubleClick={() => campaign.open(skill)}
            />
          );
        })}
      </div>
      <div className="map-tools">
        <IconButton title="Zoom out" side="top" onClick={() => zoom(1 / 1.3)}>
          <Minus />
        </IconButton>
        <IconButton title="Zoom in" side="top" onClick={() => zoom(1.3)}>
          <Plus />
        </IconButton>
        <IconButton
          title="Show the whole map"
          side="top"
          onClick={() => go(overview(view.current))}
        >
          <Maximize />
        </IconButton>
      </div>
    </div>
  );
}

/** Wheels report lines on some systems and pixels on others. */
const pixels = ({ deltaY, deltaMode }: WheelEvent): number =>
  deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * 32 : deltaY;
