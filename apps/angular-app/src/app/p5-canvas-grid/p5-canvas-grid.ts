import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  signal,
  viewChildren,
} from '@angular/core';
import { movingCircleSketch } from './sketch';

const DEFAULT_COUNT = 1;
const MAX_COUNT = 50;

function parseCanvasCount(): number {
  if (typeof window === 'undefined') return DEFAULT_COUNT;
  const raw = new URLSearchParams(window.location.search).get('canvasCount');
  const n = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_COUNT;
  return Math.min(n, MAX_COUNT);
}

@Component({
  selector: 'app-p5-canvas-grid',
  standalone: true,
  templateUrl: './p5-canvas-grid.html',
  styleUrl: './p5-canvas-grid.css',
})
export class P5CanvasGrid implements OnDestroy {
  private readonly hostEls = viewChildren<ElementRef<HTMLDivElement>>('host');

  readonly canvasCount = parseCanvasCount();
  readonly canvasIndexes = Array.from(
    { length: this.canvasCount },
    (_, i) => i,
  );
  readonly readyCount = signal(0);

  private instances: { remove?: () => void }[] = [];

  constructor() {
    // afterNextRender só executa no navegador (no-op durante SSR), então
    // p5.js nunca é tocado no servidor.
    afterNextRender({
      write: () => this.mountSketches(),
    });
  }

  private async mountSketches() {
    const { default: P5 } = await import('p5');
    const count = this.canvasCount;
    let ready = 0;

    for (const hostRef of this.hostEls()) {
      const instance = new P5((p: any) => {
        movingCircleSketch(p);
        const userSetup = p.setup;
        p.setup = () => {
          userSetup();
          ready += 1;
          this.readyCount.set(ready);
          if (ready === count) {
            (window as { __p5BenchReady?: boolean }).__p5BenchReady = true;
          }
        };
      }, hostRef.nativeElement);
      this.instances.push(instance);
    }
  }

  ngOnDestroy() {
    this.instances.forEach((instance) => instance.remove?.());
    // ngOnDestroy roda também no servidor, ao destruir a instância
    // renderizada por requisição (SSR) — window não existe lá.
    if (typeof window !== 'undefined') {
      delete (window as { __p5BenchReady?: boolean }).__p5BenchReady;
    }
  }
}
