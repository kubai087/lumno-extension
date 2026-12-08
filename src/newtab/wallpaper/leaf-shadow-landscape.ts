import { landscape, paletteAt, svgLandscapeUrl } from './dynamic-landscapes';
import type { Palette } from './dynamic-landscapes';
import type { DynamicWallpaperFrame } from './dynamic-wallpapers';

const TREE_PALETTES: readonly Palette[] = [
  [0, ['#282a35', '#373945', '#14182a', '#6b5d5c']],
  [385, ['#6f666a', '#b59c89', '#484151', '#e2aa88']],
  [731, ['#a7a392', '#e5d9b7', '#475149', '#fff1c7']],
  [1058, ['#a78978', '#d5ab86', '#654e58', '#f4c092']],
  [1172, ['#514859', '#866d6e', '#322b3e', '#cf8b6c']]
];

type Point = readonly [x: number, y: number];
type Branch = readonly [Point, Point, Point, Point];

function pointAt(branch: Branch, t: number): Point {
  const s = 1 - t;
  const weights = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [
    branch.reduce((sum, point, index) => sum + point[0] * weights[index], 0),
    branch.reduce((sum, point, index) => sum + point[1] * weights[index], 0)
  ];
}

function coordinates([x, y]: Point): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

function branchPath([origin, handleA, handleB, end]: Branch): string {
  return `M${coordinates(origin)}C${[handleA, handleB, end].map(coordinates).join(' ')}`;
}

function along([x, y]: Point, angle: number, distance: number): Point {
  return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
}

function leafPath(node: Point, angle: number, length: number): string {
  const base = along(node, angle, length * .24);
  const mid = along(base, angle, length * .47);
  const tip = along(base, angle - .15, length);
  const rimA = coordinates(along(mid, angle - Math.PI / 2, length * .34));
  const rimB = coordinates(along(mid, angle + Math.PI / 2, length * .23));
  return `M${coordinates(base)}Q${rimA} ${coordinates(tip)}Q${rimB} ${coordinates(base)}Z`;
}

const MAIN_BRANCH: Branch = [[1660, 751], [1339, 563], [902, 235], [412, 189]];
const SECOND_BRANCH: Branch = [pointAt(MAIN_BRANCH, .29), [1191, 404], [1187, 296], [1033, 136]];
const BRANCHES: ReadonlyArray<readonly [branch: Branch, thickness: number]> = [
  [MAIN_BRANCH, 14],
  [SECOND_BRANCH, 8.5],
  [[pointAt(MAIN_BRANCH, .45), [1023, 410], [893, 467], [708, 428]], 6.1],
  [[pointAt(MAIN_BRANCH, .63), [853, 307], [789, 194], [689, 114]], 5.5],
  [[pointAt(MAIN_BRANCH, .75), [713, 246], [621, 309], [508, 296]], 4.5],
  [[pointAt(SECOND_BRANCH, .34), [1324, 378], [1417, 333], [1513, 199]], 6.3],
  [[pointAt(SECOND_BRANCH, .68), [1162, 211], [1093, 94], [1138, 31]], 4.9],
  [[pointAt(MAIN_BRANCH, .17), [1432, 558], [1490, 500], [1608, 459]], 7.1]
];

function createCanopy(): string {
  const stems: string[] = [];
  const leaves: string[] = [];
  const boughs = BRANCHES.map(([branch, thickness], branchIndex) => {
    for (let twigIndex = 0; twigIndex < 6; twigIndex += 1) {
      const t = .32 + twigIndex * .12;
      const node = pointAt(branch, t);
      const ahead = pointAt(branch, t + .025);
      const tangent = Math.atan2(ahead[1] - node[1], ahead[0] - node[0]);
      const side = (twigIndex + branchIndex) % 2 ? 1 : -1;
      const length = 35 + (twigIndex * 31 + branchIndex * 13) % 89;
      const angle = tangent + side * (.48 + (twigIndex % 4) * .16);
      const twig: Branch = [node, along(node, angle - side * .2, length * .35),
        along(node, angle + side * .08, length * .73), along(node, angle + side * .32, length)];
      stems.push(branchPath(twig));
      for (let leafIndex = 0; leafIndex < 4; leafIndex += 1) {
        const origin = pointAt(twig, .45 + leafIndex * .18);
        const leafSide = (leafIndex + twigIndex) % 2 ? -1 : 1;
        const leafAngle = angle + leafSide * (.36 + (leafIndex % 3) * .32);
        const leafLength = 15 + (branchIndex * 11 + twigIndex * 19 + leafIndex * 7) % 30;
        stems.push(`M${coordinates(origin)}L${coordinates(along(origin, leafAngle, leafLength * .29))}`);
        leaves.push(leafPath(origin, leafAngle, leafLength));
      }
    }
    return `<path d="${branchPath(branch)}" fill="none" stroke-width="${thickness}"/>`;
  });
  return `${boughs.join('')}<path d="${stems.join('')}" stroke-width="2.2" fill="none"/><path d="${leaves.join('')}" stroke="none"/>`;
}

const CANOPY = createCanopy();

function shadowArtwork(color: string): string {
  return `<defs><filter id="penumbra" x="-.05" y="-.12" width="1.1" height="1.24"><feGaussianBlur stdDeviation="2.15"/></filter></defs>
    <g fill="${color}" stroke="${color}" stroke-linecap="round" opacity=".55" filter="url(#penumbra)">${CANOPY}</g>`;
}

const SHADOW_MASK = `url("${svgLandscapeUrl(1600, 900, shadowArtwork('white'))}")`;

function createTreeLandscape(minute: number, width: number, height: number): DynamicWallpaperFrame {
  const [wall, sunlit, shadow, glow] = paletteAt(minute, TREE_PALETTES);
  const wallArtwork = `
    <defs>
      <linearGradient id="wall" x2=".9" y2="1"><stop stop-color="${wall}"/><stop offset=".56" stop-color="${sunlit}"/><stop offset="1" stop-color="${wall}"/></linearGradient>
      <radialGradient id="light" cx=".34" cy=".34" r=".72"><stop stop-color="${glow}" stop-opacity=".51"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
      <pattern id="plaster" width="62" height="55" patternUnits="userSpaceOnUse">
        <path d="M5 7h2m11 14h4m11-6h3m10 32h4m-16-9h1m-23 11h3" stroke="${shadow}" stroke-opacity=".18" stroke-linecap="round"/>
      </pattern>
    </defs>
    <path fill="url(#wall)" d="M0 0H1600V900H0Z"/>
    <path fill="url(#light)" d="M0 0H1600V900H0Z"/>
    <path fill="url(#plaster)" d="M0 0H1600V900H0Z"/>`;
  return {
    ...landscape(width, height, wall, sunlit, wallArtwork + shadowArtwork(shadow)),
    motion: {
      kind: 'tree',
      color: shadow,
      mask: SHADOW_MASK,
      background: landscape(width, height, wall, sunlit, wallArtwork).background
    }
  };
}

export { createTreeLandscape };
