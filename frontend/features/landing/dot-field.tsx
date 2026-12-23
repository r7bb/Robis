'use client';

import { useEffect, useRef, useState } from 'react';
import { ACTIVE_FOR_MS, frameDue } from '../../lib/frame-budget.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { DAY, horizonAt, lattice, NIGHT } from './dot-field-model.ts';
import { DOT_FRAGMENT, DOT_VERTEX } from './dot-field-shaders.ts';
import { useLandingMotion } from './landing-motion.ts';

/**
 * The opening's dot field: the page's dot grid, drawn live, with light
 * falling down it like water (`dot-field-shaders.ts`).
 *
 * It takes its colours from how far the opening has turned from night to
 * day: the stage's own `stage-dusk` animation, which the scroll drives, is
 * read each frame, so the dots change with the page and never after it.
 * Where that animation is not running (a phone, reduced motion, an older
 * browser) the field stays at night.
 *
 * Raw WebGL, one draw call of points. It draws only while on screen and the
 * tab is visible, at 30 frames a second at rest and 60 under a moving
 * pointer (`frame-budget.ts`), and once only under reduced motion. Paused
 * from the header (`landing-motion.ts`), the light stops falling and a frame
 * is drawn only when something changes it: the pointer, or the scroll
 * turning night to day. Once it
 * has drawn, it marks its host `data-field-live`, and the CSS dots there
 * step aside so there is only ever one grid.
 */

const MAX_DPR = 2;
/** Where the pointer is when there is none: far off the field. */
const NO_POINTER = -10_000;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  // The page is fine without the field, so this degrades rather than throws,
  // but a shader that will not build is a bug and should be said out loud.
  console.warn('[dot-field] shader did not compile:', gl.getShaderInfoLog(shader));
  return null;
}

function link(gl: WebGLRenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, DOT_VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, DOT_FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn('[dot-field] shaders did not link:', gl.getProgramInfoLog(program));
  return null;
}

/** How far the opening has turned to day, 0 to 1, from the stage's animation. */
function dayOf(stage: Element | null): number {
  const dusk = stage
    ?.getAnimations()
    .find((animation) => (animation as CSSAnimation).animationName === 'stage-dusk');
  return dusk?.effect?.getComputedTiming().progress ?? 0;
}

export function DotField({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // A lost WebGL context cannot be revived in place: a fresh canvas is
  // mounted (this is its key) and the effect builds everything again.
  const [generation, setGeneration] = useState(0);
  const reduced = useReducedMotion();
  // Read inside the frame loop, so pausing holds the flow where it is
  // rather than building the field again.
  const moving = useLandingMotion();
  const still = useRef(!moving);
  still.current = !moving;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `generation` is the canvas's key; a new value means a new canvas, and this effect must rebuild on it.
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.closest('section');
    const stage = canvas?.closest('[data-opening-stage]') ?? null;
    const gl = canvas?.getContext('webgl', { antialias: false, premultipliedAlpha: true });
    if (!canvas || !host || !gl) return;
    const program = link(gl);
    if (!program) return;
    // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook.
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const aDot = gl.getAttribLocation(program, 'aDot');
    gl.enableVertexAttribArray(aDot);
    gl.vertexAttribPointer(aDot, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const u = {
      size: at('uSize'),
      time: at('uTime'),
      dpr: at('uDpr'),
      flow: at('uFlow'),
      horizon: at('uHorizon'),
      pointer: at('uPointer'),
      inkNight: at('uInkNight'),
      inkDay: at('uInkDay'),
      crestNight: at('uCrestNight'),
      crestDay: at('uCrestDay'),
      rest: at('uRest'),
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const pointer = { x: NO_POINTER, y: NO_POINTER, tx: NO_POINTER, ty: NO_POINTER };
    let count = 0;
    let width = 1;
    let height = 1;
    let phase = 0;
    let last = performance.now();
    let frame = 0;
    let visible = true;
    let drawnAt = Number.NEGATIVE_INFINITY;
    let pointerAt = Number.NEGATIVE_INFINITY;
    let drawnDay = Number.NaN;

    function draw(now: number) {
      if (!gl || !canvas) return;
      const seconds = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!still.current) phase += seconds;
      // Eased towards the hand, so a stir follows it rather than jumping.
      pointer.x += (pointer.tx - pointer.x) * 0.12;
      pointer.y += (pointer.ty - pointer.y) * 0.12;
      drawnDay = dayOf(stage);
      const horizon = horizonAt(drawnDay);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.size, width, height);
      gl.uniform1f(u.time, phase);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform2f(u.flow, NIGHT.flow, DAY.flow);
      gl.uniform2f(u.horizon, horizon.low, horizon.high);
      gl.uniform2f(u.pointer, pointer.x, pointer.y);
      gl.uniform3fv(u.inkNight, NIGHT.ink);
      gl.uniform3fv(u.inkDay, DAY.ink);
      gl.uniform3fv(u.crestNight, NIGHT.crest);
      gl.uniform3fv(u.crestDay, DAY.crest);
      gl.uniform2f(u.rest, NIGHT.rest, DAY.rest);
      gl.drawArrays(gl.POINTS, 0, count);
      host?.setAttribute('data-field-live', '');
    }

    /** Paused, whether anything would look different from the last frame. */
    function changed(now: number) {
      return now - pointerAt < ACTIVE_FOR_MS || dayOf(stage) !== drawnDay;
    }

    function loop(now: number) {
      if (frameDue(now, drawnAt, pointerAt) && (!still.current || changed(now))) {
        drawnAt = now;
        draw(now);
      }
      frame = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    }

    function start() {
      if (reduced) {
        draw(performance.now());
        return;
      }
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(loop);
      }
    }

    const resize = new ResizeObserver(() => {
      width = Math.max(canvas.clientWidth, 1);
      height = Math.max(canvas.clientHeight, 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const points = lattice(width, height);
      count = points.length / 2;
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
      // A new size clears the canvas: the next frame draws even when paused.
      drawnDay = Number.NaN;
      start();
    });
    resize.observe(canvas);

    const seen = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) start();
    });
    seen.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden) start();
    };
    const onPointer = (event: PointerEvent) => {
      pointerAt = event.timeStamp;
      const box = canvas.getBoundingClientRect();
      pointer.tx = event.clientX - box.left;
      pointer.ty = event.clientY - box.top;
      if (pointer.x === NO_POINTER) {
        pointer.x = pointer.tx;
        pointer.y = pointer.ty;
      }
    };
    const onLeave = () => {
      pointer.tx = NO_POINTER;
      pointer.ty = NO_POINTER;
    };
    const onLost = (event: Event) => {
      // Without `preventDefault` the browser never offers the context back.
      event.preventDefault();
      cancelAnimationFrame(frame);
      frame = 0;
      host.removeAttribute('data-field-live');
    };
    const onRestored = () => setGeneration((value) => value + 1);

    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    document.addEventListener('visibilitychange', onVisibility);
    host.addEventListener('pointermove', onPointer);
    host.addEventListener('pointerleave', onLeave);

    return () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      host.removeEventListener('pointermove', onPointer);
      host.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      host.removeAttribute('data-field-live');
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [generation, reduced]);

  return (
    <canvas
      key={generation}
      ref={canvasRef}
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
