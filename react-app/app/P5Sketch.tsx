"use client";

import { useEffect, useRef, useState } from "react";
import { flowFieldSketch } from "./sketch";

type Metrics = {
  mountMs: number;
  sketchInitMs: number;
};

export default function P5Sketch() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  useEffect(() => {
    const mountMs = performance.now();
    let cancelled = false;
    let instance: any;

    import("p5").then(({ default: P5 }) => {
      if (cancelled || !hostRef.current) return;
      const initStart = performance.now();

      instance = new P5((p: any) => {
        flowFieldSketch(p);
        const userSetup = p.setup;
        p.setup = () => {
          userSetup();
          setMetrics({
            mountMs,
            sketchInitMs: performance.now() - initStart,
          });
        };
      }, hostRef.current);
    });

    return () => {
      cancelled = true;
      instance?.remove();
    };
  }, []);

  return (
    <>
      <div id="sketch-host" ref={hostRef} />
      <div className="metrics">
        <div className="metric">
          <label>Framework</label>
          <span>React (Next.js App Router)</span>
        </div>
        <div className="metric">
          <label>HTML inicial</label>
          <span>Server-rendered (SSR)</span>
        </div>
        <div className="metric">
          <label>Mount no cliente</label>
          <span>{metrics ? `${metrics.mountMs.toFixed(1)} ms` : "…"}</span>
        </div>
        <div className="metric">
          <label>Init do sketch p5.js</label>
          <span>
            {metrics ? `${metrics.sketchInitMs.toFixed(1)} ms` : "…"}
          </span>
        </div>
      </div>
    </>
  );
}
