// Sketch generativo compartilhado entre as 3 apps (Next.js, Nuxt, Angular).
// Círculo animado em espaço 200x200px, movimento imperativo idêntico em
// todas as instâncias, para gerar carga de CPU equivalente por canvas.
export function movingCircleSketch(p: any) {
  let x = 100;
  let y = 100;
  let vx = 1.3;
  let vy = 1.7;

  p.setup = () => {
    p.createCanvas(200, 200);
    p.noStroke();
  };

  p.draw = () => {
    p.background(10, 12, 16);
    x += vx;
    y += vy;
    if (x < 10 || x > 190) vx *= -1;
    if (y < 10 || y > 190) vy *= -1;
    p.fill(0, 200, 255);
    p.circle(x, y, 20);
  };
}
