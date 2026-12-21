/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  FullscreenModeIcon,
  TextIcon,
} from './Icons';
import { parseBibleCitationToSelection } from '../utils/bibleRefLookup';

function formatCaracasTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatCaracasDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatShortCaracasDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas',
      day: 'numeric',
      month: 'short',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

const FONT_SIZE_CLASSES = ['text-xs leading-relaxed', 'text-sm leading-relaxed', 'text-base leading-[1.7]'];

/**
 * Listener-visible Live Sermon Pastoral Transcription & Summary component.
 * Renders seamlessly as a side-by-side Opal Neo-Glass companion panel on desktop,
 * stacked card on mobile, or expanded reader modal on demand.
 */
export default function SermonTranscriptPanel({
  sermon,
  history = [],
  variant = 'panel', // 'panel' | 'modal'
  darkMode = false,
  canClose = false,
  onClose,
  onExpand,
  onOpenBibleSelection,
  onCopyText,
  onSelectHistoryId,
}) {
  const [viewTab, setViewTab] = useState('transcript'); // 'transcript' | 'summary'
  const [fontScale, setFontScale] = useState(1); // 0 | 1 | 2
  const [copied, setCopied] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [showAllCitations, setShowAllCitations] = useState(false);
  const scrollRef = useRef(null);

  const isLive = sermon?.status === 'live';
  const isSummarizing = sermon?.status === 'summarizing';
  const segments = useMemo(() => (Array.isArray(sermon?.segments) ? sermon.segments : []), [sermon]);
  const scriptures = useMemo(() => (Array.isArray(sermon?.scriptures) ? sermon.scriptures : []), [sermon]);
  const keyPoints = useMemo(() => (Array.isArray(sermon?.keyPoints) ? sermon.keyPoints : []), [sermon]);
  const hasSummary = Boolean(sermon?.summary?.trim() || keyPoints.length > 0);

  // Reset view state when switching emission or starting live sermon
  useEffect(() => {
    if (isLive) setViewTab('transcript');
    setShowAllCitations(false);
  }, [isLive, sermon?.id]);

  // Smooth auto-scroll when live segments arrive
  useEffect(() => {
    if (!isLive || !autoScroll || viewTab !== 'transcript') return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [segments.length, isLive, autoScroll, viewTab]);

  // Close modal on Escape
  useEffect(() => {
    if (variant !== 'modal') return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [variant, onClose]);

  if (!sermon) return null;

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !isLive) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distFromBottom < 48);
  };

  const handleCopy = () => {
    const programLabel = sermon.programName || 'Transcripción en vivo';
    const headerTitle = dateLabel ? `${programLabel} · ${dateLabel}` : programLabel;
    const body =
      viewTab === 'summary' && hasSummary
        ? [
            headerTitle,
            sermon.preacher ? `Conductor: ${sermon.preacher}` : '',
            '',
            sermon.summary || '',
            keyPoints.length ? `\nPuntos clave:\n${keyPoints.map((p) => `• ${p}`).join('\n')}` : '',
            scriptures.length ? `\nCitas bíblicas: ${scriptures.join(', ')}` : '',
            '\n— Radio Hermón 95.3 FM',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            headerTitle,
            sermon.preacher ? `Conductor: ${sermon.preacher}` : '',
            '',
            sermon.fullText || segments.map((s) => s.text).join('\n\n'),
            '\n— Radio Hermón 95.3 FM',
          ]
            .filter(Boolean)
            .join('\n');

    onCopyText?.(body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCitationClick = (citation) => {
    const sel = parseBibleCitationToSelection(citation);
    if (sel) {
      onOpenBibleSelection?.(sel);
    }
  };

  const bodyFontClass = FONT_SIZE_CLASSES[fontScale] || FONT_SIZE_CLASSES[1];
  const dateLabel = formatCaracasDate(sermon.startedAt);
  const programLabel = sermon.programName || 'Sermón Pastoral';
  const headingLabel = sermon.preacher || programLabel;
  const subHeadingLabel = sermon.preacher && sermon.programName && sermon.preacher !== sermon.programName
    ? sermon.programName
    : '';

  const cardInner = (
    <div
      className={`glass-shell rounded-[28px] text-slate-800 dark:text-slate-100 flex flex-col text-left ${
        variant === 'modal'
          ? 'w-full max-w-2xl max-h-[88vh] p-4 sm:p-6 shadow-2xl'
          : 'p-4 sm:p-5 h-full lg:max-h-[650px]'
      }`}
    >
      {/* Header */}
      <div className="flex-shrink-0 flex items-start justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/10">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isLive ? (
              <span className="badge-emerald-live px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Transcripción en vivo
              </span>
            ) : isSummarizing ? (
              <span className="pill-gold-soft px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                Generando resumen…
              </span>
            ) : (
              <span className="pill-gold-soft px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                <TextIcon className="w-3 h-3" />
                {programLabel}
              </span>
            )}
            {dateLabel && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
                {dateLabel}
              </span>
            )}
          </div>

          {headingLabel && (
            <h3 className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-white leading-snug">
              {headingLabel}
            </h3>
          )}
          {subHeadingLabel && isLive && (
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {subHeadingLabel}
            </p>
          )}
        </div>

        {/* Compact Reader Actions */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => setFontScale((s) => Math.max(0, s - 1))}
            disabled={fontScale === 0}
            title="Reducir letra"
            aria-label="Reducir tamaño de letra"
            className="glass-pill w-7 h-7 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-40"
          >
            A-
          </button>
          <button
            type="button"
            onClick={() => setFontScale((s) => Math.min(2, s + 1))}
            disabled={fontScale === 2}
            title="Aumentar letra"
            aria-label="Aumentar tamaño de letra"
            className="glass-pill w-7 h-7 rounded-xl text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-40"
          >
            A+
          </button>
          <button
            type="button"
            onClick={handleCopy}
            title="Copiar texto"
            aria-label="Copiar transcripción"
            className="glass-pill w-7 h-7 rounded-xl text-slate-600 dark:text-slate-300 flex items-center justify-center"
          >
            {copied ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
          </button>
          {variant === 'panel' && onExpand && (
            <button
              type="button"
              onClick={onExpand}
              title="Ampliar lectura"
              aria-label="Ampliar lectura"
              className="glass-pill w-7 h-7 rounded-xl text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <FullscreenModeIcon className="w-3.5 h-3.5" />
            </button>
          )}
          {(variant === 'modal' || canClose) && onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Cerrar"
              aria-label="Cerrar transcripción"
              className="glass-pill w-7 h-7 rounded-xl text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Effortless Horizontal Switcher (when multiple emissions exist in modal) */}
      {variant === 'modal' && history.length > 1 && onSelectHistoryId && (() => {
        const currentIdx = history.findIndex((item) => item.id === sermon.id);
        const hasPrev = currentIdx > 0;
        const hasNext = currentIdx >= 0 && currentIdx < history.length - 1;
        const distinctPrograms = new Set(history.map((i) => i.programId || i.programName)).size;
        return (
          <div className="flex-shrink-0 pt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => hasPrev && onSelectHistoryId(history[currentIdx - 1].id)}
              title="Emisión más reciente"
              aria-label="Emisión más reciente"
              className="glass-pill w-7 h-7 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 flex-shrink-0 disabled:opacity-35"
            >
              <ChevronLeftIcon className="w-3.5 h-3.5" />
            </button>

            <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {history.map((item) => {
                const selected = item.id === sermon.id;
                const shortDate = formatShortCaracasDate(item.startedAt) || 'Emisión';
                const label =
                  item.status === 'live'
                    ? 'En vivo'
                    : distinctPrograms > 1 && item.programName
                      ? `${item.programName} · ${shortDate}`
                      : shortDate;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectHistoryId(item.id)}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold whitespace-nowrap flex-shrink-0 transition-all inline-flex items-center gap-1.5 ${
                      selected
                        ? 'btn-opal-gold shadow-sm'
                        : 'glass-pill text-slate-600 dark:text-slate-300 hover:scale-[1.02]'
                    }`}
                  >
                    {item.status === 'live' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() => hasNext && onSelectHistoryId(history[currentIdx + 1].id)}
              title="Emisión anterior"
              aria-label="Emisión anterior"
              className="glass-pill w-7 h-7 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 flex-shrink-0 disabled:opacity-35"
            >
              <ChevronRightIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Tabs: Transcripción | Resumen (when summary is ready) */}
      {hasSummary && (
        <div className="flex-shrink-0 pt-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewTab('transcript')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all ${
              viewTab === 'transcript' ? 'btn-opal-gold shadow-sm' : 'glass-pill text-slate-600 dark:text-slate-300'
            }`}
          >
            Transcripción
          </button>
          <button
            type="button"
            onClick={() => setViewTab('summary')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all ${
              viewTab === 'summary' ? 'btn-opal-gold shadow-sm' : 'glass-pill text-slate-600 dark:text-slate-300'
            }`}
          >
            Resumen
          </button>
        </div>
      )}

      {/* Detected Clickable Bible Verses (never shrinks; swipeable strip on mobile, tidy wrap on desktop) */}
      {scriptures.length > 0 && (() => {
        const defaultLimit = variant === 'modal' ? 8 : 5;
        const maxLimit = variant === 'modal' ? 24 : 12;
        const capped = scriptures.slice(0, maxLimit);
        const visibleCitations = showAllCitations ? capped : capped.slice(0, defaultLimit);
        const hiddenCount = capped.length - visibleCitations.length;
        return (
          <div className="flex-shrink-0 pt-2.5 pb-0.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex-shrink-0 mr-0.5">
              Citas:
            </span>
            {visibleCitations.map((cite) => {
              const clickable = Boolean(parseBibleCitationToSelection(cite) && onOpenBibleSelection);
              return clickable ? (
                <button
                  key={cite}
                  type="button"
                  onClick={() => handleCitationClick(cite)}
                  title={`Abrir ${cite} en Santa Biblia RVR1960`}
                  className="pill-gold-soft px-2.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap flex-shrink-0 hover:scale-[1.03] transition-transform cursor-pointer"
                >
                  <BookIcon className="w-3 h-3 flex-shrink-0" />
                  <span>{cite}</span>
                </button>
              ) : (
                <span
                  key={cite}
                  className="pill-gold-soft px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap flex-shrink-0"
                >
                  <BookIcon className="w-3 h-3 flex-shrink-0" />
                  <span>{cite}</span>
                </span>
              );
            })}
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllCitations(true)}
                className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-extrabold text-slate-600 dark:text-slate-300 whitespace-nowrap flex-shrink-0 hover:scale-[1.03] transition-transform"
              >
                +{hiddenCount} más
              </button>
            )}
            {showAllCitations && capped.length > defaultLimit && (
              <button
                type="button"
                onClick={() => setShowAllCitations(false)}
                className="glass-pill px-2.5 py-0.5 rounded-full text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0"
              >
                Ver menos
              </button>
            )}
          </div>
        );
      })()}

      {/* Content Area */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`mt-3 flex-1 min-h-0 overflow-y-auto overflow-x-hidden break-words glass-inner rounded-2xl p-3.5 sm:p-4 space-y-3 relative ${
          variant === 'modal' ? '' : 'max-h-[300px] lg:max-h-[410px]'
        }`}
      >
        {viewTab === 'summary' && hasSummary ? (
          <div className={`space-y-3.5 ${bodyFontClass}`}>
            {sermon.summary && (
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                  Resumen del mensaje
                </p>
                <p className="text-slate-700 dark:text-slate-200 font-medium">{sermon.summary}</p>
              </div>
            )}
            {keyPoints.length > 0 && (
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1.5">
                  Puntos clave
                </p>
                <ul className="space-y-1.5">
                  {keyPoints.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-2 flex-shrink-0" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : segments.length > 0 ? (
          <div className="space-y-3">
            {segments.map((seg, idx) => {
              const isLatestSeg = isLive && idx === segments.length - 1;
              return (
                <div
                  key={seg.id || idx}
                  className={`rounded-xl transition-colors ${
                    isLatestSeg
                      ? 'bg-slate-900/[0.045] dark:bg-white/[0.06] p-2.5 -mx-1 border border-slate-300/60 dark:border-white/15'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2 mb-0.5">
                    {seg.timestamp && (
                      <span className="text-[10px] font-bold font-mono text-slate-400 dark:text-slate-500">
                        {formatCaracasTime(seg.timestamp)}
                      </span>
                    )}
                    {isLatestSeg && (
                      <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                        Ahora
                      </span>
                    )}
                  </div>
                  <p className={`${bodyFontClass} text-slate-700 dark:text-slate-200 font-medium`}>
                    {seg.text}
                  </p>
                </div>
              );
            })}
            {isLive && (
              <div className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                <span className="inline-flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:300ms]" />
                </span>
                <span>Escuchando {programLabel} en vivo…</span>
              </div>
            )}
          </div>
        ) : sermon.fullText ? (
          <p className={`${bodyFontClass} text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-medium`}>
            {sermon.fullText}
          </p>
        ) : (
          <div className="py-8 text-center space-y-2">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-full pill-gold-soft mx-auto">
              <TextIcon className="w-5 h-5" />
            </span>
            <p className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
              {isLive
                ? 'Conectado a la señal en vivo… esperando las primeras palabras.'
                : 'La transcripción en vivo se activa automáticamente durante el programa.'}
            </p>
          </div>
        )}
      </div>

      {/* Resume Auto-Scroll Floating Pill when user scrolled up during live sermon */}
      {isLive && !autoScroll && viewTab === 'transcript' && (
        <button
          type="button"
          onClick={() => {
            setAutoScroll(true);
            scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
          }}
          className="mt-2 self-center btn-opal-gold px-3 py-1 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 shadow"
        >
          <ChevronDownIcon className="w-3.5 h-3.5" />
          Volver al vivo
        </button>
      )}

      {/* Subtle Footer Note */}
      <div className="flex-shrink-0 pt-2.5 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
        <span className="whitespace-nowrap">Radio Hermón 95.3 FM</span>
        <span className="whitespace-nowrap">Transcripción IA</span>
      </div>
    </div>
  );

  if (variant === 'modal') {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Transcripción del Sermón Pastoral"
        className={`${darkMode ? 'dark' : ''} fixed inset-0 z-[1050] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-3 sm:p-6`}
        onClick={onClose}
      >
        <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
          {cardInner}
        </div>
      </div>,
      document.body
    );
  }

  return cardInner;
}

/**
 * Compact live subtitle ribbon for Fullscreen Video Overlay mode.
 * Lets listeners follow the live sermon text without covering the preacher.
 */
export function FullscreenTranscriptRibbon({ sermon, onExpand }) {
  const [collapsed, setCollapsed] = useState(false);
  if (!sermon || sermon.status !== 'live') return null;
  const lastSeg = sermon.segments?.[sermon.segments.length - 1];
  const latestText = lastSeg?.text || 'Escuchando en vivo…';
  const ribbonLabel = sermon.preacher || sermon.programName || 'Radio Hermón';

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xl hover:bg-black/85"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>Transcripción en vivo</span>
      </button>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/20 px-4 py-2.5 text-left text-white shadow-2xl space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
          <span className="truncate">Transcripción en vivo · {ribbonLabel}</span>
        </span>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-bold text-white whitespace-nowrap flex-shrink-0"
            >
              Ver todo
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Ocultar subtítulos en vivo"
            className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 flex-shrink-0"
          >
            <CloseIcon className="w-3 h-3" />
          </button>
        </div>
      </div>
      <p className="text-xs sm:text-sm font-medium leading-snug text-white/95 line-clamp-2">
        {latestText}
      </p>
    </div>
  );
}
