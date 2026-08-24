"use client";

import dynamic from "next/dynamic";

// Carregamento dinâmico sem SSR: evita hydration mismatch, já que p5.js
// depende de window/document e só pode existir no cliente.
const P5CanvasGrid = dynamic(() => import("./P5CanvasGrid"), { ssr: false });

export default function P5CanvasGridLoader() {
  return <P5CanvasGrid />;
}
