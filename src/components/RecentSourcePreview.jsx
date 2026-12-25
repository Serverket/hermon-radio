/* eslint-disable react/prop-types */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CloseIcon,
  EyeIcon,
  ImageIcon,
  PlayIcon,
  VideoCamIcon,
  VolumeMuteIcon,
  YouTubeIcon,
} from './Icons';
import { formatRelativeSavedTime, getRecentSourcePreviewMeta } from '../utils/vdoUrl';

function StatusBadge({ isCurrentActive, isCurrentPaused }) {
  if (isCurrentActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/90 text-white shadow-sm backdrop-blur-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
        AL AIRE
      </span>
    );
  }
  if (isCurrentPaused) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/90 text-slate-950 shadow-sm backdrop-blur-sm">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />
        EN PAUSA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/75 text-slate-100 border border-white/15 backdrop-blur-sm">
      DISPONIBLE
    </span>
  );
}

/**
 * Shared 16:9 preview card used inside both the desktop hover popover
 * and the mobile tap-to-expand drawer.
 */
function PreviewCardContent({
  source,
  isCurrentActive,
  isCurrentPaused,
  mode = 'desktop', // 'desktop' | 'mobile'
  busy = false,
  onActivate,
  onRemove,
  onClose,
}) {
  const meta = getRecentSourcePreviewMeta(source);
  const [imgFailed, setImgFailed] = useState(false);
  const [liveLoaded, setLiveLoaded] = useState(false);
  const [ytPlaying, setYtPlaying] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setLiveLoaded(false);
    setYtPlaying(false);
  }, [source?.id, source?.url]);

  const savedAgo = formatRelativeSavedTime(source?.savedAt);
  const statusText = isCurrentActive
    ? 'Al aire ahora'
    : isCurrentPaused
      ? 'Guardada en pausa'
      : 'Lista para activar';

  return (
    <div className="space-y-2.5">
      {/* 16:9 Visual Stage */}
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-white/10 shadow-inner">
        {meta.kind === 'image' && (
          <>
            {!imgFailed && meta.imageUrl ? (
              <img
                src={meta.imageUrl}
                alt={source.label || 'Vista previa de imagen'}
                onError={() => setImgFailed(true)}
                className={`w-full h-full ${meta.fit === 'cover' ? 'object-cover object-top' : 'object-contain bg-slate-950'}`}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 text-xs">
                <ImageIcon className="w-6 h-6 opacity-60" />
                <span>No se pudo cargar la imagen</span>
              </div>
            )}
            {meta.captionText && (
              <div
                className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 text-[11px] font-bold leading-snug line-clamp-2 backdrop-blur-md border-t border-white/15"
                style={{ backgroundColor: `${meta.bgColor}dd`, color: meta.textColor }}
              >
                {meta.captionText}
              </div>
            )}
          </>
        )}

        {meta.kind === 'youtube' && (
          <>
            {ytPlaying && meta.embedUrl ? (
              <iframe
                src={meta.embedUrl}
                title={`Vista previa de ${source.label}`}
                allow="autoplay; encrypted-media"
                className="w-full h-full border-none"
              />
            ) : (
              <>
                {!imgFailed && meta.thumbnailUrl ? (
                  <img
                    src={meta.thumbnailUrl}
                    alt={source.label || 'Miniatura YouTube'}
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 text-xs bg-slate-900">
                    <YouTubeIcon className="w-7 h-7 text-red-500/80" />
                    <span>{meta.videoId || 'Video de YouTube'}</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex items-center justify-center">
                  {mode === 'mobile' && meta.embedUrl ? (
                    <button
                      type="button"
                      onClick={() => setYtPlaying(true)}
                      className="px-3 py-1.5 rounded-full bg-red-600/95 hover:bg-red-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-lg transition-transform active:scale-95"
                    >
                      <PlayIcon className="w-3.5 h-3.5" />
                      Ver mudo
                    </button>
                  ) : (
                    <span className="w-10 h-10 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow-lg">
                      <PlayIcon className="w-4 h-4 ml-0.5" />
                    </span>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {meta.kind === 'live' && (
          <>
            {!liveLoaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950 text-slate-300 text-[11px] font-semibold">
                <span className="w-6 h-6 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
                <span>Conectando vista previa…</span>
              </div>
            )}
            <iframe
              src={meta.iframeUrl}
              title={`Vista previa en vivo: ${source.label}`}
              allow="autoplay; fullscreen"
              onLoad={() => setLiveLoaded(true)}
              className={`w-full h-full border-none transition-opacity duration-300 ${
                mode === 'desktop' ? 'pointer-events-none' : ''
              } ${liveLoaded ? 'opacity-100' : 'opacity-0'}`}
            />
          </>
        )}

        {meta.kind === 'link' && (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center text-slate-300 text-xs">
            <VideoCamIcon className="w-6 h-6 opacity-70" />
            <span className="truncate max-w-full opacity-80">{meta.url}</span>
          </div>
        )}

        {/* Top badges */}
        <div className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between gap-1.5">
          <StatusBadge isCurrentActive={isCurrentActive} isCurrentPaused={isCurrentPaused} />
          <div className="flex items-center gap-1">
            {(meta.kind === 'live' || ytPlaying) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-black/70 text-slate-200 border border-white/10 backdrop-blur-sm">
                <VolumeMuteIcon className="w-2.5 h-2.5" />
                Mudo
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-black/70 text-amber-300 border border-white/10 backdrop-blur-sm">
              {meta.badge}
            </span>
          </div>
        </div>
      </div>

      {/* Metadata Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
            {source.label}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
            <span>{statusText}</span>
            <span className="opacity-40">·</span>
            <span>Modo {meta.positionLabel}</span>
            {savedAgo && (
              <>
                <span className="opacity-40">·</span>
                <span>{savedAgo}</span>
              </>
            )}
          </p>
        </div>
        {mode === 'mobile' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="p-1.5 rounded-lg glass-pill text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white flex-shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Footer guidance / actions */}
      {mode === 'desktop' ? (
        <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <EyeIcon className="w-3 h-3 text-amber-500 dark:text-amber-400" />
            Vista previa rápida
          </span>
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {isCurrentActive ? 'Transmitiendo ahora' : isCurrentPaused ? 'Clic para reanudar' : 'Clic para poner al aire'}
          </span>
        </div>
      ) : (
        <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/10 flex items-center gap-2">
          {isCurrentActive ? (
            <div className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold text-center">
              Transmitiendo al aire ahora
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onActivate?.(source.id)}
              className="flex-1 btn-opal-gold py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <PlayIcon className="w-3.5 h-3.5" />
              {isCurrentPaused ? 'Reanudar al aire' : 'Poner al aire'}
            </button>
          )}
          {!isCurrentActive && onRemove && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(source.id)}
              aria-label={`Quitar ${source.label} de recientes`}
              className="py-2 px-3 rounded-xl glass-pill text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50"
            >
              Quitar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Portalized floating popover for Desktop hover previews so it is never clipped
 * by the scrollable AdminBroadcastDock or any of its 4 edge positions.
 */
export function DesktopRecentPreviewPopover({
  source,
  anchorRect,
  isDark = false,
  isCurrentActive,
  isCurrentPaused,
  onMouseEnter,
  onMouseLeave,
}) {
  const popRef = useRef(null);
  const [coords, setCoords] = useState(null);

  useLayoutEffect(() => {
    if (!anchorRect || typeof window === 'undefined') return;
    const width = Math.min(312, window.innerWidth - 24);
    const estHeight = popRef.current?.offsetHeight || 256;
    const gap = 10;

    let left = anchorRect.left + anchorRect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

    const spaceBelow = window.innerHeight - anchorRect.bottom - gap;
    const spaceAbove = anchorRect.top - gap;
    const placeAbove = spaceBelow < estHeight && spaceAbove > spaceBelow;
    let top = placeAbove ? anchorRect.top - estHeight - gap : anchorRect.bottom + gap;
    top = Math.max(12, Math.min(top, window.innerHeight - estHeight - 12));

    setCoords({ left, top, width, placement: placeAbove ? 'top' : 'bottom' });
  }, [anchorRect, source?.id]);

  if (!source || !anchorRect || typeof document === 'undefined') return null;

  return createPortal(
    <div className={isDark ? 'dark' : ''}>
      <div
        ref={popRef}
        role="tooltip"
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        style={{
          position: 'fixed',
          left: `${coords?.left ?? Math.max(12, anchorRect.left)}px`,
          top: `${coords?.top ?? anchorRect.bottom + 10}px`,
          width: `${coords?.width ?? 312}px`,
          zIndex: 9999,
        }}
        className="glass-shell rounded-2xl p-3 border border-amber-400/35 dark:border-amber-400/30 shadow-2xl transition-opacity duration-150"
      >
        <PreviewCardContent
          source={source}
          isCurrentActive={isCurrentActive}
          isCurrentPaused={isCurrentPaused}
          mode="desktop"
        />
      </div>
    </div>,
    document.body
  );
}

/**
 * Inline tap-to-expand preview panel for Mobile / touch viewports.
 */
export function MobileRecentPreviewDrawer({
  source,
  isCurrentActive,
  isCurrentPaused,
  busy = false,
  onActivate,
  onRemove,
  onClose,
}) {
  const drawerRef = useRef(null);

  useEffect(() => {
    if (!source?.id || !drawerRef.current) return;
    drawerRef.current.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [source?.id]);

  if (!source) return null;
  return (
    <div
      ref={drawerRef}
      role="region"
      aria-label={`Vista previa de ${source.label}`}
      className="mt-2 rounded-2xl p-3 bg-white/75 dark:bg-slate-900/80 border border-amber-500/30 dark:border-amber-400/25 shadow-lg"
    >
      <PreviewCardContent
        source={source}
        isCurrentActive={isCurrentActive}
        isCurrentPaused={isCurrentPaused}
        mode="mobile"
        busy={busy}
        onActivate={onActivate}
        onRemove={onRemove}
        onClose={onClose}
      />
    </div>
  );
}
