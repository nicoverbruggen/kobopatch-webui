import JSZip from 'jszip';
import { downloadProgress } from '../../shell/dom.js';
import { installableVersion, installableSize, fetchInstallableAsset } from '../installables.js';

export function koreaderPlugin(id, name, title = name) {
    const folder = id + '.koplugin';
    const path = ['.adds', 'koreader', 'plugins', folder];
    const directory = path.join('/');
    return {
        id,
        parent: 'koreader',
        section: 'Alternative reading apps',
        analyticsEvent: 'add-' + id,
        title,
        default: false,
        available: false,
        directories: [directory],
        modifyCleanup: { title, paths: [{ path, recursive: true }] },
        async installedVersion(device) {
            const meta = await device.readFile([...path, '_meta.lua']);
            return meta?.match(/version\s*=\s*"([^"]+)"/)?.[1] || null;
        },

        async install(ctx) {
            const version = installableVersion(id);
            if (!version) throw new Error(name + ' assets not available (run npm run setup:installables)');

            const label = 'Downloading ' + name + ' ' + version + '...';
            ctx.progress(label);
            const zipBytes = await fetchInstallableAsset(id, folder + '.zip', {
                onProgress: downloadProgress(ctx.progress, label, await installableSize(id)),
                errorPrefix: 'Failed to download ' + name,
            });
            const zip = await JSZip.loadAsync(zipBytes);

            ctx.progress('Extracting ' + name + '...');
            const files = [];
            for (const [relativePath, entry] of Object.entries(zip.files)) {
                if (entry.dir) continue;
                const devicePath = relativePath.startsWith(folder + '/') ? '.adds/koreader/plugins/' + relativePath : directory + '/' + relativePath;
                files.push({
                    path: devicePath,
                    data: new Uint8Array(await entry.async('arraybuffer')),
                });
            }

            return files;
        },
    };
}
