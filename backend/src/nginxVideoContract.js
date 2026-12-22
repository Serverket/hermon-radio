/**
 * Static contract validator for the Contabo Nginx WHIP + read-only WHEP (/watch/)
 * video streaming configuration. Prevents two production regressions:
 *  1. `location ^~ /whip/` shadowing a regex `location ~ ^/whip/<key>/` (HTTP 403 / CORS failure).
 *  2. Exposing `/whip` publish endpoints through the public `/watch/` viewer block,
 *     or omitting `proxy_redirect` / `proxy_buffering off`.
 */

function stripComments(configText) {
  return String(configText || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n');
}

/**
 * Extracts top-level `location <modifier?> <pattern> { ... }` blocks from an Nginx config.
 */
export function parseNginxLocations(configText) {
  const clean = stripComments(configText);
  const locations = [];
  const headerRe = /\blocation\s+(?:(=|\^~|~\*|~)\s+)?([^\s{]+)\s*\{/g;
  let match;

  while ((match = headerRe.exec(clean)) !== null) {
    const modifier = match[1] || '';
    const pattern = match[2];
    const bodyStart = headerRe.lastIndex;
    let depth = 1;
    let idx = bodyStart;
    while (idx < clean.length && depth > 0) {
      if (clean[idx] === '{') depth += 1;
      else if (clean[idx] === '}') depth -= 1;
      idx += 1;
    }
    const body = clean.slice(bodyStart, Math.max(bodyStart, idx - 1));
    locations.push({ modifier, pattern, body });
    headerRe.lastIndex = idx;
  }

  return locations;
}

/**
 * Validates all WHIP/WHEP routing, precedence, and read-only invariants against an Nginx config string.
 * Returns `{ ok: boolean, errors: string[] }`.
 */
export function validateNginxVideoConfig(configText) {
  const errors = [];
  const locations = parseNginxLocations(configText);

  const whipCatchAll = locations.find(
    (loc) => loc.pattern === '/whip/' && (loc.modifier === '^~' || loc.modifier === '')
  );
  const whipRegexAuth = locations.find(
    (loc) => (loc.modifier === '~' || loc.modifier === '~*') && loc.pattern.includes('/whip/')
  );
  const whipPrefixAuth = locations.find(
    (loc) =>
      (loc.modifier === '^~' || loc.modifier === '') &&
      /^\/whip\/[^/]+\/$/.test(loc.pattern)
  );

  // 1. Precedence bug check: `location ^~ /whip/` ALWAYS beats `location ~ ^/whip/<key>/`
  if (whipCatchAll?.modifier === '^~' && whipRegexAuth && !whipPrefixAuth) {
    errors.push(
      'Nginx precedence bug: `location ^~ /whip/` stops regex evaluation and overrides `location ~ ^/whip/<key>/`, causing 403/CORS failures on valid WHIP publishes. Use a longer prefix `location ^~ /whip/<key>/` instead.'
    );
  }

  // 2. Authenticated WHIP prefix block invariants
  if (!whipPrefixAuth) {
    errors.push('Missing authenticated WHIP prefix block `location ^~ /whip/<key>/`.');
  } else {
    if (whipPrefixAuth.modifier !== '^~') {
      errors.push('Authenticated WHIP block should use `^~` modifier (`location ^~ /whip/<key>/`).');
    }
    if (!/proxy_pass\s+http:\/\/127\.0\.0\.1:8889\/;/.test(whipPrefixAuth.body)) {
      errors.push('Authenticated WHIP block must proxy to `http://127.0.0.1:8889/;`.');
    }
    const expectedRedirect = new RegExp(
      `proxy_redirect\\s+/\\s+${whipPrefixAuth.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')};`
    );
    if (!expectedRedirect.test(whipPrefixAuth.body)) {
      errors.push(
        `Authenticated WHIP block must include \`proxy_redirect / ${whipPrefixAuth.pattern};\` so PATCH/DELETE session URLs stay authenticated.`
      );
    }
    if (!/proxy_buffering\s+off;/.test(whipPrefixAuth.body)) {
      errors.push('Authenticated WHIP block must set `proxy_buffering off;`.');
    }
  }

  // 3. Unauthorized WHIP catch-all deny
  if (!whipCatchAll || !/return\s+403;/.test(whipCatchAll.body)) {
    errors.push('Missing unauthorized WHIP deny block `location ^~ /whip/ { return 403; }`.');
  }

  // 4. Public read-only WHEP viewer block (`/watch/<streamId>/`)
  const watchPrefixShadow = locations.find(
    (loc) => loc.pattern === '/watch/' && loc.modifier === '^~'
  );
  const watchRegexBlock = locations.find(
    (loc) => (loc.modifier === '~' || loc.modifier === '~*') && loc.pattern.includes('/watch/')
  );
  const watchPlainBlock = locations.find(
    (loc) => loc.modifier === '' && loc.pattern === '/watch/'
  );
  const watchBlock = watchRegexBlock || watchPrefixShadow || watchPlainBlock;

  if (watchPrefixShadow) {
    errors.push(
      'Public `/watch/` block uses `location ^~ /watch/`, which either overrides the read-only regex or publicly exposes `/watch/<stream>/whip` publishing!'
    );
  }
  if (!watchBlock) {
    errors.push('Missing public MediaMTX WHEP viewer block for `/watch/<streamId>/`.');
  } else if (!watchRegexBlock) {
    errors.push(
      'Public `/watch/` block uses a plain prefix instead of a strict regex, which could publicly expose `/watch/<stream>/whip` publishing!'
    );
  } else {
    if (!/proxy_pass\s+http:\/\/127\.0\.0\.1:8889\//.test(watchBlock.body)) {
      errors.push('Public `/watch/` block must proxy to MediaMTX (`http://127.0.0.1:8889/...`).');
    }
    if (!/proxy_redirect\s+\/\s+\/watch\/;/.test(watchBlock.body)) {
      errors.push('Public `/watch/` block must include `proxy_redirect / /watch/;`.');
    }
    if (!/proxy_buffering\s+off;/.test(watchBlock.body)) {
      errors.push('Public `/watch/` block must set `proxy_buffering off;`.');
    }
    if (!watchPlainBlock || !/return\s+(?:403|404);/.test(watchPlainBlock.body)) {
      errors.push(
        'Missing plain fallback `location /watch/ { return 404; }` (without `^~`) so invalid `/watch/<stream>/whip` requests never fall through to Express.'
      );
    }

    let re;
    try {
      re = new RegExp(watchBlock.pattern, watchBlock.modifier === '~*' ? 'i' : '');
    } catch (err) {
      errors.push(`Invalid regex in /watch/ location block: ${err.message}`);
    }
    if (re) {
      const mustAllow = [
        '/watch/radiohermon_live/',
        '/watch/radiohermon_live/reader.js',
        '/watch/radiohermon_live/whep',
        '/watch/radiohermon_live/whep/session-123',
      ];
      const mustReject = [
        '/watch/radiohermon_live/whip',
        '/watch/radiohermon_live/whip/session-123',
        '/watch/radiohermon_live/publish',
        '/watch/../whip/secret/radiohermon_live/whip',
      ];
      for (const p of mustAllow) {
        if (!re.test(p)) {
          errors.push(`Public /watch/ regex failed to allow required read-only path: ${p}`);
        }
      }
      for (const p of mustReject) {
        if (re.test(p)) {
          errors.push(`SECURITY: Public /watch/ regex illegally allows write/publish path: ${p}`);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
