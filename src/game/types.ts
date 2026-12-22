export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type GameMode = 'classic' | 'blitz';

export interface RunRecord {
  id: string;
  score: number;
  mode: GameMode;
  maxCombo: number;
  perfects: number;
  altitudeLabel: string;
  createdAt: number;
}

export interface HudSnapshot {
  state: GameState;
  mode: GameMode;
  score: number;
  bestScore: number;
  combo: number;
  maxCombo: number;
  perfects: number;
  timeLeft: number; // seconds, used in blitz mode
  biomeName: string;
  isNewRecord: boolean;
  hasPassedRecord: boolean;
  endReason: 'miss' | 'timeout' | null;
  reviveUsed: boolean;
  lastRunSparks: number;
}

export interface AltitudeBiome {
  minFloor: number;
  name: string;
  skyTop: [number, number, number];
  skyBottom: [number, number, number];
  sunColor: string;
  sunGlow: string;
  cloudAlpha: number;
  starAlpha: number;
  textColor: 'dark' | 'light';
}

export type ThemeId = 'terracota' | 'marmol' | 'jade' | 'obsidiana' | 'aurora';

export interface TowerTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  cost: number; // 0 = default unlocked
  colorStops: Array<[number, number, number]>; // [hue, sat, light]
  milestoneBandTop: string;
  milestoneBandSide: string;
  specularAlpha: number;
  swatchHex: [string, string, string];
}

export interface DailyMission {
  id: string;
  title: string;
  target: number;
  progress: number;
  reward: number;
  claimed: boolean;
  kind: 'score' | 'perfects_run' | 'combo' | 'blitz_play' | 'total_floors';
}

export interface PlayerProfile {
  sparks: number;
  unlockedThemes: ThemeId[];
  selectedTheme: ThemeId;
  removeAds: boolean;
  hapticsEnabled: boolean;
  personalizedAdsConsent: boolean | null; // null = not answered yet
  totalRuns: number;
  totalFloors: number;
  lastDailyClaimDate: string; // YYYY-MM-DD
  dailyStreak: number;
  missionDate: string; // YYYY-MM-DD
  missions: DailyMission[];
}

export type AdPlacement = 'revive' | 'double_sparks' | 'free_sparks' | 'interstitial';

export interface AdRequestState {
  active: boolean;
  placement: AdPlacement | null;
  secondsRemaining: number;
  totalSeconds: number;
  rewardReady: boolean;
  label: string;
}
