import { useEffect, useRef, useState } from "react";
import { Icon } from "../components";
import { saveFile } from "../lib/image";
import { AREA, DELAYS, FRAMES, HEIGHT, HOLDS, WIDTH, drawFrame, exportGif, type CtaImages } from "../workshop-cta/engine";
import bottomUrl from "../workshop-cta/base_bottom.webp";
import topUrl from "../workshop-cta/base_top.webp";

const FILE_NAME = "Kanz workshop CTA.gif";
/** StreamYard takes GIF overlays under 3 MB and under 108 frames. */
const MAX_BYTES = 3 * 1024 * 1024;
/** The preview shortens each 5-minute hold and pauses briefly before looping. */
const SHOW_MS = DELAYS.map((cs, i) => (HOLDS.includes(i) ? 3000 : i === FRAMES - 1 ? 900 : cs * 10));
/** Close-up: the box in the top-right corner. */
const ZOOM = { x: 1120, y: 0, w: 800, h: 380 };

type View = "full" | "zoom";
type Status = { text: string; tone?: "ok" | "error" };

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/** A stand-in for the live video behind the overlay. */
function drawBackdrop(context: CanvasRenderingContext2D) {
  const sky = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  sky.addColorStop(0, "#3b4452");
  sky.addColorStop(1, "#1b2028");
  context.fillStyle = sky;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = context.createRadialGradient(700, 560, 40, 700, 560, 620);
  glow.addColorStop(0, "rgba(210,190,170,.35)");
  glow.addColorStop(1, "rgba(210,190,170,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, WIDTH, HEIGHT);
}

function megabytes(bytes: number): string {
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

export function WorkshopCtaPage() {
  const [view, setView] = useState<View>("full");
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [images, setImages] = useState<CtaImages | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scrubber = useRef<HTMLInputElement>(null);
  const frame = useRef(playing ? 0 : HOLDS[0]);
  const live = useRef({ view, playing, images });
  live.current = { view, playing, images };

  useEffect(() => {
    let stale = false;
    Promise.all([loadImage(topUrl), loadImage(bottomUrl)])
      .then(([top, bottom]) => {
        if (!stale) setImages({ top, bottom });
      })
      .catch(() => {
        if (!stale) setStatus({ text: "The overlay's frames didn't load. Reload the page.", tone: "error" });
      });
    return () => {
      stale = true;
    };
  }, []);

  // Draw loop: advances while playing, redraws on every change either way.
  useEffect(() => {
    const work = document.createElement("canvas");
    work.width = AREA.w;
    work.height = AREA.h;
    const workContext = work.getContext("2d", { willReadFrequently: true })!;
    let raf = 0;
    let nextAt = 0;
    let drawn = "";

    function paint() {
      const { view, images } = live.current;
      const target = canvas.current;
      if (!images || !target) return;
      const context = target.getContext("2d")!;
      drawFrame(workContext, frame.current, images);
      const box = view === "zoom" ? ZOOM : { x: 0, y: 0, w: WIDTH, h: HEIGHT };
      context.save();
      context.translate(-box.x, -box.y);
      drawBackdrop(context);
      context.drawImage(work, AREA.x, AREA.y);
      context.restore();
      if (scrubber.current) scrubber.current.value = String(frame.current);
    }

    function tick(now: number) {
      raf = requestAnimationFrame(tick);
      const { view, playing, images } = live.current;
      const key = `${view}|${!!images}|${frame.current}`;
      if (playing && now >= nextAt) {
        frame.current = (frame.current + 1) % FRAMES;
        // Keep to the frame times, but don't race to catch up after a pause.
        nextAt = Math.max(nextAt, now - 20) + SHOW_MS[frame.current];
        paint();
      } else if (key !== drawn) {
        paint();
      }
      drawn = key;
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  function scrub(value: number) {
    setPlaying(false);
    live.current = { ...live.current, playing: false };
    frame.current = value;
  }

  async function download() {
    if (!images) return;
    setBusy(true);
    setProgress(0);
    setStatus(null);
    try {
      const blob = await exportGif(images, setProgress);
      const url = URL.createObjectURL(blob);
      saveFile(url, FILE_NAME);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus(
        blob.size < MAX_BYTES
          ? { text: `Downloaded ${FILE_NAME} (${megabytes(blob.size)}). Ready for StreamYard.`, tone: "ok" }
          : { text: `The GIF is ${megabytes(blob.size)}, over StreamYard's 3 MB limit.`, tone: "error" },
      );
    } catch {
      setStatus({ text: "The GIF couldn't be made. Reload the page and try again.", tone: "error" });
    }
    setBusy(false);
  }

  const box = view === "zoom" ? ZOOM : { w: WIDTH, h: HEIGHT };

  return (
    <div className="page">
      <h1 className="page-title">Workshop CTA</h1>
      <p className="page-sub">
        The overlay for the workshop live stream: 5 minutes inviting people to watch on Circle, then 5 minutes about Kanz. Download the
        GIF and add it to StreamYard.
      </p>

      <div className="section">
        <section className="panel ad-stage" aria-label="Preview and download">
          <div className="ad-toolbar">
            <div className="segmented" role="group" aria-label="Preview">
              {(
                [
                  ["full", "Full frame"],
                  ["zoom", "Close-up"],
                ] as const
              ).map(([value, label]) => (
                <button key={value} type="button" className="segmented-option" aria-pressed={view === value} onClick={() => setView(value)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="ad-view">
            {!images && <span className="skeleton ad-canvas cta-canvas" style={{ aspectRatio: `${box.w} / ${box.h}` }} />}
            <canvas
              ref={canvas}
              className="ad-canvas cta-canvas"
              width={box.w}
              height={box.h}
              hidden={!images}
              role="img"
              aria-label="Preview of the overlay over a stand-in video"
            />
          </div>

          <div className="ad-transport">
            <button type="button" className="icon-button is-solid" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>
              <Icon name={playing ? "pause" : "play_arrow"} />
            </button>
            <input
              ref={scrubber}
              type="range"
              className="range ad-scrubber"
              aria-label="Frame in the animation"
              min={0}
              max={FRAMES - 1}
              step={1}
              defaultValue={frame.current}
              onChange={(e) => scrub(+e.target.value)}
            />
            <span className="ad-clock">Each 5 min scene shown as 3 s</span>
          </div>

          <div className="ad-download">
            <div className="ad-download-info">
              <span className="ad-download-title">Download</span>
              <span className="ad-download-meta mono">GIF · 2 × 5 min loop · {WIDTH} × {HEIGHT}</span>
            </div>
            <div className="ad-download-actions">
              <button type="button" className="pill pill-primary" disabled={busy || !images} onClick={download}>
                <Icon name="gif_box" />
                {busy ? `Making… ${Math.round(progress * 100)}%` : "GIF"}
              </button>
            </div>
          </div>
          {busy && (
            <div className="ad-progress" role="progressbar" aria-label="Making the GIF" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <i style={{ width: `${progress * 100}%` }} />
            </div>
          )}
          <p className={`ad-status${status?.tone ? ` is-${status.tone}` : ""}`} role="status" hidden={!status}>
            {status && <Icon name={status.tone === "error" ? "error" : "check_circle"} />}
            {status?.text}
          </p>
        </section>
      </div>
    </div>
  );
}
