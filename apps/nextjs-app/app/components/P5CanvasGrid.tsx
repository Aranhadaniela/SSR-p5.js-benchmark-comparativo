"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { movingCircleSketch } from "./sketch";

const DEFAULT_COUNT = 1;
const MAX_COUNT = 50;

function parseCanvasCount(raw: string | null): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_COUNT;
  return Math.min(n, MAX_COUNT);
}

export default function P5CanvasGrid() {
  const searchParams = useSearchParams();
  const canvasCount = parseCanvasCount(searchParams.get("canvasCount"));
  const hostsRef = useRef<(HTMLDivElement | null)[]>([]);
  const [readyCount, setReadyCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const instances: { remove?: () => void }[] = [];
    let ready = 0;

    import("p5").then(({ default: P5 }) => {
      if (cancelled) return;
      hostsRef.current.slice(0, canvasCount).forEach((host) => {
        if (!host) return;
        const instance = new P5((p: any) => {
          movingCircleSketch(p);
          const userSetup = p.setup;
          p.setup = () => {
            userSetup();
            ready += 1;
            setReadyCount(ready);
            if (ready === canvasCount) {
              (window as any).__p5BenchReady = true;
            }
          };
        }, host);
        instances.push(instance);
      });
    });

    return () => {
      cancelled = true;
      instances.forEach((instance) => instance.remove?.());
      delete (window as any).__p5BenchReady;
    };
  }, [canvasCount]);

  return (
    <>
      <div className="canvas-grid">
        {Array.from({ length: canvasCount }).map((_, i) => (
          <div
            key={i}
            className="p5-host"
            ref={(el) => {
              hostsRef.current[i] = el;
            }}
          />
        ))}
      </div>
      <p className="ready-indicator">
        {readyCount}/{canvasCount} canvases prontos
      </p>
    </>
  );
}
