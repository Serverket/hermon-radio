/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, LayersIcon, SendIcon, VideoCamIcon } from './Icons';
import { OverlayPositionControls, OverlayTextFields } from './OverlayControls';
import ScriptureOverlayCard from './ScriptureOverlayCard';
import {
  BIBLE_COLOR_PRESETS,
  BIBLE_OVERLAY_DEFAULT_COLORS,
  resolveHexColor,
} from '../utils/overlayDefaults';

export default function BiblePassageEditor({ passage, broadcast, onBack, onBusyChange }) {
  const hasActiveVideo = Boolean(broadcast?.hasActiveVideo);
  const [draft, setDraft] = useState(() => {
    const inheritBibleColors = Boolean(broadcast.isBibleStyle);
    return {
      text: passage.screenText,
      bgColor: inheritBibleColors
        ? resolveHexColor(broadcast.bgColor, BIBLE_OVERLAY_DEFAULT_COLORS.bgColor)
        : BIBLE_OVERLAY_DEFAULT_COLORS.bgColor,
      textColor: inheritBibleColors
        ? resolveHexColor(broadcast.textColor, BIBLE_OVERLAY_DEFAULT_COLORS.textColor)
        : BIBLE_OVERLAY_DEFAULT_COLORS.textColor,
      position: broadcast.position === 'fullscreen' ? 'fullscreen' : 'inline',
      displayMode: hasActiveVideo ? 'over_video' : 'replace',
    };
  });
  const [publishing, setPublishing] = useState(false);
  const mountedRef = useRef(false);
  const userPickedDisplayModeRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onBusyChange?.(false);
    };
  }, [onBusyChange]);

  // If a live video starts on another device while the Bible editor is open,
  // default to floating over the video unless the operator explicitly chose "replace".
  useEffect(() => {
    if (hasActiveVideo && !userPickedDisplayModeRef.current) {
      setDraft((prev) => (prev.displayMode === 'over_video' ? prev : { ...prev, displayMode: 'over_video' }));
    }
  }, [hasActiveVideo]);

  useEffect(() => {
    onBusyChange?.(publishing);
  }, [publishing, onBusyChange]);

  // Capture-phase Escape listener runs before BibleModal's document listener so
  // Escape returns to the verse (or is blocked while publishing) instead of closing the Bible.
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!publishing) onBack();
    };
    document.addEventListener('keydown', handleEsc, true);
    return () => document.removeEventListener('keydown', handleEsc, true);
  }, [publishing, onBack]);

  const updateFields = (fields) => setDraft((prev) => ({ ...prev, ...fields }));
  const safeBgColor = resolveHexColor(draft.bgColor, BIBLE_OVERLAY_DEFAULT_COLORS.bgColor);
  const safeTextColor = resolveHexColor(draft.textColor, BIBLE_OVERLAY_DEFAULT_COLORS.textColor);
  const trimmedText = draft.text.trim();
  const bibleTitle = `bible:${passage.refLabel}`;

  const publish = async (event) => {
    event.preventDefault();
    if (publishing || !trimmedText) return;
    setPublishing(true);
    try {
      const published = await broadcast.onPublish({
        title: bibleTitle,
        text: trimmedText,
        bgColor: safeBgColor,
        textColor: safeTextColor,
        position: draft.position,
        displayMode: hasActiveVideo ? draft.displayMode : 'replace',
      });
      if (!mountedRef.current) return;
      if (published) onBack();
      else setPublishing(false);
    } catch {
      if (mountedRef.current) setPublishing(false);
    }
  };

  const isOverVideo = hasActiveVideo && draft.displayMode === 'over_video';
  const isFullscreenPreview = !isOverVideo && draft.position === 'fullscreen';

  return (
    <form
      aria-label="Publicar pasaje en pantalla"
      className="flex flex-col h-full text-left text-slate-800 dark:text-slate-100"
      onSubmit={publish}
    >
      <header className="pb-3 border-b border-slate-200/70 dark:border-white/10 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold accent-icon">Santa Biblia · {passage.refLabel}</p>
          <h2 className="text-xl sm:text-2xl font-extrabold">Publicar en pantalla</h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Solo se mostrará a los oyentes cuando pulses Transmitir.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          disabled={publishing}
          aria-label="Volver al versículo"
          title="Volver al versículo"
          className="glass-pill w-10 h-10 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-200 hover-accent-icon flex-shrink-0 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <ChevronLeftIcon />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto py-4">
        <fieldset disabled={publishing} className="space-y-4 min-w-0">
          <OverlayTextFields value={draft} onChange={updateFields} autoFocus textareaRows={4} />

          {/* Quick Golden-Silk-native color presets */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Temas rápidos
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {BIBLE_COLOR_PRESETS.map((preset) => {
                const active =
                  safeBgColor === preset.bgColor.toLowerCase() &&
                  safeTextColor === preset.textColor.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updateFields({ bgColor: preset.bgColor, textColor: preset.textColor })
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                      active
                        ? 'pill-gold-soft shadow-sm'
                        : 'glass-pill text-slate-700 dark:text-slate-200 hover:scale-[1.02]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-400/50 flex-shrink-0"
                      style={{ backgroundColor: preset.bgColor }}
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {hasActiveVideo && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <VideoCamIcon className="w-3.5 h-3.5 text-emerald-500" />
                  Hay video en vivo activo
                </span>
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {broadcast.activeVideoLabel || 'Transmisión activa'}
                </span>
              </div>
              <div
                role="group"
                aria-label="Modo respecto al video activo"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  aria-pressed={draft.displayMode === 'over_video'}
                  onClick={() => {
                    userPickedDisplayModeRef.current = true;
                    updateFields({ displayMode: 'over_video' });
                  }}
                  className={`p-2.5 rounded-2xl text-left transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    draft.displayMode === 'over_video'
                      ? 'pill-gold-soft ring-1 ring-amber-400/60 shadow-sm'
                      : 'glass-inner text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold">
                    <LayersIcon className="w-3.5 h-3.5" />
                    Sobre el video
                  </div>
                  <p className="text-[11px] opacity-80 mt-0.5 leading-snug">
                    Flota sobre el stream sin cortar el video.
                  </p>
                </button>
                <button
                  type="button"
                  aria-pressed={draft.displayMode === 'replace'}
                  onClick={() => {
                    userPickedDisplayModeRef.current = true;
                    updateFields({ displayMode: 'replace' });
                  }}
                  className={`p-2.5 rounded-2xl text-left transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    draft.displayMode === 'replace'
                      ? 'pill-gold-soft ring-1 ring-amber-400/60 shadow-sm'
                      : 'glass-inner text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="text-xs font-extrabold">Reemplazar pantalla</div>
                  <p className="text-[11px] opacity-80 mt-0.5 leading-snug">
                    Guarda el video para volver con 1 clic al quitar.
                  </p>
                </button>
              </div>
            </div>
          )}

          {!isOverVideo && (
            <div className="space-y-1.5">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Modo de pantalla
              </span>
              <OverlayPositionControls value={draft.position} onChange={(position) => updateFields({ position })} />
            </div>
          )}
        </fieldset>

        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Vista previa
            </p>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isOverVideo
                ? 'Flotante sobre el video en vivo'
                : isFullscreenPreview
                  ? 'Pantalla completa'
                  : 'Integrado en reproductor'}
            </span>
          </div>

          <div
            className={
              isOverVideo
                ? 'relative rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 border border-white/15 p-3 pt-12 shadow-inner overflow-hidden'
                : isFullscreenPreview
                  ? 'rounded-2xl bg-slate-950 border border-white/15 p-4 sm:p-5 shadow-inner flex items-center justify-center'
                  : 'glass-inner rounded-2xl p-2.5'
            }
          >
            {isOverVideo && (
              <span className="absolute top-2.5 left-3 inline-flex items-center gap-1.5 text-[10px] font-extrabold text-white/80 bg-black/50 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                Video en vivo
              </span>
            )}
            <ScriptureOverlayCard
              text={trimmedText}
              title={bibleTitle}
              bgColor={safeBgColor}
              textColor={safeTextColor}
              variant={isOverVideo ? 'video-overlay' : isFullscreenPreview ? 'preview-fullscreen' : 'inline'}
              forceBible
            />
          </div>
        </div>
      </div>

      <div className="flex justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-white/10">
        <button
          type="button"
          onClick={onBack}
          disabled={publishing}
          className="glass-pill px-5 py-3 rounded-2xl text-sm font-bold disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={publishing || !trimmedText}
          className="btn-opal-gold px-5 py-3 rounded-2xl text-sm font-bold flex items-center gap-2 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <SendIcon /> {publishing ? 'Publicando…' : 'Transmitir'}
        </button>
      </div>
    </form>
  );
}
