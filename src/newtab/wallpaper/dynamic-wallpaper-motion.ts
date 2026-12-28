type DynamicWallpaperMotion =
  | { kind: 'mountains'; color: string; background: string; starlight: number; valleyMask: string; valleyOpacity: number }
  | { kind: 'tree'; color: string; mask: string; background: string };

const SCENE_ATTRIBUTE = 'data-wallpaper-motion-scene';

const MOUNTAIN_STARS = Array.from({ length: 21 }, (_, index) => ({
  x: 80 + (index * 587) % 1440,
  y: 35 + (index * 193) % 368,
  radius: index % 3 === 0 ? 1.6 : .8,
  twinkles: index % 4 === 1
}));

// Individual lobes overlap softly. The longer and lower lobes taper into wisps at each end.
const CLOUD_LOBES = [
  [[135, 90, 112, 19], [222, 79, 122, 32], [316, 61, 148, 47], [424, 73, 126, 35], [520, 88, 106, 16]],
  [[125, 88, 102, 19], [217, 81, 128, 30], [303, 66, 126, 42], [385, 61, 153, 44], [496, 81, 122, 23]],
  [[128, 73, 98, 17], [226, 64, 129, 41], [324, 73, 139, 37], [414, 84, 143, 26], [523, 96, 103, 15]]
];

const CLOUD_MASKS = CLOUD_LOBES.map((lobes) => {
  const artwork = lobes.map(([x, y, rx, ry]) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="128" viewBox="0 0 640 128" preserveAspectRatio="none"><defs><radialGradient id="mist"><stop offset=".08" stop-color="white" stop-opacity=".8"/><stop offset=".52" stop-color="white" stop-opacity=".43"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient></defs><g fill="url(#mist)">${artwork}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
});

const MOUNTAIN_VALLEY = { x: 321, y: 523, width: 1056, height: 166 };

function mountainMistArtwork(color: string): string {
  return `<defs><radialGradient id="valley-air">
    <stop stop-color="${color}" stop-opacity=".82"/>
    <stop offset=".44" stop-color="${color}" stop-opacity=".44"/>
    <stop offset="1" stop-color="${color}" stop-opacity="0"/>
  </radialGradient></defs>
  <g fill="url(#valley-air)">
    <ellipse cx="268" cy="93" rx="236" ry="42"/>
    <ellipse cx="446" cy="80" rx="217" ry="56"/>
    <ellipse cx="624" cy="78" rx="222" ry="46"/>
    <ellipse cx="782" cy="72" rx="186" ry="35"/>
    <ellipse cx="898" cy="68" rx="135" ry="22"/>
  </g>`;
}

const VALLEY_ART = `<svg xmlns="http://www.w3.org/2000/svg" width="1056" height="166" viewBox="0 0 1056 166">${mountainMistArtwork('white')}</svg>`;
const VALLEY_TEXTURE = `url("data:image/svg+xml,${encodeURIComponent(VALLEY_ART)}")`;

function randomBetween(low: number, high: number): number {
  return low + Math.random() * (high - low);
}

function makeTwinklingStars(document: Document): HTMLDivElement {
  const stars = document.createElement('div');
  stars.className = 'x-nt-wallpaper-mountain-stars';
  for (const point of MOUNTAIN_STARS.filter(({ twinkles }) => twinkles)) {
    const star = document.createElement('span');
    const duration = randomBetween(8, 17);
    star.style.left = `${point.x / 16}%`;
    star.style.top = `${point.y / 9}%`;
    star.style.width = `${point.radius / 8}%`;
    star.style.setProperty('--x-nt-star-duration', `${duration.toFixed(1)}s`);
    star.style.setProperty('--x-nt-star-offset', `${(-randomBetween(0, duration)).toFixed(1)}s`);
    star.style.setProperty('--x-nt-star-peak', randomBetween(.78, .98).toFixed(2));
    stars.append(star);
  }
  return stars;
}

function makeMountainSky(document: Document): HTMLDivElement {
  const sky = document.createElement('div');
  sky.className = 'x-nt-wallpaper-mountain-sky';
  sky.append(makeTwinklingStars(document));
  const maskOffset = Math.floor(randomBetween(0, CLOUD_MASKS.length));
  for (let index = 0; index < 2; index += 1) {
    const cloud = document.createElement('span');
    cloud.className = 'x-nt-wallpaper-mountain-cloud';
    const duration = randomBetween(118 + index * 26, 155 + index * 36);
    const phase = index / 3 + randomBetween(.13, .27);
    const altitude = randomBetween(6 + index * 10.5, 12 + index * 9);
    cloud.style.setProperty('--x-nt-cloud-duration', `${duration.toFixed(1)}s`);
    cloud.style.setProperty('--x-nt-cloud-offset', `${(-duration * phase).toFixed(1)}s`);
    cloud.style.setProperty('--x-nt-cloud-y', `${altitude.toFixed(1)}%`);
    cloud.style.setProperty('--x-nt-cloud-rest-x', `${randomBetween(-12 + index * 24, 10 + index * 27).toFixed(1)}%`);
    cloud.style.setProperty('--x-nt-cloud-width', `${randomBetween(31, 58).toFixed(1)}%`);
    cloud.style.setProperty('--x-nt-cloud-height', `${randomBetween(8.8, 13.2).toFixed(1)}%`);
    cloud.style.setProperty('--x-nt-cloud-mask', CLOUD_MASKS[(maskOffset + index) % CLOUD_MASKS.length]);
    cloud.style.setProperty('--x-nt-cloud-opacity', randomBetween(.3, .48).toFixed(2));
    sky.append(cloud);
  }
  sky.append(makeValleyMist(document));
  return sky;
}

function makeValleyMist(document: Document): HTMLDivElement {
  const valley = document.createElement('div');
  valley.className = 'x-nt-wallpaper-mountain-valley';
  const mist = document.createElement('span');
  const { x, y, width, height } = MOUNTAIN_VALLEY;
  mist.className = 'x-nt-wallpaper-valley-mist';
  mist.style.left = `${x / 16}%`;
  mist.style.top = `${y / 9}%`;
  mist.style.width = `${width / 16}%`;
  mist.style.height = `${height / 9}%`;
  mist.style.setProperty('--x-nt-mountain-mist-art', VALLEY_TEXTURE);
  mist.style.setProperty('--x-nt-mountain-mist-duration', `${randomBetween(84, 115).toFixed(1)}s`);
  mist.style.setProperty('--x-nt-mountain-mist-delay', `${randomBetween(-59, -23).toFixed(1)}s`);
  valley.append(mist);
  return valley;
}

function applyMountainSky(root: HTMLElement, host: Element | null, changed: boolean,
  motion: Extract<DynamicWallpaperMotion, { kind: 'mountains' }>): void {
  if (changed) root.style.setProperty('--x-nt-mountain-valley-mask', motion.valleyMask);
  root.style.setProperty('--x-nt-mountain-valley-opacity', motion.valleyOpacity.toFixed(3));
  root.style.setProperty('--x-nt-wallpaper-starlight', motion.starlight.toFixed(3));
  root.style.setProperty('--x-nt-star-play-state', motion.starlight > 0 ? 'running' : 'paused');
  // The same sky keeps drifting and twinkling when the local light or preview minute changes.
  if (host && !host.firstElementChild) host.append(makeMountainSky(root.ownerDocument));
}

function applyDynamicWallpaperMotion(root: HTMLElement, motion?: DynamicWallpaperMotion): void {
  const previous = root.getAttribute(SCENE_ATTRIBUTE);
  if (!previous && !motion) return;
  const host = root.ownerDocument.querySelector('.x-nt-wallpaper-scene-motion');
  if (!motion) {
    root.removeAttribute(SCENE_ATTRIBUTE);
    root.style.removeProperty('--x-nt-wallpaper-motion-color');
    root.style.removeProperty('--x-nt-wallpaper-motion-background');
  } else {
    if (previous !== motion.kind) root.setAttribute(SCENE_ATTRIBUTE, motion.kind);
    root.style.setProperty('--x-nt-wallpaper-motion-color', motion.color);
    root.style.setProperty('--x-nt-wallpaper-motion-background', motion.kind === 'tree' || host ? motion.background : '');
  }
  if (motion?.kind === 'tree') {
    if (previous !== 'tree') root.style.setProperty('--x-nt-wallpaper-motion-mask', motion.mask);
  } else if (previous === 'tree') {
    root.style.removeProperty('--x-nt-wallpaper-motion-mask');
  }
  if (motion?.kind === 'mountains') {
    applyMountainSky(root, host, previous !== 'mountains', motion);
  } else if (previous === 'mountains') {
    root.style.removeProperty('--x-nt-mountain-valley-mask');
    root.style.removeProperty('--x-nt-mountain-valley-opacity');
    root.style.removeProperty('--x-nt-wallpaper-starlight');
    root.style.removeProperty('--x-nt-star-play-state');
    host?.replaceChildren();
  }
}

export { applyDynamicWallpaperMotion, mountainMistArtwork, MOUNTAIN_STARS, MOUNTAIN_VALLEY };
export type { DynamicWallpaperMotion };
