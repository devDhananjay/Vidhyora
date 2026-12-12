"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isChristmasSeason } from "@/lib/season/festive";
import { cn } from "@/lib/utils";

type Flake = {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  opacity: number;
  sway: number;
  swaySpeed: number;
  rot: number;
  rotSpeed: number;
};

/** Vidyora palette — maroon, gold, rose, cream */
const BAUBLES: { color: string; gloss: string; left: string; delay: string; size: string }[] = [
  { color: "#8b2e2e", gloss: "#f6ebe8", left: "3%", delay: "0s", size: "2.1rem" },
  { color: "#c5a46e", gloss: "#fff4d6", left: "13%", delay: "0.35s", size: "1.7rem" },
  { color: "#3b0f14", gloss: "#e8c4c4", left: "23%", delay: "0.7s", size: "1.95rem" },
  { color: "#a34444", gloss: "#f6ebe8", left: "34%", delay: "0.15s", size: "1.65rem" },
  { color: "#d4af37", gloss: "#fff8e1", left: "45%", delay: "0.9s", size: "2rem" },
  { color: "#8b2e2e", gloss: "#f6ebe8", left: "56%", delay: "0.45s", size: "1.75rem" },
  { color: "#c5a46e", gloss: "#fff4d6", left: "67%", delay: "1.1s", size: "2.15rem" },
  { color: "#702222", gloss: "#ead9c4", left: "78%", delay: "0.25s", size: "1.7rem" },
  { color: "#b8956a", gloss: "#faf6f0", left: "90%", delay: "0.6s", size: "1.9rem" },
];

const LIGHT_COLORS = ["#c5a46e", "#8b2e2e", "#d4af37", "#a34444", "#ead9c4", "#f6ebe8"];

/** Even spacing along the continuous scalloped cord (viewBox 0–1200). */
const LIGHT_XS = [40, 115, 190, 265, 340, 415, 490, 565, 640, 715, 790, 865, 940, 1015, 1090, 1165];

/** Cord y at x — matches the SVG scallop: period 150, peak +22 at mid-scallop. */
function cordYAt(x: number) {
  const period = 150;
  const local = ((x % period) + period) % period;
  // Quadratic scallop from y=10 down to y=32 and back (same as path control depth)
  const t = local / period;
  return 10 + 22 * 4 * t * (1 - t);
}

function onMqChange(mq: MediaQueryList, handler: () => void) {
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }
  mq.addListener(handler);
  return () => mq.removeListener(handler);
}

function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  opacity: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = `rgba(255,248,240,${opacity})`;
  ctx.fillStyle = `rgba(255,250,245,${Math.min(1, opacity + 0.12)})`;
  ctx.lineWidth = Math.max(0.75, r * 0.13);
  ctx.lineCap = "round";
  for (let a = 0; a < 6; a++) {
    ctx.save();
    ctx.rotate((a * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.3, -r * 0.76);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.3, -r * 0.76);
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.12);
  ctx.lineTo(r * 0.12, 0);
  ctx.lineTo(0, r * 0.12);
  ctx.lineTo(-r * 0.12, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Storefront-wide Christmas jhalar + snow — Vidyora maroon/gold theme.
 * Jhalar hangs from the sticky header bottom so it stays visible (not under z-50 chrome).
 */
export function ChristmasSiteDecor() {
  const pathname = usePathname();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [show, setShow] = React.useState(false);
  const [animate, setAnimate] = React.useState(false);
  const [isDesktop, setIsDesktop] = React.useState(true);
  const [jhalarTop, setJhalarTop] = React.useState<number | null>(null);
  const showHomeExtras = pathname === "/";

  React.useEffect(() => {
    if (!isChristmasSeason()) return;
    setShow(true);
    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const deskMq = window.matchMedia("(min-width: 768px)");
    const sync = () => {
      setAnimate(!reduceMq.matches);
      setIsDesktop(deskMq.matches);
    };
    sync();
    const offR = onMqChange(reduceMq, sync);
    const offD = onMqChange(deskMq, sync);
    return () => {
      offR();
      offD();
    };
  }, []);

  React.useEffect(() => {
    if (!show) return;

    let raf = 0;
    const measure = () => {
      const header = document.querySelector<HTMLElement>("[data-storefront-header]");
      if (!header) return;
      // Hang from the sticky header's bottom edge in the viewport.
      setJhalarTop(Math.round(header.getBoundingClientRect().bottom - 2));
    };

    const onScrollOrResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    const header = document.querySelector("[data-storefront-header]");
    const ro = header ? new ResizeObserver(onScrollOrResize) : null;
    if (header && ro) ro.observe(header);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      ro?.disconnect();
    };
  }, [show]);

  React.useEffect(() => {
    if (!show || !animate) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let raf = 0;
    let flakes: Flake[] = [];
    let w = 0;
    let h = 0;
    let alive = true;

    const countFor = () => (window.innerWidth < 768 ? 16 : window.innerWidth < 1024 ? 28 : 42);

    const spawn = (partial = false): Flake => {
      const r = 2.4 + Math.random() * 4.8;
      return {
        x: Math.random() * Math.max(w, 1),
        y: partial ? Math.random() * Math.max(h, 1) : -12 - Math.random() * 40,
        r,
        speed: 0.25 + Math.random() * 0.65 + r * 0.02,
        drift: (Math.random() - 0.5) * 0.3,
        opacity: 0.35 + Math.random() * 0.45,
        sway: Math.random() * Math.PI * 2,
        swaySpeed: 0.008 + Math.random() * 0.014,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.03,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: countFor() }, () => spawn(true));
    };

    const draw = () => {
      if (!alive) return;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.sway += f.swaySpeed;
        f.rot += f.rotSpeed;
        f.y += f.speed;
        f.x += f.drift + Math.sin(f.sway) * (0.3 + f.r * 0.05);
        if (f.y > h + 12) Object.assign(f, spawn(false));
        if (f.x < -12) f.x = w + 6;
        if (f.x > w + 12) f.x = -6;
        drawSnowflake(ctx, f.x, f.y, f.r, f.rot, f.opacity);
      }
      raf = window.requestAnimationFrame(draw);
    };

    resize();
    draw();
    window.addEventListener("resize", resize, { passive: true });
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [show, animate]);

  if (!show) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[45] overflow-hidden print:hidden [-webkit-transform:translate3d(0,0,0)] [transform:translate3d(0,0,0)]"
      aria-hidden
      data-vy-festive="christmas-site"
    >
      {animate ? (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      ) : null}

      {/* Cord + baubles hang just under sticky header (measured), not buried under z-50 chrome */}
      <div
        className={cn(
          "absolute left-0 right-0 transition-[opacity] duration-300",
          jhalarTop == null && "opacity-0",
        )}
        style={{ top: jhalarTop ?? 0 }}
        data-vy-festive="christmas-jhalar"
      >
        <svg
          className="h-[4.5rem] w-full drop-shadow-sm md:h-20"
          viewBox="0 0 1200 100"
          preserveAspectRatio="none"
        >
          {/* Continuous downward scallops only — T-curves were flipping upward and clipping */}
          <path
            d="M0 10 Q75 32 150 10 Q225 32 300 10 Q375 32 450 10 Q525 32 600 10 Q675 32 750 10 Q825 32 900 10 Q975 32 1050 10 Q1125 32 1200 10"
            fill="none"
            stroke="rgba(139,46,46,0.7)"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M0 10 Q75 32 150 10 Q225 32 300 10 Q375 32 450 10 Q525 32 600 10 Q675 32 750 10 Q825 32 900 10 Q975 32 1050 10 Q1125 32 1200 10"
            fill="none"
            stroke="rgba(197,164,110,0.55)"
            strokeWidth="1.15"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {LIGHT_XS.map((x, i) => {
            const yWave = cordYAt(x);
            const hang = i % 2 === 0 ? 20 : 28;
            return (
              <g key={x}>
                <line
                  x1={x}
                  y1={yWave}
                  x2={x}
                  y2={yWave + hang}
                  stroke="rgba(139,46,46,0.65)"
                  strokeWidth="1.6"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  className={animate ? "vy-xmas-glow" : undefined}
                  style={{ animationDelay: `${(i % 6) * 0.28}s` }}
                  cx={x}
                  cy={yWave + hang + 7}
                  r="6.5"
                  fill={LIGHT_COLORS[i % LIGHT_COLORS.length]}
                />
                <circle
                  cx={x - 2}
                  cy={yWave + hang + 4.5}
                  r="2"
                  fill="white"
                  opacity="0.45"
                />
              </g>
            );
          })}
        </svg>

        {BAUBLES.map((b, i) => (
          <div
            key={i}
            className={cn(
              "absolute top-7 md:top-8",
              animate && "vy-xmas-swing",
              !isDesktop && i > 4 && "hidden",
            )}
            style={{
              left: b.left,
              animationDelay: b.delay,
              width: b.size,
              height: `calc(${b.size} + 1.1rem)`,
            }}
          >
            <span className="mx-auto block h-3 w-px bg-[#8b2e2e]/55" />
            <SiteBauble color={b.color} gloss={b.gloss} />
          </div>
        ))}
      </div>

      {showHomeExtras ? (
        <>
          <div
            className={cn(
              "absolute bottom-[12%] right-[2%] sm:bottom-[14%] sm:right-[3%] md:right-[4%]",
              animate && "vy-xmas-santa-bob",
            )}
          >
            <div
              className={cn(
                "rounded-full bg-[#8b2e2e]/10 p-1 ring-2 ring-[#c5a46e]/50",
                animate && "vy-xmas-santa-turn",
              )}
            >
              <PremiumSanta className="h-28 w-28 drop-shadow-[0_8px_20px_rgba(59,15,20,0.35)] sm:h-36 sm:w-36 md:h-44 md:w-44" />
            </div>
          </div>
          <div
            className={cn(
              "absolute bottom-[18%] left-[2%] hidden md:block",
              animate && "vy-xmas-float-slow",
            )}
          >
            <GiftOrnament className="h-14 w-14 drop-shadow-lg lg:h-16 lg:w-16" />
          </div>
        </>
      ) : null}
    </div>
  );
}

function SiteBauble({ color, gloss }: { color: string; gloss: string }) {
  const uid = React.useId().replace(/:/g, "");
  const gradId = `vy-bauble-${uid}`;
  return (
    <svg viewBox="0 0 64 72" className="mx-auto block drop-shadow-md">
      <rect x="26" y="2" width="12" height="10" rx="2" fill="#c5a46e" />
      <path d="M20 12h24v6H20z" fill="#a88b52" />
      <defs>
        <radialGradient id={gradId} cx="35%" cy="30%" r="65%">
          <stop offset="0%" stopColor={gloss} />
          <stop offset="45%" stopColor={color} />
          <stop offset="100%" stopColor="#1a0a0a" stopOpacity="0.55" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="42" r="22" fill={`url(#${gradId})`} />
      <ellipse cx="24" cy="32" rx="7" ry="10" fill="white" opacity="0.35" />
    </svg>
  );
}

function PremiumSanta({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 180" className={className} xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="80" cy="168" rx="40" ry="8" fill="rgba(59,15,20,0.2)" />
      <path d="M42 96c0-28 16-46 38-46s38 18 38 46v36H42V96Z" fill="#8b2e2e" />
      <path d="M42 128h76v22c0 10-10 16-18 16H60c-8 0-18-6-18-16v-22Z" fill="#702222" />
      <path d="M42 96h76v10H42z" fill="#FAFAFA" />
      <path d="M42 128h76v8H42z" fill="#FAFAFA" />
      <rect x="42" y="118" width="76" height="12" fill="#2b1a16" />
      <rect x="72" y="115" width="16" height="18" rx="2" fill="#c5a46e" />
      <rect x="76" y="119" width="8" height="10" rx="1" fill="#d4af37" />
      <path d="M42 100c-14 8-18 22-14 34l14-6V100Z" fill="#8b2e2e" />
      <path d="M118 100c14 8 18 22 14 34l-14-6V100Z" fill="#8b2e2e" />
      <circle cx="30" cy="132" r="10" fill="#FAFAFA" />
      <circle cx="130" cy="132" r="10" fill="#FAFAFA" />
      <circle cx="80" cy="70" r="28" fill="#FFE0B2" />
      <path
        d="M54 74c4 28 16 40 26 40s22-12 26-40c-6 10-14 15-26 15s-20-5-26-15Z"
        fill="#FFFFFF"
      />
      <path
        d="M62 86c6 8 12 10 18 10s12-2 18-10c-8 2-14 3-18 3s-10-1-18-3Z"
        fill="#FAFAFA"
      />
      <path d="M52 58c4-28 22-40 44-30 10 4 16 14 18 24H52Z" fill="#8b2e2e" />
      <path d="M50 56h64c0 6-6 10-12 10H62c-6 0-12-4-12-10Z" fill="#FAFAFA" />
      <circle cx="114" cy="36" r="11" fill="#FAFAFA" />
      <circle cx="71" cy="72" r="3.2" fill="#212121" />
      <circle cx="89" cy="72" r="3.2" fill="#212121" />
      <ellipse cx="80" cy="80" rx="5" ry="3.5" fill="#E57373" />
      <circle cx="62" cy="80" r="5" fill="#FFAB91" opacity="0.55" />
      <circle cx="98" cy="80" r="5" fill="#FFAB91" opacity="0.55" />
    </svg>
  );
}

function GiftOrnament({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="26" width="44" height="30" rx="4" fill="#8b2e2e" />
      <rect x="8" y="18" width="48" height="12" rx="3" fill="#a34444" />
      <rect x="28" y="18" width="8" height="38" fill="#c5a46e" />
      <rect x="8" y="28" width="48" height="6" fill="#c5a46e" />
      <path
        d="M24 18c-4-8 4-12 8-6 4-6 12-2 8 6"
        fill="none"
        stroke="#d4af37"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
