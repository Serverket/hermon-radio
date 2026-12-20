import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVenezuelanWhatsApp,
  sanitizeCommentInput,
  buildCommentWhatsAppUrl,
  buildSponsorWhatsAppUrl,
  parseInstagramHandle,
  extractInstagramLinks,
  splitTextWithInstagramLinks,
  resolveProgramInstagrams,
  getProgramContactConfig,
} from './programContact.js';

test('parseInstagramHandle normalizes @handles and Instagram profile URLs while rejecting invalid/reserved paths', () => {
  assert.deepEqual(parseInstagramHandle('@longyu.shop'), {
    handle: 'longyu.shop',
    display: '@longyu.shop',
    url: 'https://www.instagram.com/longyu.shop/',
  });
  assert.deepEqual(parseInstagramHandle('https://www.instagram.com/radiohermon/?hl=es'), {
    handle: 'radiohermon',
    display: '@radiohermon',
    url: 'https://www.instagram.com/radiohermon/',
  });
  assert.deepEqual(parseInstagramHandle('instagram.com/mi_cuenta.fm'), {
    handle: 'mi_cuenta.fm',
    display: '@mi_cuenta.fm',
    url: 'https://www.instagram.com/mi_cuenta.fm/',
  });
  assert.equal(parseInstagramHandle('instagram.com/p/ABC123'), null);
  assert.equal(parseInstagramHandle('instagram.com/reel/XYZ'), null);
  assert.equal(parseInstagramHandle('@.bad'), null);
  assert.equal(parseInstagramHandle('@bad..name'), null);
  assert.equal(parseInstagramHandle(''), null);
});

test('extractInstagramLinks detects handles and URLs while ignoring email addresses', () => {
  const sponsorText = 'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop';
  assert.deepEqual(extractInstagramLinks(sponsorText), [
    { handle: 'longyu.shop', display: '@longyu.shop', url: 'https://www.instagram.com/longyu.shop/' },
  ]);

  const mixed = 'Escríbenos a info@radiohermonfm.com o síguenos en @radiohermon. y instagram.com/iglesia_hermon';
  assert.deepEqual(extractInstagramLinks(mixed), [
    { handle: 'radiohermon', display: '@radiohermon', url: 'https://www.instagram.com/radiohermon/' },
    { handle: 'iglesia_hermon', display: '@iglesia_hermon', url: 'https://www.instagram.com/iglesia_hermon/' },
  ]);
});

test('splitTextWithInstagramLinks preserves surrounding text and trailing punctuation safely', () => {
  const tokens = splitTextWithInstagramLinks('Visita (@longyu.shop). ¡Gracias!');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Visita (' },
    {
      type: 'instagram',
      handle: 'longyu.shop',
      display: '@longyu.shop',
      url: 'https://www.instagram.com/longyu.shop/',
      raw: '@longyu.shop',
    },
    { type: 'text', value: '). ¡Gracias!' },
  ]);

  // Mobile Instagram share URL without trailing slash before ?igsh=...
  const shareTokens = splitTextWithInstagramLinks(
    'Perfil: https://www.instagram.com/longyu.shop?igsh=YzljYTk1ODg3Zg== listo'
  );
  assert.deepEqual(shareTokens, [
    { type: 'text', value: 'Perfil: ' },
    {
      type: 'instagram',
      handle: 'longyu.shop',
      display: '@longyu.shop',
      url: 'https://www.instagram.com/longyu.shop/',
      raw: 'https://www.instagram.com/longyu.shop?igsh=YzljYTk1ODg3Zg==',
    },
    { type: 'text', value: ' listo' },
  ]);

  // Leading/trailing underscores allowed by Instagram + m.instagram.com + domain spoof rejection
  assert.deepEqual(
    extractInstagramLinks('Cuenta @_hermon_fm_ y m.instagram.com/iglesia_hermon y fakeinstagram.com/spoof'),
    [
      { handle: '_hermon_fm_', display: '@_hermon_fm_', url: 'https://www.instagram.com/_hermon_fm_/' },
      { handle: 'iglesia_hermon', display: '@iglesia_hermon', url: 'https://www.instagram.com/iglesia_hermon/' },
    ]
  );
});

test('resolveProgramInstagrams keeps sponsor handles out of program contact CTA while supporting explicit or own handles', () => {
  const alfa = {
    name: 'Alfa y Omega',
    footer: 'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop',
  };
  // Sponsor handles stay on the sponsor list, not as the program's own contact button
  assert.deepEqual(resolveProgramInstagrams(alfa), []);

  const ownHandle = {
    name: 'Jóvenes en Acción',
    footer: 'Síguenos en @joveneshermon para peticiones de oración',
  };
  assert.deepEqual(resolveProgramInstagrams(ownHandle), [
    { handle: 'joveneshermon', display: '@joveneshermon', url: 'https://www.instagram.com/joveneshermon/' },
  ]);
  const cfg = getProgramContactConfig(ownHandle);
  assert.equal(cfg.phone, null);
  assert.equal(cfg.instagrams.length, 1);

  const explicit = {
    name: 'Alfa y Omega',
    instagram: '@alfayomega.fm',
    footer: 'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop',
  };
  assert.deepEqual(resolveProgramInstagrams(explicit), [
    { handle: 'alfayomega.fm', display: '@alfayomega.fm', url: 'https://www.instagram.com/alfayomega.fm/' },
  ]);

  // Works with raw backend `description` field (not just flattened `footer`)
  const rawBackendProg = {
    name: 'Espacio Juvenil',
    description: 'Conéctate en HTTPS://WWW.INSTAGRAM.COM/RadioHermon/#top y @iglesia.hermon',
  };
  assert.deepEqual(resolveProgramInstagrams(rawBackendProg), [
    { handle: 'RadioHermon', display: '@RadioHermon', url: 'https://www.instagram.com/RadioHermon/' },
    { handle: 'iglesia.hermon', display: '@iglesia.hermon', url: 'https://www.instagram.com/iglesia.hermon/' },
  ]);
});

test('WhatsApp phone parsing, comment sanitization, and dual WhatsApp+Instagram config work cleanly', () => {
  assert.deepEqual(parseVenezuelanWhatsApp('0416-1114425'), {
    e164: '584161114425',
    display: '+58 416-111-4425',
  });
  assert.deepEqual(parseVenezuelanWhatsApp('Contacto: +58 424-329-3508'), {
    e164: '584243293508',
    display: '+58 424-329-3508',
  });
  assert.equal(parseVenezuelanWhatsApp('sin teléfono'), null);

  const sanitized = sanitizeCommentInput('<script>alert(1)</script>Hola https://evil.test bendiciones 🙏', {
    finalize: true,
  });
  assert.equal(sanitized, 'Hola bendiciones 🙏');

  assert.match(
    buildCommentWhatsAppUrl('584243849175', 'Desayuno Espiritual', 'Saludos'),
    /^https:\/\/wa\.me\/584243849175\?text=/
  );
  assert.match(
    buildSponsorWhatsAppUrl('584243849175', 'Desayuno Espiritual'),
    /^https:\/\/wa\.me\/584243849175\?text=/
  );
  assert.equal(buildCommentWhatsAppUrl('invalid', 'Test'), '#');

  const dual = getProgramContactConfig({
    name: 'Programa Completo',
    whatsapp: '+58 424-384-9175',
    instagram: '@programa_hermon',
    footer: 'Reflexiones diarias',
  });
  assert.equal(dual.phone.e164, '584243849175');
  assert.equal(dual.instagrams.length, 1);
  assert.equal(dual.instagrams[0].url, 'https://www.instagram.com/programa_hermon/');
  assert.equal(dual.showCommentCta, true);
  assert.equal(dual.showSponsorCta, true);
});
