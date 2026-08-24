// Sketch generativo compartilhado entre as 3 apps (React, Vue, Angular).
// Flow field com ruido Perlin e seed fixa, para carga grafica identica.
export function flowFieldSketch(p: any) {
  const COLS = 100;
  const ROWS = 75;
  const SCALE = 8;
  const PARTICLE_COUNT = 800;
  const field = new Array(COLS * ROWS).fill(0);
  let particles: { x: number; y: number }[] = [];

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
