import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { siteCsp } from '../site-csp.mjs';

const [dist, output, lock] = process.argv.slice(2);
mkdirSync(output, { recursive: true });

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const downloads = readFileSync(join(dist, 'patches/downloads.json'), 'utf8');
const analyticsBootstrap = '<script>window.__ANALYTICS_ENABLED=true</script>';
writeFileSync(join(output, 'analytics-bootstrap'), analyticsBootstrap);
writeFileSync(join(output, 'csp'), siteCsp(html, downloads, ''));
writeFileSync(join(output, 'csp-analytics'), siteCsp(html.replace('</head>', analyticsBootstrap + '</head>'), downloads, 'https://analytics.invalid'));

const archiveEntries = Object.values(JSON.parse(readFileSync(lock, 'utf8')).installables);
const archives = new Map(archiveEntries.map((entry) => [`/assets/${entry.asset}`, entry]));
const assetTags = [];
const archiveVersions = [];
const legacyHashes = [];

function collectFiles(directory, prefix = '') {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        const uri = `${prefix}/${entry.name}`;
        if (entry.isDirectory()) {
            collectFiles(path, uri);
            continue;
        }
        const sidecar = /(?:\.br|(?<!\.tar)\.gz)$/.test(uri);
        if (!entry.isFile() || uri === '/index.html' || sidecar) continue;
        if (!/^\/[A-Za-z0-9._/-]+$/.test(uri)) {
            throw new Error(`Cannot write nginx metadata for ${uri}`);
        }
        const bytes = readFileSync(path);
        const hash = createHash('sha256').update(bytes).digest('hex');
        assetTags.push(`"${uri}" 'W/"${hash}"';`);
        const archive = archives.get(uri);
        if (archive) {
            if (archive.sha256 !== hash) throw new Error(`Hash mismatch for ${uri}`);
            archiveVersions.push(`"${uri}" "${hash}:${archive.version}";`);
        }
        if (['/bundle.js', '/css/style.css', '/wasm/kobopatch.wasm'].includes(uri)) {
            const legacyHash = createHash('md5').update(bytes).digest('hex').slice(0, 8);
            legacyHashes.push(`"${uri}" "${legacyHash}";`);
        }
    }
}

collectFiles(dist);
for (const [file, entries] of [
    ['asset-etags.conf', assetTags],
    ['archive-versions.conf', archiveVersions],
    ['legacy-hashes.conf', legacyHashes],
]) {
    writeFileSync(join(output, file), entries.join('\n') + '\n');
}
