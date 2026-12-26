/* eslint-disable react/prop-types */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FullscreenModeIcon,
  InlineModeIcon,
  MicIcon,
  MicOffIcon,
  PauseIcon,
  PlayIcon,
  RadioIcon,
  RecordDotIcon,
  SlidersIcon,
  StopIcon,
  VideoCamIcon,
  VideoOffIcon,
} from './Icons';
import { createWhipPublisher } from '../utils/whipWhepClient';
import { getOverlayDisplayLabel, isSameVdoStream, resolveVdoPair, STUDIO_STREAM_ID } from '../utils/vdoUrl';

const VU_SEGMENTS = 16;

function formatRecTimer(sec = 0) {
  const t = Math.max(0, Number(sec || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

/**
 * Dedicated "Estudio" tab (new independent tab alongside Cabina's "En Vivo"):
 * - Designed for out-of-cabin broadcasts (phone/laptop) on dedicated channel `radiohermon_estudio`
 *   so it NEVER collides with Cabina's `radiohermon_live` stream.
 * - Full WebRTC WHIP studio (Video + Audio or Solo Audio), real-time VU meter, device selector,
 *   real-time `Radio 95.3 FM <-> Audio de Estudio` replacement, and synced A+V / audio-only recording.
 * - Cabin-aware remote control: if Cabina (or another device) is already live on `radiohermon_live`,
 *   displays a clean remote-control strip right at the top to pause, switch audio, record, or stop it.
 */
export default function StudioBroadcastTab({
  visible = false,
  isVertical = false,
  liveOverlay,
  overlayBusy = false,
  recordingBusy = false,
  activeRec = null,
  recElapsedSec = 0,
  whipPublishBase = '',
  studioViewUrl = '',
  onStudioActiveChange,
  onNotify,
  dispatchOverlayAction,
  onStartRecording,
  onStopRecording,
  onPublishStudioLive,
}) {
  const [studioActive, setStudioActive] = useState(false);
  const [studioStarting, setStudioStarting] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [whipState, setWhipState] = useState('idle'); // 'idle' | 'connecting' | 'connected' | 'disconnected'
  const [vuLevel, setVuLevel] = useState(0);
  const [vuDb, setVuDb] = useState(-60);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [videoDevices, setVideoDevices] = useState([]);
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [micGuardPrompt, setMicGuardPrompt] = useState(false);
  const [preferredAudioSource, setPreferredAudioSource] = useState('radio');

  // Distinguish THIS Studio channel (`radiohermon_estudio`) vs a remote/Cabina live stream (`radiohermon_live`, etc.)
  const isStudioChannelLive = Boolean(
    liveOverlay?.visible &&
      liveOverlay?.type === 'vdoninja' &&
      studioViewUrl &&
      isSameVdoStream(liveOverlay?.url, studioViewUrl)
  );
  const isRemoteLiveMedia = Boolean(
    liveOverlay?.type === 'vdoninja' &&
      liveOverlay?.url?.trim() &&
      (!studioViewUrl || !isSameVdoStream(liveOverlay?.url, studioViewUrl))
  );
  const isRemoteLiveActive = Boolean(isRemoteLiveMedia && liveOverlay?.visible);
  const isRemoteLivePaused = Boolean(isRemoteLiveMedia && !liveOverlay?.visible);
  const remoteLabel = isRemoteLiveMedia ? getOverlayDisplayLabel(liveOverlay) : '';
  const remoteStreamId = isRemoteLiveMedia
    ? resolveVdoPair(liveOverlay?.url).streamId || 'radiohermon_live'
    : 'radiohermon_live';
  const remoteAudioSource = liveOverlay?.audioSource === 'studio' ? 'studio' : 'radio';

  const activeAudioSource = isStudioChannelLive ? liveOverlay?.audioSource || 'radio' : preferredAudioSource;

  const videoElRef = useRef(null);
  const localStreamRef = useRef(null);
  const publisherRef = useRef(null);
  const audioCtxRef = useRef(null);
  const vuRafRef = useRef(null);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const vids = list.filter((d) => d.kind === 'videoinput');
      const auds = list.filter((d) => d.kind === 'audioinput');
      setVideoDevices(vids);
      setAudioDevices(auds);
      setSelectedVideoId((curr) => curr || vids[0]?.deviceId || '');
      setSelectedAudioId((curr) => curr || auds[0]?.deviceId || '');
    } catch {
      // Ignore permission race
    }
  }, []);

  const stopVuMeter = useCallback(() => {
    if (vuRafRef.current) {
      cancelAnimationFrame(vuRafRef.current);
      vuRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setVuLevel(0);
    setVuDb(-60);
  }, []);

  const startVuMeter = useCallback(
    (stream) => {
      stopVuMeter();
      if (!stream || stream.getAudioTracks().length === 0) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        src.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!audioCtxRef.current) return;
          const track = stream.getAudioTracks()[0];
          if (!track || !track.enabled || track.readyState !== 'live') {
            setVuLevel(0);
            setVuDb(-60);
          } else {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            const db = rms > 0.0001 ? Math.max(-60, Math.min(0, Math.round(20 * Math.log10(rms)))) : -60;
            const norm = Math.max(0, Math.min(1, (db + 54) / 50));
            setVuLevel(norm);
            setVuDb(db);
          }
          vuRafRef.current = requestAnimationFrame(tick);
        };
        vuRafRef.current = requestAnimationFrame(tick);
      } catch {
        // Ignore audio context autoplay errors
      }
    },
    [stopVuMeter]
  );

  const attachLocalPreview = useCallback((stream) => {
    if (videoElRef.current) {
      videoElRef.current.srcObject = stream || null;
    }
  }, []);

  useEffect(() => {
    onStudioActiveChange?.(studioActive);
  }, [studioActive, onStudioActiveChange]);

  useEffect(() => {
    if (studioActive && camEnabled && localStreamRef.current) {
      attachLocalPreview(localStreamRef.current);
    }
  }, [studioActive, camEnabled, attachLocalPreview]);

  const teardownStudio = useCallback(async () => {
    stopVuMeter();
    if (publisherRef.current) {
      await publisherRef.current.close();
      publisherRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    attachLocalPreview(null);
    setStudioActive(false);
    setWhipState('idle');
    setMicGuardPrompt(false);
    setDevicesOpen(false);
  }, [stopVuMeter, attachLocalPreview]);

  useEffect(() => () => {
    teardownStudio();
  }, [teardownStudio]);

  const connectWhipStream = useCallback(
    async (stream) => {
      const cleanBase = String(whipPublishBase || '').trim().replace(/\/$/, '');
      if (!cleanBase || !stream) return;
      if (publisherRef.current) {
        await publisherRef.current.close();
        publisherRef.current = null;
      }
      setWhipState('connecting');
      try {
        publisherRef.current = await createWhipPublisher({
          endpointUrl: `${cleanBase}/${encodeURIComponent(STUDIO_STREAM_ID)}/whip`,
          stream,
          onStateChange: (st) => {
            if (st === 'connected') setWhipState('connected');
            else if (st === 'failed' || st === 'disconnected') setWhipState('disconnected');
          },
        });
      } catch (whipErr) {
        setWhipState('disconnected');
        onNotify?.(`Estudio local listo (WHIP pendiente: ${whipErr.message})`, 'error');
      }
    },
    [whipPublishBase, onNotify]
  );

  const startStudio = async ({ audioOnly = false } = {}) => {
    if (studioStarting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStudioError('Este navegador no permite acceso a cámara/micrófono (requiere HTTPS).');
      return;
    }
    setStudioStarting(true);
    setStudioError('');
    setMicGuardPrompt(false);
    try {
      const constraints = {
        audio: selectedAudioId
          ? { deviceId: { ideal: selectedAudioId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: audioOnly
          ? false
          : selectedVideoId
            ? { deviceId: { ideal: selectedVideoId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      localStreamRef.current = stream;
      setCamEnabled(!audioOnly && stream.getVideoTracks().length > 0);
      setMicEnabled(stream.getAudioTracks().length > 0);
      setStudioActive(true);
      if (audioOnly) {
        setPreferredAudioSource('studio');
      }
      await refreshDevices();
      startVuMeter(stream);
      await connectWhipStream(stream);
    } catch (err) {
      setStudioError(
        err?.name === 'NotAllowedError'
          ? 'Permiso de cámara/micrófono denegado. Habilítalo en el candado del navegador.'
          : err?.message || 'No se pudo iniciar la cámara o el micrófono.'
      );
    } finally {
      setStudioStarting(false);
    }
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
    if (next) setMicGuardPrompt(false);
  };

  const toggleCam = async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const existingVideo = stream.getVideoTracks()[0];
    if (camEnabled && existingVideo) {
      existingVideo.enabled = false;
      setCamEnabled(false);
      if (isStudioChannelLive) {
        await dispatchOverlayAction(
          'set_audio_source',
          { audioSource: activeAudioSource, studioAudioOnly: true },
          'Modo Solo Audio activo'
        );
      }
      return;
    }

    if (existingVideo && existingVideo.readyState === 'live') {
      existingVideo.enabled = true;
      setCamEnabled(true);
      if (isStudioChannelLive) {
        await dispatchOverlayAction(
          'set_audio_source',
          { audioSource: activeAudioSource, studioAudioOnly: false },
          'Cámara activada en vivo'
        );
      }
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: selectedVideoId
          ? { deviceId: { ideal: selectedVideoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (newTrack) {
        stream.addTrack(newTrack);
        const replaced = await publisherRef.current?.replaceTrack('video', newTrack);
        // If studio originally started in Solo Audio (no video sender in SDP), republish WHIP cleanly with video+audio
        if (!replaced && whipPublishBase) {
          await connectWhipStream(stream);
        }
        setCamEnabled(true);
        attachLocalPreview(stream);
        if (isStudioChannelLive) {
          await dispatchOverlayAction(
            'set_audio_source',
            { audioSource: activeAudioSource, studioAudioOnly: false },
            'Cámara encendida al aire'
          );
        }
      }
    } catch {
      onNotify?.('No se pudo activar la cámara', 'error');
    }
  };

  const switchDevice = async (kind, deviceId) => {
    if (kind === 'video') setSelectedVideoId(deviceId);
    else setSelectedAudioId(deviceId);
    const stream = localStreamRef.current;
    if (!stream || !deviceId) return;

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(
        kind === 'video'
          ? { video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } }
          : { audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true } }
      );
      const nextTrack = kind === 'video' ? nextStream.getVideoTracks()[0] : nextStream.getAudioTracks()[0];
      if (!nextTrack) return;

      const oldTracks = kind === 'video' ? stream.getVideoTracks() : stream.getAudioTracks();
      oldTracks.forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      if (kind === 'audio') nextTrack.enabled = micEnabled;
      if (kind === 'video') nextTrack.enabled = camEnabled;
      stream.addTrack(nextTrack);
      await publisherRef.current?.replaceTrack(kind, nextTrack);
      if (kind === 'video') attachLocalPreview(stream);
      if (kind === 'audio') startVuMeter(stream);
      onNotify?.(kind === 'video' ? 'Cámara actualizada en vivo' : 'Micrófono actualizado en vivo', 'success');
    } catch {
      onNotify?.('No se pudo cambiar de dispositivo', 'error');
    }
  };

  const handleSelectAudioSource = async (nextSource, { forceUnmute = false } = {}) => {
    if (nextSource === 'studio' && !micEnabled && !forceUnmute) {
      setMicGuardPrompt(true);
      return;
    }
    if (forceUnmute && !micEnabled) {
      toggleMic();
    }
    setMicGuardPrompt(false);
    setPreferredAudioSource(nextSource);
    if (isStudioChannelLive) {
      await dispatchOverlayAction(
        'set_audio_source',
        { audioSource: nextSource, studioAudioOnly: !camEnabled },
        nextSource === 'studio'
          ? 'Audio de Estudio al aire en tiempo real'
          : 'Audio devuelto a Radio 95.3 FM'
      );
    }
  };

  const publishFromStudio = async ({ withRecording = false } = {}) => {
    const audioSource = activeAudioSource === 'studio' && micEnabled ? 'studio' : 'radio';
    await onPublishStudioLive?.({
      withRecording,
      visible: true,
      audioSource,
      studioAudioOnly: !camEnabled,
      streamId: STUDIO_STREAM_ID,
    });
  };

  const stopAndCloseStudio = async () => {
    const shouldStopRec =
      Boolean(activeRec && activeRec.status === 'recording') &&
      window.confirm('También hay una grabación en curso. ¿Detener y guardar la grabación también?');
    await teardownStudio();
    if (isStudioChannelLive) {
      await dispatchOverlayAction('stop_all', {}, 'Estudio cerrado y transmisión detenida');
    }
    if (shouldStopRec) {
      await onStopRecording?.();
    }
  };

  const isStudioAudioLive = activeAudioSource === 'studio';
  const litSegments = Math.round(vuLevel * VU_SEGMENTS);
  const remoteNextPos = liveOverlay?.position === 'fullscreen' ? 'inline' : 'fullscreen';

  return (
    <div className={visible ? 'space-y-3' : 'hidden'}>
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Estudio Remoto
          </span>
          {studioActive && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 ${
                whipState === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : whipState === 'connecting'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    : 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border border-slate-400/25'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  whipState === 'connected'
                    ? 'bg-emerald-500'
                    : whipState === 'connecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-400'
                }`}
              />
              {whipState === 'connected' ? 'WHIP HD' : whipState === 'connecting' ? 'Conectando…' : 'Local'}
            </span>
          )}
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Canal propio: <strong className="text-slate-700 dark:text-slate-200">{STUDIO_STREAM_ID}</strong>
        </span>
      </div>

      {/* REMOTE CONTROL CARD: Active or Paused Cabina / External Broadcast controlled at a distance */}
      {isRemoteLiveMedia && (
        <div className="glass-inner rounded-2xl p-3 border border-emerald-500/30 dark:border-emerald-400/25 bg-emerald-500/5 space-y-2.5">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 ${
                    isRemoteLiveActive
                      ? 'badge-emerald-live'
                      : 'glass-pill text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isRemoteLiveActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  {isRemoteLiveActive ? 'CABINA AL AIRE' : 'CABINA EN PAUSA'}
                </span>
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                  {remoteLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Iniciada desde cabina u otro dispositivo · puedes controlarla a distancia o preparar tu Estudio aparte sin cortarla.
              </p>
            </div>
          </div>

          {/* Remote Controls Grid (responsive from 320px upwards) */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
            <button
              type="button"
              disabled={overlayBusy}
              onClick={() =>
                dispatchOverlayAction(
                  'set_visibility',
                  { visible: !isRemoteLiveActive },
                  isRemoteLiveActive ? 'Transmisión de cabina en pausa' : 'Transmisión de cabina reanudada'
                )
              }
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 glass-pill disabled:opacity-50 ${
                isRemoteLiveActive
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isRemoteLiveActive ? <PauseIcon className="w-3.5 h-3.5" /> : <PlayIcon className="w-3.5 h-3.5" />}
              <span>{isRemoteLiveActive ? 'Pausar cabina' : 'Reanudar cabina'}</span>
            </button>

            {isRemoteLiveActive && (
              <button
                type="button"
                disabled={overlayBusy}
                onClick={() =>
                  dispatchOverlayAction(
                    'set_audio_source',
                    { audioSource: remoteAudioSource === 'studio' ? 'radio' : 'studio' },
                    remoteAudioSource === 'studio'
                      ? 'Audio de cabina devuelto a 95.3 FM'
                      : 'Audio directo de cabina activado en web'
                  )
                }
                className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                  remoteAudioSource === 'studio'
                    ? 'bg-emerald-600 text-white'
                    : 'glass-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                {remoteAudioSource === 'studio' ? <RadioIcon className="w-3.5 h-3.5" /> : <MicIcon className="w-3.5 h-3.5" />}
                <span>{remoteAudioSource === 'studio' ? 'Volver a FM' : 'Audio directo'}</span>
              </button>
            )}

            {activeRec ? (
              <button
                type="button"
                disabled={recordingBusy || activeRec.status === 'processing'}
                onClick={onStopRecording}
                className="py-2 px-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <StopIcon className="w-3 h-3" />
                <span>REC {formatRecTimer(recElapsedSec)}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={recordingBusy}
                onClick={() =>
                  onStartRecording?.({
                    streamId: remoteStreamId,
                    audioSource: remoteAudioSource,
                  })
                }
                className="py-2 px-2.5 rounded-xl glass-pill text-red-600 dark:text-red-400 hover:bg-red-500/10 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RecordDotIcon className="w-3 h-3" />
                <span>Grabar cabina</span>
              </button>
            )}

            {isRemoteLiveActive && (
              <button
                type="button"
                disabled={overlayBusy}
                onClick={() =>
                  dispatchOverlayAction(
                    'set_position',
                    { position: remoteNextPos },
                    remoteNextPos === 'fullscreen' ? 'Cabina en pantalla completa' : 'Cabina en modo integrado'
                  )
                }
                className="py-2 px-2.5 rounded-xl glass-pill text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {remoteNextPos === 'fullscreen' ? (
                  <FullscreenModeIcon className="w-3.5 h-3.5" />
                ) : (
                  <InlineModeIcon className="w-3.5 h-3.5" />
                )}
                <span>{remoteNextPos === 'fullscreen' ? 'Completa' : 'Integrado'}</span>
              </button>
            )}

            {(isRemoteLiveActive || isRemoteLivePaused) && (
              <button
                type="button"
                disabled={overlayBusy}
                onClick={() => dispatchOverlayAction('stop_all', {}, 'Transmisión de cabina detenida')}
                className="col-span-2 sm:col-span-1 py-2 px-2.5 rounded-xl glass-pill text-red-600 dark:text-red-400 hover:bg-red-500/10 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <StopIcon className="w-3 h-3" />
                <span>Detener cabina</span>
              </button>
            )}
          </div>
        </div>
      )}

      {studioError && (
        <div className="rounded-xl px-3 py-2 text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300">
          {studioError}
        </div>
      )}

      {/* STANDBY LAUNCHER (for out-of-cabin live transmission) */}
      {!studioActive && (
        <div className={`grid gap-2.5 ${isVertical ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
          <button
            type="button"
            disabled={studioStarting}
            onClick={() => startStudio({ audioOnly: false })}
            className="btn-opal-gold p-3.5 sm:p-4 rounded-2xl text-left flex items-center gap-3 transition-transform hover:scale-[1.01] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <VideoCamIcon className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm leading-tight">Iniciar Estudio (Video + Audio)</p>
              <p className="text-[11px] opacity-90 mt-0.5 leading-snug">
                Desde celular o laptop · VU meter, grabación y audio en vivo
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={studioStarting}
            onClick={() => startStudio({ audioOnly: true })}
            className="glass-inner hover:bg-white/60 dark:hover:bg-white/10 p-3.5 sm:p-4 rounded-2xl text-left flex items-center gap-3 border border-amber-500/25 dark:border-amber-400/20 transition-all hover:scale-[1.01] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl pill-gold-soft flex items-center justify-center flex-shrink-0">
              <MicIcon className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm text-slate-800 dark:text-slate-100 leading-tight">
                Solo Audio (Micrófono)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                Reemplaza el audio web en tiempo real sin encender cámara
              </p>
            </div>
          </button>
        </div>
      )}

      {/* ACTIVE NATIVE STUDIO CONSOLE */}
      {studioActive && (
        <div className="space-y-2.5 sm:space-y-3">
          {/* Monitor Frame (Video 16:9 or Compact Solo Audio Console) */}
          <div
            className={`relative w-full rounded-2xl overflow-hidden bg-slate-950 border-2 border-white/60 dark:border-white/15 shadow-xl ${
              camEnabled ? 'aspect-video max-h-56 sm:max-h-64 md:max-h-72' : 'min-h-[146px] py-5 px-4 flex flex-col justify-between'
            }`}
          >
            {camEnabled ? (
              <video
                ref={videoElRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center gap-2 pt-5 pb-6">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center border transition-all ${
                    micEnabled
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300 shadow-lg shadow-emerald-500/10'
                      : 'bg-slate-800 border-white/10 text-slate-400'
                  }`}
                >
                  {micEnabled ? <MicIcon className="w-7 h-7" /> : <MicOffIcon className="w-7 h-7" />}
                </div>
                <div>
                  <p className="text-sm font-extrabold text-white">Estudio · Modo Solo Audio</p>
                  <p className="text-[11px] text-slate-400">
                    {micEnabled ? 'Micrófono activo · Sin consumo de video' : 'Micrófono silenciado localmente'}
                  </p>
                </div>
              </div>
            )}

            {/* Top Left Badges (padded right so never collides with Dispositivos button) */}
            <div className="absolute top-2.5 left-2.5 right-12 sm:right-32 flex items-center gap-1.5 flex-wrap z-10">
              {isStudioChannelLive && (
                <span className="bg-red-600/95 text-white text-[10px] font-extrabold px-2.5 py-1 rounded-xl shadow flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                  AL AIRE
                </span>
              )}
              <span
                className={`px-2 py-1 rounded-xl text-[10px] font-extrabold backdrop-blur-md border inline-flex items-center gap-1 ${
                  isStudioAudioLive
                    ? 'bg-emerald-600/90 text-white border-emerald-300/40'
                    : 'bg-black/65 text-amber-300 border-white/15'
                }`}
              >
                {isStudioAudioLive ? <MicIcon className="w-3 h-3" /> : <RadioIcon className="w-3 h-3" />}
                {isStudioAudioLive ? 'Audio: Estudio' : 'Audio: Radio FM'}
              </span>
              {activeRec && (
                <span className="bg-red-600/90 text-white text-[10px] font-extrabold px-2 py-1 rounded-xl inline-flex items-center gap-1 backdrop-blur-md">
                  <RecordDotIcon className="w-2.5 h-2.5 animate-pulse" />
                  REC {formatRecTimer(recElapsedSec)}
                </span>
              )}
            </div>

            {/* Top Right Devices Button */}
            <button
              type="button"
              onClick={() => {
                refreshDevices();
                setDevicesOpen((v) => !v);
              }}
              className={`absolute top-2.5 right-2.5 z-10 px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 backdrop-blur-md border transition-colors ${
                devicesOpen
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-black/60 hover:bg-black/80 text-white border-white/20'
              }`}
              title="Seleccionar cámara y micrófono"
            >
              <SlidersIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dispositivos</span>
            </button>

            {/* Bottom Docked Real-Time VU Meter */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-3 pt-4 pb-2.5 flex items-center gap-2.5 z-10">
              <span className={`flex-shrink-0 ${micEnabled ? 'text-emerald-400' : 'text-red-400'}`}>
                {micEnabled ? <MicIcon className="w-3.5 h-3.5" /> : <MicOffIcon className="w-3.5 h-3.5" />}
              </span>
              <div className="flex-1 flex items-center gap-0.5 h-2.5" aria-label="Nivel de micrófono">
                {Array.from({ length: VU_SEGMENTS }).map((_, i) => {
                  const active = micEnabled && i < litSegments;
                  const segColor =
                    i >= 13 ? 'bg-red-500' : i >= 10 ? 'bg-amber-400' : 'bg-emerald-400';
                  return (
                    <span
                      key={i}
                      className={`flex-1 h-full rounded-[2px] transition-colors duration-75 ${
                        active ? segColor : 'bg-white/15'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-[10px] font-mono font-bold text-slate-200 tabular-nums w-12 text-right flex-shrink-0">
                {micEnabled ? `${vuDb} dB` : 'MUDO'}
              </span>
            </div>
          </div>

          {/* Collapsible Device Selector */}
          {devicesOpen && (
            <div className="glass-inner rounded-2xl p-3 border border-amber-500/25 dark:border-amber-400/20 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Cámara
                </label>
                <select
                  value={selectedVideoId}
                  onChange={(e) => switchDevice('video', e.target.value)}
                  className="glass-inner bg-white/80 dark:bg-slate-800/90 border border-slate-300/60 dark:border-white/15 w-full rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  {videoDevices.length === 0 ? (
                    <option value="" className="bg-white dark:bg-slate-900">Cámara predeterminada</option>
                  ) : (
                    videoDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId} className="bg-white dark:bg-slate-900">
                        {d.label || `Cámara ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Micrófono
                </label>
                <select
                  value={selectedAudioId}
                  onChange={(e) => switchDevice('audio', e.target.value)}
                  className="glass-inner bg-white/80 dark:bg-slate-800/90 border border-slate-300/60 dark:border-white/15 w-full rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  {audioDevices.length === 0 ? (
                    <option value="" className="bg-white dark:bg-slate-900">Micrófono predeterminado</option>
                  ) : (
                    audioDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId} className="bg-white dark:bg-slate-900">
                        {d.label || `Micrófono ${idx + 1}`}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          )}

          {/* Anti-Silence Safety Banner */}
          {(micGuardPrompt || (isStudioAudioLive && !micEnabled)) && (
            <div className="rounded-2xl p-3 bg-amber-500/15 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-800 dark:text-amber-200 leading-snug">
                {isStudioAudioLive && !micEnabled
                  ? '⚠️ Tu micrófono está silenciado mientras el audio de Estudio está al aire.'
                  : '⚠️ Activa tu micrófono primero para no enviar silencio a los oyentes.'}
              </div>
              <button
                type="button"
                onClick={() => handleSelectAudioSource('studio', { forceUnmute: true })}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap self-start sm:self-auto"
              >
                Activar mic ahora
              </button>
            </div>
          )}

          {/* Responsive Two-Column Console: Local Inputs + Real-Time Audio On-Air Mixer */}
          <div className={`grid gap-2.5 ${isVertical ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'}`}>
            <div className={`glass-inner rounded-2xl p-2.5 sm:p-3 space-y-2 ${isVertical ? '' : 'md:col-span-5'}`}>
              <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Entradas locales
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all border ${
                    camEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                      : 'glass-pill border-slate-300/40 dark:border-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {camEnabled ? <VideoCamIcon className="w-4 h-4 flex-shrink-0" /> : <VideoOffIcon className="w-4 h-4 flex-shrink-0" />}
                  <span className="truncate">{camEnabled ? 'Cámara ON' : 'Cámara OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all border ${
                    micEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/15 border-red-500/35 text-red-600 dark:text-red-400'
                  }`}
                >
                  {micEnabled ? <MicIcon className="w-4 h-4 flex-shrink-0" /> : <MicOffIcon className="w-4 h-4 flex-shrink-0" />}
                  <span className="truncate">{micEnabled ? 'Mic ON' : 'Mic Mudo'}</span>
                </button>
              </div>
            </div>

            <div className={`glass-inner rounded-2xl p-2.5 sm:p-3 space-y-2 ${isVertical ? '' : 'md:col-span-7'}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Audio al aire (tiempo real)
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full whitespace-nowrap flex-shrink-0 ${
                    isStudioAudioLive
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'pill-gold-soft'
                  }`}
                >
                  {isStudioAudioLive ? 'Reemplazando stream' : 'Señal FM normal'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/70">
                <button
                  type="button"
                  disabled={overlayBusy}
                  onClick={() => handleSelectAudioSource('radio')}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                    !isStudioAudioLive
                      ? 'btn-opal-gold shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <RadioIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">Radio 95.3 FM</span>
                </button>
                <button
                  type="button"
                  disabled={overlayBusy}
                  onClick={() => handleSelectAudioSource('studio')}
                  className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all ${
                    isStudioAudioLive
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/5'
                  }`}
                >
                  <MicIcon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">Audio Estudio</span>
                </button>
              </div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
                {isStudioAudioLive
                  ? 'Oyentes en radiohermonfm.com escuchan tu micrófono en tiempo real (grabación A+V sincronizada).'
                  : 'Oyentes siguen escuchando la señal 95.3 FM; el video del estudio sale sin eco.'}
              </p>
            </div>
          </div>

          {/* Broadcast & Recording Actions (clean grid on mobile, inline flex on desktop) */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {isStudioChannelLive ? (
              <>
                <button
                  type="button"
                  disabled={overlayBusy}
                  onClick={() =>
                    dispatchOverlayAction(
                      'set_visibility',
                      { visible: false },
                      'Estudio en pausa (audio devuelto a FM)'
                    )
                  }
                  className="px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <PauseIcon className="w-3.5 h-3.5" />
                  <span>Pausar</span>
                </button>
                {activeRec ? (
                  <button
                    type="button"
                    disabled={recordingBusy || activeRec.status === 'processing'}
                    onClick={onStopRecording}
                    className="px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <StopIcon className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>REC {formatRecTimer(recElapsedSec)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={recordingBusy}
                    onClick={() =>
                      onStartRecording?.({
                        streamId: STUDIO_STREAM_ID,
                        audioSource: activeAudioSource,
                        studioAudioOnly: !camEnabled,
                      })
                    }
                    className="px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <RecordDotIcon className="w-3.5 h-3.5" />
                    <span>Grabar</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={overlayBusy}
                  onClick={() => publishFromStudio({ withRecording: false })}
                  className="sm:flex-1 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap disabled:opacity-50"
                >
                  <PlayIcon className="w-3.5 h-3.5" />
                  <span>{isRemoteLiveActive ? 'Tomar el aire' : 'Transmitir'}</span>
                </button>
                {!activeRec && (
                  <button
                    type="button"
                    disabled={overlayBusy || recordingBusy}
                    onClick={() => publishFromStudio({ withRecording: true })}
                    className="sm:flex-1 px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap disabled:opacity-50"
                  >
                    <RecordDotIcon className="w-3.5 h-3.5" />
                    <span>Transmitir y Grabar</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              disabled={overlayBusy}
              onClick={stopAndCloseStudio}
              className="col-span-2 sm:col-span-1 px-3.5 py-2.5 rounded-xl glass-pill text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              title="Cerrar cámara, micrófono y detener Estudio"
            >
              <StopIcon className="w-3.5 h-3.5" />
              <span>{isStudioChannelLive ? 'Detener Estudio' : 'Cerrar Estudio'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
