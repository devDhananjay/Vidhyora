import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

const colors = ["#f8d990", "#fff5d8", "#e8af91"];
const modalBursts = [
  { x: 17, y: 43, radius: 29, delay: 0 },
  { x: 83, y: 29, radius: 29, delay: 560 },
  { x: 89, y: 74, radius: 18, delay: 1280 },
  { x: 13, y: 29, radius: 24, delay: 2280 },
  { x: 79, y: 38, radius: 25, delay: 3400 },
];
const homeBursts = [
  { x: 9, y: 56, radius: 20, delay: 220 },
  { x: 91, y: 29, radius: 26, delay: 1050 },
  { x: 6, y: 29, radius: 17, delay: 2350 },
  { x: 92, y: 56, radius: 20, delay: 3500 },
];

export function ChristmasFireworks({ homepage = false }: { homepage?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 overflow-hidden",
        homepage ? "z-[15] h-[clamp(4.25rem,13vw,8rem)] motion-reduce:hidden" : "h-36",
      )}
      data-christmas-fireworks={homepage ? "homepage" : "modal"}
    >
      {(homepage ? homeBursts : modalBursts).map(({ x, y, radius, delay }, burst) => (
        <div key={delay} className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
          {Array.from({ length: 12 }, (_, ray) => (
            <span
              key={ray}
              className={cn(
                "vy-xmas-firework-spark absolute left-0 top-0 h-2 w-px rounded-full",
                burst > 2 && "motion-reduce:hidden",
              )}
              style={{
                "--ray": `${ray * 30 + burst * 12}deg`,
                "--reach": `${radius + (ray % 3) * 5}px`,
                "--delay": `${delay}ms`,
                backgroundColor: colors[ray % colors.length],
              } as CSSProperties}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
