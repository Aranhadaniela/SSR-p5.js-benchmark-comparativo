import P5Sketch from "./P5Sketch";

// Força SSR por requisição (equivalente ao servidor Express/Nitro
// usado pelas apps Angular e Vue), em vez da otimização estática do Next.
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="page">
      <h1>SSR + p5.js Benchmark — React (Next.js)</h1>
      <p className="subtitle">
        Flow field generativo (800 partículas, ruído Perlin, seed fixa)
        montado no cliente após a hidratação da página renderizada no
        servidor.
      </p>
      <P5Sketch />
    </main>
  );
}
