import { createHash } from 'node:crypto';

function originOf(url) {
    try {
        return new URL(url).origin;
    } catch {
        return null;
    }
}

// Hash every *bare* inline <script>/<style> block (no attributes) in the served
// HTML — the pre-paint theme bootstrap, the inlined critical CSS, and the
// runtime-injected analytics/live-reload snippets. Hashing the actual bytes means
// script-src/style-src never need 'unsafe-inline' and the hashes can never drift
// from the markup. JSON-LD (type="application/ld+json") and the module/analytics
// <script src> tags carry attributes, so they don't match and don't need hashing.
function inlineHashes(html, tag) {
    const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g');
    const hashes = [];
    for (const match of html.matchAll(re)) {
        const digest = createHash('sha256').update(match[1], 'utf-8').digest('base64');
        hashes.push(`'sha256-${digest}'`);
    }
    return hashes;
}

export function siteCsp(html, downloads, umamiUrl) {
    const umamiOrigin = originOf(umamiUrl);
    const firmwareOrigins = new Set();
    for (const match of downloads.matchAll(/"(https?:\/\/[^"]+)"/g)) {
        const origin = originOf(match[1]);
        if (origin) firmwareOrigins.add(origin);
    }
    const scriptSrc = ["'self'", "'wasm-unsafe-eval'", ...inlineHashes(html, 'script')];
    const styleSrc = ["'self'", 'https://fonts.googleapis.com', ...inlineHashes(html, 'style')];
    const connectSrc = ["'self'", ...firmwareOrigins];
    if (umamiOrigin) {
        scriptSrc.push(umamiOrigin);
        connectSrc.push(umamiOrigin);
    }

    const csp = [
        `default-src 'self'`,
        `script-src ${scriptSrc.join(' ')}`,
        `style-src ${styleSrc.join(' ')}`,
        `font-src 'self' https://fonts.gstatic.com`,
        // blob: is needed for the NickelMenu custom-icon flow, which loads the
        // uploaded file and the canvas-resized PNG/SVG previews from object URLs.
        `img-src 'self' data: blob:`,
        `connect-src ${connectSrc.join(' ')}`,
        `worker-src 'self'`,
        `object-src 'none'`,
        `base-uri 'self'`,
        `form-action 'self'`,
        `frame-ancestors 'none'`,
        `manifest-src 'self'`,
        `upgrade-insecure-requests`,
    ].join('; ');

    return csp;
}
