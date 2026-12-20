import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeProgramAds,
  extractFooterSponsorAds,
  sanitizeAdUrl,
  getInitialRotatingAdIndex,
} from './programAds.js';

test('extractFooterSponsorAds auto-resolves Instagram handles in Patrocinadores list as clickable links', () => {
  const ads = extractFooterSponsorAds(
    'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop'
  );
  assert.equal(ads.length, 3);
  assert.equal(ads[0].title, 'Panadería La Nonna');
  assert.equal(ads[0].url, '');

  assert.equal(ads[1].title, 'Academia Twin Tongues');
  assert.equal(ads[1].url, '');

  assert.equal(ads[2].title, '@longyu.shop');
  assert.equal(ads[2].url, 'https://www.instagram.com/longyu.shop/');
  assert.equal(ads[2].isInstagram, true);
  assert.equal(ads[2].linkLabel, 'Instagram ↗');
});

test('normalizeProgramAds preserves explicit ad URLs and auto-links Instagram sponsors without duplicating', () => {
  const merged = normalizeProgramAds({
    footer: 'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop',
    ads: [
      {
        id: 'ace-cambio',
        type: 'video',
        src: '/programs/ads/ACE_Cambio_30s.webm',
        title: 'ACE - Monitor Cambiario Gratis',
        url: 'https://acecambio.pro',
      },
    ],
  });
  const longyu = merged.find((a) => a.title === '@longyu.shop');
  assert.ok(longyu);
  assert.equal(longyu.url, 'https://www.instagram.com/longyu.shop/');
  assert.equal(longyu.isInstagram, true);
});

test('programAds handles raw description, Instagram URLs in sponsor items, URL sanitization, and fair rotation', () => {
  const fromDescription = normalizeProgramAds({
    description: 'Patrocinadores: Tienda (instagram.com/tienda_demo?igsh=abc) | Escríbenos al +58 424-315-7126',
  });
  assert.equal(fromDescription.length, 2);
  assert.equal(fromDescription[0].url, 'https://www.instagram.com/tienda_demo/');
  assert.equal(fromDescription[0].isInstagram, true);
  assert.equal(fromDescription[1].isContactNote, true);

  assert.equal(sanitizeAdUrl('https://acecambio.pro'), 'https://acecambio.pro');
  assert.equal(sanitizeAdUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAdUrl('data:text/html,boom'), '');

  const twoAds = [{ durationMs: 30000 }, { durationMs: 30000 }];
  assert.equal(getInitialRotatingAdIndex(twoAds, 5000), 0);
  assert.equal(getInitialRotatingAdIndex(twoAds, 35000), 1);
});
