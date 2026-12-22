import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VDO_PUSH,
  DEFAULT_VDO_VIEW,
  buildYoutubeEmbedUrl,
  extractYoutubeId,
  getOverlayDisplayLabel,
  isSafeMediaUrl,
  isSameVdoStream,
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
