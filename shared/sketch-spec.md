# Sketch compartilhado (flow field determinístico)

Mesmo sketch p5.js (modo instância) usado nas três apps, para garantir que a
comparação de impacto do SSR seja justa (mesma carga de trabalho gráfica).

```js
export function flowFieldSketch(p) {
  const COLS = 100;
  const ROWS = 75;
  const SCALE = 8;
  const PARTICLE_COUNT = 800;
  let field = new Array(COLS * ROWS).fill(0);
  let particles = [];

  p.setup = () => {
    p.createCanvas(COLS * SCALE, ROWS * SCALE);
    p.background(10, 12, 16);
    p.noiseSeed(42);
    p.randomSeed(42);
    particles = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: p.random(p.width),
      y: p.random(p.height),
    }));
  };

  p.draw = () => {
    p.background(10, 12, 16, 10);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const angle =
          p.noise(x * 0.1, y * 0.1, p.frameCount * 0.003) * p.TWO_PI * 2;
        field[x + y * COLS] = angle;
      }
    }
    p.stroke(0, 200, 255, 60);
    p.strokeWeight(1.2);
    for (const particle of particles) {
      const col = p.constrain(Math.floor(particle.x / SCALE), 0, COLS - 1);
      const row = p.constrain(Math.floor(particle.y / SCALE), 0, ROWS - 1);
      const angle = field[col + row * COLS];
      const px = particle.x;
      const py = particle.y;
      particle.x += Math.cos(angle) * 1.5;
      particle.y += Math.sin(angle) * 1.5;
      p.line(px, py, particle.x, particle.y);
      if (
        particle.x < 0 ||
        particle.x > p.width ||
        particle.y < 0 ||
        particle.y > p.height
      ) {
        particle.x = p.random(p.width);
        particle.y = p.random(p.height);
      }
    }
  };
}
```

Canvas resultante: 800x600, campo de vetores baseado em ruído Perlin com seed
fixa (42), 800 partículas — carga gráfica idêntica nas 3 apps.

## Página de teste (idêntica nas 3 apps)

- Título: "SSR + p5.js Benchmark — <Framework>"
- Um contêiner `#sketch-host` onde o canvas é montado **apenas no cliente**
  (p5.js precisa de `window`/`document`, então cada framework usa sua
  estratégia de client-only: dynamic import `ssr:false` no Next, `<ClientOnly>`
  no Nuxt, `afterNextRender`/`isPlatformBrowser` no Angular).
- Painel de métricas abaixo do canvas mostrando:
  - `renderMode`: "SSR" (obtido checando se o HTML inicial já veio do
    servidor, via `document.readyState` no primeiro paint / flag embutida no
    HTML gerado pelo servidor)
  - `hydrationMs`: tempo entre `performance.timeOrigin` e o efeito de
    montagem do componente (client mount)
  - `sketchInitMs`: tempo entre o mount do componente e o `setup()` do p5
    disparar (marcado com `performance.mark`/`performance.measure`)
- Mesmo CSS básico (fundo escuro, canvas centralizado, painel de métricas em
  monoespaçado) para comparação visual consistente.
