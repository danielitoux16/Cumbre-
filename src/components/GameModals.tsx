import React, { useState } from 'react';
import {
  Check,
  Gift,
  Lock,
  PlaySquare,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FREE_SPARKS_AD_REWARD, REMOVE_ADS_PRICE_LABEL, TOWER_THEMES } from '../game/catalog';
import { canClaimDailyGift, getNextDailyGiftReward } from '../game/economy';
import { AdRequestState, PlayerProfile, RunRecord, ThemeId } from '../game/types';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, subtitle, onClose, children }: ModalShellProps) {
  return (
    <section
      className="animate-soft-settle fixed inset-0 z-30 flex items-center justify-center bg-[#0f172a]/45 px-4 backdrop-blur-sm"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
      onClick={onClose}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-sm flex-col rounded-2xl bg-[#141f2e]/95 p-6 text-white shadow-2xl backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold leading-tight">{title}</h2>
            {subtitle && <p className="mt-1 text-xs font-medium text-white/60">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 overflow-y-auto pr-0.5">{children}</div>
      </div>
    </section>
  );
}

interface ShopModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onBuyTheme: (themeId: ThemeId, cost: number) => void;
  onWatchFreeSparks: () => void;
  onPurchaseRemoveAds: () => void;
}

export function ShopModal({
  profile,
  onClose,
  onSelectTheme,
  onBuyTheme,
  onWatchFreeSparks,
  onPurchaseRemoveAds,
}: ShopModalProps) {
  return (
    <ModalShell
      title="Tienda"
      subtitle={`Saldo actual: ${profile.sparks} Chispas`}
      onClose={onClose}
    >
      {/* Rewarded Ad for Free Sparks */}
      <button
        type="button"
        onClick={onWatchFreeSparks}
        className="flex w-full items-center justify-between rounded-xl bg-amber-400/16 px-4 py-3 text-left transition-colors hover:bg-amber-400/24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        <div className="flex items-center gap-3">
          <PlaySquare className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-white">+{FREE_SPARKS_AD_REWARD} Chispas gratis</div>
            <div className="text-xs text-white/65">Ver anuncio bonificado</div>
          </div>
        </div>
        <span className="text-xs font-semibold text-amber-300">Ver</span>
      </button>

      {/* Tower Themes List */}
      <div className="mt-5">
        <div className="mb-2 text-xs font-semibold text-white/55">Estilos de torre</div>
        <div className="divide-y divide-white/10">
          {TOWER_THEMES.map((theme) => {
            const unlocked = profile.unlockedThemes.includes(theme.id);
            const selected = profile.selectedTheme === theme.id;
            const canAfford = profile.sparks >= theme.cost;

            return (
              <div key={theme.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  {/* Minimal 3-facet architectural color swatch */}
                  <div className="flex h-9 w-9 shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
                    <span className="h-full flex-1" style={{ backgroundColor: theme.swatchHex[0] }} />
                    <span className="h-full flex-1" style={{ backgroundColor: theme.swatchHex[1] }} />
                    <span className="h-full flex-1" style={{ backgroundColor: theme.swatchHex[2] }} />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">{theme.name}</div>
                    <div className="text-xs text-white/55">{theme.subtitle}</div>
                  </div>
                </div>

                {selected ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-300">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Activo
                  </span>
                ) : unlocked ? (
                  <button
                    type="button"
                    onClick={() => onSelectTheme(theme.id)}
                    className="h-9 shrink-0 rounded-lg bg-white/12 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Usar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onBuyTheme(theme.id, theme.cost)}
                    disabled={!canAfford}
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      canAfford
                        ? 'bg-white text-[#141f2e] hover:bg-white/90'
                        : 'cursor-not-allowed bg-white/8 text-white/40'
                    }`}
                  >
                    {canAfford ? (
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    )}
                    {theme.cost}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Non-Consumable Remove Ads Purchase */}
      <div className="mt-5 border-t border-white/10 pt-4">
        {profile.removeAds ? (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Anuncios intersticiales desactivados</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onPurchaseRemoveAds}
            className="flex w-full items-center justify-between rounded-xl bg-white/10 px-4 py-3 text-left transition-colors hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <div>
              <div className="text-sm font-semibold text-white">Sin anuncios</div>
              <div className="text-xs text-white/60">Quita intersticiales · Pago único</div>
            </div>
            <span className="tabular-nums text-sm font-semibold text-white">
              {REMOVE_ADS_PRICE_LABEL}
            </span>
          </button>
        )}
      </div>
    </ModalShell>
  );
}

interface MissionsModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onClaimDailyGift: () => void;
  onClaimMission: (missionId: string) => void;
}

export function MissionsModal({
  profile,
  onClose,
  onClaimDailyGift,
  onClaimMission,
}: MissionsModalProps) {
  const giftAvailable = canClaimDailyGift(profile);
  const { reward: nextGiftReward, nextStreak } = getNextDailyGiftReward(profile);

  return (
    <ModalShell
      title="Retos de hoy"
      subtitle={`Racha diaria: ${profile.dailyStreak} ${profile.dailyStreak === 1 ? 'día' : 'días'}`}
      onClose={onClose}
    >
      {/* Daily Check-In Gift */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/8 px-4 py-3">
        <div className="flex items-center gap-3">
          <Gift
            className={`h-5 w-5 shrink-0 ${giftAvailable ? 'text-amber-300' : 'text-white/40'}`}
            aria-hidden="true"
          />
          <div>
            <div className="text-sm font-semibold text-white">
              {giftAvailable ? `Regalo del día ${nextStreak}` : 'Regalo diario cobrado'}
            </div>
            <div className="text-xs text-white/60 tabular-nums">
              {giftAvailable ? `+${nextGiftReward} Chispas disponibles` : 'Vuelve mañana para seguir la racha'}
            </div>
          </div>
        </div>
        {giftAvailable && (
          <button
            type="button"
            onClick={onClaimDailyGift}
            className="h-9 shrink-0 rounded-lg bg-amber-400 px-3 text-xs font-semibold text-[#141f2e] transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            Cobrar
          </button>
        )}
      </div>

      {/* Rotating Daily Missions */}
      <div className="mt-5 divide-y divide-white/10">
        {profile.missions.map((mission) => {
          const pct = Math.min(100, Math.round((mission.progress / mission.target) * 100));
          const ready = !mission.claimed && mission.progress >= mission.target;

          return (
            <div key={mission.id} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{mission.title}</div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        mission.claimed
                          ? 'bg-emerald-400'
                          : ready
                          ? 'bg-amber-300'
                          : 'bg-white/65'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-white/55 tabular-nums">
                    <span>
                      {mission.progress}/{mission.target}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>+{mission.reward} Chispas</span>
                  </div>
                </div>

                {mission.claimed ? (
                  <span className="inline-flex shrink-0 items-center gap-1 pt-0.5 text-xs font-semibold text-emerald-300">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Hecho
                  </span>
                ) : ready ? (
                  <button
                    type="button"
                    onClick={() => onClaimMission(mission.id)}
                    className="h-9 shrink-0 rounded-lg bg-white px-3 text-xs font-semibold text-[#141f2e] transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Cobrar
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
}

interface RecordsModalProps {
  history: RunRecord[];
  onClose: () => void;
}

export function RecordsModal({ history, onClose }: RecordsModalProps) {
  return (
    <ModalShell title="Mejores marcas" subtitle="Tus 5 partidas más altas" onClose={onClose}>
      <div className="divide-y divide-white/10">
        {history.map((run, idx) => (
          <div key={run.id} className="flex items-center justify-between py-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="tabular-nums w-5 text-xs font-semibold text-white/50">{idx + 1}</span>
              <div className="flex flex-col">
                <span className="font-semibold text-white">
                  {run.mode === 'classic' ? 'Clásico' : 'Contrarreloj'}
                </span>
                <span className="text-xs text-white/60">
                  {run.altitudeLabel} · {run.perfects} perf.
                </span>
              </div>
            </div>
            <span className="font-display tabular-nums text-xl font-bold text-amber-300">
              {run.score}
            </span>
          </div>
        ))}
      </div>
    </ModalShell>
  );
}

interface SettingsModalProps {
  profile: PlayerProfile;
  muted: boolean;
  onClose: () => void;
  onToggleMute: () => void;
  onToggleHaptics: () => void;
  onToggleAdConsent: () => void;
  onRestorePurchases: () => void;
  onResetProgress: () => void;
}

export function SettingsModal({
  profile,
  muted,
  onClose,
  onToggleMute,
  onToggleHaptics,
  onToggleAdConsent,
  onRestorePurchases,
  onResetProgress,
}: SettingsModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <ModalShell title="Ajustes" subtitle="Preferencias y privacidad" onClose={onClose}>
      <div className="divide-y divide-white/10">
        <button
          type="button"
          onClick={onToggleMute}
          className="flex w-full items-center justify-between py-3.5 text-left"
        >
          <div className="flex items-center gap-3">
            {muted ? (
              <VolumeX className="h-4.5 w-4.5 text-white/60" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4.5 w-4.5 text-white" aria-hidden="true" />
            )}
            <span className="text-sm font-medium text-white">Sonido</span>
          </div>
          <span className="text-xs font-semibold text-white/75">
            {muted ? 'Silenciado' : 'Activo'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleHaptics}
          className="flex w-full items-center justify-between py-3.5 text-left"
        >
          <div className="flex items-center gap-3">
            <Vibrate className="h-4.5 w-4.5 text-white" aria-hidden="true" />
            <span className="text-sm font-medium text-white">Vibración háptica</span>
          </div>
          <span className="text-xs font-semibold text-white/75">
            {profile.hapticsEnabled ? 'Activa' : 'Desactivada'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleAdConsent}
          className="flex w-full items-center justify-between py-3.5 text-left"
        >
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-4.5 w-4.5 text-white" aria-hidden="true" />
            <div>
              <div className="text-sm font-medium text-white">Anuncios personalizados</div>
              <div className="text-xs text-white/55">Consentimiento GDPR / UMP</div>
            </div>
          </div>
          <span className="text-xs font-semibold text-white/75">
            {profile.personalizedAdsConsent === false ? 'No' : 'Sí'}
          </span>
        </button>
      </div>

      <div className="mt-4 rounded-xl bg-white/6 px-4 py-3 text-xs text-white/70">
        <div className="flex items-center justify-between">
          <span>Partidas jugadas</span>
          <span className="tabular-nums font-semibold text-white">{profile.totalRuns}</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          <span>Pisos acumulados</span>
          <span className="tabular-nums font-semibold text-white">{profile.totalFloors}</span>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={onRestorePurchases}
          className="h-10 w-full rounded-xl bg-white/10 text-xs font-semibold text-white transition-colors hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Restaurar compras
        </button>

        {confirmReset ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                onResetProgress();
              }}
              className="h-10 flex-1 rounded-xl bg-rose-500/85 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
            >
              Confirmar borrado
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="h-10 rounded-xl bg-white/10 px-4 text-xs font-medium text-white/80 hover:bg-white/16"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-white/60 transition-colors hover:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reiniciar progreso local</span>
          </button>
        )}
      </div>
    </ModalShell>
  );
}

interface AdPreviewModalProps {
  ad: AdRequestState;
  onComplete: () => void;
  onDismissEarly: () => void;
}

export function AdPreviewModal({ ad, onComplete, onDismissEarly }: AdPreviewModalProps) {
  if (!ad.active || !ad.placement) return null;

  const isInterstitial = ad.placement === 'interstitial';
  const progress = Math.min(100, Math.round(((ad.totalSeconds - ad.secondsRemaining) / Math.max(1, ad.totalSeconds)) * 100));

  return (
    <section
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090f19] px-6 text-center text-white"
      style={{
        paddingTop: 'max(1.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="flex w-full max-w-sm flex-col items-center">
        <div className="text-xs font-semibold tracking-wide text-amber-300">{ad.label}</div>

        <h3 className="font-display mt-3 text-3xl font-semibold">
          {ad.rewardReady
            ? isInterstitial
              ? 'Anuncio finalizado'
              : 'Recompensa lista'
            : 'Vista previa de anuncio'}
        </h3>

        <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/65">
          {ad.rewardReady
            ? 'Ya puedes cerrar para continuar con tu recompensa.'
            : 'En la versión APK / App Store aquí se reproduce automáticamente tu bloque real de Google AdMob.'}
        </p>

        <div className="mt-7 w-full">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-amber-300 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2 text-xs font-medium text-white/60 tabular-nums">
            {ad.rewardReady
              ? 'Completado'
              : `Disponible en ${Math.max(1, Math.ceil(ad.secondsRemaining))} s`}
          </div>
        </div>

        <div className="mt-8 flex w-full flex-col gap-2.5">
          <button
            type="button"
            disabled={!ad.rewardReady}
            onClick={onComplete}
            className={`h-12 w-full rounded-xl text-sm font-semibold transition-colors ${
              ad.rewardReady
                ? 'bg-white text-[#090f19] hover:bg-white/90'
                : 'cursor-not-allowed bg-white/12 text-white/40'
            }`}
          >
            {isInterstitial ? 'Continuar' : 'Reclamar recompensa'}
          </button>

          {!ad.rewardReady && !isInterstitial && (
            <button
              type="button"
              onClick={onDismissEarly}
              className="h-10 w-full rounded-xl text-xs font-medium text-white/55 transition-colors hover:text-white/85"
            >
              Cerrar sin recompensa
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
