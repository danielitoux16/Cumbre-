import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gift,
  Pause,
  Play,
  PlaySquare,
  RotateCcw,
  Settings,
  Share2,
  Sparkles,
  Store,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AdPreviewModal,
  MissionsModal,
  RecordsModal,
  SettingsModal,
  ShopModal,
} from './components/GameModals';
import { FREE_SPARKS_AD_REWARD } from './game/catalog';
import {
  applyRunToProfile,
  canClaimDailyGift,
  claimDailyGift,
  countClaimableMissions,
  loadProfile,
  resetAllLocalData,
  saveProfile,
} from './game/economy';
import { CumbreEngine, RunFinishPayload } from './game/engine';
import { hapticsEngine } from './game/haptics';
import {
  getAdPreviewConfig,
  shouldTriggerInterstitial,
  showNativeInterstitialIfAvailable,
  showNativeRewardedAdIfAvailable,
} from './game/monetization';
import { soundEngine } from './game/sound';
import { loadMutedPref, loadRunHistory, saveMutedPref } from './game/storage';
import {
  AdPlacement,
  AdRequestState,
  GameMode,
  HudSnapshot,
  PlayerProfile,
  RunRecord,
  ThemeId,
} from './game/types';

type ActiveModal = 'none' | 'shop' | 'missions' | 'records' | 'settings';

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  mode: 'classic',
  score: 0,
  bestScore: 0,
  combo: 0,
  maxCombo: 0,
  perfects: 0,
  timeLeft: 30,
  biomeName: 'Alba',
  isNewRecord: false,
  hasPassedRecord: false,
  endReason: null,
  reviveUsed: false,
  lastRunSparks: 0,
};

const CLOSED_AD: AdRequestState = {
  active: false,
  placement: null,
  secondsRemaining: 0,
  totalSeconds: 0,
  rewardReady: false,
  label: '',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CumbreEngine | null>(null);
  const gameOverAtRef = useRef<number>(0);
  const profileRef = useRef<PlayerProfile>(loadProfile());
  const adTimerRef = useRef<number | null>(null);
  const pendingInterstitialActionRef = useRef<(() => void) | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    const initial = loadProfile();
    profileRef.current = initial;
    hapticsEngine.setEnabled(initial.hapticsEnabled);
    return initial;
  });
  const [history, setHistory] = useState<RunRecord[]>(() => loadRunHistory());
  const [muted, setMuted] = useState<boolean>(() => {
    const initial = loadMutedPref();
    soundEngine.setMuted(initial);
    return initial;
  });
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [doubledThisRun, setDoubledThisRun] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [adState, setAdState] = useState<AdRequestState>(CLOSED_AD);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2400);
  }, []);

  const commitProfile = useCallback((next: PlayerProfile) => {
    profileRef.current = next;
    saveProfile(next);
    setProfile(next);
  }, []);

  const clearAdTimer = useCallback(() => {
    if (adTimerRef.current !== null) {
      window.clearInterval(adTimerRef.current);
      adTimerRef.current = null;
    }
  }, []);

  // Boot the 2.5D canvas game engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleRunFinished = (payload: RunFinishPayload) => {
      setDoubledThisRun(false);
      const updated = applyRunToProfile(
        profileRef.current,
        payload.score,
        payload.mode,
        payload.perfects,
        payload.maxCombo,
        payload.sparksEarned
      );
      profileRef.current = updated;
      setProfile(updated);
    };

    const engine = new CumbreEngine(
      canvas,
      (snapshot) => {
        setHud((prev) => {
          if (snapshot.state === 'GAME_OVER' && prev.state !== 'GAME_OVER') {
            gameOverAtRef.current = performance.now();
          }
          return snapshot;
        });
      },
      (records) => setHistory(records),
      handleRunFinished,
      profileRef.current.selectedTheme
    );

    engineRef.current = engine;
    engine.start();

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      clearAdTimer();
      engine.destroy();
      engineRef.current = null;
    };
  }, [clearAdTimer]);

  // Trigger a rewarded or interstitial ad (native AdMob on APK/IPA, honest preview on web)
  const triggerAd = useCallback(
    async (placement: AdPlacement, onReward?: () => void) => {
      if (placement === 'interstitial') {
        const res = await showNativeInterstitialIfAvailable().catch(() => 'fallback');
        if (res === 'shown') {
          onReward?.();
          return;
        }
      } else {
        const res = await showNativeRewardedAdIfAvailable().catch(() => 'fallback');
        if (res === 'shown') {
          onReward?.();
          return;
        }
      }

      const cfg = getAdPreviewConfig(placement);
      pendingInterstitialActionRef.current = onReward ?? null;
      clearAdTimer();

      setAdState({
        active: true,
        placement,
        secondsRemaining: cfg.seconds,
        totalSeconds: cfg.seconds,
        rewardReady: false,
        label: cfg.label,
      });

      const startAt = Date.now();
      adTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startAt) / 1000;
        const left = Math.max(0, cfg.seconds - elapsed);
        if (left <= 0) {
          clearAdTimer();
          setAdState((prev) => ({ ...prev, secondsRemaining: 0, rewardReady: true }));
        } else {
          setAdState((prev) => ({ ...prev, secondsRemaining: left }));
        }
      }, 120);
    },
    [clearAdTimer]
  );

  const handleCompleteAd = useCallback(() => {
    const action = pendingInterstitialActionRef.current;
    pendingInterstitialActionRef.current = null;
    clearAdTimer();
    setAdState(CLOSED_AD);
    action?.();
  }, [clearAdTimer]);

  const handleDismissAdEarly = useCallback(() => {
    pendingInterstitialActionRef.current = null;
    clearAdTimer();
    setAdState(CLOSED_AD);
  }, [clearAdTimer]);

  // Global keyboard controls (disabled while modal or ad preview is active)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || adState.active) return;
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          saveMutedPref(next);
          return next;
        });
        return;
      }

      if (e.code === 'Escape') {
        if (activeModal !== 'none') {
          setActiveModal('none');
          return;
        }
        engine.togglePause();
        return;
      }

      if (activeModal !== 'none') return;

      if (e.code === 'KeyP') {
        engine.togglePause();
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        if (hud.state === 'PLAYING') {
          e.preventDefault();
          engine.handleAction();
        } else if (hud.state === 'GAME_OVER') {
          if (performance.now() - gameOverAtRef.current > 360) {
            e.preventDefault();
            engine.startGame();
          }
        } else if (hud.state === 'PAUSED') {
          e.preventDefault();
          engine.togglePause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.state, activeModal, adState.active]);

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (activeModal !== 'none' || adState.active) return;
      if (hud.state === 'PLAYING') {
        engineRef.current?.handleAction();
      }
    },
    [hud.state, activeModal, adState.active]
  );

  const handleToggleMute = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      saveMutedPref(next);
      return next;
    });
  }, []);

  const handleToggleHaptics = useCallback(() => {
    const next = !profileRef.current.hapticsEnabled;
    hapticsEngine.setEnabled(next);
    if (next) hapticsEngine.light();
    commitProfile({ ...profileRef.current, hapticsEnabled: next });
  }, [commitProfile]);

  const handleToggleAdConsent = useCallback(() => {
    const current = profileRef.current.personalizedAdsConsent !== false;
    commitProfile({ ...profileRef.current, personalizedAdsConsent: !current });
    showToast(!current ? 'Anuncios personalizados activados' : 'Anuncios no personalizados');
  }, [commitProfile, showToast]);

  const handleSelectMode = useCallback((mode: GameMode) => {
    engineRef.current?.setMode(mode);
  }, []);

  const handleStartGame = useCallback(() => {
    setActiveModal('none');
    setDoubledThisRun(false);
    engineRef.current?.startGame();
  }, []);

  const handleRestartFromGameOver = useCallback(() => {
    if (shouldTriggerInterstitial(profileRef.current.removeAds, hud.score)) {
      triggerAd('interstitial', () => {
        setDoubledThisRun(false);
        engineRef.current?.startGame();
      });
      return;
    }
    setDoubledThisRun(false);
    engineRef.current?.startGame();
  }, [hud.score, triggerAd]);

  const handleTogglePause = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    engineRef.current?.togglePause();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setActiveModal('none');
    engineRef.current?.returnToTitle();
  }, []);

  const handleRevive = useCallback(() => {
    triggerAd('revive', () => {
      engineRef.current?.revive();
    });
  }, [triggerAd]);

  const handleDoubleSparks = useCallback(() => {
    if (doubledThisRun || hud.lastRunSparks <= 0) return;
    const bonus = hud.lastRunSparks;
    triggerAd('double_sparks', () => {
      setDoubledThisRun(true);
      commitProfile({
        ...profileRef.current,
        sparks: profileRef.current.sparks + bonus,
      });
      showToast(`+${bonus} Chispas extra`);
    });
  }, [doubledThisRun, hud.lastRunSparks, triggerAd, commitProfile, showToast]);

  const handleWatchFreeSparks = useCallback(() => {
    triggerAd('free_sparks', () => {
      commitProfile({
        ...profileRef.current,
        sparks: profileRef.current.sparks + FREE_SPARKS_AD_REWARD,
      });
      showToast(`+${FREE_SPARKS_AD_REWARD} Chispas recibidas`);
    });
  }, [triggerAd, commitProfile, showToast]);

  const handleSelectTheme = useCallback(
    (themeId: ThemeId) => {
      engineRef.current?.setTheme(themeId);
      commitProfile({ ...profileRef.current, selectedTheme: themeId });
      hapticsEngine.light();
    },
    [commitProfile]
  );

  const handleBuyTheme = useCallback(
    (themeId: ThemeId, cost: number) => {
      if (profileRef.current.sparks < cost) return;
      if (profileRef.current.unlockedThemes.includes(themeId)) return;
      engineRef.current?.setTheme(themeId);
      commitProfile({
        ...profileRef.current,
        sparks: profileRef.current.sparks - cost,
        unlockedThemes: [...profileRef.current.unlockedThemes, themeId],
        selectedTheme: themeId,
      });
      soundEngine.playMilestone();
      hapticsEngine.milestone();
      showToast('Estilo desbloqueado y activo');
    },
    [commitProfile, showToast]
  );

  const handlePurchaseRemoveAds = useCallback(() => {
    // En la build nativa se conecta a RevenueCat / StoreKit / Google Play Billing
    commitProfile({ ...profileRef.current, removeAds: true });
    soundEngine.playMilestone();
    showToast('Anuncios intersticiales desactivados (vista previa)');
  }, [commitProfile, showToast]);

  const handleRestorePurchases = useCallback(() => {
    showToast(
      profileRef.current.removeAds
        ? 'Compra Sin anuncios restaurada'
        : 'No hay compras previas en este dispositivo'
    );
  }, [showToast]);

  const handleClaimDailyGift = useCallback(() => {
    const { profile: next, reward } = claimDailyGift(profileRef.current);
    if (reward > 0) {
      profileRef.current = next;
      setProfile(next);
      soundEngine.playMilestone();
      hapticsEngine.milestone();
      showToast(`Regalo diario: +${reward} Chispas`);
    }
  }, [showToast]);

  const handleClaimMission = useCallback(
    (missionId: string) => {
      const target = profileRef.current.missions.find((m) => m.id === missionId);
      if (!target || target.claimed || target.progress < target.target) return;
      const updated: PlayerProfile = {
        ...profileRef.current,
        sparks: profileRef.current.sparks + target.reward,
        missions: profileRef.current.missions.map((m) =>
          m.id === missionId ? { ...m, claimed: true } : m
        ),
      };
      commitProfile(updated);
      soundEngine.playMilestone();
      hapticsEngine.perfect(3);
      showToast(`Reto completado: +${target.reward} Chispas`);
    },
    [commitProfile, showToast]
  );

  const handleResetProgress = useCallback(() => {
    const fresh = resetAllLocalData();
    profileRef.current = fresh;
    setProfile(fresh);
    setHistory([]);
    engineRef.current?.setTheme('terracota');
    engineRef.current?.refreshBestScores();
    hapticsEngine.setEnabled(true);
    setActiveModal('none');
    showToast('Progreso local reiniciado');
  }, [showToast]);

  const handleShareScore = useCallback(async () => {
    const text = `He alcanzado ${hud.score} pisos (${hud.biomeName}) en Cumbre. ¿Puedes superarlo?`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Cumbre', text });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast('Puntuación copiada al portapapeles');
      }
    } catch {
      // User cancelled share sheet
    }
  }, [hud.score, hud.biomeName, showToast]);

  const isLightSky = hud.score < 26 && hud.state !== 'GAME_OVER';
  const hudPrimaryText = isLightSky ? 'text-[#182230]' : 'text-white';
  const hudMutedText = isLightSky ? 'text-[#182230]/70' : 'text-white/75';
  const hudIconBtn = isLightSky
    ? 'bg-[#182230]/10 text-[#182230] hover:bg-[#182230]/18'
    : 'bg-white/14 text-white hover:bg-white/24';

  const modeLabel = hud.mode === 'classic' ? 'Clásico' : 'Contrarreloj';
  const isUrgentTime = hud.mode === 'blitz' && hud.timeLeft <= 6 && hud.state === 'PLAYING';
  const claimableCount =
    countClaimableMissions(profile) + (canClaimDailyGift(profile) ? 1 : 0);

  return (
    <main className="relative h-full w-full overflow-hidden">
      {/* Full-viewport 2.5D Isometric Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        className={`block h-full w-full touch-none ${
          hud.state === 'PLAYING' ? 'cursor-pointer' : 'cursor-default'
        }`}
        aria-label="Tablero del juego Cumbre"
      />

      {/* Safe-Area Top Utility Bar */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 sm:px-6"
        style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto flex items-center gap-2">
          {hud.state === 'PLAYING' || hud.state === 'PAUSED' ? (
            <button
              type="button"
              onClick={handleTogglePause}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${hudIconBtn}`}
              aria-label={hud.state === 'PAUSED' ? 'Reanudar partida' : 'Pausar partida'}
            >
              {hud.state === 'PAUSED' ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveModal('shop')}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#162130]/10 px-3.5 text-sm font-semibold tabular-nums text-[#162130] backdrop-blur-sm transition-colors hover:bg-[#162130]/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162130]"
              aria-label="Abrir tienda de estilos"
            >
              <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span>{profile.sparks}</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {hud.state === 'TITLE_MENU' && (
            <button
              type="button"
              onClick={() => setActiveModal('settings')}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162130] ${hudIconBtn}`}
              aria-label="Ajustes y privacidad"
            >
              <Settings className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMute}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${hudIconBtn}`}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Active Playing HUD */}
      {(hud.state === 'PLAYING' || hud.state === 'PAUSED') && (
        <header
          className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center text-center"
          style={{ paddingTop: 'max(1.75rem, calc(env(safe-area-inset-top) + 0.75rem))' }}
        >
          <div
            className={`font-display tabular-nums text-[clamp(3.25rem,8vw,5.25rem)] font-bold leading-none tracking-tight transition-colors duration-300 ${hudPrimaryText}`}
            style={{
              textShadow: isLightSky
                ? '0 2px 14px rgba(255,255,255,0.35)'
                : '0 4px 18px rgba(0,0,0,0.32)',
            }}
          >
            {hud.score}
          </div>

          <div
            className={`mt-2 flex items-center gap-2 text-xs font-medium tracking-wide sm:text-sm ${hudMutedText}`}
          >
            {hud.mode === 'blitz' ? (
              <>
                <span className={`tabular-nums font-semibold ${isUrgentTime ? 'text-amber-300' : ''}`}>
                  {hud.timeLeft.toFixed(1)} s
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : (
              <>
                <span>{hud.biomeName}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="tabular-nums">Récord {hud.bestScore}</span>
          </div>

          {hud.combo >= 2 && (
            <div
              className="animate-record-pop mt-1.5 text-xs font-semibold tracking-wide text-amber-300 sm:text-sm"
              style={{ textShadow: '0 2px 8px rgba(0,0,0,0.32)' }}
            >
              Racha perfecta x{hud.combo}
            </div>
          )}

          {hud.score === 0 && hud.state === 'PLAYING' && (
            <p className={`mt-4 text-xs font-medium tracking-wide opacity-80 sm:text-sm ${hudMutedText}`}>
              Toca o pulsa Espacio para soltar el bloque
            </p>
          )}
        </header>
      )}

      {/* Title Screen Overlay */}
      {hud.state === 'TITLE_MENU' && activeModal === 'none' && (
        <section
          className="animate-soft-settle fixed inset-0 z-10 flex flex-col items-center justify-between px-6 text-center"
          style={{
            paddingTop: 'max(4.75rem, calc(env(safe-area-inset-top) + 3.5rem))',
            paddingBottom: 'max(2.25rem, calc(env(safe-area-inset-bottom) + 1.5rem))',
          }}
        >
          <div className="flex max-w-md flex-col items-center">
            <h1
              className="font-display text-[clamp(3.75rem,11vw,6.25rem)] font-bold leading-[0.95] tracking-tight text-[#162130]"
              style={{ textShadow: '0 2px 24px rgba(255,248,236,0.45)', textWrap: 'balance' }}
            >
              Cumbre
            </h1>
            <p className="mt-3 max-w-xs text-sm font-medium leading-relaxed text-[#162130]/75 sm:text-base">
              Apila con precisión, desbloquea estilos y escala hasta las estrellas.
            </p>
          </div>

          <div className="flex w-full max-w-xs flex-col items-center gap-3.5">
            {/* Segmented Mode Control */}
            <div
              className="flex w-full items-center gap-1 rounded-xl bg-[#162130]/12 p-1 backdrop-blur-md"
              role="tablist"
              aria-label="Modo de juego"
            >
              <button
                type="button"
                role="tab"
                aria-selected={hud.mode === 'classic'}
                onClick={() => handleSelectMode('classic')}
                className={`flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162130] ${
                  hud.mode === 'classic'
                    ? 'bg-white text-[#162130] shadow-sm'
                    : 'text-[#162130]/75 hover:text-[#162130]'
                }`}
              >
                Clásico
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hud.mode === 'blitz'}
                onClick={() => handleSelectMode('blitz')}
                className={`flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162130] ${
                  hud.mode === 'blitz'
                    ? 'bg-white text-[#162130] shadow-sm'
                    : 'text-[#162130]/75 hover:text-[#162130]'
                }`}
              >
                Contrarreloj
              </button>
            </div>

            <button
              type="button"
              onClick={handleStartGame}
              className="inline-flex h-13 w-full items-center justify-center rounded-xl bg-[#162130] px-8 text-base font-semibold text-white shadow-lg shadow-[#162130]/20 transition-transform duration-150 hover:bg-[#1f2e42] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162130]"
            >
              Jugar
            </button>

            <div className="flex items-center gap-2 text-xs font-medium text-[#162130]/75">
              <span className="tabular-nums">
                {hud.mode === 'classic' ? 'Sin límite de tiempo' : '30 s · +1,5 s por perfecto'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Récord {hud.bestScore}</span>
            </div>

            {/* Clean Typography Navigation Row for Retention & Economy */}
            <nav
              aria-label="Opciones principales"
              className="mt-1 flex items-center justify-center gap-5 text-xs font-semibold text-[#162130]/85"
            >
              <button
                type="button"
                onClick={() => setActiveModal('shop')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#162130] hover:underline"
              >
                <Store className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tienda</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('missions')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#162130] hover:underline"
              >
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Retos{claimableCount > 0 ? ` (${claimableCount})` : ''}
                </span>
              </button>

              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveModal('records')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap underline-offset-4 transition-colors hover:text-[#162130] hover:underline"
                >
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Marcas</span>
                </button>
              )}
            </nav>
          </div>
        </section>
      )}

      {/* Pause Overlay */}
      {hud.state === 'PAUSED' && (
        <section className="animate-soft-settle fixed inset-0 z-20 flex items-center justify-center bg-[#0f172a]/32 px-4 backdrop-blur-sm">
          <div className="flex w-full max-w-xs flex-col items-center rounded-2xl bg-[#152030]/92 p-6 text-center text-white shadow-2xl backdrop-blur-md">
            <h2 className="font-display text-3xl font-bold">Pausa</h2>
            <p className="mt-1 text-sm text-white/70 tabular-nums">
              {modeLabel} · {hud.score} pisos
            </p>
            <div className="mt-6 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="h-12 w-full rounded-xl bg-white text-sm font-semibold text-[#152030] transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={handleStartGame}
                className="h-11 w-full rounded-xl bg-white/12 text-sm font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Reiniciar
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="h-11 w-full rounded-xl text-sm font-medium text-white/75 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Inicio
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Game Over Overlay with Rewarded Ad Revive, x2 Sparks, and Share */}
      {hud.state === 'GAME_OVER' && !adState.active && (
        <section
          className="animate-soft-settle fixed inset-0 z-20 flex flex-col items-center justify-end px-4"
          style={{ paddingBottom: 'max(1.5rem, calc(env(safe-area-inset-bottom) + 1rem))' }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111b2a]/90 p-6 text-center text-white shadow-2xl backdrop-blur-md">
            <p className="text-xs font-semibold tracking-wide text-amber-300">
              {hud.isNewRecord
                ? 'Nuevo récord personal'
                : hud.endReason === 'timeout'
                ? 'Tiempo agotado'
                : 'Fin de partida'}
            </p>

            <div className="font-display tabular-nums mt-1 text-6xl font-bold leading-none text-white">
              {hud.score}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-medium text-white/75">
              <span>{hud.biomeName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Récord {hud.bestScore}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{hud.perfects} perfectos</span>
              {hud.lastRunSparks > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-semibold text-amber-300">
                    +{doubledThisRun ? hud.lastRunSparks * 2 : hud.lastRunSparks} Chispas
                  </span>
                </>
              )}
            </div>

            {/* Rewarded Ad Actions (Revive once + Double Sparks once) */}
            {(hud.score >= 1 && !hud.reviveUsed) || (hud.lastRunSparks > 0 && !doubledThisRun) ? (
              <div className="mt-4 flex flex-col gap-2">
                {hud.score >= 1 && !hud.reviveUsed && (
                  <button
                    type="button"
                    onClick={handleRevive}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-semibold text-[#111b2a] transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                  >
                    <PlaySquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Continuar partida · Ver anuncio</span>
                  </button>
                )}

                {hud.lastRunSparks > 0 && !doubledThisRun && (
                  <button
                    type="button"
                    onClick={handleDoubleSparks}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-xs font-semibold text-amber-200 transition-colors hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">
                      Duplicar Chispas (+{hud.lastRunSparks}) · Ver anuncio
                    </span>
                  </button>
                )}
              </div>
            ) : null}

            {/* Primary Restart + Share + Title */}
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleRestartFromGameOver}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 text-sm font-semibold text-[#111b2a] transition-transform duration-150 hover:bg-white/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Jugar de nuevo</span>
              </button>

              <button
                type="button"
                onClick={handleShareScore}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                aria-label="Compartir puntuación"
                title="Compartir"
              >
                <Share2 className="h-4.5 w-4.5" />
              </button>

              <button
                type="button"
                onClick={handleReturnTitle}
                className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-white/12 px-3.5 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Inicio
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Store, Missions, Records, and Settings Modals */}
      {activeModal === 'shop' && (
        <ShopModal
          profile={profile}
          onClose={() => setActiveModal('none')}
          onSelectTheme={handleSelectTheme}
          onBuyTheme={handleBuyTheme}
          onWatchFreeSparks={handleWatchFreeSparks}
          onPurchaseRemoveAds={handlePurchaseRemoveAds}
        />
      )}

      {activeModal === 'missions' && (
        <MissionsModal
          profile={profile}
          onClose={() => setActiveModal('none')}
          onClaimDailyGift={handleClaimDailyGift}
          onClaimMission={handleClaimMission}
        />
      )}

      {activeModal === 'records' && (
        <RecordsModal history={history} onClose={() => setActiveModal('none')} />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          profile={profile}
          muted={muted}
          onClose={() => setActiveModal('none')}
          onToggleMute={() => handleToggleMute()}
          onToggleHaptics={handleToggleHaptics}
          onToggleAdConsent={handleToggleAdConsent}
          onRestorePurchases={handleRestorePurchases}
          onResetProgress={handleResetProgress}
        />
      )}

      {/* Interactive AdMob Preview / Fallback Screen */}
      <AdPreviewModal
        ad={adState}
        onComplete={handleCompleteAd}
        onDismissEarly={handleDismissAdEarly}
      />

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-soft-settle pointer-events-none fixed inset-x-0 top-18 z-40 flex justify-center px-4"
        >
          <div className="rounded-full bg-[#111b2a]/90 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-sm">
            {toast}
          </div>
        </div>
      )}
    </main>
  );
}
