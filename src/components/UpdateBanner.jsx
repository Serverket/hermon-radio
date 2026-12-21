import { useState, useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CloseIcon } from './Icons';

const UPDATE_POLL_INTERVAL_MS = 60 * 60 * 1000;
let updateCheckTimer = null;

const isDevPreviewBanner = () =>
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('preview') === 'update_banner';

/**
 * Service Worker update banner powered by vite-plugin-pwa (`registerType: 'prompt'`).
 * Polls once per hour for long-running listening sessions and fetches live release metadata.
 */
const UpdateBanner = () => {
  const [devPreviewDismissed, setDevPreviewDismissed] = useState(false);
  const devPreview = isDevPreviewBanner() && !devPreviewDismissed;
  const [releaseInfo, setReleaseInfo] = useState(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_, registration) {
      if (registration && !updateCheckTimer) {
        updateCheckTimer = window.setInterval(() => {
          registration.update();
        }, UPDATE_POLL_INTERVAL_MS);
      }
    },
  });

  const shouldShow = needRefresh || devPreview;

  useEffect(() => {
    if (!shouldShow) return undefined;
    const controller = new AbortController();

    fetch('/release-info.json', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && (data.version || data.note)) {
          setReleaseInfo({
            version: data.version || '',
            note: data.note || '',
          });
        }
      })
      .catch(() => {
        // Offline or missing release-info.json safely falls back to generic label
      });

    return () => controller.abort();
  }, [shouldShow]);

  if (!shouldShow) return null;

  const headline = releaseInfo?.version
    ? `Nueva versión v${releaseInfo.version}`
    : 'Nueva versión disponible';
  const subtitle = releaseInfo?.note || '';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 z-[9995] flex justify-center pointer-events-none"
      style={{
        top: 'calc(env(safe-area-inset-top, 0px) + 0.625rem)',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
      }}
    >
      <div className="pointer-events-auto w-full max-w-lg min-w-0 glass-shell rounded-2xl sm:rounded-full px-3 sm:pl-3.5 sm:pr-2 py-2 sm:py-1.5 flex items-center gap-2 sm:gap-2.5 shadow-xl border border-white/60 dark:border-white/15">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
        <div className="min-w-0 flex-1 text-left leading-tight">
          <p className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white truncate">
            {headline}
          </p>
          {subtitle && (
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
              {subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => (needRefresh ? updateServiceWorker(true) : window.location.reload())}
          className="btn-opal-gold px-3 py-1.5 sm:py-1 rounded-xl sm:rounded-full text-xs font-extrabold whitespace-nowrap flex-shrink-0 transition-transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          Actualizar
        </button>

        <button
          type="button"
          onClick={() => {
            setNeedRefresh(false);
            if (devPreview) setDevPreviewDismissed(true);
          }}
          aria-label="Cerrar aviso de actualización"
          title="Cerrar"
          className="glass-pill w-7 h-7 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <CloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export default UpdateBanner;

