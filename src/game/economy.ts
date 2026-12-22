import { generateDailyMissions, getTodayKey } from './catalog';
import { GameMode, PlayerProfile, ThemeId } from './types';

const PROFILE_STORAGE_KEY = 'cumbre_profile_v1';

function createDefaultProfile(): PlayerProfile {
  const today = getTodayKey();
  return {
    sparks: 0,
    unlockedThemes: ['terracota'],
    selectedTheme: 'terracota',
    removeAds: false,
    hapticsEnabled: true,
    personalizedAdsConsent: null,
    totalRuns: 0,
    totalFloors: 0,
    lastDailyClaimDate: '',
    dailyStreak: 0,
    missionDate: today,
    missions: generateDailyMissions(today),
  };
}

export function loadProfile(): PlayerProfile {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const defaults = createDefaultProfile();

    const needsMissionRefresh = parsed.missionDate !== today || !Array.isArray(parsed.missions) || parsed.missions.length === 0;
    const unlockedThemes: ThemeId[] =
      Array.isArray(parsed.unlockedThemes) && parsed.unlockedThemes.length > 0
        ? Array.from(new Set(['terracota' as ThemeId, ...parsed.unlockedThemes]))
        : defaults.unlockedThemes;

    const selectedTheme: ThemeId = unlockedThemes.includes(parsed.selectedTheme as ThemeId)
      ? (parsed.selectedTheme as ThemeId)
      : 'terracota';

    const profile: PlayerProfile = {
      sparks: typeof parsed.sparks === 'number' && parsed.sparks >= 0 ? Math.floor(parsed.sparks) : 0,
      unlockedThemes,
      selectedTheme,
      removeAds: Boolean(parsed.removeAds),
      hapticsEnabled: parsed.hapticsEnabled !== false,
      personalizedAdsConsent:
        typeof parsed.personalizedAdsConsent === 'boolean' ? parsed.personalizedAdsConsent : null,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      totalFloors: typeof parsed.totalFloors === 'number' ? parsed.totalFloors : 0,
      lastDailyClaimDate: typeof parsed.lastDailyClaimDate === 'string' ? parsed.lastDailyClaimDate : '',
      dailyStreak: typeof parsed.dailyStreak === 'number' ? parsed.dailyStreak : 0,
      missionDate: needsMissionRefresh ? today : (parsed.missionDate as string),
      missions: needsMissionRefresh ? generateDailyMissions(today) : parsed.missions!,
    };

    if (needsMissionRefresh) {
      saveProfile(profile);
    }
    return profile;
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetAllLocalData(): PlayerProfile {
  try {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    localStorage.removeItem('cumbre_records_v1');
    localStorage.removeItem('cumbre_best_v1');
  } catch {
    // Ignore storage errors
  }
  const fresh = createDefaultProfile();
  saveProfile(fresh);
  return fresh;
}

export function canClaimDailyGift(profile: PlayerProfile): boolean {
  return profile.lastDailyClaimDate !== getTodayKey();
}

export function getNextDailyGiftReward(profile: PlayerProfile): { reward: number; nextStreak: number } {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(
    yesterday.getDate()
  ).padStart(2, '0')}`;

  const nextStreak = profile.lastDailyClaimDate === yKey ? Math.min(profile.dailyStreak + 1, 7) : 1;
  const rewards = [25, 35, 45, 60, 75, 90, 120];
  return { reward: rewards[nextStreak - 1] ?? 25, nextStreak };
}

export function claimDailyGift(profile: PlayerProfile): { profile: PlayerProfile; reward: number } {
  if (!canClaimDailyGift(profile)) return { profile, reward: 0 };
  const { reward, nextStreak } = getNextDailyGiftReward(profile);
  const updated: PlayerProfile = {
    ...profile,
    sparks: profile.sparks + reward,
    dailyStreak: nextStreak,
    lastDailyClaimDate: getTodayKey(),
  };
  saveProfile(updated);
  return { profile: updated, reward };
}

export function calculateRunSparks(score: number, perfects: number, isNewRecord: boolean): number {
  if (score <= 0) return 0;
  const base = score;
  const perfectBonus = perfects * 2;
  const milestoneBonus = Math.floor(score / 10) * 5;
  const recordBonus = isNewRecord ? 15 : 0;
  return base + perfectBonus + milestoneBonus + recordBonus;
}

export function applyRunToProfile(
  profile: PlayerProfile,
  score: number,
  mode: GameMode,
  perfects: number,
  maxCombo: number,
  earnedSparks: number
): PlayerProfile {
  const today = getTodayKey();
  const missionsSource =
    profile.missionDate === today ? profile.missions : generateDailyMissions(today);

  const updatedMissions = missionsSource.map((m) => {
    if (m.claimed) return m;
    let nextProgress = m.progress;
    if (m.kind === 'score') {
      nextProgress = Math.max(m.progress, score);
    } else if (m.kind === 'perfects_run') {
      nextProgress = Math.max(m.progress, perfects);
    } else if (m.kind === 'combo') {
      nextProgress = Math.max(m.progress, maxCombo);
    } else if (m.kind === 'blitz_play' && mode === 'blitz') {
      nextProgress = Math.min(m.target, m.progress + 1);
    } else if (m.kind === 'total_floors') {
      nextProgress = Math.min(m.target, m.progress + score);
    }
    return {
      ...m,
      progress: Math.min(m.target, nextProgress),
    };
  });

  const updated: PlayerProfile = {
    ...profile,
    sparks: profile.sparks + earnedSparks,
    totalRuns: profile.totalRuns + 1,
    totalFloors: profile.totalFloors + score,
    missionDate: today,
    missions: updatedMissions,
  };
  saveProfile(updated);
  return updated;
}

export function countClaimableMissions(profile: PlayerProfile): number {
  return profile.missions.filter((m) => !m.claimed && m.progress >= m.target).length;
}
