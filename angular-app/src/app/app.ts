import { Component } from '@angular/core';
import { P5Sketch } from './p5-sketch/p5-sketch';

@Component({
  imports: [P5Sketch],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {}
