import { koreaderPlugin } from '../koreader-plugin.js';
import { fetchInstallableAsset, installableAvailable } from '../../installables.js';

const plugin = koreaderPlugin('zenos', 'ZenOS');
const startupPatch = '2-zen-ui-suppress-startup-alerts.lua';
const patchPath = ['.adds', 'koreader', 'patches', startupPatch];

const legacyGuide = 'If Zen UI is installed, update it from its settings in KOReader to migrate to ZenOS.';
const titleGuide = 'If Project: Title is installed, rename its folder from projecttitle.koplugin to projecttitle.koplugin.disabled before installing ZenOS.';
export const zenOSConflicts = [
    { id: 'legacy-zen-ui', folder: 'zen_ui.koplugin', instruction: legacyGuide },
    { id: 'project-title', folder: 'projecttitle.koplugin', instruction: titleGuide },
].map(({ id, folder, instruction }) => ({
    id,
    hidden: true,
    analyticsEvent: null,
    directories: ['.adds/koreader/plugins/' + folder],
    instruction,
}));

export default {
    ...plugin,
    available: () => installableAvailable('zenos') && installableAvailable('zen-startup-patch'),
    async install(ctx) {
        const files = await plugin.install(ctx);
        ctx.progress('Downloading ZenOS startup patch...');
        const data = await fetchInstallableAsset('zen-startup-patch', startupPatch, { errorPrefix: 'Failed to download the ZenOS startup patch' });
        files.push({ path: patchPath.join('/'), data });
        return files;
    },
    modifyCleanup: {
        ...plugin.modifyCleanup,
        paths: [...plugin.modifyCleanup.paths, { path: patchPath }],
    },
    hidden: true,
    description: 'An alternative home screen and library for KOReader.',
    hint: 'https://github.com/xZenLabs/zen-os',
    preview: new URL('./library.png', import.meta.url).href,
    supportedFirmwareMajors: [4, 6],
    replaces: ['simpleui'],
    manualPreparation: [legacyGuide, titleGuide],
    selectionDisabledReason(session) {
        const installed = session.installedNickelMenuFeatureIds || [];
        const conflict = zenOSConflicts.find((feature) => installed.includes(feature.id));
        if (conflict) return conflict.instruction;
        if (installed.includes('koreader') && !session.selectedFeatureIds.includes('koreader')) {
            const match = /^v?(\d{4})\.(\d{2})(?:[.\s-]|$)/.exec(session.installedNickelMenuVersions?.koreader || '');
            if (!match || Number(match[1] + match[2]) < 202603) return 'Select Install KOReader to install the version ZenOS requires (2026.03 or newer).';
        }
    },
};
