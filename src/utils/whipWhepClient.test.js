import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWhepEndpointFromWatchUrl } from './whipWhepClient.js';

test('resolveWhepEndpointFromWatchUrl extracts MediaMTX WHEP SDP endpoint for both cabin and studio channels', () => {
  assert.equal(
    resolveWhepEndpointFromWatchUrl('https://hermon-radio.duckdns.org/watch/radiohermon_live/?muted=1&autoplay=1&playsinline=1'),
    'https://hermon-radio.duckdns.org/watch/radiohermon_live/whep'
  );
  assert.equal(
    resolveWhepEndpointFromWatchUrl('https://hermon-radio.duckdns.org/watch/radiohermon_estudio/?muted=1&autoplay=1'),
    'https://hermon-radio.duckdns.org/watch/radiohermon_estudio/whep'
  );
  assert.equal(
    resolveWhepEndpointFromWatchUrl('https://hermon-radio.duckdns.org/watch/radiohermon_estudio'),
    'https://hermon-radio.duckdns.org/watch/radiohermon_estudio/whep'
  );

  // External VDO.ninja or invalid URLs return empty string so WhepLivePlayer falls back cleanly to iframe
  assert.equal(resolveWhepEndpointFromWatchUrl('https://vdo.ninja/?view=invitado_1&autoplay=1'), '');
  assert.equal(resolveWhepEndpointFromWatchUrl('https://hermon-radio.duckdns.org/whip/secret/radiohermon_live/whip'), '');
  assert.equal(resolveWhepEndpointFromWatchUrl(''), '');
});
