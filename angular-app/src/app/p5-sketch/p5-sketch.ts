import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { flowFieldSketch } from './sketch';

@Component({
  selector: 'app-p5-sketch',
  standalone: true,
  templateUrl: './p5-sketch.html',
  styleUrl: './p5-sketch.css',
})
export class P5Sketch implements AfterViewInit, OnDestroy {
  @ViewChild('host', { static: true }) hostRef!: ElementRef<HTMLDivElement>;

  private readonly platformId = inject(PLATFORM_ID);
  private instance: unknown;

  private readonly mountMs = signal<number | null>(null);
  private readonly sketchInitMs = signal<number | null>(null);

  readonly mountLabel = computed(() =>
    this.mountMs() === null ? '…' : `${this.mountMs()!.toFixed(1)} ms`,
  );
  readonly sketchInitLabel = computed(() =>
    this.sketchInitMs() === null
      ? '…'
      : `${this.sketchInitMs()!.toFixed(1)} ms`,
  );

  async ngAfterViewInit() {
    if (!isPlatformBrowser(this.platformId)) return;

    const mountMs = performance.now();
    const { default: P5 } = await import('p5');
    const initStart = performance.now();

    this.instance = new P5((p: any) => {
      flowFieldSketch(p);
      const userSetup = p.setup;
      p.setup = () => {
        userSetup();
        this.mountMs.set(mountMs);
        this.sketchInitMs.set(performance.now() - initStart);
      };
    }, this.hostRef.nativeElement);
  }

  ngOnDestroy() {
    (this.instance as { remove?: () => void } | undefined)?.remove?.();
  }
}
