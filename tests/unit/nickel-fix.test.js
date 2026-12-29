import test from 'node:test';
import assert from 'node:assert/strict';

import betterTypography, { includesNickelFix, TOGGLE_TYPOGRAPHY_SCRIPT_URL } from '../../src/js/nickelmenu/features/better-typography/index.js';
import { buildTarGz } from '../../src/js/nickelmenu/archive.js';
import { executeNickelMenuFeatureCleanups, executeNickelMenuRemoval } from '../../src/js/nickelmenu/uninstaller.js';
import { RecordingDevice, bytes, createInstaller, createProgressRecorder } from './test-helpers.js';

const nickelFixEntries = [
    { path: 'mnt/onboard/.adds/nickel-fix/uninstall', data: bytes('Delete this file...'), mode: 0o644 },
    { path: 'usr/local/Kobo/imageformats/libnickelfix.so', data: bytes('NickelFix plugin'), mode: 0o755 },
    { path: 'usr/local/Kobo/imageformats/libnickeltypefix.so', data: bytes(''), mode: 0o644 },
    { path: 'usr/local/Kobo/imageformats/libnickeltypefix.so.failsafe', data: bytes(''), mode: 0o644 },
    { path: 'usr/local/Kobo/libnickeltypefix.so.failsafe', data: bytes(''), mode: 0o644 },
];

// Serve a synthetic NickelFix release: a real gzipped tar at the versioned
// asset URL, mirroring the published asset (a bare KoboRoot.tgz, no zip wrapper).
function useNickelFixAssetFetch() {
    const originalFetch = globalThis.fetch;
    // The version/availability come from the build-time manifest (Vite define);
    // set it here so koboRootEntries resolves the pinned version + versioned URL.
    const originalManifest = globalThis.__INSTALLABLES__;
    globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: true } };

    const fetched = [];
    globalThis.fetch = async (url) => {
        fetched.push(url);
        if (url === TOGGLE_TYPOGRAPHY_SCRIPT_URL) return new Response('script');
        if (url === '/assets/NickelFix.tgz?v=v1.2') {
            const tgz = await buildTarGz(nickelFixEntries);
            return {
                ok: true,
                status: 200,
                async arrayBuffer() {
                    return tgz.buffer.slice(tgz.byteOffset, tgz.byteOffset + tgz.byteLength);
                },
            };
        }
        return { ok: false, status: 404 };
    };

    const restore = () => {
        globalThis.fetch = originalFetch;
        globalThis.__INSTALLABLES__ = originalManifest;
    };
    restore.fetched = fetched;
    return restore;
}

test('includesNickelFix checks the firmware and the shipped asset', () => {
    const originalManifest = globalThis.__INSTALLABLES__;
    try {
        globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: true } };
        assert.equal(includesNickelFix({ firmware: '4.45.23646' }), true);
        assert.equal(includesNickelFix({ firmware: '4.21.15015' }), true);
        assert.equal(includesNickelFix({ firmware: '4.21.15014' }), false);
        assert.equal(includesNickelFix({ firmware: '6.0.276679' }), false);
        assert.equal(includesNickelFix(null), true);
        assert.equal(includesNickelFix({ firmware: null }), true);

        // A deployment without the asset never contributes the mod.
        globalThis.__INSTALLABLES__ = {};
        assert.equal(includesNickelFix({ firmware: '4.45.23646' }), false);

        // Vite emits locked-but-missing assets with a version and available:false.
        globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: false } };
        assert.equal(includesNickelFix({ firmware: '4.45.23646' }), false);
    } finally {
        globalThis.__INSTALLABLES__ = originalManifest;
    }
});

test('koboRootEntries downloads NickelFix and returns its KoboRoot.tgz entries', async () => {
    const restore = useNickelFixAssetFetch();
    try {
        const entries = await betterTypography.koboRootEntries({ progress() {}, deviceInfo: { firmware: '4.45.23646' } });
        assert.deepEqual(entries, nickelFixEntries);
        assert.deepEqual(
            restore.fetched.filter((url) => url.includes('.tgz')),
            ['/assets/NickelFix.tgz?v=v1.2'],
        );
    } finally {
        restore();
    }
});

test('NickelFix4 stays out of packages for unsupported firmware', async () => {
    const restore = useNickelFixAssetFetch();
    try {
        for (const firmware of ['4.20.14622', '6.0.276679']) {
            const deviceInfo = { firmware };
            assert.deepEqual(await betterTypography.koboRootEntries({ progress() {}, deviceInfo }), []);
            assert.equal(betterTypography.version(deviceInfo), null);
            assert.deepEqual(betterTypography.reviewNotices({ deviceInfo }), []);
        }
        assert.deepEqual(restore.fetched, []);
    } finally {
        restore();
    }
});

test('koboRootEntries contributes nothing when the deployment lacks the asset', async () => {
    const originalManifest = globalThis.__INSTALLABLES__;
    try {
        globalThis.__INSTALLABLES__ = {};
        const entries = await betterTypography.koboRootEntries({ progress() {}, deviceInfo: { firmware: '4.45.23646' } });
        assert.deepEqual(entries, []);

        globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: false } };
        const unavailableEntries = await betterTypography.koboRootEntries({ progress() {}, deviceInfo: { firmware: '4.45.23646' } });
        assert.deepEqual(unavailableEntries, []);
    } finally {
        globalThis.__INSTALLABLES__ = originalManifest;
    }
});

test('reviewNotices mentions NickelFix exactly when the mod will be included', () => {
    const originalManifest = globalThis.__INSTALLABLES__;
    try {
        globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: true } };
        const notices = betterTypography.reviewNotices({ deviceInfo: { firmware: '4.45.23646' } });
        assert.equal(notices.length, 1);
        assert.equal(notices[0].mod.name, 'NickelFix');
        assert.equal(notices[0].mod.href, 'https://github.com/nicoverbruggen/NickelFix');

        assert.equal(betterTypography.reviewNotices({ deviceInfo: { firmware: '4.20.14622' } }).length, 0);

        globalThis.__INSTALLABLES__ = {};
        assert.deepEqual(betterTypography.reviewNotices({ deviceInfo: { firmware: '4.45.23646' } }), []);

        globalThis.__INSTALLABLES__ = { nickelfix: { version: 'v1.2', available: false } };
        assert.deepEqual(betterTypography.reviewNotices({ deviceInfo: { firmware: '4.45.23646' } }), []);
    } finally {
        globalThis.__INSTALLABLES__ = originalManifest;
    }
});

const oldConfig = '.adds/nickel-type-fix/config';
const newConfig = '.adds/nickel-fix/config';

test('only a live NickelFix marker makes the mod manifest authoritative', async () => {
    const device = new RecordingDevice({
        textFiles: {
            [newConfig]: 'ntf_vertfix:0',
            '.adds/nickel-fix/mod.manifest': '[mod]\nlibrary=libnickelfix.so\nversion=1.3\n',
        },
    });
    assert.equal(await betterTypography.installedVersion(device), null);
    device.addEntry('.adds/nickel-fix/uninstall', 'file');
    assert.equal(await betterTypography.installedVersion(device), '1.3');
});

test('connected OS 4 install copies only supported settings and keeps the original file', async (t) => {
    t.after(useNickelFixAssetFetch());
    const legacy =
        '# ntf_log:1\r\nntf_enabled:0\r\nntf_hinting_allowlist:Georgia, Kobo Nickel\r\nntf_more_spacing:1\r\nntf_unknown:1\r\nntf_log\r\nnf_wifi_idle:0\r\nntf_vertfix:0';
    const device = new RecordingDevice({ textFiles: { [oldConfig]: legacy } });
    const installer = createInstaller(await buildTarGz([]));
    await installer.installToDevice(device, [betterTypography], () => {});
    assert.equal(new TextDecoder().decode(device.writeFor(newConfig).data), 'ntf_enabled:0\nntf_hinting_allowlist:Georgia, Kobo Nickel\nntf_vertfix:0\n');
    assert.equal(device.writeFor(oldConfig), undefined);
    assert.equal(await device.readFile(oldConfig.split('/')), legacy);
});

test('manual downloads, unsupported firmware and missing packages do not migrate settings', async (t) => {
    t.after(useNickelFixAssetFetch());
    const device = new RecordingDevice({ failReadPaths: [oldConfig] });
    const installer = createInstaller();
    const features = [betterTypography];
    for (const [firmware, connected] of [
        ['4.46', false],
        ['6.0', true],
        ['4.20', true],
    ]) {
        const { files } = await installer.collectFiles(features, () => {}, { firmware }, { device: connected ? device : null });
        assert.ok(!files.some((file) => file.path === newConfig));
    }
    globalThis.__INSTALLABLES__ = {};
    const { files } = await installer.collectFiles(features, () => {}, null, { device });
    assert.ok(!files.some((file) => file.path === newConfig));
});

test('an empty config is intentional and unsupported settings do not create a config', async (t) => {
    t.after(useNickelFixAssetFetch());
    for (const device of [
        new RecordingDevice({ textFiles: { [newConfig]: '' }, failReadPaths: [oldConfig] }),
        new RecordingDevice({ textFiles: { [oldConfig]: 'ntf_more_spacing:1\n# ntf_log:1\n' } }),
    ]) {
        const { files } = await createInstaller().collectFiles([betterTypography], () => {}, null, { device });
        assert.ok(!files.some((file) => file.path === newConfig));
    }
});

test('migration never overwrites a config created after preflight', async (t) => {
    t.after(useNickelFixAssetFetch());
    const device = new RecordingDevice({ textFiles: { [oldConfig]: 'ntf_log:1' } });
    const installer = createInstaller(await buildTarGz([]));
    await installer.installToDevice(device, [betterTypography], () => {}, {
        beforeWrite: async () => device.addEntry(newConfig, 'file'),
    });
    assert.equal(device.writeFor(newConfig), undefined);
});

test('an unreadable legacy config stops the install before cleanup or writes', async (t) => {
    t.after(useNickelFixAssetFetch());
    const device = new RecordingDevice({ failReadPaths: [oldConfig] });
    const installer = createInstaller(await buildTarGz([]));
    await assert.rejects(
        installer.installToDevice(device, [betterTypography], () => {}, {
            beforeWrite: () => assert.fail('cleanup started'),
        }),
        /Refusing read/,
    );
    assert.deepEqual(device.writes, []);
});

for (const mode of ['modify', 'remove']) {
    test(mode + ' removes only the NickelFix marker and toggle while keeping both settings folders', async () => {
        const settings = {
            '.adds/nickel-type-fix/config': 'ntf_vertfix:0',
            '.adds/nickel-fix/config': 'nf_wifi_idle:0',
            '.adds/nickel-fix/mod.manifest': 'From another installer',
        };
        const toggle = '.adds/nm/scripts/toggle_typography.sh';
        const device = new RecordingDevice({
            textFiles: {
                ...settings,
                '.adds/nickel-fix/uninstall': 'Delete to uninstall',
                [toggle]: 'script',
                '.kobo/Kobo/Kobo eReader.conf': '[Reading]\nwebkitTextRendering=custom\n',
            },
        });
        if (mode === 'modify') {
            await executeNickelMenuFeatureCleanups({ device, features: [betterTypography] });
        } else {
            await executeNickelMenuRemoval({
                device,
                installer: createInstaller(),
                cleanupFeatures: [betterTypography],
                shouldRemoveSyncExclusions: async () => false,
            });
        }
        assert.equal(await device.pathExists(toggle.split('/')), false);
        assert.equal(await device.pathExists(['.adds', 'nickel-fix', 'uninstall']), false);
        for (const [path, value] of Object.entries(settings)) {
            assert.equal(await device.pathExists(path.split('/')), true);
            assert.equal(await device.readFile(path.split('/')), value);
            assert.equal(device.writeFor(path), undefined);
        }
        assert.match(await device.readFile(['.kobo', 'Kobo', 'Kobo eReader.conf']), /webkitTextRendering=custom/);
    });
}

test('optional cleanup tolerates NickelFix already being absent', async () => {
    const installer = createInstaller();
    const device = new RecordingDevice({
        textFiles: {
            '.kobo/Kobo/Kobo eReader.conf': '[Reading]\nwebkitTextRendering=optimizeLegibility\nreadingAlignment=Left\n',
        },
        existingEntries: ['.adds/nm'],
    });

    await executeNickelMenuRemoval({
        device,
        installer,
        cleanupFeatures: [betterTypography],
        shouldRemoveSyncExclusions: async () => false,
        onProgress: createProgressRecorder(),
    });

    assert.equal(device.removalFor('.adds/nickel-type-fix'), undefined);
    const conf = new TextDecoder().decode(device.writeFor('.kobo/Kobo/Kobo eReader.conf').data);
    assert.equal(conf.includes('webkitTextRendering'), false);
    assert.equal(conf.includes('readingAlignment=Left'), true);
});
