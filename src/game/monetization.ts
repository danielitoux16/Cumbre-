import { AdPlacement } from './types';

// Reemplaza estos IDs de prueba por tus Ad Unit IDs reales de Google AdMob
// antes de compilar el .aab (Google Play) o .ipa (App Store).
export const AD_UNIT_IDS = {
  android: {
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
  },
  ios: {
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
  },
};

export const INTERSTITIAL_EVERY_RUNS = 3;
export const INTERSTITIAL_COOLDOWN_MS = 60_000;

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      AdMob?: {
        initialize?: (opts: unknown) => Promise<void>;
        prepareRewardVideoAd?: (opts: unknown) => Promise<void>;
        showRewardVideoAd?: () => Promise<unknown>;
        prepareInterstitial?: (opts: unknown) => Promise<void>;
        showInterstitial?: () => Promise<void>;
      };
    };
  };
}

let completedRunsSinceAd = 0;
let lastInterstitialTimestamp = 0;

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function getNativeAdMobPlugin() {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.AdMob ?? null;
}

export function shouldTriggerInterstitial(removeAds: boolean, score: number): boolean {
  if (removeAds) return false;
  if (score < 3) return false; // Never punish an accidental instant miss
  completedRunsSinceAd += 1;
  const now = Date.now();
  const cooldownReady = now - lastInterstitialTimestamp >= INTERSTITIAL_COOLDOWN_MS;
  if (completedRunsSinceAd >= INTERSTITIAL_EVERY_RUNS && cooldownReady) {
    completedRunsSinceAd = 0;
    lastInterstitialTimestamp = now;
    return true;
  }
  return false;
}

export function getAdPreviewConfig(placement: AdPlacement): { seconds: number; label: string } {
  switch (placement) {
    case 'revive':
      return { seconds: 5, label: 'Anuncio bonificado · Segunda oportunidad' };
    case 'double_sparks':
      return { seconds: 4, label: 'Anuncio bonificado · Chispas x2' };
    case 'free_sparks':
      return { seconds: 5, label: 'Anuncio bonificado · +50 Chispas' };
    case 'interstitial':
      return { seconds: 3, label: 'Anuncio intersticial' };
  }
}

export async function showNativeRewardedAdIfAvailable(): Promise<'shown' | 'fallback'> {
  const admob = getNativeAdMobPlugin();
  if (!admob?.prepareRewardVideoAd || !admob?.showRewardVideoAd) {
    return 'fallback';
  }
  const cap = (window as CapacitorWindow).Capacitor;
  const platform = cap?.getPlatform?.() === 'ios' ? 'ios' : 'android';
  await admob.prepareRewardVideoAd({
    adId: AD_UNIT_IDS[platform].rewarded,
    isTesting: true,
  });
  await admob.showRewardVideoAd();
  return 'shown';
}

export async function showNativeInterstitialIfAvailable(): Promise<'shown' | 'fallback'> {
  const admob = getNativeAdMobPlugin();
  if (!admob?.prepareInterstitial || !admob?.showInterstitial) {
    return 'fallback';
  }
  const cap = (window as CapacitorWindow).Capacitor;
  const platform = cap?.getPlatform?.() === 'ios' ? 'ios' : 'android';
  await admob.prepareInterstitial({
    adId: AD_UNIT_IDS[platform].interstitial,
    isTesting: true,
  });
  await admob.showInterstitial();
  return 'shown';
}
