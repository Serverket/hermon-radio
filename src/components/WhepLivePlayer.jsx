/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { createWhepSubscriber, resolveWhepEndpointFromWatchUrl } from '../utils/whipWhepClient';
import { MicIcon } from './Icons';

/**
 * Native MediaMTX WHEP receiver for `/watch/<streamId>/` broadcasts.
 * - Plays video cleanly inside an HTML5 `<video>` element (always muted on the video element itself
 *   when audio is routed through CustomPlayer or when `audioSource === 'radio'`).
 * - Exposes the live WebRTC `MediaStream` via `onStudioAudioStream` so CustomPlayer can take over
 *   volume, play/pause, and real-time spectrogram when `audioSource === 'studio'`.
 * - Falls back automatically to an `<iframe>` for non-WHEP URLs (e.g. external `vdo.ninja/?view=`).
 */
export default function WhepLivePlayer({
  url,
  audioSource = 'radio',
  studioAudioOnly = false,
  headlessAudioOnly = false,
  className = 'w-full h-full object-contain',
  onStudioAudioStream,
  fallbackIframeUrl = '',
}) {
  const whepEndpoint = resolveWhepEndpointFromWatchUrl(url);
  const videoRef = useRef(null);
  const [status, setStatus] = useState('connecting'); // 'connecting' | 'live' | 'fallback'
  const [hasVideoTrack, setHasVideoTrack] = useState(!studioAudioOnly);

  useEffect(() => {
    if (!whepEndpoint) {
      setStatus('fallback');
      onStudioAudioStream?.(null);
      return undefined;
    }

    let cancelled = false;
    let sub = null;
    let retryTimer = null;

    const connect = async () => {
      if (cancelled) return;
      setStatus('connecting');
      if (sub) {
        await sub.close?.();
        sub = null;
      }
      try {
        sub = await createWhepSubscriber({
          endpointUrl: whepEndpoint,
          onStream: (stream) => {
            if (cancelled) return;
            const hasVid = stream.getVideoTracks().length > 0 && !studioAudioOnly;
            setHasVideoTrack(hasVid);
            if (videoRef.current && hasVid) {
              videoRef.current.srcObject = stream;
              videoRef.current.play?.().catch(() => {});
            }
            onStudioAudioStream?.(stream);
            setStatus('live');
          },
          onStateChange: (state) => {
            if (cancelled) return;
            if (state === 'failed' || state === 'disconnected') {
              clearTimeout(retryTimer);
              retryTimer = setTimeout(connect, 2500);
            }
          },
        });
      } catch {
        if (!cancelled) {
          // Keep retrying WHEP cleanly (e.g., transient 404 while WHIP is still warming up)
          // so CustomPlayer receives the live MediaStream as soon as MediaMTX becomes ready.
          onStudioAudioStream?.(null);
          clearTimeout(retryTimer);
          retryTimer = setTimeout(connect, 2500);
        }
      }
    };

    connect();

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      sub?.close?.();
      onStudioAudioStream?.(null);
    };
  }, [whepEndpoint, studioAudioOnly, onStudioAudioStream]);

  // Headless audio-only keeper (e.g., while a full-card Bible verse is displayed during Studio audio)
  if (headlessAudioOnly) {
    return null;
  }

  // Solo Audio mode: show sleek audio-live visual card instead of black video box
  if (studioAudioOnly) {
    return (
      <div className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2.5 p-6 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/60 text-center">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shadow-lg">
          <MicIcon className="w-7 h-7 animate-pulse" />
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-extrabold text-white">Transmisión en Vivo · Estudio</p>
          <p className="text-xs text-emerald-300/90 font-semibold">
            {audioSource === 'studio'
              ? 'Audio en tiempo real activo en el reproductor'
              : 'Escucha el audio de Radio Hermón 95.3 FM en el reproductor'}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'fallback' || !whepEndpoint) {
    return (
      <iframe
        key={url}
        src={fallbackIframeUrl || url}
        allow="autoplay; camera; microphone; fullscreen; picture-in-picture; display-capture; clipboard-read; clipboard-write"
        allowFullScreen
        className="w-full h-full border-none"
        title="Transmisión en vivo"
        loading="eager"
      />
    );
  }

  return (
    <div className="relative w-full h-full bg-black">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        controls={hasVideoTrack}
        className={className}
      />
      {status === 'connecting' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-slate-300 text-xs font-semibold">
          <span className="w-7 h-7 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
          <span>Conectando señal de estudio…</span>
        </div>
      )}
    </div>
  );
}
