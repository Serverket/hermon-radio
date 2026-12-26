import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultOverlayState,
  hydrateOverlayState,
  extractStateMeta,
  applyOverlayAction,
  applyLegacyPut,
  extractYoutubeId,
} from './overlayState.js';

const VDO_URL = 'https://vdo.ninja/?view=radiohermon_live&autoplay=1';
const VDO_PUSH_URL = 'https://vdo.ninja/?webcam&quality=1&push=radiohermon_live';
const YT_URL = 'https://youtu.be/dQw4w9WgXcQ';
const YT_LIVE_URL = 'https://www.youtube.com/live/liveStream99?si=abc';
const YT_SHORTS_URL = 'https://www.youtube.com/shorts/shortVid123';
const IMG_URL = 'https://www.radiohermonfm.com/programs/regular/AlfayOmega.webp';

test('PC 1 publishes VDO.ninja and PC 2 floats a Bible verse over the video without cutting the stream', () => {
  let state = createDefaultOverlayState('2026-12-13T14:00:00.000Z');
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1', '2026-12-13T14:01:00.000Z');

  assert.equal(state.visible, true);
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.recentSources.length, 1);
  assert.equal(state.recentSources[0].label, 'En Vivo · radiohermon_live');

  state = applyOverlayAction(
    state,
    'publish_text',
    {
      displayMode: 'over_video',
      title: 'bible:Juan 3:16',
      text: 'Juan 3:16 (RVR1960)\nPorque de tal manera amó Dios al mundo...',
      bgColor: '#fbf5e6',
      textColor: '#261d10',
    },
    'pc-2',
    '2026-12-13T14:02:00.000Z'
  );

  // Underlying live stream stays untouched
  assert.equal(state.visible, true);
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.caption.visible, true);
  assert.equal(state.caption.title, 'bible:Juan 3:16');
  assert.equal(state.updatedBy, 'pc-2');

  // Clearing text removes only the caption layer
  state = applyOverlayAction(state, 'clear_text', {}, 'pc-2', '2026-12-13T14:03:00.000Z');
  assert.equal(state.visible, true);
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.caption.visible, false);
});

test('PC 2 replaces video with multiple consecutive verses and clear_text restores PC 1 video', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');

  // Verse 1 replaces screen
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'replace', title: 'bible:Salmos 23:1', text: 'Salmos 23:1 (RVR1960)\nJehová es mi pastor' },
    'pc-2'
  );
  assert.equal(state.type, 'text');
  assert.equal(state.url, '');
  assert.equal(state.previousSource?.url, VDO_URL);

  // Verse 2 replaces Verse 1: must NOT lose VDO.ninja as previousSource
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'replace', title: 'bible:Romanos 8:28', text: 'Romanos 8:28 (RVR1960)\nY sabemos que a los que aman a Dios' },
    'pc-2'
  );
  assert.equal(state.type, 'text');
  assert.equal(state.previousSource?.url, VDO_URL);

  // Logical clear restores PC 1 VDO.ninja automatically
  state = applyOverlayAction(state, 'clear_text', {}, 'pc-2');
  assert.equal(state.visible, true);
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.previousSource, null);
});

test('PC 2 switches to YouTube video and recovers PC 1 stream via restore_previous or recentSources', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');
  const vdoId = state.recentSources[0].id;

  state = applyOverlayAction(state, 'publish_media', { type: 'youtube', url: YT_URL }, 'pc-2');
  assert.equal(state.type, 'youtube');
  assert.equal(state.url, YT_URL);
  assert.equal(state.previousSource?.url, VDO_URL);
  assert.equal(state.recentSources.length, 2);
  assert.equal(state.recentSources[0].type, 'youtube');
  assert.equal(state.recentSources[1].id, vdoId);

  // Restore previous swaps back to VDO and puts YouTube as previousSource
  state = applyOverlayAction(state, 'restore_previous', {}, 'pc-2');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.previousSource?.url, YT_URL);

  // Add image and verify recentSources switches directly to any item
  state = applyOverlayAction(state, 'publish_media', { type: 'image', url: IMG_URL }, 'pc-2');
  assert.equal(state.recentSources.length, 3);
  state = applyOverlayAction(state, 'restore_recent', { id: vdoId }, 'pc-2');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, VDO_URL);
});

test('recentSources deduplicates and caps at 5 entries, and remove_recent cleans up', () => {
  let state = createDefaultOverlayState();
  for (let i = 1; i <= 7; i += 1) {
    state = applyOverlayAction(state, 'publish_media', { type: 'youtube', url: `https://youtu.be/vid0000000${i}` }, 'pc-1');
  }
  assert.equal(state.recentSources.length, 5);
  assert.equal(state.recentSources[0].url, 'https://youtu.be/vid00000007');

  const idToRemove = state.recentSources[1].id;
  state = applyOverlayAction(state, 'remove_recent', { id: idToRemove }, 'pc-1');
  assert.equal(state.recentSources.length, 4);
  assert.ok(!state.recentSources.some((item) => item.id === idToRemove));
});

test('set_visibility, set_position, stop_all, hydrateOverlayState, and legacy PUT work seamlessly', () => {
  let state = createDefaultOverlayState();
  state = applyLegacyPut(state, { visible: true, type: 'vdoninja', url: VDO_URL, position: 'inline' }, 'legacy');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.recentSources.length, 1);

  state = applyOverlayAction(state, 'set_position', { position: 'fullscreen' }, 'pc-2');
  assert.equal(state.position, 'fullscreen');
  assert.equal(state.url, VDO_URL);

  state = applyOverlayAction(state, 'set_visibility', { visible: false }, 'pc-2');
  assert.equal(state.visible, false);
  assert.equal(state.url, VDO_URL);

  // Round-trip through Postgres hydration
  const hydrated = hydrateOverlayState({
    ...state,
    bg_color: state.bgColor,
    text_color: state.textColor,
    state_meta: extractStateMeta(state),
  });
  assert.equal(hydrated.revision, state.revision);
  assert.equal(hydrated.recentSources.length, 1);

  const stopped = applyOverlayAction(hydrated, 'stop_all', {}, 'pc-2');
  assert.equal(stopped.visible, false);
  assert.equal(stopped.url, '');
  assert.equal(stopped.text, '');
  assert.equal(stopped.previousSource, null);
  assert.equal(stopped.recentSources.length, 1); // preserved for 1-click relaunch
});

test('remove_recent on paused VDO or paused Image with text clears url/text/title completely (no ghost resume)', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL, position: 'inline' }, 'pc-1');
  const vdoId = state.recentSources[0].id;

  // Pause stream (keeps url for Reanudar)
  state = applyOverlayAction(state, 'set_visibility', { visible: false }, 'pc-1');
  assert.equal(state.visible, false);
  assert.equal(state.url, VDO_URL);

  // Clicking X (remove_recent) on that paused stream must wipe it completely
  state = applyOverlayAction(state, 'remove_recent', { id: vdoId }, 'pc-1');
  assert.equal(state.visible, false);
  assert.equal(state.url, '');
  assert.equal(state.text, '');
  assert.equal(state.title, '');
  assert.equal(state.recentSources.length, 0);
  assert.equal(state.previousSource, null);

  // Same for paused image that had overlay text
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'image', url: IMG_URL, text: 'Bienvenidos al culto', title: 'Culto' },
    'pc-1'
  );
  const imgId = state.recentSources[0].id;
  state = applyOverlayAction(state, 'set_visibility', { visible: false }, 'pc-1');
  state = applyOverlayAction(state, 'remove_recent', { id: imgId }, 'pc-1');
  assert.equal(state.visible, false);
  assert.equal(state.url, '');
  assert.equal(state.text, '');
  assert.equal(state.title, '');
  assert.equal(state.recentSources.length, 0);
});

test('clear_text on standalone Bible verse wipes text/title completely (no ghost paused verse) and never corrupts active media', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(
    state,
    'publish_text',
    { title: 'bible:Salmos 23:1', text: 'Salmos 23:1 (RVR1960)\nJehová es mi pastor' },
    'pc-1'
  );
  assert.equal(state.visible, true);
  assert.equal(state.type, 'text');

  // Clearing standalone verse must wipe text so LiveBroadcastBar shows nothing paused
  state = applyOverlayAction(state, 'clear_text', {}, 'pc-1');
  assert.equal(state.visible, false);
  assert.equal(state.text, '');
  assert.equal(state.title, '');

  // Stale clear_text while media is active without caption must NOT touch media
  state = applyOverlayAction(state, 'publish_media', { type: 'image', url: IMG_URL, title: 'Anuncio' }, 'pc-1');
  state = applyOverlayAction(state, 'clear_text', {}, 'pc-2');
  assert.equal(state.visible, true);
  assert.equal(state.type, 'image');
  assert.equal(state.url, IMG_URL);
  assert.equal(state.title, 'Anuncio');
});

test('set_visibility(true) on empty state throws instead of creating an empty live overlay', () => {
  let state = createDefaultOverlayState();
  assert.throws(() => applyOverlayAction(state, 'set_visibility', { visible: true }, 'pc-1'), /No hay transmisión/);

  // Also fails after stop_all
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');
  state = applyOverlayAction(state, 'stop_all', {}, 'pc-1');
  assert.throws(() => applyOverlayAction(state, 'set_visibility', { visible: true }, 'pc-2'), /No hay transmisión/);
});

test('publish_text rejects empty live text so it never accidentally wipes an active video stream', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');

  assert.throws(
    () => applyOverlayAction(state, 'publish_text', { text: '   ', visible: true, displayMode: 'replace' }, 'pc-2'),
    /Escribe un texto/
  );
  // Original state remains untouched
  assert.equal(state.visible, true);
  assert.equal(state.url, VDO_URL);

  // Over-video with visible:false clears only caption and keeps video live
  state = applyOverlayAction(state, 'publish_text', { text: 'Hola', displayMode: 'over_video' }, 'pc-2');
  assert.equal(state.caption.visible, true);
  state = applyOverlayAction(state, 'publish_text', { text: '', visible: false, displayMode: 'over_video' }, 'pc-2');
  assert.equal(state.visible, true);
  assert.equal(state.url, VDO_URL);
  assert.equal(state.caption.visible, false);
});

test('publish_media normalizes VDO push links to viewer URLs, parses YouTube /live/ and /shorts/, and rejects unsafe URLs', () => {
  let state = createDefaultOverlayState();

  // Push URL must NEVER be exposed to listeners; auto-converts to ?view=...&autoplay=1 and deduplicates
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_PUSH_URL }, 'pc-1');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.recentSources[0].label, 'En Vivo · radiohermon_live');

  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: 'vdo.ninja/?view=radiohermon_live' }, 'pc-2');
  assert.equal(state.url, VDO_URL);
  assert.equal(state.recentSources.length, 1);

  // YouTube /live/, /shorts/, iframe embed, and protocol-less URLs
  assert.equal(extractYoutubeId(YT_LIVE_URL), 'liveStream99');
  assert.equal(extractYoutubeId(YT_SHORTS_URL), 'shortVid123');
  assert.equal(extractYoutubeId('<iframe src="https://www.youtube.com/embed/abc123XYZ"></iframe>'), 'abc123XYZ');

  state = applyOverlayAction(state, 'publish_media', { type: 'youtube', url: YT_LIVE_URL }, 'pc-2');
  assert.equal(state.recentSources[0].label, 'YouTube · liveStream99');

  state = applyOverlayAction(state, 'publish_media', { type: 'youtube', url: YT_SHORTS_URL }, 'pc-2');
  assert.equal(state.recentSources[0].label, 'YouTube · shortVid123');

  // Relative image path is allowed
  state = applyOverlayAction(state, 'publish_media', { type: 'image', url: '/programs/regular/AlfayOmega.webp' }, 'pc-2');
  assert.equal(state.url, '/programs/regular/AlfayOmega.webp');

  // Dangerous or malformed URLs are rejected
  assert.throws(() => applyOverlayAction(state, 'publish_media', { type: 'image', url: 'javascript:alert(1)' }, 'pc-1'));
  assert.throws(() => applyOverlayAction(state, 'publish_media', { type: 'image', url: 'data:text/html,<h1>x</h1>' }, 'pc-1'));
  assert.throws(() => applyOverlayAction(state, 'publish_media', { type: 'image', url: 'not a url' }, 'pc-1'));
  assert.throws(() => applyOverlayAction(state, 'publish_media', { type: 'youtube', url: '   ' }, 'pc-1'));
});

test('clear_recent removes inactive recent sources and paused media while preserving any live stream', () => {
  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');
  state = applyOverlayAction(state, 'publish_media', { type: 'youtube', url: YT_URL }, 'pc-2');
  state = applyOverlayAction(state, 'publish_media', { type: 'image', url: IMG_URL }, 'pc-2');
  assert.equal(state.recentSources.length, 3);
  assert.ok(state.previousSource);

  // While image is LIVE, clear_recent keeps only the live image
  state = applyOverlayAction(state, 'clear_recent', {}, 'pc-2');
  assert.equal(state.visible, true);
  assert.equal(state.url, IMG_URL);
  assert.equal(state.previousSource, null);
  assert.equal(state.recentSources.length, 1);
  assert.equal(state.recentSources[0].url, IMG_URL);

  // While media is PAUSED, clear_recent wipes both paused media and history completely
  state = applyOverlayAction(state, 'set_visibility', { visible: false }, 'pc-2');
  state = applyOverlayAction(state, 'clear_recent', {}, 'pc-2');
  assert.equal(state.visible, false);
  assert.equal(state.url, '');
  assert.equal(state.recentSources.length, 0);
});

test('hydrateOverlayState never hydrates corrupt empty rows as visible and legacy PUT clears cleanly', () => {
  const corruptText = hydrateOverlayState({ visible: true, type: 'text', text: '   ', url: '' });
  assert.equal(corruptText.visible, false);

  const corruptMedia = hydrateOverlayState({ visible: true, type: 'vdoninja', url: '' });
  assert.equal(corruptMedia.visible, false);

  let state = createDefaultOverlayState();
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: VDO_URL }, 'pc-1');
  state = applyOverlayAction(state, 'publish_text', { text: 'Anuncio', displayMode: 'replace' }, 'pc-2');
  assert.ok(state.previousSource);

  // Legacy PUT hiding empty image clears previousSource too
  state = applyLegacyPut(state, { visible: false, type: 'image', url: '' }, 'old-browser');
  assert.equal(state.visible, false);
  assert.equal(state.url, '');
  assert.equal(state.previousSource, null);

  // Legacy PUT hiding empty text clears cleanly without throwing
  state = applyLegacyPut(state, { visible: false, type: 'text', text: '' }, 'old-browser');
  assert.equal(state.visible, false);
  assert.equal(state.text, '');
});

test('WHIP/WHEP live broadcasts use /watch/<stream>/ viewer and NEVER leak WHIP keys or fall back to empty P2P ?view=', () => {
  const WATCH_URL = 'https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1';
  const SECRET = 'super_secret_whip_key_999';
  let state = createDefaultOverlayState();

  // 1. Publishing /watch/<stream>/ preserves viewer URL, labels cleanly, and survives captions + DB hydration
  state = applyOverlayAction(state, 'publish_media', { type: 'image', url: WATCH_URL }, 'studio-pc');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, WATCH_URL);
  assert.equal(state.recentSources[0].label, 'En Vivo · radiohermon_live');

  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'over_video', title: 'bible:Salmos 133:1', text: 'Salmos 133:1 (RVR1960)\n¡Mirad cuán bueno...' },
    'operator-2'
  );
  assert.equal(state.url, WATCH_URL);
  assert.equal(state.caption.visible, true);

  const hydrated = hydrateOverlayState({
    ...state,
    bg_color: state.bgColor,
    text_color: state.textColor,
    state_meta: extractStateMeta(state),
  });
  assert.equal(hydrated.url, WATCH_URL);
  assert.equal(hydrated.type, 'vdoninja');

  // 2. Submitting a VDO push URL that already includes &whipout= MUST convert to /watch/<stream>/ (never ?view= and never leak key)
  const whipPushUrl = `https://vdo.ninja/?webcam&push=culto_especial&whipout=${encodeURIComponent(
    `https://hermon-radio.duckdns.org/whip/${SECRET}/culto_especial/whip`
  )}`;
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: whipPushUrl }, 'studio-pc');
  assert.equal(state.url, 'https://hermon-radio.duckdns.org/watch/culto_especial/?muted=1&autoplay=1&playsinline=1');
  assert.equal(state.url.includes(SECRET), false);
  assert.equal(state.url.includes('/whip/'), false);
  assert.equal(state.recentSources[0].label, 'En Vivo · culto_especial');

  // 3. Accidentally submitting a raw /whip/<secret>/<stream>/whip publish endpoint MUST sanitize to /watch/<stream>/
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'vdoninja', url: `https://hermon-radio.duckdns.org/whip/${SECRET}/radiohermon_live/whip` },
    'studio-pc'
  );
  assert.equal(state.url, WATCH_URL);
  assert.equal(state.url.includes(SECRET), false);
  assert.equal(state.url.includes('/whip/'), false);
});

test('set_audio_source toggles studio audio replacement safely and always resets to radio on pause/stop/switch', () => {
  const WATCH_URL = 'https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1';
  let state = createDefaultOverlayState();

  // Cannot enable studio audio without a live studio stream
  assert.throws(
    () => applyOverlayAction(state, 'set_audio_source', { audioSource: 'studio' }, 'studio-pc'),
    /Activa primero/
  );

  // Publish live studio stream with studio audio active
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'vdoninja', url: WATCH_URL, audioSource: 'studio', studioAudioOnly: false },
    'studio-pc'
  );
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, false);

  // Floating a Bible verse over studio video keeps studio audio running
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'over_video', title: 'bible:Juan 3:16', text: 'Juan 3:16 (RVR1960)\nPorque de tal manera...' },
    'pc-2'
  );
  assert.equal(state.audioSource, 'studio');

  // Toggle back to radio FM in real time
  state = applyOverlayAction(state, 'set_audio_source', { audioSource: 'radio' }, 'studio-pc');
  assert.equal(state.audioSource, 'radio');

  // Toggle to studio audio-only mode and round-trip through Postgres hydration
  state = applyOverlayAction(state, 'set_audio_source', { audioSource: 'studio', studioAudioOnly: true }, 'studio-pc');
  const hydrated = hydrateOverlayState({
    ...state,
    bg_color: state.bgColor,
    text_color: state.textColor,
    state_meta: extractStateMeta(state),
  });
  assert.equal(hydrated.audioSource, 'studio');
  assert.equal(hydrated.studioAudioOnly, true);

  // Pausing resets audioSource to radio so listeners never get stuck in silence
  state = applyOverlayAction(hydrated, 'set_visibility', { visible: false }, 'studio-pc');
  assert.equal(state.audioSource, 'radio');

  // Stopping resets both audioSource and studioAudioOnly
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'vdoninja', url: WATCH_URL, audioSource: 'studio', studioAudioOnly: true },
    'studio-pc'
  );
  state = applyOverlayAction(state, 'stop_all', {}, 'studio-pc');
  assert.equal(state.audioSource, 'radio');
  assert.equal(state.studioAudioOnly, false);
});

test('Cabina (radiohermon_live) and out-of-cabin Estudio (radiohermon_estudio) coexist cleanly in recentSources and switch with 1 click', () => {
  const CABIN_URL = 'https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1';
  const STUDIO_URL = 'https://hermon-radio.duckdns.org/watch/radiohermon_estudio/?muted=1&autoplay=1&playsinline=1';
  let state = createDefaultOverlayState();

  // 1. Cabina starts live video on radiohermon_live (FM audio)
  state = applyOverlayAction(state, 'publish_media', { type: 'vdoninja', url: CABIN_URL, audioSource: 'radio' }, 'cabina-pc');
  assert.equal(state.url, CABIN_URL);
  assert.equal(state.audioSource, 'radio');
  assert.equal(state.recentSources[0].label, 'En Vivo · radiohermon_live');
  const cabinId = state.recentSources[0].id;

  // 2. Remote operator controls Cabina audio/pause from afar without launching Estudio yet
  state = applyOverlayAction(state, 'set_audio_source', { audioSource: 'studio' }, 'phone-remote');
  assert.equal(state.audioSource, 'studio');
  state = applyOverlayAction(state, 'set_audio_source', { audioSource: 'radio' }, 'phone-remote');
  assert.equal(state.audioSource, 'radio');

  // 3. Remote operator takes over air on dedicated radiohermon_estudio channel with live studio audio
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'vdoninja', url: STUDIO_URL, audioSource: 'studio', studioAudioOnly: true },
    'phone-remote'
  );
  assert.equal(state.url, STUDIO_URL);
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, true);
  assert.equal(state.previousSource?.url, CABIN_URL);
  assert.equal(state.recentSources.length, 2);
  assert.equal(state.recentSources[0].label, 'En Vivo · radiohermon_estudio');
  assert.equal(state.recentSources[1].id, cabinId);

  // 4. 1-click return to Cabina restores radiohermon_live AND safely resets audioSource to radio FM!
  state = applyOverlayAction(state, 'restore_recent', { id: cabinId }, 'phone-remote');
  assert.equal(state.url, CABIN_URL);
  assert.equal(state.audioSource, 'radio');
  assert.equal(state.studioAudioOnly, false);
});

test('Bible verses (over_video AND replace) never interrupt Estudio audio in Video+Audio or Solo Audio modes', () => {
  const STUDIO_URL = 'https://hermon-radio.duckdns.org/watch/radiohermon_estudio/?muted=1&autoplay=1&playsinline=1';
  let state = createDefaultOverlayState();

  // Start Solo Audio Estudio with live studio audio
  state = applyOverlayAction(
    state,
    'publish_media',
    { type: 'vdoninja', url: STUDIO_URL, audioSource: 'studio', studioAudioOnly: true },
    'phone-remote'
  );
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, true);

  // 1. Float verse (over_video) -> keeps studio audio + solo audio flag
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'over_video', title: 'bible:Salmos 23:1', text: 'Salmos 23:1 (RVR1960)\nJehová es mi pastor' },
    'phone-remote'
  );
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, true);
  assert.equal(state.caption.visible, true);

  // 2. Replace screen with full-card Bible verse -> MUST preserve studio audio uninterrupted!
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'replace', title: 'bible:Salmos 91:1-2', text: 'Salmos 91:1-2 (RVR1960)\nEl que habita al abrigo del Altísimo...' },
    'phone-remote'
  );
  assert.equal(state.type, 'text');
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, true);
  assert.equal(state.previousSource?.url, STUDIO_URL);
  assert.equal(state.previousSource?.audioSource, 'studio');

  // 3. Second consecutive verse + Postgres round-trip -> studio audio still active!
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'replace', title: 'bible:Juan 14:6', text: 'Juan 14:6 (RVR1960)\nYo soy el camino...' },
    'phone-remote'
  );
  const hydrated = hydrateOverlayState({
    ...state,
    bg_color: state.bgColor,
    text_color: state.textColor,
    state_meta: extractStateMeta(state),
  });
  assert.equal(hydrated.type, 'text');
  assert.equal(hydrated.audioSource, 'studio');
  assert.equal(hydrated.studioAudioOnly, true);

  // 4. Clearing verse restores Solo Audio Estudio with studio audio STILL active!
  state = applyOverlayAction(hydrated, 'clear_text', {}, 'phone-remote');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.url, STUDIO_URL);
  assert.equal(state.audioSource, 'studio');
  assert.equal(state.studioAudioOnly, true);

  // 5. Returning audio to FM while a replace verse is up persists after clear_text
  state = applyOverlayAction(
    state,
    'publish_text',
    { displayMode: 'replace', title: 'bible:Romanos 8:28', text: 'Romanos 8:28 (RVR1960)\nY sabemos...' },
    'phone-remote'
  );
  state = applyOverlayAction(state, 'set_audio_source', { audioSource: 'radio' }, 'phone-remote');
  assert.equal(state.audioSource, 'radio');
  state = applyOverlayAction(state, 'clear_text', {}, 'phone-remote');
  assert.equal(state.type, 'vdoninja');
  assert.equal(state.audioSource, 'radio');
});
