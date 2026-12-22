import { DailyMission, ThemeId, TowerTheme } from './types';

export const TOWER_THEMES: TowerTheme[] = [
  {
    id: 'terracota',
    name: 'Terracota',
    subtitle: 'Arcilla mediterránea y arena cálida',
    cost: 0,
    colorStops: [
      [18, 62, 58],
      [30, 68, 63],
      [42, 66, 60],
      [158, 28, 53],
      [192, 38, 50],
      [214, 42, 48],
      [252, 28, 52],
      [328, 34, 54],
      [352, 52, 58],
    ],
    milestoneBandTop: '#F7C948',
    milestoneBandSide: '#D99B1E',
    specularAlpha: 0.28,
    swatchHex: ['#D97652', '#C2A878', '#567891'],
  },
  {
    id: 'marmol',
    name: 'Mármol',
    subtitle: 'Marfil pulido, pizarra y veta dorada',
    cost: 150,
    colorStops: [
      [36, 22, 82],
      [40, 14, 76],
      [210, 12, 68],
      [215, 16, 56],
      [32, 26, 72],
      [204, 14, 64],
    ],
    milestoneBandTop: '#F2C94C',
    milestoneBandSide: '#C99622',
    specularAlpha: 0.42,
    swatchHex: ['#E8E0D5', '#9BA8B4', '#D9B14E'],
  },
  {
    id: 'jade',
    name: 'Jade',
    subtitle: 'Piedra esmeralda, musgo y latón',
    cost: 250,
    colorStops: [
      [158, 42, 46],
      [168, 46, 40],
      [146, 32, 50],
      [178, 42, 36],
      [132, 26, 54],
      [186, 46, 42],
    ],
    milestoneBandTop: '#F4D372',
    milestoneBandSide: '#B88928',
    specularAlpha: 0.32,
    swatchHex: ['#44A682', '#2E7E79', '#D6B159'],
  },
  {
    id: 'obsidiana',
    name: 'Obsidiana',
    subtitle: 'Basalto volcánico con borde cobrizo',
    cost: 400,
    colorStops: [
      [222, 22, 26],
      [212, 18, 32],
      [24, 52, 42],
      [230, 20, 24],
      [14, 48, 36],
      [200, 18, 28],
    ],
    milestoneBandTop: '#F59E0B',
    milestoneBandSide: '#B45309',
    specularAlpha: 0.36,
    swatchHex: ['#323A4A', '#9C5C3D', '#E69B3A'],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    subtitle: 'Hielo polar, turquesa y rosa boreal',
    cost: 600,
    colorStops: [
      [174, 58, 60],
      [192, 62, 56],
      [268, 44, 62],
      [322, 52, 64],
      [152, 52, 58],
      [212, 58, 56],
    ],
    milestoneBandTop: '#FEF08A',
    milestoneBandSide: '#60A5FA',
    specularAlpha: 0.45,
    swatchHex: ['#5CD4C7', '#8974C9', '#DE77AB'],
  },
];

export function getThemeById(id: ThemeId): TowerTheme {
  return TOWER_THEMES.find((t) => t.id === id) ?? TOWER_THEMES[0];
}

export const FREE_SPARKS_AD_REWARD = 50;
export const REMOVE_ADS_PRICE_LABEL = '$2.99';
export const BLITZ_REVIVE_SECONDS = 10;

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function generateDailyMissions(dateKey: string): DailyMission[] {
  // Deterministic daily variety based on date string
  let seed = 0;
  for (let i = 0; i < dateKey.length; i++) {
    seed = (seed * 31 + dateKey.charCodeAt(i)) % 997;
  }

  const scoreTarget = [12, 16, 20, 25][seed % 4];
  const perfectTarget = [3, 4, 5, 6][(seed >> 2) % 4];
  const floorTarget = [35, 45, 60][(seed >> 3) % 3];

  return [
    {
      id: `${dateKey}-score`,
      title: `Alcanza ${scoreTarget} pisos en una partida`,
      target: scoreTarget,
      progress: 0,
      reward: 35,
      claimed: false,
      kind: 'score',
    },
    {
      id: `${dateKey}-perfects`,
      title: `Consigue ${perfectTarget} perfectos seguidos o en una partida`,
      target: perfectTarget,
      progress: 0,
      reward: 45,
      claimed: false,
      kind: 'perfects_run',
    },
    {
      id: `${dateKey}-mode`,
      title:
        seed % 2 === 0
          ? 'Completa 1 partida en Contrarreloj'
          : `Suma ${floorTarget} pisos acumulados hoy`,
      target: seed % 2 === 0 ? 1 : floorTarget,
      progress: 0,
      reward: 50,
      claimed: false,
      kind: seed % 2 === 0 ? 'blitz_play' : 'total_floors',
    },
  ];
}
