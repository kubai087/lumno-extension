import { getSamplerSize } from '../../domain/wallpaper-sampler-size';
import { mountainMistArtwork, MOUNTAIN_STARS, MOUNTAIN_VALLEY } from './dynamic-wallpaper-motion';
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
  // from the center so that changing the window does not stretch the artwork.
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
  'M0 562L95 537L158 508L230 489L289 463L330 470L395 448L451 472L499 482L551 525L620 560L676 581L758 589L838 574L897 541L940 500L973 477L1013 435L1056 401L1094 359L1132 385L1160 430L1195 446L1238 483L1282 525L1321 538L1384 500L1438 478L1487 491L1536 521L1600 535V900H0Z',
  'M0 596L61 573L117 566L179 542L231 537L282 513L334 497L370 505L421 493L448 510L497 524L548 559L586 603L635 633L703 655L786 669L869 659L973 631L1047 625L1124 604L1190 573L1266 570L1331 537L1386 522L1438 502L1481 512L1518 534L1600 548V900H0Z',
  'M0 664L76 647L128 616L199 608L260 588L320 599L367 618L426 629L478 669L528 696L599 716L668 749L726 751L802 756L860 743L901 717L966 706L1020 710L1081 686L1129 658L1181 665L1233 632L1298 630L1350 597L1411 613L1475 586L1533 602L1600 590V900H0Z',
  'M0 639L109 650L216 679L307 713L397 742L467 774L532 792L597 822L676 834L789 834L863 846L931 827L994 822L1046 806L1145 785L1206 767L1261 769L1343 735L1421 712L1478 715L1544 683L1600 674V900H0Z'
];

// The live mist is above the far ridge. Only the three ridges in front cut it out.
const VALLEY_MASK_ARTWORK = `
  <defs><mask id="valley-occlusion" maskUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${HEIGHT}">
    <rect width="${WIDTH}" height="${HEIGHT}" fill="white"/>
    ${RIDGES.slice(1).map((ridge) => `<path d="${ridge}" fill="black"/>`).join('')}
  </mask></defs><rect width="${WIDTH}" height="${HEIGHT}" fill="white" mask="url(#valley-occlusion)"/>`;
const MOUNTAIN_VALLEY_MASK = `url("${svgLandscapeUrl(WIDTH, HEIGHT, VALLEY_MASK_ARTWORK)}")`;

function shoulderLight(minute: number, start: number, peak: number, end: number): number {
  const rise = clampUnit((minute - start) / (peak - start));
  const fall = clampUnit((end - minute) / (end - peak));
  const weight = rise * fall;
  return weight * weight * (3 - 2 * weight) * .55;
}

function stillValleyMist(color: string, opacity: number): string {
  const { x, y, width, height } = MOUNTAIN_VALLEY;
  return `<svg id="still-valley-mist" x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" opacity="${opacity}">${mountainMistArtwork(color)}</svg>`;
}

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
  const valleyOpacity = Math.round((.29 + (1 - Math.abs(altitude)) * .18) * 1000) / 1000;
  const morning = shoulderLight(minute, 297, 388, 548);
  const evening = shoulderLight(minute, 935, 1063, 1154);
  const artwork = (stars: string, stillMist: string) => `
    <defs>
      <linearGradient id="sky" x2=".04" y2="1"><stop stop-color="${sky}"/><stop offset=".73" stop-color="${horizon}"/><stop offset="1" stop-color="${mist}"/></linearGradient>
      <radialGradient id="halo"><stop stop-color="${mist}" stop-opacity=".75"/><stop offset=".65" stop-color="${mist}" stop-opacity=".23"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></radialGradient>
      <radialGradient id="mist"><stop stop-color="${mist}" stop-opacity=".68"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></radialGradient>
      <linearGradient id="west-shoulder" x1=".94" y1="0" x2=".12" y2="1"><stop stop-color="${mist}" stop-opacity=".8"/><stop offset=".57" stop-color="${mist}" stop-opacity=".46"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></linearGradient>
      <linearGradient id="east-shoulder" x1=".06" y1="0" x2=".98" y2="1"><stop stop-color="${mist}" stop-opacity=".8"/><stop offset=".57" stop-color="${mist}" stop-opacity=".46"/><stop offset="1" stop-color="${mist}" stop-opacity="0"/></linearGradient>
      <clipPath id="far-face-profile"><path d="${RIDGES[0]}"/></clipPath>
      <clipPath id="middle-face-profile"><path d="${RIDGES[1]}"/></clipPath>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>
    <g fill="#e3e9fb" opacity="${number(starlight)}">${stars}</g>
    <g opacity="${number(daylight)}"><ellipse cx="${number(sunX)}" cy="${number(sunY)}" rx="267" ry="210" fill="url(#halo)"/>
      <circle cx="${number(sunX)}" cy="${number(sunY)}" r="30" fill="#fff0d2" opacity=".87"/></g>
    <path id="far-ridge" d="${RIDGES[0]}" fill="${far}"/>
    <g clip-path="url(#far-face-profile)">
      <path id="far-morning-facet" d="M1094 359 1056 401 1013 435 973 477 940 500 897 541 842 571 907 555 950 522 993 493 1029 451 1069 417Z" fill="url(#west-shoulder)" opacity="${number(morning)}"/>
      <path id="far-evening-facet" d="M1094 359 1132 385 1160 430 1195 446 1238 483 1282 525 1321 538 1283 543 1229 506 1181 473 1153 457 1122 402Z" fill="url(#east-shoulder)" opacity="${number(evening)}"/>
    </g>
    ${stillMist}
    <path id="middle-ridge" d="${RIDGES[1]}" fill="${middle}"/>
    <g clip-path="url(#middle-face-profile)">
      <path d="M334 497 282 513 231 537 179 542 151 554 223 550 270 534 306 519Z" fill="url(#west-shoulder)" opacity="${number(morning * .52)}"/>
      <path d="M1438 502 1481 512 1518 534 1581 545 1515 543 1468 523Z" fill="url(#east-shoulder)" opacity="${number(evening * .49)}"/>
    </g>
    <ellipse cx="838" cy="741" rx="557" ry="111" fill="url(#mist)" opacity="${number(haze * .57)}"/>
    <path id="near-ridge" d="${RIDGES[2]}" fill="${near}"/>
    <ellipse cx="836" cy="804" rx="492" ry="64" fill="url(#mist)" opacity="${number(haze * .34)}"/>
    <path id="foreground-ridge" d="${RIDGES[3]}" fill="${foreground}"/>
    <path d="M0 680L110 698 219 727 310 758 402 786 470 816 535 831 594 855 M1600 721L1551 727 1482 752 1417 753 1350 780 1263 798 1211 796" fill="none" stroke="${horizon}" stroke-opacity=".13" stroke-width="2"/>`;
  return {
    ...landscape(width, height, sky, horizon, artwork(ALL_STARS, stillValleyMist(mist, valleyOpacity))),
    motion: {
      kind: 'mountains', color: mist, starlight, valleyMask: MOUNTAIN_VALLEY_MASK, valleyOpacity,
      background: landscape(width, height, sky, horizon, artwork(STATIC_STARS, '')).background
    }
  };
}

export { createMountainLandscape, landscape, paletteAt, svgLandscapeUrl };
export type { Palette };
