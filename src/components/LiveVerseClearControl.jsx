/* eslint-disable react/prop-types */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ScriptureOverlayCard from './ScriptureOverlayCard';

const EyeIcon = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    className={className}
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/**
 * Live text overlay clear button with a responsive floating preview card/tooltip
 * showing the exact verse currently on stream (hover/focus on desktop, tap live
 * indicator on mobile/touch).
 */
export default function LiveVerseClearControl({ broadcast, clearing, onClear, darkMode }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState(null);
  const groupRef = useRef(null);
  const cardRef = useRef(null);
  const closeTimerRef = useRef(null);

  const open = Boolean(broadcast?.isLive && broadcast?.liveText && (hovered || pinned));

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    if (!groupRef.current) return;
    const rect = groupRef.current.getBoundingClientRect();
    const vw = window.innerWidth || 400;
    const vh = window.innerHeight || 700;
    const pad = 12;
    const width = Math.min(340, vw - pad * 2);
    const idealLeft = rect.right - width;
    const left = Math.max(pad, Math.min(vw - width - pad, idealLeft));
    const placeAbove = rect.top > 190 || rect.top > vh - rect.bottom;
    setPos({
      left,
      width,
      placeAbove,
      top: placeAbove ? undefined : Math.min(vh - pad, rect.bottom + 10),
      bottom: placeAbove ? Math.max(pad, vh - rect.top + 10) : undefined,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!broadcast?.isLive) {
      setHovered(false);
      setPinned(false);
    }
  }, [broadcast?.isLive]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  // Dismiss pinned card on outside click or Escape (capture phase so Esc closes preview before BibleModal).
  useEffect(() => {
    if (!pinned) return undefined;
    const onPointerDown = (e) => {
      if (groupRef.current?.contains(e.target) || cardRef.current?.contains(e.target)) return;
      setPinned(false);
      setHovered(false);
    };
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setPinned(false);
      setHovered(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pinned]);

  if (!broadcast?.isLive || !broadcast?.onClear) return null;

  const isCaptionOverVideo = Boolean(broadcast.isCaptionOverVideo);
  const willRestoreVideo = Boolean(!isCaptionOverVideo && broadcast.hasRecoverableVideo);
  const modeLabel = isCaptionOverVideo
    ? 'Sobre el video'
    : broadcast.livePosition === 'fullscreen'
      ? 'Pantalla completa'
      : 'Integrado';
  const clearLabel = clearing
    ? willRestoreVideo
      ? 'Volviendo…'
      : 'Quitando…'
    : willRestoreVideo
      ? 'Volver al video'
      : isCaptionOverVideo
        ? 'Quitar texto'
        : 'Quitar';
  const clearAriaLabel = willRestoreVideo
    ? `Quitar texto y volver a ${broadcast.recoverableLabel || 'el video anterior'}`
    : isCaptionOverVideo
      ? 'Quitar versículo superpuesto sobre el video'
      : 'Quitar texto actual de pantalla';

  const handleEnter = () => {
    clearCloseTimer();
    setHovered(true);
  };

  const handleLeave = () => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => setHovered(false), 140);
  };

  const handleClearClick = () => {
    setHovered(false);
    setPinned(false);
    onClear();
  };

  return (
    <div
      ref={groupRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={(e) => {
        if (!groupRef.current?.contains(e.relatedTarget) && !cardRef.current?.contains(e.relatedTarget)) {
          setHovered(false);
        }
      }}
      className="glass-pill min-h-[42px] rounded-xl flex items-stretch overflow-hidden flex-shrink-0"
    >
      <button
        type="button"
        onClick={() => setPinned((prev) => !prev)}
        aria-expanded={open}
        aria-label="Ver pasaje actualmente en pantalla"
        title="Ver pasaje en pantalla"
        className="px-2.5 flex items-center justify-center gap-1 text-emerald-600 dark:text-emerald-400 hover:bg-white/40 dark:hover:bg-white/10 transition-colors border-r border-slate-200/70 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-400"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
        <EyeIcon className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={handleClearClick}
        disabled={clearing}
        aria-label={clearAriaLabel}
        title={clearAriaLabel}
        className={`px-3 text-xs sm:text-sm font-bold transition-colors flex items-center justify-center disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-inset ${
          willRestoreVideo
            ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 focus:ring-amber-400'
            : 'text-red-600 dark:text-red-400 hover:bg-red-500/10 focus:ring-red-400'
        }`}
      >
        {clearLabel}
      </button>

      {open &&
        pos &&
        createPortal(
          <div className={darkMode ? 'dark' : ''}>
            <div
              ref={cardRef}
              role="tooltip"
              aria-label="Texto actualmente en pantalla"
              onMouseEnter={handleEnter}
              onMouseLeave={handleLeave}
              style={{
                left: `${pos.left}px`,
                width: `${pos.width}px`,
                top: pos.top !== undefined ? `${pos.top}px` : undefined,
                bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
              }}
              className="fixed z-[1150] glass-shell !bg-white/95 dark:!bg-slate-900/95 rounded-2xl p-3 shadow-2xl border border-slate-200/80 dark:border-white/15 text-left"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  En pantalla ahora
                </span>
                <span className="pill-gold-soft px-2 py-0.5 rounded-full text-[10px] font-bold">
                  {modeLabel}
                </span>
              </div>
              <ScriptureOverlayCard
                text={broadcast.liveText}
                title={broadcast.liveTitle || ''}
                bgColor={broadcast.liveBgColor}
                textColor={broadcast.liveTextColor}
                variant="tooltip"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
