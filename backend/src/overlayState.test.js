import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultOverlayState,
  hydrateOverlayState,
  extractStateMeta,
  applyOverlayAction,
  applyLegacyPut,
} from './overlayState.js';

const VDO_URL = 'https://vdo.ninja/?view=radiohermon_live&autoplay=1';
const YT_URL = 'https://youtu.be/dQw4w9WgXcQ';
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

test('remove_recent on currently paused source clears active url/title completely (no ghost resume)', () => {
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
  assert.equal(state.title, '');
  assert.equal(state.recentSources.length, 0);
  assert.equal(state.previousSource, null);
});
