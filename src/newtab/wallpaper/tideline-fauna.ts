import { shoreAt } from "./tideline-scene";
import type { TidelineConditions } from "./tideline-scene";
interface Track {
  x: number;
  y: number;
  born: number;
  wash: number;
}
interface Crab {
  x: number;
  y: number;
  direction: number;
  speed: number;
  stride: number;
  fleeUntil: number;
  entry: number;
  lane: number;
  scale: number;
}
interface Bird {
  lag: number;
  height: number;
  scale: number;
  beat: number;
  phase: number;
}
interface Gull {
  start: number;
  active: boolean;
  level: number;
  direction: number;
  duration: number;
  birds: Bird[];
}
interface TidelinePointer {
  active: boolean;
  x: number;
  y: number;
}
function createTidelineFauna(pen: CanvasRenderingContext2D, pointer: TidelinePointer) {
  let tide = 1;
  let daylight = 0.7;
  const tracks: Track[] = [];
  const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
  const crabs: Crab[] = [];
  let crabWait = random(3, 12), gullWait = random(3, 12);
  let gullRate = 0, crabRate = 0.3;
  const gull: Gull = { start: 0, active: false, level: 0.35, direction: 1, duration: 16, birds: [] };
  function fly(t: number, w: number, h: number, k: number, dt: number): void {
    if (!gullRate)
      return;
    if (!gull.active)
      gullWait -= dt * gullRate;
    if (!gull.active && gullWait <= 0) {
      const count = 2 + Math.floor(Math.random() * 3);
      Object.assign(gull, { active: true, start: t, level: random(0.23, 0.43), direction: Math.random() < 0.5 ? -1 : 1, duration: random(15, 22) });
      gull.birds = Array.from({ length: count }, (_, i) => ({ lag: i * 0.068 + random(0, 0.026), height: random(-0.042, 0.04), scale: random(0.65, 1.35), beat: random(3.4, 5), phase: random(0, 6) }));
    }
    if (!gull.active)
      return;
    const progress = (t - gull.start) / gull.duration;
    if (progress > 1 + gull.birds[gull.birds.length - 1].lag) {
      gull.active = false;
      gullWait = random(22, 45);
      return;
    }
    for (const bird of gull.birds) {
      const f = progress - bird.lag;
      if (f < 0 || f > 1)
        continue;
      const x = (gull.direction > 0 ? f : 1 - f) * 1.1 - 0.05;
      const sweep = Math.sin(t * bird.beat + bird.phase) * Math.max(0, Math.sin(t * 0.85 + bird.phase));
      const lift = 2 + 3.8 * sweep;
      pen.save();
      pen.translate(x * w, (gull.level + bird.height - 0.018 * Math.sin(f * Math.PI) + 0.006 * Math.sin(f * 6 + bird.phase)) * h);
      pen.scale(k * gull.direction * bird.scale, k * bird.scale);
      pen.rotate(0.1 * Math.sin(f * 7 + bird.phase));
      pen.globalAlpha = 0.23 + 0.53 * daylight;
      pen.fillStyle = "#526270";
      pen.beginPath();
      pen.moveTo(-10, -lift);
      pen.quadraticCurveTo(-4, -lift - 2, 0, 0);
      pen.quadraticCurveTo(3, -lift - 2, 8, -lift * 0.68);
      pen.quadraticCurveTo(4, -lift + 0.7, 1, 1.4);
      pen.lineTo(-2, 1.3);
      pen.quadraticCurveTo(-6, -lift + 0.3, -10, -lift);
      pen.fill();
      pen.fillStyle = "#d4d8cc";
      pen.beginPath();
      pen.ellipse(0.9, 0.4, 2.6, 0.88, -0.08, 0, Math.PI * 2);
      pen.fill();
      pen.restore();
    }
  }
  function draw(t: number, dt: number): void {
    const { width: w, height: h } = pen.canvas;
    const k = Math.max(0.64, Math.min(1.35, w / 1050));
    pen.clearRect(0, 0, w, h);
    fly(t, w, h, k, dt);
    if (!crabs.length) {
      crabWait -= dt * crabRate;
      if (crabWait <= 0) {
        const count = 1 + Math.floor(Math.random() * 5);
        for (let i = 0; i < count; i++) {
          const direction = Math.random() < 0.5 ? -1 : 1, x = direction > 0 ? -0.025 : 1.025;
          crabs.push({ direction, x, y: Math.min(0.985, shoreAt(x, t, tide) + 0.018), speed: random(0.022, 0.037), stride: 0, fleeUntil: 0, entry: t + i * random(1.2, 2.8), lane: random(0.008, 0.023), scale: random(0.83, 1.12) });
        }
        crabWait = random(10, 24);
      }
    }
    for (let i = crabs.length - 1; i >= 0; i--) {
      const crab = crabs[i];
      if (t < crab.entry)
        continue;
      const radius = 70 * k;
      if (pointer.active && Math.hypot((crab.x - pointer.x) * w, (crab.y - pointer.y) * h) < radius) {
        if (Math.abs(crab.x - pointer.x) > 0.001)
          crab.direction = Math.sign(crab.x - pointer.x);
        crab.fleeUntil = t + 0.7;
      }
      const dx = dt * crab.direction * crab.speed * (t < crab.fleeUntil ? 2.6 : 0.66 + 0.34 * Math.sin(t * 1.6));
      crab.x += dx;
      const target = Math.min(0.987, shoreAt(crab.x, t, tide) + crab.lane + 0.004 * Math.sin(29 * crab.x));
      const dy = (target - crab.y) * (1 - Math.exp(-dt * 1.7));
      crab.y += dy;
      const before = crab.stride;
      crab.stride += Math.hypot(dx * w, dy * h) / (3.4 * k);
      if (Math.floor(crab.stride) > Math.floor(before) && crab.x >= 0 && crab.x <= 1) {
        for (const side of [-1, 1])
          tracks.push({ x: crab.x + side * 0.9 * k / w, y: crab.y + side * 2.9 * k / h, born: t, wash: 1 });
      }
      if (crab.x < -0.03 || crab.x > 1.03)
        crabs.splice(i, 1);
    }
    for (let i = tracks.length - 1; i >= 0; i--) {
      const mark = tracks[i], age = t - mark.born, water = shoreAt(mark.x, t, tide) - mark.y;
      if (water > 0)
        mark.wash *= Math.exp(-dt * 2.6);
      if (age >= 38 || mark.wash < 0.025) {
        tracks.splice(i, 1);
        continue;
      }
      pen.globalAlpha = 0.36 * mark.wash * (1 - age / 38) ** 1.45 * (water > 0 ? 0.18 : 1);
      pen.fillStyle = "#443e39";
      pen.beginPath();
      pen.ellipse(mark.x * w, mark.y * h, 1.15 * k, 0.65 * k, -0.45, 0, 2 * Math.PI);
      pen.fill();
    }
    pen.globalAlpha = 1;
    for (const crab of crabs)
      if (t >= crab.entry)
        drawCrab(crab, w, h, k * crab.scale);
  }
  function drawCrab(crab: Crab, w: number, h: number, k: number): void {
    pen.save();
    pen.translate(crab.x * w, crab.y * h);
    pen.scale(k, k);
    pen.rotate(-0.12);
    const blend = (a: number[], b: number[]) => "rgb(" + a.map((v, i) => Math.round(v + (b[i] - v) * daylight)).join(",") + ")";
    pen.fillStyle = "rgba(35,31,30,.23)";
    pen.beginPath();
    pen.ellipse(0.6, 1.5, 7, 2.8, 0, 0, 2 * Math.PI);
    pen.fill();
    pen.lineWidth = 0.95;
    pen.lineCap = "round";
    pen.strokeStyle = blend([49, 49, 53], [108, 82, 66]);
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 3; leg++) {
        const step = Math.sin(crab.stride * Math.PI + leg * 2.3 + side) * 0.85;
        const y = -1 + leg * 1.32;
        pen.beginPath();
        pen.moveTo(side * 3, y);
        pen.lineTo(side * (6 + leg * 0.32), y - 1 + step);
        pen.lineTo(side * (7.6 + leg * 0.3) + step, y + 1.2);
        pen.stroke();
      }
      pen.beginPath();
      pen.moveTo(side * 3.5, -1);
      pen.lineTo(side * 5.4, -3.4);
      pen.lineTo(side * 4.8, -4.7);
      pen.stroke();
    }
    const shell = pen.createLinearGradient(0, -3.4, 0, 2.6);
    shell.addColorStop(0, blend([89, 87, 80], [240, 179, 113]));
    shell.addColorStop(0.48, blend([67, 64, 61], [204, 126, 78]));
    shell.addColorStop(1, blend([43, 45, 48], [141, 86, 59]));
    pen.fillStyle = shell;
    pen.beginPath();
    pen.moveTo(-5, -1);
    pen.bezierCurveTo(-5, -4, 4, -4, 5, -1);
    pen.quadraticCurveTo(4, 3, 0, 3);
    pen.quadraticCurveTo(-4, 3, -5, -1);
    pen.fill();
    pen.restore();
  }
  function setConditions(conditions: TidelineConditions): void {
    ({ tide, daylight, crabRate, gullRate } = conditions);
    if (!gullRate && gull.active) {
      gull.active = false;
      gullWait = random(3, 12);
    }
  }
  return { draw, setConditions };
}
export { createTidelineFauna };
export type { TidelinePointer };
