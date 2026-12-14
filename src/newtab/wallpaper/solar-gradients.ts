import { getSamplerSize } from '../../domain/wallpaper-sampler-size';

const SOLAR_WALLPAPER_ID = 'solar-gradients';
const MINUTES_PER_DAY = 24 * 60;
const SKY_ANGLE = 178;

type SkyColor = [red: number, green: number, blue: number, alpha?: number];
type Palette = { hour: number; colors: [SkyColor, SkyColor, SkyColor, SkyColor] };

const SUNSET_LOWER: SkyColor = [226, 144, 169];
const SUNSET_HORIZON: SkyColor = [255, 193, 150, .79];
const SUNSET_AMBIENT: SkyColor = [177, 130, 218, .50];

function softenEvening([red, green, blue, alpha]: SkyColor): SkyColor {
  const pale = (channel: number) => channel + (248 - channel) * .12;
  return [pale(red), pale(green), pale(blue), alpha];
}

function eveningColors([upper, lower, horizon, ambient]: Palette['colors']): Palette['colors'] {
  return [softenEvening(upper), softenEvening(lower), softenEvening(horizon), softenEvening(ambient)];
}

// Local hour, upper sky, lower sky, horizon glow and ambient glow.
const palettes: Palette[] = [
  { hour: 0, colors: [[15, 15, 43], [34, 47, 94], [71, 87, 157, .34], [75, 44, 122, .28]] },
  { hour: 3.7, colors: [[17, 20, 56], [48, 68, 130], [101, 116, 181, .37], [100, 66, 143, .22]] },
  { hour: 5.05, colors: [[37, 53, 112], [153, 131, 176], [247, 167, 161, .56], [121, 114, 209, .40]] },
  { hour: 6.25, colors: [[67, 92, 162], [230, 167, 180], [255, 214, 162, .75], [135, 147, 219, .51]] },
  { hour: 8.1, colors: [[65, 122, 202], [189, 217, 235], [255, 227, 185, .48], [127, 163, 233, .45]] },
  { hour: 12.25, colors: [[54, 113, 199], [180, 220, 237], [227, 247, 243, .67], [126, 183, 244, .46]] },
  { hour: 15.6, colors: [[67, 117, 201], [190, 214, 235], [250, 235, 207, .55], [148, 169, 240, .43]] },
  { hour: 17.85, colors: eveningColors([[79, 76, 155], SUNSET_LOWER, SUNSET_HORIZON, SUNSET_AMBIENT]) },
  { hour: 19.05, colors: eveningColors([[54, 50, 120], [158, 110, 165], [244, 146, 146, .57], [134, 91, 183, .49]]) },
  { hour: 20.45, colors: eveningColors([[27, 30, 78], [73, 80, 139], [166, 112, 164, .38], [100, 72, 161, .43]]) },
  { hour: 22, colors: [[16, 17, 49], [39, 52, 103], [86, 99, 170, .34], [78, 48, 133, .32]] }
];

function blend(from: SkyColor, to: SkyColor, weight: number): SkyColor {
  const mix = (start: number, end: number) => start + (end - start) * weight;
  return [
    mix(from[0], to[0]),
    mix(from[1], to[1]),
    mix(from[2], to[2]),
    mix(from[3] ?? 1, to[3] ?? 1)
  ];
}

function getLocalSolarMinute(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes();
}

interface GradientStop { color: SkyColor; at: number; opacity: number }
interface Glow { x: number; y: number; radiusX: number; radiusY: number; stops: GradientStop[] }

function twilightBand(minute: number): Glow | null {
  const smooth = (start: number, end: number) => {
    const t = Math.max(0, Math.min(1, (minute - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  const strength = .40 * smooth(1000, 1071) * (1 - smooth(1090, 1190));
  if (!strength) return null;
  const edge = 94 + 13 * smooth(1040, 1150);
  const width = 15;
  const [red, green, blue] = blend(SUNSET_LOWER, SUNSET_HORIZON, .22);
  const [ambientRed, ambientGreen, ambientBlue] = SUNSET_AMBIENT;
  const bandPurple: SkyColor = [ambientRed, ambientGreen, ambientBlue];
  return {
    x: 54, y: 178, radiusX: 155, radiusY: 108,
    stops: [
      { color: SUNSET_LOWER, at: edge - width * 1.7, opacity: 0 },
      { color: SUNSET_LOWER, at: edge - width * .55, opacity: .57 * strength },
      { color: [red, green, blue], at: edge, opacity: strength },
      { color: bandPurple, at: edge + width * .74, opacity: .32 * strength },
      { color: bandPurple, at: edge + width * 1.8, opacity: 0 }
    ]
  };
}

function createSolarGradient(minute: number) {
  const localMinute = (minute % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hour = localMinute / 60;
  const nextIndex = palettes.findIndex((palette) => palette.hour > hour);
  const next = palettes[nextIndex < 0 ? 0 : nextIndex];
  const current = palettes[nextIndex < 0 ? palettes.length - 1 : nextIndex - 1];
  const progress = (hour - current.hour) / ((nextIndex < 0 ? 24 : next.hour) - current.hour);
  const weight = progress * progress * (3 - 2 * progress);
  const [upper, lower, horizon, ambient] = current.colors.map((color, index) => blend(color, next.colors[index], weight));
  const orbit = (hour - 6) / 24 * Math.PI * 2;
  const x = Math.cos(orbit);
  const y = Math.sin(orbit);
  const twilight = twilightBand(localMinute);
  const linear = [{ color: upper, at: 2, opacity: 1 }, { color: lower, at: 99, opacity: 1 }];
  const glows: Glow[] = [
    {
      x: 50 - x * 30, y: 104 - y * 6, radiusX: 91, radiusY: 70,
      stops: [{ color: horizon, at: 0, opacity: 1 }, { color: horizon, at: 47, opacity: .38 }, { color: horizon, at: 82, opacity: 0 }]
    },
    {
      x: 50 + x * 20, y: 22 - y * 9, radiusX: 86, radiusY: 91,
      stops: [{ color: ambient, at: 0, opacity: 1 }, { color: ambient, at: 52, opacity: .37 }, { color: ambient, at: 91, opacity: 0 }]
    }
  ];
  const cssStops = (stops: GradientStop[]) => stops.map(({ color, opacity, at }) => {
    const [red, green, blue, alpha = 1] = color;
    return `rgb(${red.toFixed(2)} ${green.toFixed(2)} ${blue.toFixed(2)} / ${(alpha * opacity).toFixed(4)}) ${at}%`;
  }).join(', ');
  const background = [
    ...(twilight ? [twilight, ...glows] : glows).map((glow) =>
      `radial-gradient(ellipse ${glow.radiusX}% ${glow.radiusY}% at ${glow.x}% ${glow.y}% in srgb, ${cssStops(glow.stops)})`),
    `linear-gradient(${SKY_ANGLE}deg in srgb, ${cssStops(linear)})`
  ].join(', ');

  // The image-based filters and adaptive tone use a small rendition of the same viewport.
  // SVG keeps it cheap to regenerate, with the CSS angle and ellipses preserved at any aspect ratio.
  function getSampleUrl(width: number, height: number): string {
    const size = getSamplerSize(width, height);
    const radians = SKY_ANGLE * Math.PI / 180;
    const dx = Math.sin(radians);
    const dy = -Math.cos(radians);
    const halfLength = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
    const centerX = width / 2;
    const centerY = height / 2;
    const linearGradient = `<linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="${centerX - dx * halfLength}" y1="${centerY - dy * halfLength}" x2="${centerX + dx * halfLength}" y2="${centerY + dy * halfLength}">${svgStops(linear)}</linearGradient>`;
    function svgGlow(glow: Glow, id: string, radius = 1): string {
      const transform = `translate(${width * glow.x / 100} ${height * glow.y / 100}) scale(${width * glow.radiusX / 100} ${height * glow.radiusY / 100})`;
      const stops = radius === 1 ? glow.stops : glow.stops.map((stop) => ({ ...stop, at: stop.at / radius }));
      return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${radius}" gradientTransform="${transform}">${svgStops(stops)}</radialGradient>`;
    }
    const glowGradients = glows.map((glow, index) => svgGlow(glow, `glow${index}`));
    const layers = ['sky', 'glow1', 'glow0'];
    if (twilight) {
      // CSS accepts stops outside 100%. Extend the SVG radius so the same stops retain their positions.
      glowGradients.push(svgGlow(twilight, 'twilight', twilight.stops[twilight.stops.length - 1].at / 100));
      layers.push('twilight');
    }
    const fills = layers.map((id) => `<rect width="${width}" height="${height}" fill="url(#${id})"/>`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" color-interpolation="sRGB"><defs>${linearGradient}${glowGradients.join('')}</defs>${fills.join('')}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  return { background, getSampleUrl };
}

function svgStops(stops: GradientStop[]): string {
  return stops.map(({ color, at, opacity }) => {
    const [red, green, blue, alpha = 1] = color;
    return `<stop offset="${at}%" stop-color="rgb(${Math.round(red)},${Math.round(green)},${Math.round(blue)})" stop-opacity="${(alpha * opacity).toFixed(4)}"/>`;
  }).join('');
}

export { SOLAR_WALLPAPER_ID, MINUTES_PER_DAY, createSolarGradient, getLocalSolarMinute };
