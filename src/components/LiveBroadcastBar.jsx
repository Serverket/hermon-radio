/* eslint-disable react/prop-types */
import {
  CloseIcon,
  FullscreenModeIcon,
  ImageIcon,
  InlineModeIcon,
  LayersIcon,
  PauseIcon,
  PlayIcon,
  RecordDotIcon,
  StopIcon,
  TextIcon,
  UndoIcon,
  VideoCamIcon,
  YouTubeIcon,
} from './Icons';
import { getOverlayDisplayLabel, isVideoOverlayType } from '../utils/vdoUrl';

const TYPE_ICONS = {
  vdoninja: VideoCamIcon,
  youtube: YouTubeIcon,
  image: ImageIcon,
  text: TextIcon,
};

function SourceTypeIcon({ type, className = 'w-3.5 h-3.5' }) {
  const Comp = TYPE_ICONS[type] || VideoCamIcon;
  return <Comp className={className} />;
}

function formatRecTimer(sec = 0) {
  const t = Math.max(0, Number(sec || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Real-time synchronized "Al Aire Ahora" strip, live recording indicator, & "Fuentes recientes" switcher
 * shared across every signed-in admin device (PC 1, PC 2, mobile).
 */
export default function LiveBroadcastBar({
  liveOverlay,
  activeRecording = null,
  recElapsedSec = 0,
  recordingBusy = false,
  busy = false,
  isVertical = false,
  onToggleVisible,
  onTogglePosition,
  onClearCaption,
  onRestorePrevious,
  onRestoreRecent,
  onRemoveRecent,
  onClearRecent,
  onStopAll,
  onStopRecording,
}) {
  const hasContent =
    liveOverlay?.type === 'text' ? Boolean(liveOverlay?.text?.trim()) : Boolean(liveOverlay?.url?.trim());
  const isLive = Boolean(liveOverlay?.visible && hasContent);
  const hasCaption = Boolean(isLive && isVideoOverlayType(liveOverlay?.type) && liveOverlay?.caption?.visible);
  const previousSource = liveOverlay?.previousSource || null;
  const recentSources = Array.isArray(liveOverlay?.recentSources) ? liveOverlay.recentSources : [];

  if (!isLive && !hasContent && !previousSource && recentSources.length === 0 && !activeRecording) {
    return null;
  }

  const activeLabel = getOverlayDisplayLabel(liveOverlay);
  const nextPosition = liveOverlay?.position === 'fullscreen' ? 'inline' : 'fullscreen';
  const showStatusRow = isLive || hasContent || Boolean(previousSource);
  const removableRecentCount = recentSources.filter(
    (src) => !(isLive && liveOverlay.type === src.type && liveOverlay.url === src.url)
  ).length;

  return (
    <div className="glass-inner rounded-2xl p-3 space-y-2.5 border border-amber-500/20 dark:border-amber-400/15">
      {/* Row 1: Active Live Status & 1-Click Remote Controls */}
      {showStatusRow && (
      <div className={`flex gap-2 ${isVertical ? 'flex-col' : 'flex-wrap items-center justify-between'}`}>
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          {isLive ? (
            <span className="badge-emerald-live px-2.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1.5 flex-shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              AL AIRE
            </span>
          ) : hasContent ? (
            <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 flex-shrink-0">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              En pausa
            </span>
          ) : (
            <span className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 flex-shrink-0">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              Origen guardado
            </span>
          )}

          {hasContent && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 min-w-0">
              <span className="accent-icon flex-shrink-0">
                <SourceTypeIcon type={liveOverlay.type} className="w-3.5 h-3.5" />
              </span>
              <span className="truncate max-w-[220px] sm:max-w-[280px]">{activeLabel}</span>
            </span>
          )}

          {hasCaption && (
            <span className="pill-gold-soft px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 flex-shrink-0">
              <LayersIcon className="w-3 h-3" />
              Texto sobre video
            </span>
          )}
        </div>

        {/* Quick Multi-Device Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {hasCaption && (
            <button
              type="button"
              disabled={busy}
              onClick={onClearCaption}
              title="Quitar el versículo o texto que flota sobre el video"
              className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1 disabled:opacity-50"
            >
              <CloseIcon className="w-3 h-3" />
              Quitar texto
            </button>
          )}

          {previousSource && (
            <button
              type="button"
              disabled={busy}
              onClick={onRestorePrevious}
              title={`Recuperar origen anterior: ${previousSource.label}`}
              className="btn-opal-gold px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
            >
              <UndoIcon className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate max-w-[165px]">Volver: {previousSource.label}</span>
            </button>
          )}

          {hasContent && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleVisible(!liveOverlay.visible)}
              title={isLive ? 'Pausar transmisión para oyentes' : 'Reanudar transmisión en vivo'}
              className={`glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 ${
                isLive
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isLive ? <PauseIcon className="w-3 h-3" /> : <PlayIcon className="w-3 h-3" />}
              {isLive ? 'Pausar' : 'Reanudar'}
            </button>
          )}

          {isLive && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onTogglePosition(nextPosition)}
              title={nextPosition === 'fullscreen' ? 'Cambiar a pantalla completa' : 'Cambiar a vista integrada'}
              className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-50"
            >
              {nextPosition === 'fullscreen' ? (
                <FullscreenModeIcon className="w-3 h-3" />
              ) : (
                <InlineModeIcon className="w-3 h-3" />
              )}
              {nextPosition === 'fullscreen' ? 'Completa' : 'Integrado'}
            </button>
          )}

          {(isLive || hasContent || previousSource) && (
            <button
              type="button"
              disabled={busy}
              onClick={onStopAll}
              title={
                isLive
                  ? 'Detener transmisión actual (conserva fuentes recientes)'
                  : 'Quitar transmisión en pausa'
              }
              className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1 disabled:opacity-50"
            >
              {isLive ? <StopIcon className="w-3 h-3" /> : <CloseIcon className="w-3 h-3" />}
              {isLive ? 'Detener' : 'Quitar'}
            </button>
          )}
        </div>
      </div>
      )}

      {/* Row 1.5: Active Recording Status (unified inside live bar, only visible while recording) */}
      {activeRecording && (
        <div
          className={`${
            showStatusRow ? 'pt-2 border-t border-slate-200/70 dark:border-white/10' : ''
          } flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-red-600/15 text-red-600 dark:text-red-400 border border-red-500/30 flex-shrink-0">
              <RecordDotIcon className="w-2.5 h-2.5 animate-pulse" />
              {activeRecording.status === 'processing' ? 'Guardando…' : `REC ${formatRecTimer(recElapsedSec)}`}
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-200 flex-shrink-0">
              {activeRecording.hasVideo ? 'Video + Audio' : 'Solo Audio'}
            </span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
              {activeRecording.title}
            </span>
          </div>
          <button
            type="button"
            disabled={recordingBusy || activeRecording.status === 'processing'}
            onClick={onStopRecording}
            className="w-full sm:w-auto justify-center px-2.5 py-1.5 sm:py-1 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50 flex-shrink-0"
          >
            <StopIcon className="w-3 h-3" />
            Detener grabación
          </button>
        </div>
      )}

      {/* Row 2: Intuitive Recent Sources Switcher */}
      {recentSources.length > 0 && (
        <div
          className={`${
            showStatusRow || activeRecording ? 'pt-2 border-t border-slate-200/70 dark:border-white/10' : ''
          } space-y-1.5`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Fuentes recientes · clic para activar
            </span>
            <div className="flex items-center gap-2">
              {onClearRecent && removableRecentCount >= 2 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClearRecent}
                  title="Vaciar fuentes recientes inactivas"
                  className="text-[10px] font-bold text-red-600/80 dark:text-red-400/80 hover:text-red-600 dark:hover:text-red-300 disabled:opacity-50"
                >
                  Limpiar lista
                </button>
              )}
              <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                Sincronizado
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recentSources.map((src) => {
              const isCurrentActive =
                isLive && liveOverlay.type === src.type && liveOverlay.url === src.url;
              const isCurrentPaused =
                !isLive && hasContent && liveOverlay.type === src.type && liveOverlay.url === src.url;
              return (
                <div
                  key={src.id}
                  className={`inline-flex items-center rounded-xl overflow-hidden text-[11px] font-bold transition-all ${
                    isCurrentActive
                      ? 'pill-gold-soft ring-1 ring-amber-400/50 shadow-sm'
                      : 'glass-pill text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy || isCurrentActive}
                    onClick={() => onRestoreRecent(src.id)}
                    title={
                      isCurrentActive
                        ? `Al aire ahora: ${src.label}`
                        : isCurrentPaused
                          ? `Reanudar ${src.label}`
                          : `Cambiar a ${src.label}`
                    }
                    className="px-2.5 py-1.5 inline-flex items-center gap-1.5 hover:bg-white/40 dark:hover:bg-white/10 disabled:cursor-default transition-colors"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        isCurrentActive
                          ? 'bg-emerald-500 animate-pulse'
                          : isCurrentPaused
                            ? 'bg-amber-400'
                            : 'bg-slate-400/60'
                      }`}
                    />
                    <SourceTypeIcon type={src.type} className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate max-w-[155px]">{src.label}</span>
                  </button>
                  {!isCurrentActive && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRemoveRecent(src.id)}
                      aria-label={`Quitar ${src.label} de recientes`}
                      title={isCurrentPaused ? 'Quitar transmisión pausada y borrar de recientes' : 'Quitar de recientes'}
                      className="px-1.5 py-1.5 text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors border-l border-slate-200/60 dark:border-white/10"
                    >
                      <CloseIcon className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
