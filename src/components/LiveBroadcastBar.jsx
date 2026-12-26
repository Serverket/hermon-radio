/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  CloseIcon,
  EyeIcon,
  FullscreenModeIcon,
  ImageIcon,
  InlineModeIcon,
  LayersIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  RadioIcon,
  RecordDotIcon,
  StopIcon,
  TextIcon,
  UndoIcon,
  VideoCamIcon,
  YouTubeIcon,
} from './Icons';
import { DesktopRecentPreviewPopover, MobileRecentPreviewDrawer } from './RecentSourcePreview';
import { getOverlayDisplayLabel, isVideoOverlayType } from '../utils/vdoUrl';

function useIsTouchOrCompactViewport() {
  const query = '(max-width: 639px), ((hover: none) and (pointer: coarse))';
  const getMatch = () => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(query).matches;
  };
  const [matches, setMatches] = useState(getMatch);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return matches;
}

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
  onReturnAudioToRadio,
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
  const recentSources = useMemo(
    () => (Array.isArray(liveOverlay?.recentSources) ? liveOverlay.recentSources : []),
    [liveOverlay?.recentSources]
  );

  const isTouchPreview = useIsTouchOrCompactViewport();
  const [hoveredPreview, setHoveredPreview] = useState(null); // { id, rect }
  const [expandedRecentId, setExpandedRecentId] = useState(null);
  const openTimerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const suppressHoverUntilRef = useRef(0);

  const clearPreviewTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearPreviewTimers(), [clearPreviewTimers]);

  // Dismiss stale hover/expanded state if that source is removed or viewport mode switches
  useEffect(() => {
    if (hoveredPreview && !recentSources.some((s) => s.id === hoveredPreview.id)) {
      setHoveredPreview(null);
    }
    if (expandedRecentId && !recentSources.some((s) => s.id === expandedRecentId)) {
      setExpandedRecentId(null);
    }
  }, [recentSources, hoveredPreview, expandedRecentId]);

  useEffect(() => {
    if (isTouchPreview) setHoveredPreview(null);
    else setExpandedRecentId(null);
  }, [isTouchPreview]);

  useEffect(() => {
    if (!hoveredPreview && !expandedRecentId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        clearPreviewTimers();
        setHoveredPreview(null);
        setExpandedRecentId(null);
      }
    };
    const onViewportShift = () => {
      if (hoveredPreview) {
        clearPreviewTimers();
        setHoveredPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onViewportShift, true);
    window.addEventListener('resize', onViewportShift);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onViewportShift, true);
      window.removeEventListener('resize', onViewportShift);
    };
  }, [hoveredPreview, expandedRecentId, clearPreviewTimers]);

  const scheduleHoverOpen = (srcId, el) => {
    if (isTouchPreview || !el || Date.now() < suppressHoverUntilRef.current) return;
    clearPreviewTimers();
    const rect = el.getBoundingClientRect();
    const isDark = Boolean(el.closest('.dark') || document.documentElement.classList.contains('dark'));
    openTimerRef.current = setTimeout(() => {
      setHoveredPreview({ id: srcId, rect, isDark });
    }, 220);
  };

  const scheduleHoverClose = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setHoveredPreview(null);
    }, 150);
  };

  const cancelHoverClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  if (!isLive && !hasContent && !previousSource && recentSources.length === 0 && !activeRecording) {
    return null;
  }

  const hoveredSource = hoveredPreview
    ? recentSources.find((s) => s.id === hoveredPreview.id) || null
    : null;
  const expandedSource = expandedRecentId
    ? recentSources.find((s) => s.id === expandedRecentId) || null
    : null;
  const isSourceActive = (src) =>
    Boolean(src && isLive && liveOverlay.type === src.type && liveOverlay.url === src.url);
  const isSourcePaused = (src) =>
    Boolean(src && !isLive && hasContent && liveOverlay.type === src.type && liveOverlay.url === src.url);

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

          {isLive && liveOverlay?.audioSource === 'studio' && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1 flex-shrink-0">
              <MicIcon className="w-3 h-3" />
              Audio de Estudio
            </span>
          )}
        </div>

        {/* Quick Multi-Device Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isLive && liveOverlay?.audioSource === 'studio' && onReturnAudioToRadio && (
            <button
              type="button"
              disabled={busy}
              onClick={onReturnAudioToRadio}
              title="Devolver el audio de los oyentes a la señal 95.3 FM"
              className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1 disabled:opacity-50"
            >
              <RadioIcon className="w-3 h-3" />
              Volver a FM
            </button>
          )}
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

      {/* Row 2: Intuitive Recent Sources Switcher with Desktop Hover Popover & Mobile Tap Expandable */}
      {recentSources.length > 0 && (
        <div
          className={`${
            showStatusRow || activeRecording ? 'pt-2 border-t border-slate-200/70 dark:border-white/10' : ''
          } space-y-1.5`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <EyeIcon className="w-3 h-3 text-amber-500 dark:text-amber-400 flex-shrink-0" />
              {isTouchPreview
                ? 'Fuentes recientes · toca para previsualizar'
                : 'Fuentes recientes · pasa el cursor para ver · clic para activar'}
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
              const isCurrentActive = isSourceActive(src);
              const isCurrentPaused = isSourcePaused(src);
              const isExpanded = isTouchPreview && expandedRecentId === src.id;
              const isHovered = !isTouchPreview && hoveredPreview?.id === src.id;
              return (
                <div
                  key={src.id}
                  onMouseEnter={(e) => scheduleHoverOpen(src.id, e.currentTarget)}
                  onMouseLeave={scheduleHoverClose}
                  className={`inline-flex items-center rounded-xl overflow-hidden text-[11px] font-bold transition-all ${
                    isCurrentActive
                      ? 'pill-gold-soft ring-1 ring-amber-400/50 shadow-sm'
                      : isExpanded || isHovered
                        ? 'glass-pill text-slate-800 dark:text-white ring-1 ring-amber-400/55 shadow-sm'
                        : 'glass-pill text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    aria-disabled={!isTouchPreview && isCurrentActive ? true : undefined}
                    aria-expanded={isTouchPreview ? isExpanded : undefined}
                    onFocus={(e) => {
                      if (!isTouchPreview && e.currentTarget.matches?.(':focus-visible')) {
                        scheduleHoverOpen(src.id, e.currentTarget.parentElement);
                      }
                    }}
                    onBlur={scheduleHoverClose}
                    onClick={() => {
                      if (isTouchPreview) {
                        setExpandedRecentId((curr) => (curr === src.id ? null : src.id));
                        return;
                      }
                      if (isCurrentActive) return;
                      suppressHoverUntilRef.current = Date.now() + 650;
                      clearPreviewTimers();
                      setHoveredPreview(null);
                      onRestoreRecent(src.id);
                    }}
                    className={`px-2.5 py-1.5 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                      !isTouchPreview && isCurrentActive
                        ? 'cursor-default'
                        : 'hover:bg-white/40 dark:hover:bg-white/10'
                    }`}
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
                    {isTouchPreview && (
                      <ChevronDownIcon
                        className={`w-3 h-3 flex-shrink-0 opacity-75 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-amber-500 dark:text-amber-400' : ''
                        }`}
                      />
                    )}
                  </button>
                  {!isCurrentActive && !isTouchPreview && (
                    <button
                      type="button"
                      disabled={busy}
                      onMouseEnter={(e) => {
                        e.stopPropagation();
                        clearPreviewTimers();
                        setHoveredPreview(null);
                      }}
                      onClick={() => {
                        suppressHoverUntilRef.current = Date.now() + 650;
                        clearPreviewTimers();
                        setHoveredPreview(null);
                        onRemoveRecent(src.id);
                      }}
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

          {/* Mobile / Touch inline expandable preview */}
          {isTouchPreview && expandedSource && (
            <MobileRecentPreviewDrawer
              source={expandedSource}
              isCurrentActive={isSourceActive(expandedSource)}
              isCurrentPaused={isSourcePaused(expandedSource)}
              busy={busy}
              onActivate={(id) => {
                setExpandedRecentId(null);
                onRestoreRecent(id);
              }}
              onRemove={(id) => {
                setExpandedRecentId(null);
                onRemoveRecent(id);
              }}
              onClose={() => setExpandedRecentId(null)}
            />
          )}

          {/* Desktop floating hover preview (portalized to prevent dock clipping) */}
          {!isTouchPreview && hoveredSource && hoveredPreview?.rect && (
            <DesktopRecentPreviewPopover
              source={hoveredSource}
              anchorRect={hoveredPreview.rect}
              isDark={Boolean(hoveredPreview.isDark)}
              isCurrentActive={isSourceActive(hoveredSource)}
              isCurrentPaused={isSourcePaused(hoveredSource)}
              onMouseEnter={cancelHoverClose}
              onMouseLeave={scheduleHoverClose}
            />
          )}
        </div>
      )}
    </div>
  );
}
