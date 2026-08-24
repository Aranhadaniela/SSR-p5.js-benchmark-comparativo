import { Component } from '@angular/core';
import { P5CanvasGrid } from './p5-canvas-grid/p5-canvas-grid';

@Component({
  imports: [P5CanvasGrid],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {}
