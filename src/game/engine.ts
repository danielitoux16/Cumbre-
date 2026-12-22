import { BLITZ_REVIVE_SECONDS, getThemeById } from './catalog';
import { calculateRunSparks } from './economy';
import { hapticsEngine } from './haptics';
import { soundEngine } from './sound';
import { loadBestScores, saveBestScore, saveRunRecord } from './storage';
import { AltitudeBiome, GameMode, GameState, HudSnapshot, RunRecord, ThemeId, TowerTheme } from './types';

export interface RunFinishPayload {
  score: number;
  mode: GameMode;
  perfects: number;
  maxCombo: number;
  isNewRecord: boolean;
  sparksEarned: number;
}

interface Slab {
  x: number;
  z: number;
  w: number;
  d: number;
  floor: number;
  hue: number;
  sat: number;
  light: number;
  isMilestone: boolean;
  wasPerfect: boolean;
}

interface FallingPiece {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  vx: number;
  vz: number;
  vy: number;
  rot: number;
  vRot: number;
  hue: number;
  sat: number;
  light: number;
  alpha: number;
  isWholeMiss: boolean;
}

interface Ripple {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  progress: number; // 0..1
  color: string;
  lineWidth: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingCallout {
  text: string;
  subText?: string;
  x: number;
  z: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
  scale: number;
}

interface Cloud {
  x: number; // normalized 0..1.4
  y: number; // world altitude y offset factor
  scale: number;
  speed: number;
  opacity: number;
  puffs: Array<{ dx: number; dy: number; r: number }>;
}

interface Star {
  x: number; // normalized 0..1
  y: number; // normalized 0..0.75
  r: number;
  phase: number;
  speed: number;
}

interface Bird {
  x: number;
  y: number;
  speed: number;
  wingPhase: number;
  scale: number;
}

const BIOMES: AltitudeBiome[] = [
  {
    minFloor: 0,
    name: 'Alba',
    skyTop: [122, 166, 200],
    skyBottom: [242, 224, 202],
    sunColor: '#FFF4DC',
    sunGlow: 'rgba(255, 226, 168, 0.42)',
    cloudAlpha: 0.72,
    starAlpha: 0,
    textColor: 'dark',
  },
  {
    minFloor: 14,
    name: 'Cénit',
    skyTop: [62, 128, 178],
    skyBottom: [197, 224, 240],
    sunColor: '#FFFFFF',
    sunGlow: 'rgba(255, 250, 225, 0.36)',
    cloudAlpha: 0.8,
    starAlpha: 0,
    textColor: 'dark',
  },
  {
    minFloor: 28,
    name: 'Atardecer',
    skyTop: [52, 62, 108],
    skyBottom: [232, 146, 98],
    sunColor: '#FFE0B0',
    sunGlow: 'rgba(255, 168, 92, 0.44)',
    cloudAlpha: 0.55,
    starAlpha: 0.22,
    textColor: 'light',
  },
  {
    minFloor: 44,
    name: 'Crepúsculo',
    skyTop: [25, 34, 68],
    skyBottom: [128, 72, 98],
    sunColor: '#F3DFC8',
    sunGlow: 'rgba(232, 184, 152, 0.22)',
    cloudAlpha: 0.22,
    starAlpha: 0.72,
    textColor: 'light',
  },
  {
    minFloor: 64,
    name: 'Noche',
    skyTop: [12, 19, 38],
    skyBottom: [38, 56, 92],
    sunColor: '#E9F0FA',
    sunGlow: 'rgba(186, 210, 246, 0.22)',
    cloudAlpha: 0.06,
    starAlpha: 1,
    textColor: 'light',
  },
  {
    minFloor: 90,
    name: 'Órbita',
    skyTop: [7, 10, 22],
    skyBottom: [20, 36, 72],
    sunColor: '#F8FBFF',
    sunGlow: 'rgba(148, 210, 255, 0.2)',
    cloudAlpha: 0,
    starAlpha: 1,
    textColor: 'light',
  },
];

const INITIAL_SIZE = 108;
const SLAB_HEIGHT = 22;
const BASE_HEIGHT = 260;
const TRAVEL_LIMIT = 148;
const PERFECT_THRESHOLD = 4.8;
const GROWTH_AMOUNT = 6.5;
const GROWTH_STREAK_INTERVAL = 5;
const BLITZ_DURATION = 30;
const BLITZ_BONUS_SECONDS = 1.5;

const ISO_X = 0.866;
const ISO_Y = 0.433;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerpHue(h1: number, h2: number, t: number): number {
  let diff = ((h2 - h1 + 540) % 360) - 180;
  return (h1 + diff * t + 360) % 360;
}

function slabColorForFloor(
  floor: number,
  offset: number,
  theme: TowerTheme
): { hue: number; sat: number; light: number } {
  const stops = theme.colorStops;
  const idx = ((floor + offset) * 0.22) % stops.length;
  const i0 = Math.floor(idx);
  const i1 = (i0 + 1) % stops.length;
  const frac = idx - i0;
  const c0 = stops[i0];
  const c1 = stops[i1];
  return {
    hue: lerpHue(c0[0], c1[0], frac),
    sat: lerp(c0[1], c1[1], frac),
    light: lerp(c0[2], c1[2], frac),
  };
}

function getBiomeForFloor(floor: number): AltitudeBiome {
  let chosen = BIOMES[0];
  for (const b of BIOMES) {
    if (floor >= b.minFloor) chosen = b;
  }
  return chosen;
}

function getInterpolatedSky(cameraFloor: number) {
  let prev = BIOMES[0];
  let next = BIOMES[0];
  for (let i = 0; i < BIOMES.length; i++) {
    if (cameraFloor >= BIOMES[i].minFloor) {
      prev = BIOMES[i];
      next = BIOMES[Math.min(i + 1, BIOMES.length - 1)];
    }
  }
  const span = Math.max(1, next.minFloor - prev.minFloor);
  const t = prev === next ? 0 : clamp((cameraFloor - prev.minFloor) / span, 0, 1);
  // Smoothstep interpolation
  const s = t * t * (3 - 2 * t);
  const top: [number, number, number] = [
    Math.round(lerp(prev.skyTop[0], next.skyTop[0], s)),
    Math.round(lerp(prev.skyTop[1], next.skyTop[1], s)),
    Math.round(lerp(prev.skyTop[2], next.skyTop[2], s)),
  ];
  const bottom: [number, number, number] = [
    Math.round(lerp(prev.skyBottom[0], next.skyBottom[0], s)),
    Math.round(lerp(prev.skyBottom[1], next.skyBottom[1], s)),
    Math.round(lerp(prev.skyBottom[2], next.skyBottom[2], s)),
  ];
  return {
    top,
    bottom,
    cloudAlpha: lerp(prev.cloudAlpha, next.cloudAlpha, s),
    starAlpha: lerp(prev.starAlpha, next.starAlpha, s),
    sunColor: prev.sunColor,
    sunGlow: prev.sunGlow,
  };
}

export class CumbreEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onHistoryUpdate: (records: RunRecord[]) => void;
  private onRunFinished: (payload: RunFinishPayload) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private dpr = 1;
  private width = 0;
  private height = 0;

  // Game state
  private state: GameState = 'TITLE_MENU';
  private mode: GameMode = 'classic';
  private theme: TowerTheme = getThemeById('terracota');
  private colorOffset = 0;
  private stack: Slab[] = [];
  private falling: FallingPiece[] = [];
  private ripples: Ripple[] = [];
  private particles: Particle[] = [];
  private callouts: FloatingCallout[] = [];

  // Active sliding block
  private activeX = 0;
  private activeZ = 0;
  private activeW = INITIAL_SIZE;
  private activeD = INITIAL_SIZE;
  private activeAxis: 'x' | 'z' = 'x';
  private activeDir: 1 | -1 = 1;
  private activeColor = { hue: 20, sat: 62, light: 58 };

  // Score & stats
  private score = 0;
  private bestScores = loadBestScores();
  private runStartBest = 0;
  private hasPassedRecord = false;
  private isNewRecord = false;
  private combo = 0;
  private maxCombo = 0;
  private perfects = 0;
  private timeLeft = BLITZ_DURATION;
  private lastUrgentSecond = 0;
  private endReason: 'miss' | 'timeout' | null = null;
  private reviveUsed = false;
  private lastRunSparks = 0;

  // Camera & feel
  private cameraY = 0;
  private targetCameraY = 0;
  private cameraZoom = 1;
  private targetCameraZoom = 1;
  private shakeTime = 0;
  private shakeStrength = 0;
  private flashAlpha = 0;
  private flashColor = 'rgba(255, 240, 200, 0.35)';
  private reducedMotion = false;

  // Ambient world
  private clouds: Cloud[] = [];
  private stars: Star[] = [];
  private birds: Bird[] = [];
  private lastHudEmit = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onHistoryUpdate: (records: RunRecord[]) => void,
    onRunFinished: (payload: RunFinishPayload) => void,
    initialThemeId: ThemeId = 'terracota'
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.onHistoryUpdate = onHistoryUpdate;
    this.onRunFinished = onRunFinished;
    this.theme = getThemeById(initialThemeId);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.initAmbient();
    this.setupWorld(true);
    this.resize();
    this.emitHud(true);
  }

  private initAmbient() {
    this.clouds = Array.from({ length: 9 }, (_, i) => ({
      x: Math.random() * 1.4 - 0.2,
      y: i * 115 + Math.random() * 80,
      scale: 0.7 + Math.random() * 0.9,
      speed: 0.008 + Math.random() * 0.014,
      opacity: 0.38 + Math.random() * 0.38,
      puffs: [
        { dx: -28, dy: 4, r: 18 + Math.random() * 6 },
        { dx: -6, dy: -6, r: 24 + Math.random() * 8 },
        { dx: 20, dy: 2, r: 19 + Math.random() * 6 },
        { dx: 38, dy: 8, r: 13 + Math.random() * 4 },
      ],
    }));

    this.stars = Array.from({ length: 95 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.76,
      r: 0.7 + Math.random() * 1.65,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 2.1,
    }));

    this.birds = Array.from({ length: 5 }, () => ({
      x: Math.random() * 1.2 - 0.1,
      y: 0.22 + Math.random() * 0.28,
      speed: 0.025 + Math.random() * 0.022,
      wingPhase: Math.random() * Math.PI * 2,
      scale: 0.65 + Math.random() * 0.55,
    }));
  }

  private setupWorld(isTitlePreview: boolean) {
    this.colorOffset = Math.floor(Math.random() * this.theme.colorStops.length * 4);
    this.stack = [];
    this.falling = [];
    this.ripples = [];
    this.particles = [];
    this.callouts = [];

    // Seed foundation + optional subtle preview layers on title screen
    const baseColor = slabColorForFloor(0, this.colorOffset, this.theme);
    this.stack.push({
      x: -INITIAL_SIZE / 2,
      z: -INITIAL_SIZE / 2,
      w: INITIAL_SIZE,
      d: INITIAL_SIZE,
      floor: 0,
      hue: baseColor.hue,
      sat: baseColor.sat,
      light: baseColor.light,
      isMilestone: false,
      wasPerfect: false,
    });

    if (isTitlePreview) {
      for (let i = 1; i <= 5; i++) {
        const c = slabColorForFloor(i, this.colorOffset, this.theme);
        this.stack.push({
          x: -INITIAL_SIZE / 2,
          z: -INITIAL_SIZE / 2,
          w: INITIAL_SIZE,
          d: INITIAL_SIZE,
          floor: i,
          hue: c.hue,
          sat: c.sat,
          light: c.light,
          isMilestone: false,
          wasPerfect: false,
        });
      }
    }

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.timeLeft = BLITZ_DURATION;
    this.lastUrgentSecond = 0;
    this.endReason = null;
    this.reviveUsed = false;
    this.lastRunSparks = 0;
    this.bestScores = loadBestScores();
    this.runStartBest = this.bestScores[this.mode];
    this.hasPassedRecord = false;
    this.isNewRecord = false;

    const top = this.stack[this.stack.length - 1];
    this.activeW = top.w;
    this.activeD = top.d;
    this.spawnNextSlab(true);

    this.targetCameraY = isTitlePreview ? (this.stack.length - 1) * SLAB_HEIGHT : 0;
    this.cameraY = this.targetCameraY;
    this.targetCameraZoom = 1;
    this.cameraZoom = 1;
    this.shakeTime = 0;
    this.flashAlpha = 0;
  }

  private spawnNextSlab(fromNegative = false) {
    const top = this.stack[this.stack.length - 1];
    const nextFloor = top.floor + 1;
    this.activeAxis = nextFloor % 2 === 1 ? 'x' : 'z';
    this.activeW = top.w;
    this.activeD = top.d;
    this.activeColor = slabColorForFloor(nextFloor, this.colorOffset, this.theme);

    if (this.activeAxis === 'x') {
      this.activeZ = top.z;
      this.activeDir = fromNegative ? 1 : nextFloor % 4 === 1 ? 1 : -1;
      this.activeX = this.activeDir === 1 ? -TRAVEL_LIMIT - this.activeW / 2 : TRAVEL_LIMIT - this.activeW / 2;
    } else {
      this.activeX = top.x;
      this.activeDir = fromNegative ? 1 : nextFloor % 4 === 2 ? 1 : -1;
      this.activeZ = this.activeDir === 1 ? -TRAVEL_LIMIT - this.activeD / 2 : TRAVEL_LIMIT - this.activeD / 2;
    }
  }

  private getCurrentSpeed(): number {
    // Smooth curve: inviting at start, brisk and thrilling at higher altitudes
    const base = this.mode === 'blitz' ? 148 : 122;
    const ramp = 175 * (1 - Math.exp(-this.score / 28));
    return base + ramp;
  }

  public setMode(mode: GameMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.runStartBest = this.bestScores[mode];
    if (this.state === 'TITLE_MENU') {
      this.emitHud(true);
    }
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public setTheme(themeId: ThemeId) {
    this.theme = getThemeById(themeId);
    // Live-recolor existing tower slabs immediately so the shop preview feels instantaneous
    for (const slab of this.stack) {
      const c = slabColorForFloor(slab.floor, this.colorOffset, this.theme);
      slab.hue = c.hue;
      slab.sat = c.sat;
      slab.light = c.light;
    }
    const top = this.stack[this.stack.length - 1];
    if (top) {
      this.activeColor = slabColorForFloor(top.floor + 1, this.colorOffset, this.theme);
    }
  }

  public refreshBestScores() {
    this.bestScores = loadBestScores();
    this.runStartBest = this.bestScores[this.mode];
    this.emitHud(true);
  }

  public revive() {
    if (this.state !== 'GAME_OVER' || this.reviveUsed) return;
    this.reviveUsed = true;
    this.endReason = null;
    this.falling = [];

    // Restore a slightly more forgiving width on revive so it feels truly rewarding
    const top = this.stack[this.stack.length - 1];
    if (top && (top.w < 58 || top.d < 58)) {
      const boostedW = Math.min(INITIAL_SIZE, Math.max(top.w, 64));
      const boostedD = Math.min(INITIAL_SIZE, Math.max(top.d, 64));
      top.x -= (boostedW - top.w) / 2;
      top.z -= (boostedD - top.d) / 2;
      top.w = boostedW;
      top.d = boostedD;
    }

    if (this.mode === 'blitz') {
      this.timeLeft = Math.max(this.timeLeft, BLITZ_REVIVE_SECONDS);
      this.lastUrgentSecond = 0;
    }

    this.targetCameraZoom = 1;
    this.targetCameraY = this.score * SLAB_HEIGHT;
    this.spawnNextSlab(true);
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    soundEngine.playMilestone();
    hapticsEngine.milestone();
    if (top) {
      this.spawnBurst(
        top.x + top.w / 2,
        top.z + top.d / 2,
        top.floor * SLAB_HEIGHT + SLAB_HEIGHT,
        '#FDE047',
        18
      );
      this.callouts.push({
        text: '¡Segunda oportunidad!',
        subText: this.mode === 'blitz' ? `+${BLITZ_REVIVE_SECONDS} s` : 'Sigue escalando',
        x: top.x + top.w / 2,
        z: top.z + top.d / 2,
        y: top.floor * SLAB_HEIGHT + SLAB_HEIGHT + 28,
        life: 0,
        maxLife: 1.25,
        color: '#FDE047',
        scale: 1.12,
      });
    }
    this.emitHud(true);
  }

  public startGame(mode?: GameMode) {
    if (mode) this.mode = mode;
    soundEngine.unlock();
    this.setupWorld(false);
    this.state = 'PLAYING';
    this.emitHud(true);
  }

  public togglePause() {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.emitHud(true);
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.lastTime = performance.now();
      this.emitHud(true);
    }
  }

  public returnToTitle() {
    this.state = 'TITLE_MENU';
    this.setupWorld(true);
    this.emitHud(true);
  }

  public handleAction() {
    if (this.state === 'PLAYING') {
      this.dropSlab();
    }
  }

  public start() {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      this.update(dt, now);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private getBaseScale(): number {
    const minDim = Math.min(this.width, this.height);
    return clamp(minDim / 480, 0.72, 1.52) * this.cameraZoom;
  }

  private getWorldOrigin(): { cx: number; by: number; scale: number } {
    const scale = this.getBaseScale();
    const cx = this.width * 0.5;
    // Keep the top of the tower comfortably centered around 57% height so you always see approaching blocks clearly
    const baseAnchor = this.state === 'GAME_OVER' ? this.height * 0.72 : this.height * 0.57;
    const by = baseAnchor + this.cameraY * scale;
    return { cx, by, scale };
  }

  private project(x: number, z: number, y: number, origin: { cx: number; by: number; scale: number }) {
    return {
      x: origin.cx + (x - z) * ISO_X * origin.scale,
      y: origin.by + (x + z) * ISO_Y * origin.scale - y * origin.scale,
    };
  }

  private dropSlab() {
    const top = this.stack[this.stack.length - 1];
    const currentFloor = top.floor + 1;
    const slabY = top.floor * SLAB_HEIGHT + SLAB_HEIGHT;

    const delta = this.activeAxis === 'x' ? this.activeX - top.x : this.activeZ - top.z;
    const absDelta = Math.abs(delta);
    const size = this.activeAxis === 'x' ? this.activeW : this.activeD;

    // Complete miss!
    if (absDelta >= size) {
      this.falling.push({
        x: this.activeX,
        z: this.activeZ,
        y: slabY,
        w: this.activeW,
        d: this.activeD,
        vx: this.activeAxis === 'x' ? this.activeDir * 55 : 0,
        vz: this.activeAxis === 'z' ? this.activeDir * 55 : 0,
        vy: 30,
        rot: 0,
        vRot: (this.activeDir || 1) * 1.6,
        hue: this.activeColor.hue,
        sat: this.activeColor.sat,
        light: this.activeColor.light,
        alpha: 1,
        isWholeMiss: true,
      });
      this.triggerGameOver('miss');
      return;
    }

    let placedX = this.activeX;
    let placedZ = this.activeZ;
    let placedW = this.activeW;
    let placedD = this.activeD;
    let wasPerfect = false;
    let grewSlab = false;

    if (absDelta <= PERFECT_THRESHOLD) {
      // Perfect alignment!
      wasPerfect = true;
      placedX = top.x;
      placedZ = top.z;
      this.combo += 1;
      this.perfects += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      // Recovery reward: grow slightly every 5 consecutive perfects
      if (this.combo >= GROWTH_STREAK_INTERVAL && this.combo % GROWTH_STREAK_INTERVAL === 0) {
        if (placedW < INITIAL_SIZE || placedD < INITIAL_SIZE) {
          const newW = Math.min(INITIAL_SIZE, placedW + GROWTH_AMOUNT);
          const newD = Math.min(INITIAL_SIZE, placedD + GROWTH_AMOUNT);
          placedX -= (newW - placedW) / 2;
          placedZ -= (newD - placedD) / 2;
          placedW = newW;
          placedD = newD;
          grewSlab = true;
        }
      }

      if (this.mode === 'blitz') {
        this.timeLeft = Math.min(45, this.timeLeft + BLITZ_BONUS_SECONDS);
      }

      soundEngine.playPerfect(this.combo);
      hapticsEngine.perfect(this.combo);

      // Visual juice for perfect hit
      this.ripples.push({
        x: placedX,
        z: placedZ,
        y: slabY,
        w: placedW,
        d: placedD,
        progress: 0,
        color: this.combo >= 3 ? '#FDE68A' : '#FFFFFF',
        lineWidth: this.combo >= 3 ? 3.2 : 2.2,
      });

      if (grewSlab) {
        this.ripples.push({
          x: placedX - 8,
          z: placedZ - 8,
          y: slabY,
          w: placedW + 16,
          d: placedD + 16,
          progress: -0.12,
          color: '#F59E0B',
          lineWidth: 2.5,
        });
      }

      this.spawnBurst(placedX + placedW / 2, placedZ + placedD / 2, slabY, this.combo >= 3 ? '#FCD34D' : '#FFFFFF', 10 + Math.min(this.combo, 8));
      this.triggerShake(this.combo >= 3 ? 3.2 : 1.6, 0.12);
      if (this.combo >= 3) {
        this.flashColor = 'rgba(253, 224, 130, 0.22)';
        this.flashAlpha = 0.7;
      }

      const label = this.combo >= 2 ? `¡Perfecto! x${this.combo}` : '¡Perfecto!';
      const subLabel = grewSlab
        ? 'Bloque ampliado'
        : this.mode === 'blitz'
        ? `+${BLITZ_BONUS_SECONDS.toFixed(1)} s`
        : undefined;
      this.callouts.push({
        text: label,
        subText: subLabel,
        x: placedX + placedW / 2,
        z: placedZ + placedD / 2,
        y: slabY + SLAB_HEIGHT + 16,
        life: 0,
        maxLife: 0.95,
        color: this.combo >= 3 ? '#FEF08A' : '#FFFFFF',
        scale: this.combo >= 5 ? 1.16 : 1,
      });
    } else {
      // Partial overlap: slice off the overhang cleanly
      this.combo = 0;
      const accuracyRatio = clamp(1 - absDelta / size, 0, 1);
      soundEngine.playPlace(accuracyRatio);
      hapticsEngine.light();

      if (this.activeAxis === 'x') {
        const overhang = absDelta;
        placedW = this.activeW - overhang;
        const cutW = overhang;
        let cutX: number;

        if (delta > 0) {
          // Overhanging on +X side
          placedX = this.activeX;
          cutX = placedX + placedW;
        } else {
          // Overhanging on -X side
          placedX = top.x;
          cutX = this.activeX;
        }

        this.falling.push({
          x: cutX,
          z: placedZ,
          y: slabY,
          w: cutW,
          d: placedD,
          vx: delta > 0 ? 48 : -48,
          vz: 0,
          vy: 20,
          rot: 0,
          vRot: delta > 0 ? 2.1 : -2.1,
          hue: this.activeColor.hue,
          sat: this.activeColor.sat,
          light: this.activeColor.light,
          alpha: 1,
          isWholeMiss: false,
        });

        // Subtle dust puffs along slice seam
        this.spawnBurst(
          delta > 0 ? placedX + placedW : placedX,
          placedZ + placedD / 2,
          slabY,
          `hsl(${this.activeColor.hue}, ${this.activeColor.sat}%, 85%)`,
          6
        );
      } else {
        const overhang = absDelta;
        placedD = this.activeD - overhang;
        const cutD = overhang;
        let cutZ: number;

        if (delta > 0) {
          placedZ = this.activeZ;
          cutZ = placedZ + placedD;
        } else {
          placedZ = top.z;
          cutZ = this.activeZ;
        }

        this.falling.push({
          x: placedX,
          z: cutZ,
          y: slabY,
          w: placedW,
          d: cutD,
          vx: 0,
          vz: delta > 0 ? 48 : -48,
          vy: 20,
          rot: 0,
          vRot: delta > 0 ? 2.1 : -2.1,
          hue: this.activeColor.hue,
          sat: this.activeColor.sat,
          light: this.activeColor.light,
          alpha: 1,
          isWholeMiss: false,
        });

        this.spawnBurst(
          placedX + placedW / 2,
          delta > 0 ? placedZ + placedD : placedZ,
          slabY,
          `hsl(${this.activeColor.hue}, ${this.activeColor.sat}%, 85%)`,
          6
        );
      }

      if (accuracyRatio < 0.35) {
        this.triggerShake(2.4, 0.1);
      }
    }

    const isMilestone = currentFloor > 0 && currentFloor % 10 === 0;
    this.stack.push({
      x: placedX,
      z: placedZ,
      w: placedW,
      d: placedD,
      floor: currentFloor,
      hue: this.activeColor.hue,
      sat: this.activeColor.sat,
      light: this.activeColor.light,
      isMilestone,
      wasPerfect,
    });

    this.score = currentFloor;
    this.targetCameraY = this.score * SLAB_HEIGHT;

    // Personal best surpassed celebration
    if (this.runStartBest > 0 && !this.hasPassedRecord && this.score > this.runStartBest) {
      this.hasPassedRecord = true;
      this.isNewRecord = true;
      soundEngine.playMilestone();
      hapticsEngine.milestone();
      this.spawnBurst(placedX + placedW / 2, placedZ + placedD / 2, slabY + 10, '#FDE047', 22);
      this.flashColor = 'rgba(253, 224, 71, 0.24)';
      this.flashAlpha = 0.85;
      this.callouts.push({
        text: '¡Nuevo récord!',
        subText: `${this.score} pisos`,
        x: placedX + placedW / 2,
        z: placedZ + placedD / 2,
        y: slabY + SLAB_HEIGHT + 34,
        life: 0,
        maxLife: 1.35,
        color: '#FDE047',
        scale: 1.2,
      });
    } else if (isMilestone) {
      soundEngine.playMilestone();
      hapticsEngine.milestone();
      this.spawnBurst(placedX + placedW / 2, placedZ + placedD / 2, slabY + 10, '#FBBF24', 18);
      this.callouts.push({
        text: `${this.score} m`,
        subText: getBiomeForFloor(this.score).name,
        x: placedX + placedW / 2,
        z: placedZ + placedD / 2,
        y: slabY + SLAB_HEIGHT + 32,
        life: 0,
        maxLife: 1.2,
        color: '#FDE68A',
        scale: 1.12,
      });
    }

    this.spawnNextSlab(false);
    this.emitHud(true);
  }

  private triggerGameOver(reason: 'miss' | 'timeout') {
    this.state = 'GAME_OVER';
    this.endReason = reason;
    soundEngine.playGameOver();
    hapticsEngine.gameOver();
    this.triggerShake(5.5, 0.26);

    const prevBest = this.bestScores[this.mode];
    if (this.score > prevBest) {
      this.isNewRecord = true;
      this.bestScores[this.mode] = saveBestScore(this.mode, this.score);
    }

    const earnedSparks = calculateRunSparks(this.score, this.perfects, this.isNewRecord);
    this.lastRunSparks = earnedSparks;

    if (this.score > 0) {
      const updated = saveRunRecord({
        score: this.score,
        mode: this.mode,
        maxCombo: this.maxCombo,
        perfects: this.perfects,
        altitudeLabel: getBiomeForFloor(this.score).name,
      });
      this.onHistoryUpdate(updated);
    }

    this.onRunFinished({
      score: this.score,
      mode: this.mode,
      perfects: this.perfects,
      maxCombo: this.maxCombo,
      isNewRecord: this.isNewRecord,
      sparksEarned: earnedSparks,
    });

    // Smooth camera pullback so player admires their entire tower
    const pullFactor = clamp(1 - this.score * 0.011, 0.42, 0.88);
    this.targetCameraZoom = pullFactor;
    this.targetCameraY = (this.score * SLAB_HEIGHT) * 0.48;
    this.emitHud(true);
  }

  private triggerShake(strength: number, duration: number) {
    if (this.reducedMotion) return;
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private spawnBurst(worldX: number, worldZ: number, worldY: number, color: string, count: number) {
    const origin = this.getWorldOrigin();
    const p = this.project(worldX, worldZ, worldY, origin);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 55 + Math.random() * 140;
      this.particles.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        size: 2.2 + Math.random() * 3.4,
        color,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.42,
        gravity: 280,
      });
    }
  }

  private update(dt: number, now: number) {
    this.elapsed += dt;

    // Gentle cloud drift & birds always alive
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > 1.32) c.x = -0.32;
    }
    for (const b of this.birds) {
      b.x += b.speed * dt;
      b.wingPhase += dt * 7.5;
      if (b.x > 1.15) {
        b.x = -0.12;
        b.y = 0.2 + Math.random() * 0.28;
      }
    }

    if (this.state === 'PAUSED') return;

    // Active block sliding on TITLE_MENU (calm showcase) or PLAYING
    if (this.state === 'PLAYING' || this.state === 'TITLE_MENU') {
      const speed = this.state === 'TITLE_MENU' ? 74 : this.getCurrentSpeed();
      if (this.activeAxis === 'x') {
        this.activeX += this.activeDir * speed * dt;
        const limit = this.state === 'TITLE_MENU' ? 92 : TRAVEL_LIMIT;
        const center = this.activeX + this.activeW / 2;
        if (center >= limit) {
          this.activeX = limit - this.activeW / 2;
          this.activeDir = -1;
        } else if (center <= -limit) {
          this.activeX = -limit - this.activeW / 2;
          this.activeDir = 1;
        }
      } else {
        this.activeZ += this.activeDir * speed * dt;
        const limit = this.state === 'TITLE_MENU' ? 92 : TRAVEL_LIMIT;
        const center = this.activeZ + this.activeD / 2;
        if (center >= limit) {
          this.activeZ = limit - this.activeD / 2;
          this.activeDir = -1;
        } else if (center <= -limit) {
          this.activeZ = -limit - this.activeD / 2;
          this.activeDir = 1;
        }
      }
    }

    // Blitz countdown timer
    if (this.state === 'PLAYING' && this.mode === 'blitz') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 5 && this.timeLeft > 0) {
        const sec = Math.ceil(this.timeLeft);
        if (sec !== this.lastUrgentSecond) {
          this.lastUrgentSecond = sec;
          soundEngine.playTickUrgent();
        }
      }
      if (this.timeLeft <= 0) {
        this.triggerGameOver('timeout');
      } else if (now - this.lastHudEmit > 90) {
        this.emitHud(false);
      }
    }

    // Smooth camera tracking
    const camSpeed = this.state === 'GAME_OVER' ? 3.2 : 6.4;
    this.cameraY = lerp(this.cameraY, this.targetCameraY, 1 - Math.exp(-camSpeed * dt));
    this.cameraZoom = lerp(this.cameraZoom, this.targetCameraZoom, 1 - Math.exp(-3.4 * dt));

    // Screen shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeStrength = 0;
    }

    // Flash decay
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.4);
    }

    // Falling cut pieces physics
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy -= 560 * dt;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      f.y += f.vy * dt;
      f.rot += f.vRot * dt;
      f.alpha -= dt * 0.62;
      if (f.alpha <= 0) {
        this.falling.splice(i, 1);
      }
    }

    // Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.progress += dt * 1.9;
      if (r.progress >= 1) {
        this.ripples.splice(i, 1);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
      }
    }

    // Floating callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      c.y += 28 * dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private emitHud(force: boolean) {
    if (!force && performance.now() - this.lastHudEmit < 80) return;
    this.lastHudEmit = performance.now();
    this.onHudUpdate({
      state: this.state,
      mode: this.mode,
      score: this.score,
      bestScore: this.bestScores[this.mode],
      combo: this.combo,
      maxCombo: this.maxCombo,
      perfects: this.perfects,
      timeLeft: this.timeLeft,
      biomeName: getBiomeForFloor(this.score).name,
      isNewRecord: this.isNewRecord,
      hasPassedRecord: this.hasPassedRecord,
      endReason: this.endReason,
      reviveUsed: this.reviveUsed,
      lastRunSparks: this.lastRunSparks,
    });
  }

  private render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cameraFloor = Math.max(0, this.cameraY / SLAB_HEIGHT);
    const sky = getInterpolatedSky(cameraFloor);

    // 1. Sky gradient backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgb(${sky.top[0]}, ${sky.top[1]}, ${sky.top[2]})`);
    grad.addColorStop(1, `rgb(${sky.bottom[0]}, ${sky.bottom[1]}, ${sky.bottom[2]})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2. Twinkling stars at higher altitudes
    if (sky.starAlpha > 0.01) {
      ctx.save();
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * s.speed + s.phase);
        const alpha = sky.starAlpha * twinkle;
        if (alpha <= 0.03) continue;
        ctx.fillStyle = `rgba(248, 250, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Soft sun / moon celestial disc
    const sunProgress = clamp(cameraFloor / 65, 0, 1);
    const sunX = w * lerp(0.76, 0.24, sunProgress);
    const sunY = h * lerp(0.22, 0.34, sunProgress);
    const sunRadius = clamp(Math.min(w, h) * 0.068, 26, 56);

    const glow = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.4, sunX, sunY, sunRadius * 3.8);
    glow.addColorStop(0, sky.sunGlow);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius * 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = sky.sunColor;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 4. Layered soft parallax clouds
    if (sky.cloudAlpha > 0.02) {
      ctx.save();
      for (const c of this.clouds) {
        const parallaxY = ((c.y - this.cameraY * 0.35) % (h + 240) + (h + 240)) % (h + 240) - 100;
        const cx = c.x * w;
        ctx.fillStyle = `rgba(255, 252, 248, ${(c.opacity * sky.cloudAlpha * 0.55).toFixed(3)})`;
        ctx.beginPath();
        for (const p of c.puffs) {
          ctx.moveTo(cx + p.dx * c.scale + p.r * c.scale, parallaxY + p.dy * c.scale);
          ctx.arc(cx + p.dx * c.scale, parallaxY + p.dy * c.scale, p.r * c.scale, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Distant gliding birds near dawn/midday
    if (cameraFloor < 34) {
      const birdAlpha = clamp(1 - cameraFloor / 34, 0, 1) * 0.38;
      ctx.save();
      ctx.strokeStyle = `rgba(38, 52, 68, ${birdAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (const b of this.birds) {
        const bx = b.x * w;
        const by = b.y * h + (this.cameraY * 0.14) % 90;
        const wing = Math.sin(b.wingPhase) * 4.5 * b.scale;
        const span = 8.5 * b.scale;
        ctx.beginPath();
        ctx.moveTo(bx - span, by - wing);
        ctx.quadraticCurveTo(bx - span * 0.4, by - 4 * b.scale, bx, by);
        ctx.quadraticCurveTo(bx + span * 0.4, by - 4 * b.scale, bx + span, by - wing);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Camera shake offset
    const sx = this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeStrength : 0;
    const sy = this.shakeTime > 0 ? (Math.random() - 0.5) * 2 * this.shakeStrength : 0;

    ctx.save();
    ctx.translate(sx, sy);

    const origin = this.getWorldOrigin();

    // 6. Subtle personal-best altitude dashed line in world-space
    if (this.runStartBest > 0 && (this.state === 'PLAYING' || this.state === 'PAUSED' || this.state === 'GAME_OVER')) {
      const recordWorldY = this.runStartBest * SLAB_HEIGHT + SLAB_HEIGHT;
      const lineY = origin.by - recordWorldY * origin.scale;
      if (lineY > 24 && lineY < h - 24) {
        ctx.save();
        ctx.strokeStyle = this.hasPassedRecord
          ? 'rgba(253, 224, 71, 0.72)'
          : 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(Math.max(20, w * 0.12), lineY);
        ctx.lineTo(Math.min(w - 20, w * 0.88), lineY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = this.hasPassedRecord
          ? 'rgba(253, 224, 71, 0.95)'
          : 'rgba(255, 255, 255, 0.78)';
        ctx.fillText(
          this.hasPassedRecord ? `Superado · ${this.runStartBest}` : `Récord · ${this.runStartBest}`,
          Math.min(w - 24, w * 0.88),
          lineY - 5
        );
        ctx.restore();
      }
    }

    // 7. Monolith foundation pedestal
    const foundationColor = slabColorForFloor(0, this.colorOffset, this.theme);
    this.drawIsoBox(
      -INITIAL_SIZE / 2,
      -INITIAL_SIZE / 2,
      -BASE_HEIGHT,
      INITIAL_SIZE,
      INITIAL_SIZE,
      BASE_HEIGHT,
      foundationColor.hue,
      foundationColor.sat * 0.72,
      foundationColor.light * 0.82,
      origin,
      false,
      1,
      true
    );

    // 8. Soft ambient drop shadow right beneath tower base
    // 9. Stacked slabs (cull off-screen slabs below viewport for crisp 60fps even at 200+ floors)
    const maxVisibleBelow = origin.by - (h + 240);
    for (let i = 0; i < this.stack.length; i++) {
      const s = this.stack[i];
      const topScreenY = origin.by - (s.floor * SLAB_HEIGHT + SLAB_HEIGHT) * origin.scale;
      if (topScreenY > h + 180) continue;
      if (topScreenY < -220 && this.state !== 'GAME_OVER') continue;
      if (s.floor === 0 && maxVisibleBelow > 0) {
        // still draw slab 0 if within range
      }
      this.drawIsoBox(
        s.x,
        s.z,
        s.floor * SLAB_HEIGHT,
        s.w,
        s.d,
        SLAB_HEIGHT,
        s.hue,
        s.sat,
        s.light,
        origin,
        s.isMilestone,
        1,
        false
      );
    }

    // 10. Expanding perfect ripples on top of the stack
    for (const r of this.ripples) {
      if (r.progress < 0) continue;
      const expand = r.progress * 30;
      const alpha = (1 - r.progress) * 0.85;
      this.drawIsoOutline(
        r.x - expand / 2,
        r.z - expand / 2,
        r.y,
        r.w + expand,
        r.d + expand,
        origin,
        r.color,
        alpha,
        r.lineWidth * (1 - r.progress * 0.45)
      );
    }

    // 11. Subtle landing alignment guide beneath the active sliding block while playing
    if (this.state === 'PLAYING' && this.stack.length > 0) {
      const top = this.stack[this.stack.length - 1];
      const guideY = top.floor * SLAB_HEIGHT + SLAB_HEIGHT;
      const delta = this.activeAxis === 'x' ? this.activeX - top.x : this.activeZ - top.z;
      const nearPerfect = Math.abs(delta) <= PERFECT_THRESHOLD;
      if (nearPerfect) {
        this.drawIsoOutline(
          top.x,
          top.z,
          guideY + 0.5,
          top.w,
          top.d,
          origin,
          '#FEF08A',
          0.72,
          2
        );
      }
    }

    // 12. Active sliding slab
    if (this.state === 'PLAYING' || this.state === 'PAUSED' || this.state === 'TITLE_MENU') {
      const top = this.stack[this.stack.length - 1];
      const activeY = top.floor * SLAB_HEIGHT + SLAB_HEIGHT;
      this.drawIsoBox(
        this.activeX,
        this.activeZ,
        activeY,
        this.activeW,
        this.activeD,
        SLAB_HEIGHT,
        this.activeColor.hue,
        this.activeColor.sat,
        this.activeColor.light,
        origin,
        (top.floor + 1) % 10 === 0,
        1,
        false
      );
    }

    // 13. Falling sliced pieces with subtle tumble
    for (const f of this.falling) {
      const center = this.project(f.x + f.w / 2, f.z + f.d / 2, f.y + SLAB_HEIGHT / 2, origin);
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(f.rot * 0.32);
      ctx.translate(-center.x, -center.y);
      this.drawIsoBox(
        f.x,
        f.z,
        f.y,
        f.w,
        f.d,
        SLAB_HEIGHT,
        f.hue,
        f.sat,
        f.light,
        origin,
        false,
        clamp(f.alpha, 0, 1),
        false
      );
      ctx.restore();
    }

    ctx.restore();

    // 14. Screen-space burst particles
    for (const p of this.particles) {
      const ratio = 1 - p.life / p.maxLife;
      ctx.globalAlpha = clamp(ratio, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + ratio * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 15. Subtle combo / milestone floating callouts
    for (const c of this.callouts) {
      const progress = c.life / c.maxLife;
      const alpha = progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8;
      const pos = this.project(c.x, c.z, c.y, origin);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const fontSize = Math.round(17 * c.scale);
      ctx.font = `700 ${fontSize}px "Fraunces", Georgia, serif`;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.fillText(c.text, pos.x, pos.y + 1.5);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, pos.x, pos.y);

      if (c.subText) {
        ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.fillText(c.subText, pos.x, pos.y + 18.5);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(c.subText, pos.x, pos.y + 17);
      }
      ctx.restore();
    }

    // 16. Delicate screen flash on big streaks / new record
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha * 0.25;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  private drawIsoOutline(
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    origin: { cx: number; by: number; scale: number },
    color: string,
    alpha: number,
    lineWidth: number
  ) {
    const ctx = this.ctx;
    const n = this.project(x, z, y, origin);
    const e = this.project(x + w, z, y, origin);
    const s = this.project(x + w, z + d, y, origin);
    const wst = this.project(x, z + d, y, origin);

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(n.x, n.y);
    ctx.lineTo(e.x, e.y);
    ctx.lineTo(s.x, s.y);
    ctx.lineTo(wst.x, wst.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private drawIsoBox(
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    hue: number,
    sat: number,
    light: number,
    origin: { cx: number; by: number; scale: number },
    isMilestone: boolean,
    alpha: number,
    isFoundation: boolean
  ) {
    const ctx = this.ctx;
    const nTop = this.project(x, z, y + h, origin);
    const eTop = this.project(x + w, z, y + h, origin);
    const sTop = this.project(x + w, z + d, y + h, origin);
    const wTop = this.project(x, z + d, y + h, origin);

    const eBot = this.project(x + w, z, y, origin);
    const sBot = this.project(x + w, z + d, y, origin);
    const wBot = this.project(x, z + d, y, origin);

    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;

    // Top face (warm sunlit)
    const topL = Math.min(82, light + 13);
    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${topL}%)`;
    ctx.beginPath();
    ctx.moveTo(nTop.x, nTop.y);
    ctx.lineTo(eTop.x, eTop.y);
    ctx.lineTo(sTop.x, sTop.y);
    ctx.lineTo(wTop.x, wTop.y);
    ctx.closePath();
    ctx.fill();

    // Left-front face (medium ambient)
    const leftL = clamp(light - 2, 18, 72);
    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${leftL}%)`;
    ctx.beginPath();
    ctx.moveTo(wTop.x, wTop.y);
    ctx.lineTo(sTop.x, sTop.y);
    ctx.lineTo(sBot.x, sBot.y);
    ctx.lineTo(wBot.x, wBot.y);
    ctx.closePath();
    ctx.fill();

    // Right-front face (deep cool shadow)
    const rightHue = (hue + 8) % 360;
    const rightL = clamp(light - 15, 10, 56);
    ctx.fillStyle = `hsl(${rightHue}, ${Math.min(100, sat + 4)}%, ${rightL}%)`;
    ctx.beginPath();
    ctx.moveTo(sTop.x, sTop.y);
    ctx.lineTo(eTop.x, eTop.y);
    ctx.lineTo(eBot.x, eBot.y);
    ctx.lineTo(sBot.x, sBot.y);
    ctx.closePath();
    ctx.fill();

    // Subtle vertical gradient depth on foundation pedestal
    if (isFoundation) {
      const fGrad = ctx.createLinearGradient(0, sTop.y, 0, sBot.y);
      fGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      fGrad.addColorStop(1, 'rgba(15, 23, 42, 0.34)');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(wTop.x, wTop.y);
      ctx.lineTo(sTop.x, sTop.y);
      ctx.lineTo(eTop.x, eTop.y);
      ctx.lineTo(eBot.x, eBot.y);
      ctx.lineTo(sBot.x, sBot.y);
      ctx.lineTo(wBot.x, wBot.y);
      ctx.closePath();
      ctx.fill();
    }

    // Golden architectural band on every 10th floor milestone
    if (isMilestone) {
      const bandTopY = y + h * 0.62;
      const bandBotY = y + h * 0.38;
      const bwT = this.project(x, z + d, bandTopY, origin);
      const bsT = this.project(x + w, z + d, bandTopY, origin);
      const beT = this.project(x + w, z, bandTopY, origin);
      const bwB = this.project(x, z + d, bandBotY, origin);
      const bsB = this.project(x + w, z + d, bandBotY, origin);
      const beB = this.project(x + w, z, bandBotY, origin);

      ctx.fillStyle = this.theme.milestoneBandTop;
      ctx.beginPath();
      ctx.moveTo(bwT.x, bwT.y);
      ctx.lineTo(bsT.x, bsT.y);
      ctx.lineTo(bsB.x, bsB.y);
      ctx.lineTo(bwB.x, bwB.y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this.theme.milestoneBandSide;
      ctx.beginPath();
      ctx.moveTo(bsT.x, bsT.y);
      ctx.lineTo(beT.x, beT.y);
      ctx.lineTo(beB.x, beB.y);
      ctx.lineTo(bsB.x, bsB.y);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp subtle architectural specular highlight along the front top ridge
    ctx.strokeStyle = `rgba(255, 255, 255, ${this.theme.specularAlpha})`;
    ctx.lineWidth = Math.max(0.75, 1.1 * origin.scale);
    ctx.beginPath();
    ctx.moveTo(wTop.x, wTop.y);
    ctx.lineTo(sTop.x, sTop.y);
    ctx.lineTo(eTop.x, eTop.y);
    ctx.stroke();

    ctx.restore();
  }
}
