/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, VolumeIcon, VolumeMuteIcon, ZoomIcon } from './Icons';
import LinkedProgramText from './LinkedProgramText';
import { getInitialRotatingAdIndex } from '../utils/programAds';

function SilentAdVideo({ ad, onInspectAd, shouldLoop, onEnded, onProgress }) {
  const videoRef = useRef(null);
  const [isMuted, setIsMuted] = useState(true);
  const showAudioToggle = ad.hasAudio !== false;

  // Always reset new ad videos to muted so they never collide with the live radio stream,
  // and kick off playback cleanly on rotation transitions.
  useEffect(() => {
    setIsMuted(true);
    onProgress?.(0);
    const el = videoRef.current;
    if (!el) return;
    el.defaultMuted = true;
    el.muted = true;
    el.volume = 0;
    el.currentTime = 0;
    const playPromise = el.play?.();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay may be deferred on strict battery/power-saving modes; fallback timer still rotates.
      });
    }
  }, [ad.src, onProgress]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMuted;
    if (!isMuted && el.volume === 0) {
      el.volume = 0.85;
    }
  }, [isMuted]);

  return (
    <div className="relative rounded-xl overflow-hidden bg-slate-900/10 dark:bg-black/35 border border-white/60 dark:border-white/10">
      <video
        ref={videoRef}
        src={ad.src}
        poster={ad.poster || undefined}
        autoPlay
        loop={shouldLoop}
        muted={isMuted}
        playsInline
        preload="auto"
        disablePictureInPicture
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
            onProgress?.(Math.min(100, Math.max(0, (el.currentTime / el.duration) * 100)));
          }
        }}
        onEnded={() => {
          onProgress?.(100);
          onEnded?.();
        }}
        onError={() => {
          onEnded?.();
        }}
        aria-label={ad.alt || ad.title || 'Video publicitario del programa'}
        className="w-full h-auto max-h-[280px] sm:max-h-[320px] object-contain mx-auto block"
      />

      {showAudioToggle && (
        <button
          type="button"
          onClick={() => setIsMuted((prev) => !prev)}
          aria-label={isMuted ? 'Activar audio del anuncio' : 'Silenciar anuncio'}
          title={isMuted ? 'Sin audio por defecto · Toca para escuchar' : 'Silenciar anuncio'}
          className="absolute bottom-2 left-2 z-10 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-bold inline-flex items-center gap-1.5 border border-white/25 hover:bg-black/75 transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          {isMuted ? <VolumeMuteIcon className="w-3.5 h-3.5" /> : <VolumeIcon className="w-3.5 h-3.5" />}
          <span>{isMuted ? 'Sin audio' : 'Con audio'}</span>
        </button>
      )}

      {onInspectAd && (
        <button
          type="button"
          onClick={() => onInspectAd(ad)}
          aria-label="Ampliar video publicitario"
          title="Haz clic para ampliar"
          className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/25 hover:scale-110 transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <ZoomIcon />
        </button>
      )}
    </div>
  );
}

/**
 * Static side showcase panel ("vitrina lateral") for program-specific sponsors and ad banners.
 * When a program has 2+ media ads, rotates them sequentially with fair time-slot distribution
 * (full playback per video spot or configured `durationMs` per image) plus subtle progress & manual controls.
 */
export default function ProgramAdsPanel({ ads = [], programName = '', onInspectAd }) {
  const mediaAds = useMemo(() => ads.filter((ad) => Boolean(ad.src)), [ads]);
  const textAds = useMemo(() => ads.filter((ad) => !ad.src && !ad.isContactNote), [ads]);
  const contactNotes = useMemo(() => ads.filter((ad) => !ad.src && ad.isContactNote), [ads]);
  const mediaSignature = useMemo(() => mediaAds.map((a) => a.id).join('|'), [mediaAds]);

  const [activeIndex, setActiveIndex] = useState(() => getInitialRotatingAdIndex(mediaAds));
  const [progressPct, setProgressPct] = useState(0);

  // Re-initialize fair starting slot only when the program's ad roster changes.
  useEffect(() => {
    setActiveIndex(getInitialRotatingAdIndex(mediaAds));
    setProgressPct(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSignature]);

  const isRotating = mediaAds.length > 1;
  const safeIndex = mediaAds.length > 0 ? activeIndex % mediaAds.length : 0;
  const activeMediaAd = mediaAds[safeIndex] || null;

  const advanceNext = useCallback(() => {
    if (mediaAds.length <= 1) return;
    setProgressPct(0);
    setActiveIndex((prev) => (prev + 1) % mediaAds.length);
  }, [mediaAds.length]);

  const advancePrev = useCallback(() => {
    if (mediaAds.length <= 1) return;
    setProgressPct(0);
    setActiveIndex((prev) => (prev - 1 + mediaAds.length) % mediaAds.length);
  }, [mediaAds.length]);

  const lastVideoProgressAtRef = useRef(Date.now());

  const handleVideoProgress = useCallback((pct) => {
    lastVideoProgressAtRef.current = Date.now();
    setProgressPct(pct);
  }, []);

  // Image ads rotate on their exact durationMs; video ads rotate natively via onEnded so every
  // 30s spot plays in full (including its outro CTA) even on slower connections. A stall watchdog
  // only advances if playback makes no progress for 12s (e.g. strict autoplay block or network drop).
  useEffect(() => {
    if (!isRotating || !activeMediaAd) return undefined;

    if (activeMediaAd.mediaType !== 'video') {
      const durationMs = activeMediaAd.durationMs || 15000;
      const startedAt = Date.now();
      setProgressPct(0);
      const tick = setInterval(() => {
        const pct = Math.min(100, ((Date.now() - startedAt) / durationMs) * 100);
        setProgressPct(pct);
      }, 120);
      const timer = setTimeout(() => {
        advanceNext();
      }, durationMs);
      return () => {
        clearInterval(tick);
        clearTimeout(timer);
      };
    }

    lastVideoProgressAtRef.current = Date.now();
    const stallCheck = setInterval(() => {
      if (document.hidden) {
        lastVideoProgressAtRef.current = Date.now();
        return;
      }
      if (Date.now() - lastVideoProgressAtRef.current >= 12000) {
        advanceNext();
      }
    }, 2000);
    return () => clearInterval(stallCheck);
  }, [isRotating, activeMediaAd, safeIndex, advanceNext]);

  if (!ads.length) return null;

  return (
    <div className="glass-shell rounded-[28px] p-4 sm:p-5 space-y-3.5 text-left text-slate-800 dark:text-slate-100">
      <div className="pb-3 border-b border-slate-200/70 dark:border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="pill-gold-soft px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider inline-block">
            Publicidad del programa
          </span>
          {programName && (
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate mt-1">
              {programName}
            </p>
          )}
        </div>

        {isRotating && (
          <div className="flex items-center gap-1 flex-shrink-0 pt-0.5">
            <button
              type="button"
              onClick={advancePrev}
              aria-label="Anuncio anterior"
              title="Anuncio anterior"
              className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-200 hover-accent-icon focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <ChevronLeftIcon className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-extrabold tabular-nums text-slate-500 dark:text-slate-400 px-1">
              {safeIndex + 1}/{mediaAds.length}
            </span>
            <button
              type="button"
              onClick={advanceNext}
              aria-label="Siguiente anuncio"
              title="Siguiente anuncio"
              className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-200 hover-accent-icon focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <ChevronRightIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {activeMediaAd && (
          <div className="glass-inner rounded-2xl p-2.5 sm:p-3 space-y-2.5">
            {/* Segmented progress indicator when multiple media ads share airtime */}
            {isRotating && (
              <div
                className="grid gap-1.5"
                style={{ gridTemplateColumns: `repeat(${mediaAds.length}, minmax(0, 1fr))` }}
                role="tablist"
                aria-label="Anuncios del programa"
              >
                {mediaAds.map((ad, idx) => {
                  const isActive = idx === safeIndex;
                  const fillWidth = isActive ? `${progressPct}%` : '0%';
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Ver anuncio ${idx + 1}: ${ad.title || ad.alt || 'Publicidad'}`}
                      title={ad.title || `Anuncio ${idx + 1}`}
                      onClick={() => {
                        setProgressPct(0);
                        setActiveIndex(idx);
                      }}
                      className="group py-1 focus:outline-none"
                    >
                      <span className="block h-1.5 w-full rounded-full bg-slate-300/65 dark:bg-white/15 overflow-hidden">
                        <span
                          className="block h-full rounded-full transition-[width] duration-150 ease-linear"
                          style={{
                            width: fillWidth,
                            background: 'linear-gradient(90deg, var(--hermon-from, #dfbc58), var(--hermon-to, #bd8f2a))',
                          }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeMediaAd.mediaType === 'video' ? (
              <SilentAdVideo
                key={activeMediaAd.id}
                ad={activeMediaAd}
                onInspectAd={onInspectAd}
                shouldLoop={!isRotating}
                onEnded={isRotating ? advanceNext : undefined}
                onProgress={isRotating ? handleVideoProgress : undefined}
              />
            ) : (
              <button
                type="button"
                onClick={() => onInspectAd?.(activeMediaAd)}
                title="Haz clic para ampliar"
                className="relative mx-auto block w-full rounded-xl overflow-hidden shadow-sm border border-white/80 dark:border-white/15 bg-white/50 dark:bg-slate-900/50 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <img
                  src={activeMediaAd.src}
                  alt={activeMediaAd.alt || activeMediaAd.title || 'Banner publicitario del programa'}
                  loading="lazy"
                  className="w-full h-auto max-h-[280px] sm:max-h-[320px] mx-auto object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center border border-white/25 group-hover:scale-110 transition-transform">
                  <ZoomIcon />
                </span>
              </button>
            )}

            {(activeMediaAd.badge || activeMediaAd.title || activeMediaAd.subtitle || activeMediaAd.url) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="min-w-[180px] flex-1 space-y-0.5">
                  {activeMediaAd.badge && (
                    <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider accent-icon">
                      {activeMediaAd.badge}
                    </span>
                  )}
                  {activeMediaAd.title && (
                    <h3 className="text-sm font-extrabold text-slate-800 dark:text-white leading-snug">
                      {activeMediaAd.title}
                    </h3>
                  )}
                  {activeMediaAd.subtitle && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeMediaAd.subtitle}
                    </p>
                  )}
                </div>

                {activeMediaAd.url && (
                  <a
                    href={activeMediaAd.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn-opal-gold px-3 py-1.5 rounded-xl text-xs font-bold flex-shrink-0 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    {activeMediaAd.linkLabel}
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {(textAds.length > 0 || contactNotes.length > 0) && (
          <div className="glass-inner rounded-2xl p-3 space-y-2">
            {textAds.length > 0 && (
              <>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Patrocinadores
                </span>
                <ul className="space-y-1.5">
                  {textAds.map((ad) => (
                    <li
                      key={ad.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/60 dark:bg-slate-900/40 px-3 py-2 border border-white/60 dark:border-white/5"
                    >
                      <div className="min-w-0 flex-1">
                        {ad.title && (
                          <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-white leading-snug">
                            <LinkedProgramText text={ad.title} />
                          </div>
                        )}
                        {ad.subtitle && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            <LinkedProgramText text={ad.subtitle} />
                          </div>
                        )}
                      </div>
                      {ad.url && (
                        <a
                          href={ad.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="text-xs font-bold accent-icon hover:underline flex-shrink-0"
                        >
                          {ad.linkLabel}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {contactNotes.map((note) => (
              <p
                key={note.id}
                className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 text-center pt-1"
              >
                <LinkedProgramText text={note.title} />
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
