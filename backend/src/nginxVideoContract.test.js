import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateNginxVideoConfig } from './nginxVideoContract.js';

const BROKEN_V340_CONFIG = `
server {
    listen 443 ssl http2;
    server_name hermon-radio.duckdns.org;

    location ~ ^/whip/testkey123/(.+)$ {
        proxy_pass http://127.0.0.1:8889/$1$is_args$args;
        proxy_buffering off;
    }

    location ^~ /whip/ {
        return 403;
    }
}
`;

const VALID_V359_CONFIG = `
server {
    listen 443 ssl http2;
    server_name hermon-radio.duckdns.org;

    location ^~ /whip/testkey123/ {
        proxy_pass http://127.0.0.1:8889/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_redirect / /whip/testkey123/;
        proxy_buffering off;
    }

    location ^~ /whip/ {
        return 403;
    }

    location ~ ^/watch/([a-zA-Z0-9_-]+)/((?:reader\\.js|whep(?:/[^/]+)?)?)$ {
        proxy_pass http://127.0.0.1:8889/$1/$2$is_args$args;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_redirect / /watch/;
        proxy_buffering off;
    }

    location /watch/ {
        return 404;
    }
}
`;

const UNSAFE_PUBLIC_WATCH_CONFIG = `
server {
    location ^~ /whip/testkey123/ {
        proxy_pass http://127.0.0.1:8889/;
        proxy_redirect / /whip/testkey123/;
        proxy_buffering off;
    }

    location ^~ /whip/ {
        return 403;
    }

    location ^~ /watch/ {
        proxy_pass http://127.0.0.1:8889/;
        proxy_redirect / /watch/;
        proxy_buffering off;
    }
}
`;

test('rejects the v3.4.0 Nginx precedence bug (location ^~ /whip/ overriding regex auth)', () => {
  const result = validateNginxVideoConfig(BROKEN_V340_CONFIG);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('precedence bug')));
  assert.ok(result.errors.some((e) => e.includes('/watch/')));
});

test('accepts the v3.5.9 Nginx WHIP prefix + read-only /watch/ WHEP contract', () => {
  const result = validateNginxVideoConfig(VALID_V359_CONFIG);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test('rejects unsafe /watch/ prefix or missing proxy_redirect', () => {
  const unsafe = validateNginxVideoConfig(UNSAFE_PUBLIC_WATCH_CONFIG);
  assert.equal(unsafe.ok, false);
  assert.ok(unsafe.errors.some((e) => e.includes('location ^~ /watch/')));

  const noRedirect = VALID_V359_CONFIG.replace('proxy_redirect / /whip/testkey123/;', '');
  const resNoRedirect = validateNginxVideoConfig(noRedirect);
  assert.equal(resNoRedirect.ok, false);
  assert.ok(resNoRedirect.errors.some((e) => e.includes('proxy_redirect')));
});

test('validates live Contabo Nginx config on disk when running on the VPS', () => {
  const liveConfPath = '/etc/nginx/sites-available/hermon-radio.conf';
  if (!fs.existsSync(liveConfPath)) return;
  let content = '';
  try {
    content = fs.readFileSync(liveConfPath, 'utf8');
  } catch {
    return;
  }
  const result = validateNginxVideoConfig(content);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});
