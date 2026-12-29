import { firmwareMajor, meetsMinimumVersion } from '../../../kobo/version.js';
import { loadBundledAsset } from '../assets.js';
import { parseTarGz } from '../../archive.js';
import { downloadProgress } from '../../../shell/dom.js';
import { installableAvailable, installableVersion, installableSize, fetchInstallableAsset } from '../../installables.js';
import { isFontFamilySelected } from '../additional-fonts/customization.js';

export const TOGGLE_TYPOGRAPHY_SCRIPT_URL = new URL('./scripts/toggle_typography.sh', import.meta.url).href;

// The WebKit setting and toggle also work without the optional OS 4 package.
export function includesNickelFix(deviceInfo) {
    const firmware = deviceInfo?.firmware;
    return (!firmware || firmwareMajor(firmware) === 4) && meetsMinimumVersion(firmware, '4.21.15015') && installableAvailable('nickelfix');
}

function nickelFixVersion(deviceInfo) {
    return includesNickelFix(deviceInfo) ? installableVersion('nickelfix') : null;
}

const togglePath = ['.adds', 'nm', 'scripts', 'toggle_typography.sh'];
const configPath = ['.adds', 'nickel-fix', 'config'];
const markerPath = ['.adds', 'nickel-fix', 'uninstall'];

// Shared config keys in NickelFix4 v1.2. In particular, ntf_more_spacing
// has no equivalent. Keep font lists and repeated entries in their original order.
const compatibleKeys = new Set([
    'ntf_enabled',
    'ntf_log',
    'ntf_no_hinting',
    'ntf_hinting_allowlist',
    'ntf_vertfix',
    'ntf_justify_kospan',
    'ntf_justify_punct',
    'ntf_letterspace_spaces',
    'ntf_kepub_fontfix',
    'ntf_cpsp_fix',
    'ntf_quote_fontfamily',
    'ntf_pagecut_trim',
    'ntf_center_images',
    'ntf_dropcap_fix',
    'ntf_fast_shaping',
    'ntf_skip_parse_layout',
    'ntf_smallcaps',
    'ntf_fast_epub_delivery',
    'ntf_svg_images',
]);

async function migratedConfig(device) {
    if (await device.pathExists(configPath)) return null;
    const legacy = await device.readFile(['.adds', 'nickel-type-fix', 'config']);
    if (!legacy) return null;

    const settings = legacy.split(/\r?\n/).filter((line) => {
        const separator = line.indexOf(':');
        return separator > 0 && compatibleKeys.has(line.slice(0, separator).trim());
    });
    if (!settings.length) return null;
    return { path: configPath.join('/'), data: settings.join('\n') + '\n', createOnly: true };
}

export default {
    id: 'better-typography',
    section: 'Reading Experience',
    analyticsEvent: 'add-nickelfix',
    title: 'Better typography and fixes',
    version: nickelFixVersion,
    description: (deviceInfo) =>
        includesNickelFix(deviceInfo)
            ? 'Enables ligatures and kerning in KEPUB books and installs NickelFix for typography, layout and cover fixes.'
            : 'Enables ligatures and kerning in KEPUB books and adds a Typography toggle.',
    default: true,
    hint: 'https://github.com/nicoverbruggen/NickelFix',

    // A previous preset may record the version of NickelTypeFix instead.
    // Only trust the mod's own version while its uninstall marker is present.
    async installedVersion(device) {
        if (firmwareMajor(device.deviceInfo?.firmware) === 6) return null;
        if (!(await device.pathExists(markerPath))) return null;
        const manifest = await device.readFile(['.adds', 'nickel-fix', 'mod.manifest']);
        return manifest?.match(/^version=(.+)$/m)?.[1].trim() || null;
    },

    // NickelFix may have been installed separately. Removing its uninstall
    // marker would tell the plugin to remove itself on reboot.
    cleanup: {
        mode: 'optional',
        title: 'Better typography',
        removeLabel: 'Remove the typography setting and toggle',
        description: 'Keeps NickelFix installed and preserves your mod settings.',
        detect: [togglePath],
        paths: [{ path: togglePath }],
    },

    reviewNotices(ctx = {}) {
        if (!includesNickelFix(ctx.deviceInfo)) return [];
        return [
            {
                type: 'info',
                mod: {
                    name: 'NickelFix',
                    href: 'https://github.com/nicoverbruggen/NickelFix',
                    summary: `fixes KEPUB layout and book covers. This installs ${nickelFixVersion(ctx.deviceInfo)} even if NickelFix is already installed. It replaces NickelTypeFix.`,
                    detail: ctx.deviceInfo
                        ? 'We copy compatible settings only if you have no NickelFix config. Removing NickelMenu leaves NickelFix installed.'
                        : 'Copy compatible settings manually if needed. Removing NickelMenu leaves NickelFix installed.',
                },
            },
        ];
    },

    // Ship the on-device toggle script. install() runs only for selected
    // features, so the script lands exactly when the feature is installed.
    async install(ctx = {}) {
        const data = ctx.bundledAsset ? await ctx.bundledAsset(TOGGLE_TYPOGRAPHY_SCRIPT_URL) : await loadBundledAsset(TOGGLE_TYPOGRAPHY_SCRIPT_URL);
        const files = [{ path: togglePath.join('/'), data }];
        if (ctx.device && includesNickelFix(ctx.deviceInfo)) {
            const config = await migratedConfig(ctx.device);
            if (config) files.push(config);
        }
        return files;
    },

    // Keep the full OS 4 archive. Its three empty files retire the old
    // NickelTypeFix plugin and both failsafe copies before Nickel starts.
    async koboRootEntries(ctx) {
        if (!includesNickelFix(ctx.deviceInfo)) return [];

        const version = installableVersion('nickelfix');
        const label = 'Downloading NickelFix ' + version + '...';
        ctx.progress(label);
        const tgz = await fetchInstallableAsset('nickelfix', 'NickelFix.tgz', {
            onProgress: downloadProgress(ctx.progress, label, await installableSize('nickelfix')),
            errorPrefix: 'Failed to download NickelFix',
        });

        ctx.progress('Merging NickelFix into KoboRoot.tgz...');
        return parseTarGz(tgz);
    },

    // Contribute the Toggle-menu toggle that flips optimized WebKit rendering
    // on/off. cmd_output keeps the alert (which states the mode that will be
    // active) on screen for the 7s the script waits before rebooting. menuItems
    // only runs when this feature is selected, so the entry is added exactly when
    // the toggle script is shipped. Its position is set by 'typography' in
    // ../menu-order.js.
    menuItems() {
        return [
            {
                id: 'typography',
                lines: ['menu_item :main :Typography :cmd_output :7000 :/mnt/onboard/.adds/nm/scripts/toggle_typography.sh'],
            },
        ];
    },

    // Declarative Kobo eReader.conf changes, applied by the installer when a
    // device is connected. Receives the selected features and the fonts
    // selection so the default font is only set when Libron is actually being
    // installed.
    //
    // `revertable` marks webkitTextRendering as a setting the feature owns for
    // removal: the flow/uninstaller derive detection and revert from it
    // (revertTo: null removes the line). The font setting carries no such marker
    // — it is a general preference we apply once but never claw back.
    confSettings(ctx = {}) {
        const settings = [
            {
                section: 'Reading',
                key: 'webkitTextRendering',
                value: 'optimizeLegibility',
                revertable: true,
                revertTo: null,
            },
        ];

        const additionalFontsInstalled = (ctx.features || []).some((f) => f.id === 'additional-fonts');
        if (additionalFontsInstalled && isFontFamilySelected(ctx.fontsCustomization, 'libron')) {
            settings.push({ section: 'Reading', key: 'readingFontFamily', value: 'KF Libron' });
        }

        return settings;
    },
};
