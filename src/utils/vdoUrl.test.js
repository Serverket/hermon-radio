import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VDO_PUSH,
  DEFAULT_VDO_VIEW,
  buildYoutubeEmbedUrl,
  extractYoutubeId,
  formatRelativeSavedTime,
  getOverlayDisplayLabel,
  getRecentSourcePreviewMeta,
  isSafeMediaUrl,
  isSameVdoStream,
  resolveLiveBroadcastPair,
  resolveVdoPair,
  resolveWhipViewerUrl,
  withWhipMirror,
} from './vdoUrl.js';

test('resolveVdoPair and isSameVdoStream handle default, push, view, and iframe VDO links', () => {
  const def = resolveVdoPair('');
  assert.equal(def.viewUrl, DEFAULT_VDO_VIEW);
  assert.equal(def.streamId, 'radiohermon_live');

  const fromPush = resolveVdoPair('https://vdo.ninja/?webcam&push=culto_domingo&muted');
  assert.equal(fromPush.viewUrl, 'https://vdo.ninja/?view=culto_domingo&autoplay=1');
  assert.equal(fromPush.streamId, 'culto_domingo');

  const fromIframe = resolveVdoPair('<iframe src="https://vdo.ninja/?view=culto_domingo"></iframe>');
  assert.equal(fromIframe.viewUrl, 'https://vdo.ninja/?view=culto_domingo&autoplay=1');
  assert.equal(isSameVdoStream(fromPush.viewUrl, fromIframe.viewUrl), true);
  assert.equal(isSameVdoStream('https://vdo.ninja/?view=radiohermon_live', DEFAULT_VDO_VIEW), true);
  assert.equal(isSameVdoStream('https://vdo.ninja/?view=otro', DEFAULT_VDO_VIEW), false);
});

test('buildYoutubeEmbedUrl and extractYoutubeId support watch, youtu.be, /live/, /shorts/, /embed/, and iframes', () => {
  assert.equal(extractYoutubeId('https://youtu.be/dQw4w9WgXcQ?t=10'), 'dQw4w9WgXcQ');
  assert.equal(extractYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYoutubeId('https://www.youtube.com/live/liveStream99?si=xyz'), 'liveStream99');
  assert.equal(extractYoutubeId('https://www.youtube.com/shorts/shortClip77'), 'shortClip77');
  assert.equal(extractYoutubeId('youtube.com/live/noProto123'), 'noProto123');
  assert.equal(extractYoutubeId('<iframe src="https://www.youtube.com/embed/embId555"></iframe>'), 'embId555');

  assert.equal(
    buildYoutubeEmbedUrl('https://www.youtube.com/live/liveStream99?si=xyz'),
    'https://www.youtube.com/embed/liveStream99?autoplay=1&mute=0&controls=1&rel=0'
  );
  assert.equal(
    getOverlayDisplayLabel({ type: 'youtube', url: 'https://www.youtube.com/live/liveStream99' }),
    'YouTube · liveStream99'
  );
});

test('isSafeMediaUrl allows https, http, relative paths, and data:image while rejecting unsafe schemes', () => {
  assert.equal(isSafeMediaUrl('https://www.radiohermonfm.com/img.png'), true);
  assert.equal(isSafeMediaUrl('youtu.be/dQw4w9WgXcQ'), true);
  assert.equal(isSafeMediaUrl('/programs/regular/AlfayOmega.webp'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<b>bad</b>'), false);
  assert.equal(isSafeMediaUrl('hola mundo'), false);
  assert.equal(isSafeMediaUrl('   '), false);
});

test('withWhipMirror appends MediaMTX WHIP target and resolveWhipViewerUrl derives public /watch/ WHEP viewer', () => {
  const base = 'https://hermon-radio.duckdns.org/whip/secretkey';
  const mirrored = withWhipMirror(DEFAULT_VDO_PUSH, base, 'radiohermon_live');
  const parsed = new URL(mirrored);
  assert.equal(parsed.searchParams.get('push'), 'radiohermon_live');
  assert.equal(parsed.searchParams.get('whipout'), `${base}/radiohermon_live/whip`);
  assert.equal(withWhipMirror(DEFAULT_VDO_PUSH, '', 'radiohermon_live'), DEFAULT_VDO_PUSH);
  assert.equal(withWhipMirror('https://example.com/cam', base, 'radiohermon_live'), 'https://example.com/cam');

  const viewer = resolveWhipViewerUrl(base, 'radiohermon_live');
  assert.equal(viewer, 'https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1');
  assert.equal(isSameVdoStream(viewer, DEFAULT_VDO_VIEW), true);
  assert.equal(getOverlayDisplayLabel({ type: 'vdoninja', url: viewer }), 'Video en vivo · radiohermon_live');
  assert.equal(resolveWhipViewerUrl('', 'radiohermon_live'), '');
});

test('resolveLiveBroadcastPair guarantees WHIP push is ALWAYS paired with /watch/ viewer and never empty P2P ?view=', () => {
  const SECRET = 'secret_whip_token_123';
  const base = `https://hermon-radio.duckdns.org/whip/${SECRET}`;

  // 1. Default studio broadcast with WHIP enabled -> push has &whipout= AND listeners get /watch/ (never vdo.ninja/?view= or secret)
  const defaultWhip = resolveLiveBroadcastPair('', base);
  assert.equal(defaultWhip.usesWhip, true);
  assert.equal(defaultWhip.streamId, 'radiohermon_live');
  assert.equal(new URL(defaultWhip.pushUrl).searchParams.get('whipout'), `${base}/radiohermon_live/whip`);
  assert.equal(
    defaultWhip.viewUrl,
    'https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1'
  );
  assert.equal(defaultWhip.viewUrl.includes('vdo.ninja'), false);
  assert.equal(defaultWhip.viewUrl.includes(SECRET), false);
  assert.equal(defaultWhip.viewUrl.includes('/whip/'), false);

  // 2. Custom VDO push link with WHIP enabled -> both push and viewer follow custom streamId via WHIP/WHEP
  const customPush = resolveLiveBroadcastPair('https://vdo.ninja/?webcam&push=culto_especial&muted', base);
  assert.equal(customPush.usesWhip, true);
  assert.equal(customPush.streamId, 'culto_especial');
  assert.equal(new URL(customPush.pushUrl).searchParams.get('whipout'), `${base}/culto_especial/whip`);
  assert.equal(
    customPush.viewUrl,
    'https://hermon-radio.duckdns.org/watch/culto_especial/?muted=1&autoplay=1&playsinline=1'
  );
  assert.equal(isSameVdoStream(customPush.viewUrl, 'https://vdo.ninja/?view=culto_especial'), true);

  // 3. Without WHIP configured -> classic P2P VDO.ninja push + ?view= fallback (no whipout attached)
  const fallbackP2P = resolveLiveBroadcastPair('', '');
  assert.equal(fallbackP2P.usesWhip, false);
  assert.equal(fallbackP2P.pushUrl.includes('whipout='), false);
  assert.equal(fallbackP2P.viewUrl, DEFAULT_VDO_VIEW);

  // 4. Custom external view-only link (guest camera) -> keep external ?view= untouched even when WHIP is configured
  const externalGuest = resolveLiveBroadcastPair('https://vdo.ninja/?view=invitado_remoto', base);
  assert.equal(externalGuest.isCustomViewOnly, true);
  assert.equal(externalGuest.usesWhip, false);
  assert.equal(externalGuest.viewUrl, 'https://vdo.ninja/?view=invitado_remoto&autoplay=1');
});

test('getRecentSourcePreviewMeta generates muted previews for WHEP live, VDO.ninja, YouTube, and Images', () => {
  const whep = getRecentSourcePreviewMeta({
    type: 'vdoninja',
    url: 'https://hermon-radio.duckdns.org/watch/radiohermon_live/?autoplay=1',
    position: 'inline',
  });
  assert.equal(whep.kind, 'live');
  assert.equal(whep.protocol, 'WHEP');
  assert.equal(whep.streamId, 'radiohermon_live');
  assert.equal(new URL(whep.iframeUrl).searchParams.get('muted'), '1');
  assert.equal(new URL(whep.iframeUrl).searchParams.get('playsinline'), '1');

  const vdo = getRecentSourcePreviewMeta({
    type: 'vdoninja',
    url: 'https://vdo.ninja/?view=invitado_1&autoplay=1',
    position: 'fullscreen',
  });
  assert.equal(vdo.kind, 'live');
  assert.equal(vdo.protocol, 'VDO.ninja');
  assert.equal(vdo.positionLabel, 'Completa');
  assert.equal(new URL(vdo.iframeUrl).searchParams.get('mute'), '1');

  const yt = getRecentSourcePreviewMeta({
    type: 'youtube',
    url: 'https://www.youtube.com/live/liveStream99',
    position: 'inline',
  });
  assert.equal(yt.kind, 'youtube');
  assert.equal(yt.videoId, 'liveStream99');
  assert.equal(yt.thumbnailUrl, 'https://i.ytimg.com/vi/liveStream99/hqdefault.jpg');
  assert.equal(new URL(yt.embedUrl).searchParams.get('mute'), '1');

  const img = getRecentSourcePreviewMeta({
    type: 'image',
    url: '/programs/regular/AlfayOmega.webp',
    fit: 'cover',
    text: 'Culto Especial 6 PM',
    position: 'inline',
  });
  assert.equal(img.kind, 'image');
  assert.equal(img.fit, 'cover');
  assert.equal(img.captionText, 'Culto Especial 6 PM');

  const dataImg = getRecentSourcePreviewMeta({
    type: 'image',
    url: 'data:image/png;base64,iVBORw0KGgo=',
    fit: 'contain',
  });
  assert.equal(dataImg.kind, 'image');
  assert.equal(dataImg.imageUrl, 'data:image/png;base64,iVBORw0KGgo=');

  assert.equal(getRecentSourcePreviewMeta(null).kind, 'empty');
  assert.equal(getRecentSourcePreviewMeta({ type: 'custom', url: 'https://example.com/stream' }).kind, 'link');

  const now = Date.parse('2026-12-23T15:30:00.000Z');
  assert.equal(formatRelativeSavedTime('2026-12-23T15:29:40.000Z', now), 'Justo ahora');
  assert.equal(formatRelativeSavedTime('2026-12-23T15:21:00.000Z', now), 'Hace 9 min');
  assert.equal(formatRelativeSavedTime('2026-12-23T13:00:00.000Z', now), 'Hace 2 h');
  assert.equal(formatRelativeSavedTime('2026-12-21T13:00:00.000Z', now), 'Hace 2 d');
  assert.equal(formatRelativeSavedTime('', now), '');
});
