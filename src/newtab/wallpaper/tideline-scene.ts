import { getSamplerSize } from '../../domain/wallpaper-sampler-size';
import type { DynamicWallpaperFrame } from './dynamic-wallpapers';

const PALETTES: ReadonlyArray<readonly [minute: number, hex: string]> = [
  [0, '182940 243c59 436079 233e58 344f64 3e5166 506074 859cb1'],
  [285, '465567 74818b bea698 537b92 84b3bd 92928b aca598 d9c5af'],
  [375, '9fbbc3 d7d9cf f0d0ad 7099b0 9dd2d8 b8b3a2 d5c8ac f2dcc2'],
  [740, '7eaab9 b8d3d3 d4e1d9 528ea9 93d1db b4b6a3 dfcfad e6ebd7'],
  [960, '849fa5 c3cac1 e8cfaf 6899ad 9acbd3 b4afa0 dac6a6 f7dab0'],
  [1070, '788b9a d7aaa0 f5c58e 6c92a5 9cbfc7 bca395 dec1a0 fbd09a'],
  [1115, '697884 b29495 dcae94 617f92 8ca9b4 a59089 c5af9a eabda2'],
  [1180, '485969 78818d a09597 506671 667c7f 7f7c7a a09787 c7afb0'],
  [1320, '24334c 364963 526a80 314a61 446077 495c70 607183 9aacc0']
];

type TideColor = [red: number, green: number, blue: number];
const PALETTE_COLORS = PALETTES.map(([, colors]) => colors.split(' ').map((color): TideColor => [
  parseInt(color.slice(0, 2), 16), parseInt(color.slice(2, 4), 16), parseInt(color.slice(4, 6), 16)
]));

interface TidelineConditions {
  colors: TideColor[];
  sunX: number;
  sunY: number;
  sunStrength: number;
  daylight: number;
  tide: number;
  gullRate: number;
  crabRate: number;
}

function getTidelineConditions(localMinute: number): TidelineConditions {
  const minute = (localMinute % 1440 + 1440) % 1440;
  const following = PALETTES.findIndex(([time]) => time > minute);
  const from = following < 0 ? PALETTES.length - 1 : following - 1;
  const start = PALETTES[from][0];
  const duration = (following < 0 ? 1440 : PALETTES[following][0]) - start;
  const elapsed = (minute - start) / duration;
  const mix = elapsed * elapsed * (3 - 2 * elapsed);
  const target = PALETTE_COLORS[(from + 1) % PALETTES.length];
  const colors = PALETTE_COLORS[from].map((color, i): TideColor => [
    color[0] + (target[i][0] - color[0]) * mix,
    color[1] + (target[i][1] - color[1]) * mix,
    color[2] + (target[i][2] - color[2]) * mix
  ]);
  const solar = Math.min(1, Math.max(0, (minute - 338) / 760));
  const altitude = Math.sin(solar * Math.PI);
  const tidePhase = Math.PI * (minute - 360) / 360;
  const morning = Math.exp(-(((minute - 375) / 95) ** 2));
  const evening = Math.exp(-(((minute - 1060) / 95) ** 2));
  return {
    colors,
    sunX: .19 + .54 * solar,
    sunY: .565 - .52 * altitude,
    sunStrength: Math.min(1, Math.max(0, (minute - 337) / 14), Math.max(0, (1101 - minute) / 14)) * (1 - .38 * altitude),
    daylight: Math.max(.05, Math.min(1, (minute - 280) / 100, (1240 - minute) / 140)),
    tide: Math.cos(tidePhase),
    gullRate: minute < 285 || minute >= 1215 ? 0 : .10 + .90 * Math.max(morning, evening),
    crabRate: .20 + .80 * Math.max(0, Math.sin(tidePhase))
  };
}

function shoreAt(x: number, seconds: number, tide: number): number {
  const swash = Math.sin(seconds * .67 + 1.5 * x + .48 * Math.sin(8 * x)) + .27 * Math.sin(seconds * 1.34 + 3 * x + .9);
  return .964 - .178 * x + .017 * Math.sin(5 * x + .45) + .030 * tide + .016 * swash;
}

const cssColor = (color: TideColor) => `rgb(${color.map(Math.round).join(',')})`;

// A representative still using the same horizon, sun, shore and palette. It loads before WebGL
// and remains available to thumbnails, filters and devices that cannot create a GL context.
function createTidelineFrame(minute: number, width: number, height: number): DynamicWallpaperFrame {
  const tideline = getTidelineConditions(minute);
  const [sky, middle, horizon, farSea, shallows, wet, dry, sunlight] = tideline.colors.map(cssColor);
  const size = getSamplerSize(width, height);
  const points = Array.from({ length: 33 }, (_, i) => `${i * 50} ${(900 * shoreAt(i / 32, 3, tideline.tide)).toFixed(2)}`);
  const shore = 'M' + points.join('L');
  const sunX = 1600 * tideline.sunX;
  const sunY = 900 * tideline.sunY;
  const ripples = Array.from({ length: 38 }, (_, i) => {
    const x = (79 + i * 269) % 1660 - 25;
    const y = 503 + (i * 118) % 360;
    return `<path d="M${x} ${y}q22 -2.5 ${29 + i % 49} 0"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 1600 900" preserveAspectRatio="none" color-interpolation="sRGB">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".61" stop-color="${middle}"/><stop offset="1" stop-color="${horizon}"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stop-color="${farSea}"/><stop offset=".21" stop-color="${farSea}"/><stop offset="1" stop-color="${shallows}"/></linearGradient>
      <linearGradient id="sand" x2=".23" y2="1"><stop stop-color="${wet}"/><stop offset="1" stop-color="${dry}"/></linearGradient>
      <radialGradient id="light"><stop stop-color="${sunlight}" stop-opacity=".72"/><stop offset="1" stop-color="${sunlight}" stop-opacity="0"/></radialGradient>
      <clipPath id="sea"><path d="${shore}V499.5H0Z"/></clipPath>
    </defs>
    <path d="M0 0H1600V499.5H0Z" fill="url(#sky)"/>
    <g opacity="${tideline.sunStrength.toFixed(4)}"><ellipse cx="${sunX}" cy="${sunY}" rx="243" ry="116" fill="url(#light)"/>
      <ellipse cx="${sunX}" cy="${sunY}" rx="${9 * height / width * 1600 / 900}" ry="9" fill="${sunlight}"/></g>
    <path d="M0 499.5H1600V900H0Z" fill="url(#sand)"/>
    <path d="${shore}" fill="none" stroke="${wet}" stroke-width="29" opacity=".38" transform="translate(0 12)"/>
    <path d="${shore}V499.5H0Z" fill="url(#water)"/>
    <g clip-path="url(#sea)">
      <ellipse cx="${sunX}" cy="697" rx="102" ry="198" fill="url(#light)" opacity="${(tideline.sunStrength * .6).toFixed(4)}"/>
      <g fill="none" stroke="${horizon}" stroke-width="1.5" opacity=".29">${ripples}</g>
    </g>
    <path d="${shore}" fill="none" stroke="${horizon}" stroke-width="3" opacity=".62"/>
    <path d="${shore}" fill="none" stroke="${sunlight}" stroke-dasharray="3 7 9 2" stroke-width="1" opacity=".30"/>
    <ellipse cx="1419" cy="747.9" rx="8.1" ry="5.1" fill="${sunlight}" opacity=".72"/>
  </svg>`;
  const sampleUrl = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return { background: `url("${sampleUrl}"), linear-gradient(${sky}, ${dry})`, sampleUrl, waitForDecode: true, tideline };
}

export { createTidelineFrame, getTidelineConditions, shoreAt };
export type { TidelineConditions };
