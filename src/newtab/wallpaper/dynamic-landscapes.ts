import { getSamplerSize } from '../../domain/wallpaper-sampler-size';
import { MOUNTAIN_STARS } from './dynamic-wallpaper-motion';
import type { DynamicWallpaperFrame } from './dynamic-wallpapers';
import { MINUTES_PER_DAY } from './solar-gradients';

const WIDTH = 1600;
const HEIGHT = 900;
const TAU = Math.PI * 2;

interface Landscape {
  background: string;
  sampleUrl: string;
  waitForDecode: true;
}

type Palette = readonly [minute: number, colors: readonly string[]];

function mixColor(start: string, end: string, fraction: number): string {
  const from = Number.parseInt(start.slice(1), 16);
  const to = Number.parseInt(end.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const low = (from >> shift) & 255;
    const high = (to >> shift) & 255;
    return Math.round(low + (high - low) * fraction);
  });
  return `rgb(${channels.join(',')})`;
}

function paletteAt(minute: number, palettes: readonly Palette[]): string[] {
  const index = palettes.findIndex(([at]) => at > minute);
  const [start, from] = index < 0 ? palettes[palettes.length - 1] : palettes[index - 1];
  const [end, to] = index < 0 ? [MINUTES_PER_DAY, palettes[0][1]] : palettes[index];
  const progress = (minute - start) / (end - start);
  const fraction = progress * progress * (3 - 2 * progress);
  return from.map((color, channel) => mixColor(color, to[channel], fraction));
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function number(value: number): string {
  return value.toFixed(2);
}

function sunHeight(minute: number): number {
  return Math.sin((minute - 360) / MINUTES_PER_DAY * TAU);
}

function svgLandscapeUrl(width: number, height: number, artwork: string): string {
  // The same vector feeds both the background and the filter sampler. Its crop covers the screen
  // from the center so that changing the window does not stretch the mountain, wave, or window.
  const size = getSamplerSize(width, height);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice" color-interpolation="sRGB">${artwork}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function landscape(
  width: number, height: number, fallbackTop: string, fallbackBottom: string, artwork: string
): Landscape {
  const sampleUrl = svgLandscapeUrl(width, height, artwork);
  return {
    background: `url("${sampleUrl}"), linear-gradient(178deg, ${fallbackTop}, ${fallbackBottom})`,
    sampleUrl,
    waitForDecode: true
  };
}

// Sky, horizon haze, four successively nearer ridges, and the mist catching the light.
const MOUNTAIN_PALETTES: readonly Palette[] = [
  [0, ['#151937', '#404877', '#454e76', '#343d67', '#263156', '#17243f', '#97a3d3']],
  [308, ['#34365e', '#c19aaa', '#8e829e', '#706b89', '#515777', '#364460', '#edb8b7']],
  [395, ['#7284a9', '#f1c4a7', '#b39a9e', '#8b8796', '#627589', '#435d73', '#f9d8b9']],
  [730, ['#719fae', '#d0ddd0', '#94afab', '#70928f', '#577976', '#3d605d', '#f0edd5']],
  [1070, ['#697293', '#f4b68e', '#bf969c', '#97808d', '#6b667f', '#4c4e69', '#ffc797']],
  [1150, ['#383f6b', '#b57185', '#9b758f', '#745e80', '#514967', '#313451', '#eca28b']],
  [1250, ['#22274b', '#62587c', '#695e7b', '#514665', '#383852', '#243048', '#bb95b6']]
];

const RIDGES = [
  'M0 616L73 590L176 574L276 529L331 544L407 507L476 515L555 463L603 473L689 422L722 437L762 409L837 459L889 471L941 518L1035 520L1124 556L1212 542L1271 497L1327 505L1414 457L1492 504L1600 541V900H0Z',
  'M0 600L112 576L218 528L282 543L338 509L383 538L431 553L486 595L597 632L678 619L737 591L798 631L853 650L943 647L1051 622L1130 626L1229 572L1296 584L1397 533L1447 542L1541 516L1600 532V900H0Z',
  'M0 686L108 630L167 640L241 608L314 656L378 677L480 735L564 742L619 729L700 751L773 729L856 732L954 690L1011 673L1086 628L1158 641L1225 594L1286 611L1341 574L1392 601L1441 601L1521 641L1600 623V900H0Z',
  'M0 708L92 697L166 704L235 738L317 760L398 807L488 818L595 841L716 824L796 842L881 797L956 798L1062 738L1119 752L1192 716L1236 730L1318 691L1381 702L1474 657L1544 683L1600 670V900H0Z'
];

const SKY_MASK_ARTWORK = `
  <defs><mask id="skyline" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}">
    <rect width="${WIDTH}" height="${HEIGHT}" fill="white"/>
    ${RIDGES.map((ridge) => `<path d="${ridge}" fill="black"/>`).join('')}
  </mask></defs><rect width="${WIDTH}" height="${HEIGHT}" fill="white" mask="url(#skyline)"/>`;
const MOUNTAIN_SKY_MASK = `url("${svgLandscapeUrl(WIDTH, HEIGHT, SKY_MASK_ARTWORK)}")`;

function mountainStars(includeTwinkles: boolean): string {
  return MOUNTAIN_STARS.filter(({ twinkles }) => includeTwinkles || !twinkles).map(({ x, y, radius, twinkles }) =>
    `<circle cx="${x}" cy="${y}" r="${radius}" opacity="${twinkles ? .66 : 1}"/>`
  ).join('');
}

const ALL_STARS = mountainStars(true);
const STATIC_STARS = mountainStars(false);

function createMountainLandscape(minute: number, width: number, height: number): DynamicWallpaperFrame {
  const [sky, horizon, far, middle, near, foreground, mist] = paletteAt(minute, MOUNTAIN_PALETTES);
  const altitude = sunHeight(minute);
  const sunX = 252 + (minute - 360) / 720 * 1096;
  const sunY = 542 - Math.max(altitude, 0) * 358;
  const daylight = clampUnit((altitude + .08) * 7);
  const starlight = clampUnit(-altitude) * .55;
  const haze = .26 + (1 - Math.abs(altitude)) * .3;
  const artwork = (stars: string) => `
    <defs>
      <linearGradient id="sky" x2=".04" y2="1"><stop stop-color="${sky}"/><stop offset=".73" stop-color="${horizon}"/><stop offset="1" stop-color="${mist}"/></linearGradient>
      <radialGradient id="halo"><stop stop-color="${mist}" stop-opacity=".75"/><stop offset=".65" stop-color="${mist}" stop-opacity=".23"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></radialGradient>
      <radialGradient id="mist"><stop stop-color="${mist}" stop-opacity=".68"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>
    <g fill="#e3e9fb" opacity="${number(starlight)}">${stars}</g>
    <g opacity="${number(daylight)}"><ellipse cx="${number(sunX)}" cy="${number(sunY)}" rx="267" ry="210" fill="url(#halo)"/>
      <circle cx="${number(sunX)}" cy="${number(sunY)}" r="30" fill="#fff0d2" opacity=".87"/></g>
    <path d="${RIDGES[0]}" fill="${far}"/>
    <ellipse cx="870" cy="578" rx="845" ry="140" fill="url(#mist)" opacity="${number(haze)}"/>
    <path d="${RIDGES[1]}" fill="${middle}"/>
    <ellipse cx="${number(700 + 66 * Math.cos(minute / MINUTES_PER_DAY * TAU))}" cy="655" rx="635" ry="99" fill="url(#mist)" opacity="${number(haze * .74)}"/>
    <path d="${RIDGES[2]}" fill="${near}"/>
    <ellipse cx="540" cy="766" rx="544" ry="66" fill="url(#mist)" opacity="${number(haze * .51)}"/>
    <path d="${RIDGES[3]}" fill="${foreground}"/>
    <path d="M0 778L105 751L170 781L234 787L319 836L403 847L484 875 M1600 724L1485 719L1394 765L1312 765L1233 814L1173 821L1098 869" fill="none" stroke="${horizon}" stroke-opacity=".15" stroke-width="2"/>`;
  return {
    ...landscape(width, height, sky, horizon, artwork(ALL_STARS)),
    motion: {
      kind: 'mountains', color: mist, starlight, skyMask: MOUNTAIN_SKY_MASK,
      background: landscape(width, height, sky, horizon, artwork(STATIC_STARS)).background
    }
  };
}

export { createMountainLandscape, landscape, paletteAt, svgLandscapeUrl };
export type { Palette };
