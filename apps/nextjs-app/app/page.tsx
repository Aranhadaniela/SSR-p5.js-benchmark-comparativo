import { Suspense } from "react";
import P5CanvasGridLoader from "./components/P5CanvasGridLoader";

// Força SSR por requisição (equivalente ao servidor Express/Nitro
// usado pelas apps Angular e Vue), em vez da otimização estática do Next.
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="page">
      <h1>SSR + p5.js Benchmark — React (Next.js)</h1>
      <p className="subtitle">
        Grade de canvases p5.js (círculo animado, 200×200px) — quantidade
        controlada por <code>?canvasCount=N</code>.
      </p>
      <Suspense fallback={null}>
        <P5CanvasGridLoader />
      </Suspense>
    </main>
  );
}
