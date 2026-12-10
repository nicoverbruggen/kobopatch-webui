/**
 * nickelmenu-execute.js — Executes the NickelMenu install/remove writes.
 *
 * The NickelMenu flow (nickelmenu-flow.js) owns the wizard UI; this module runs
 * the actual device writes (or builds the download ZIP) once the user commits,
 * and renders the final "done" screen for each outcome (remove / write / download).
 */

import { nickelMenuDeviceInfo } from '../nickelmenu/firmware.js';
import { triggerDownload, setProgressDetail, renderDownloadConfSettings } from '../shell/dom.js';
import { TL } from '../shell/strings.js';
import { track } from '../shell/analytics.js';
import { AuditLog } from '../kobo/audit-log.js';
import { DeviceWriter } from '../kobo/device-writer.js';
import { revertableConfSettings } from '../kobo/configuration.js';
import { executeNickelMenuFeatureCleanups, executeNickelMenuRemoval } from '../nickelmenu/uninstaller.js';
import { featureById, featuresToInstall, featuresToRemove, alwaysCleanupFeatures, optionalCleanupToRemove } from '../nickelmenu/selection.js';
import { featureAnalyticsEvents } from '../nickelmenu/features/index.js';
import { getExcludeSyncFoldersLine } from '../nickelmenu/installer.js';
import { CONF_DESC_DEFAULT, CONF_DESC_EXCLUDE_CALIBRE, nickelMenuDownloadVersionNote, nickelMenuCleanupInstructions } from '../shell/instructions.js';
import { watchForEject } from '../kobo/eject-watch.js';

const NM_LEGACY_ITEMS_FILE = '.adds/nm/items';

function trackFeatures(features) {
    for (const event of featureAnalyticsEvents(features)) track(event);
}

function downloadCleanupInstructions(state, features, legacyItemsDetected) {
    const deviceInfo = nickelMenuDeviceInfo(state);
    const cleanups = featuresToRemove(state, deviceInfo).map((feature) => ({
        ...(feature.modifyCleanup || feature.cleanup),
        confReverts: revertableConfSettings(feature, { deviceInfo, features: [] }),
    }));
    // A manual download cannot probe the Kobo for conflicting plugins.
    if (state.manualMode) {
        for (const id of new Set(features.flatMap((feature) => feature.replaces || []))) {
            cleanups.push(featureById(id).modifyCleanup);
        }
    }
    if (state.nmWebuiPresetInstalled) {
        for (const feature of features) {
            if (!feature.reconcilePaths) continue;
            cleanups.push({
                paths: feature.reconcilePaths({
                    deviceInfo,
                    features,
                    previousConfiguration: state.previousNickelMenuConfiguration,
                    fontsCustomization: state.nickelMenuFontsCustomization,
                }),
            });
        }
    }
    if (legacyItemsDetected && !state.nmKeepLegacyConfig) cleanups.push({ paths: [NM_LEGACY_ITEMS_FILE] });
    const instructions = nickelMenuCleanupInstructions(cleanups);
    if (state.manualMode) instructions.push(...features.flatMap((feature) => feature.manualPreparation || []));
    return instructions;
}

export async function executeNmInstall({ state, flow, dom, showError }) {
    const progressFn = (msg, detail = null, fraction = null) => {
        dom.progress.textContent = msg;
        setProgressDetail(dom.progressDetail, detail, fraction);
    };
    let audit = null;
    // The step's markup is static, so a retry (or a download after an install)
    // would otherwise show the previous run's status and part-filled bar until
    // the first report replaces them.
    progressFn(TL.STATUS.BUILDING_STARTING);
    await flow.go('installing', state);

    try {
        if (state.nickelMenuOption === 'remove') {
            audit = new AuditLog('remove-nickelmenu', new Date(), state.device);
            const writer = new DeviceWriter(state.device);
            await executeNickelMenuRemoval({
                device: writer,
                installer: state.nmInstaller,
                cleanupFeatures: [...alwaysCleanupFeatures(), ...optionalCleanupToRemove(state, dom.detectedOptionalCleanupFeatures)],
                shouldRemoveSyncExclusions: async () => {
                    const entries = await state.device.listDirectory(['.adds']);
                    return !entries.some((entry) => entry.kind === 'directory' && entry.name !== 'nm');
                },
                onProgress: progressFn,
                audit,
            });
            state._nmDoneMode = 'remove';
            await flow.go('done', state);
            return;
        }

        const features = state.nickelMenuOption === 'preset' ? featuresToInstall(state, nickelMenuDeviceInfo(state)) : [];
        trackFeatures(features);

        if (dom.writeToDevice && state.device.directoryHandle) {
            const writer = new DeviceWriter(state.device);
            // The audit log is opened before anything is touched, so the
            // removals below are recorded too.
            audit = new AuditLog('install-nickelmenu', new Date(), state.device);
            await state.nmInstaller.installToDevice(writer, features, progressFn, {
                audit,
                beforeWrite: async () => {
                    // Features the user unticked on a setup of ours go first, then each
                    // remaining feature reconciles its own leftovers (dropped fonts).
                    await executeNickelMenuFeatureCleanups({
                        device: writer,
                        features: featuresToRemove(state, nickelMenuDeviceInfo(state)),
                        onProgress: progressFn,
                        audit,
                    });
                    // History alone does not authorize deleting files from a fresh install.
                    if (state.nmWebuiPresetInstalled) {
                        for (const feature of features) {
                            if (!feature.reconcile) continue;
                            progressFn(`Updating ${feature.title.toLowerCase()}...`);
                            await feature.reconcile({
                                device: writer,
                                deviceInfo: nickelMenuDeviceInfo(state),
                                features,
                                previousConfiguration: state.previousNickelMenuConfiguration,
                                menuCustomization: state.nickelMenuCustomization,
                                tabsCustomization: state.nickelMenuTabsCustomization,
                                fontsCustomization: state.nickelMenuFontsCustomization,
                                audit,
                            });
                        }
                    }
                    if (dom.legacyItemsDetected && state.nickelMenuOption === 'preset') {
                        if (!state.nmKeepLegacyConfig) {
                            try {
                                await writer.removeEntry(NM_LEGACY_ITEMS_FILE.split('/'));
                            } catch {}
                        }
                    }
                    try {
                        const legacyScriptPath = ['.adds', 'scripts', 'toggle_typography.sh'];
                        if (await writer.pathExists(legacyScriptPath)) {
                            await writer.removeEntry(legacyScriptPath);
                        }
                    } catch {}
                },
                menuCustomization: state.nickelMenuCustomization,
                tabsCustomization: state.nickelMenuTabsCustomization,
                fontsCustomization: state.nickelMenuFontsCustomization,
            });
            state._nmDoneMode = 'written';
            await flow.go('done', state);
        } else {
            state.nmDownloadCleanupInstructions = downloadCleanupInstructions(state, features, dom.legacyItemsDetected);
            state.resultNmZip = await state.nmInstaller.buildDownloadZip(features, progressFn, nickelMenuDeviceInfo(state), {
                menuCustomization: state.nickelMenuCustomization,
                tabsCustomization: state.nickelMenuTabsCustomization,
                fontsCustomization: state.nickelMenuFontsCustomization,
                isPreset: state.nickelMenuOption === 'preset',
                cleanupInstructions: state.nmDownloadCleanupInstructions,
            });
            state._nmDoneMode = 'download';
            await flow.go('done', state);
        }
    } catch (err) {
        // A failure during a device write means the connection or filesystem may
        // be unreliable, so we stop here without trying to undo anything. A read
        // failure on the config file (not a write) is treated as a connection
        // issue too, but didn't change anything on the device.
        const configReadFailed = !err.deviceWrite && /Kobo eReader\.conf/.test(err.message || '');
        audit?.record(`Failed: ${err.message}`);
        showError(TL.STATUS.NM_INSTALL_FAILED(err.message), null, {
            deviceWrite: !!err.deviceWrite,
            connectionTips: configReadFailed,
            configReadFailed,
            auditLog: audit,
            title: state.nickelMenuOption === 'remove' ? TL.ERROR.NM_REMOVE_FAILED_TITLE : TL.ERROR.NM_INSTALL_FAILED_TITLE,
        });
    }
}

function getFeatureConfSettings(features, deviceInfo, fontsCustomization = null) {
    const ctx = { deviceInfo: deviceInfo ?? null, features, fontsCustomization };
    return features.flatMap((feature) => (feature.confSettings ? feature.confSettings(ctx) : []));
}

/**
 * Watch a connected Kobo for the moment it disappears, and swap the done step
 * from "waiting for you to eject" to "disconnected, restarting".
 *
 * Only the two connected outcomes use this; the download path has no device to
 * watch. The feedback widget is deliberately withheld until the device is gone
 * (or the watch gives up), because asking "did it work?" while the Kobo is
 * still sitting in the file manager collects a vote on nothing. See
 * `eject-watch.js` on why the copy says "disconnected" rather than "ejected".
 */
function startEjectWatch(state, terminal, dom, mode) {
    // onEnter is re-entrant, so drop any watch left over from a previous visit.
    state._nmEjectWatch?.stop();
    state._nmEjectWatch = null;

    const device = state.device;
    if (!device || !dom.ejectWatch) {
        terminal.wireFeedback();
        return;
    }

    dom.ejectWatch.hidden = false;
    dom.ejectWaitingText.textContent = TL.STATUS.NM_WAITING_FOR_EJECT;
    dom.ejectWaiting.hidden = false;
    dom.ejectStatus.textContent = '';
    dom.ejectDetail.hidden = true;
    dom.ejectGlitchNote.hidden = true;

    const settle = (statusText) => {
        state._nmEjectWatch = null;
        dom.ejectWaiting.hidden = true;
        if (statusText) {
            // The "safely eject" line and the "follow the instructions below"
            // tail of the title have both been overtaken by events.
            dom.writeInstructions.hidden = true;
            dom.rebootInstructions.hidden = true;
            dom.doneStatus.textContent = mode === 'remove' ? TL.STATUS.NM_REMOVED_DISCONNECTED : TL.STATUS.NM_INSTALLED_DISCONNECTED;
            dom.ejectStatus.textContent = statusText;
            dom.ejectDetail.textContent = TL.STATUS.NM_DISCONNECTED_DETAIL;
            dom.ejectDetail.hidden = false;
            dom.ejectGlitchNote.hidden = mode !== 'remove';
        } else {
            dom.ejectWatch.hidden = true;
        }
        terminal.wireFeedback();
    };

    state._nmEjectWatch = watchForEject(device, {
        onGone: () => settle(mode === 'remove' ? TL.STATUS.NM_DISCONNECTED_REMOVE : TL.STATUS.NM_DISCONNECTED_INSTALL),
        // Still plugged in after the timeout. Say nothing about the device, but
        // release the feedback widget so the vote is not lost entirely.
        onGiveUp: () => settle(null),
    });
}

export function renderNmDoneStatus(state, terminal, dom) {
    dom.doneStatus.textContent = '';
    dom.writeInstructions.hidden = true;
    dom.downloadInstructions.hidden = true;
    dom.rebootInstructions.hidden = true;
    if (dom.ejectWatch) dom.ejectWatch.hidden = true;

    if (state._nmDoneMode === 'remove') {
        dom.doneStatus.textContent = TL.STATUS.NM_REMOVED_ON_REBOOT;
        dom.rebootInstructions.hidden = false;
        terminal.end('nm-remove');
        startEjectWatch(state, terminal, dom, 'remove');
        return;
    } else if (state._nmDoneMode === 'written') {
        dom.doneStatus.textContent = TL.STATUS.NM_INSTALLED;
        dom.writeInstructions.hidden = false;
        terminal.end('nm-write');
        startEjectWatch(state, terminal, dom, 'written');
        return;
    } else {
        dom.doneStatus.textContent = TL.STATUS.NM_DOWNLOAD_READY;
        triggerDownload(state.resultNmZip, 'NickelMenu-install.zip', 'application/zip');
        dom.downloadInstructions.hidden = false;
        const cleanupInstructions = state.nmDownloadCleanupInstructions || [];
        dom.downloadCleanupStep.hidden = cleanupInstructions.length === 0;
        dom.downloadCleanupList.replaceChildren(
            ...cleanupInstructions.map((text) => {
                const item = document.createElement('li');
                item.textContent = text;
                return item;
            }),
        );
        if (dom.downloadVersionNote) dom.downloadVersionNote.textContent = nickelMenuDownloadVersionNote(nickelMenuDeviceInfo(state));
        const features = state.nickelMenuOption === 'preset' ? featuresToInstall(state, nickelMenuDeviceInfo(state)) : [];
        const hasExcludeCalibre = features.some((f) => f.id === 'exclude-calibre');
        dom.downloadConfStep.hidden = state.nickelMenuOption !== 'preset';
        dom.downloadRebootStep.hidden = state.nickelMenuOption !== 'preset';
        dom.downloadConfLine.textContent = getExcludeSyncFoldersLine(features);
        dom.downloadConfDesc.textContent = hasExcludeCalibre ? CONF_DESC_EXCLUDE_CALIBRE : CONF_DESC_DEFAULT;
        const confSettings = getFeatureConfSettings(features, nickelMenuDeviceInfo(state), state.nickelMenuFontsCustomization);
        renderDownloadConfSettings(dom.downloadConfSettings, confSettings);
        dom.downloadConfSettingsStep.hidden = confSettings.length === 0;
        terminal.end('nm-download');
    }

    terminal.wireFeedback();
}

export function renderReviewNotices(container, notices) {
    container.innerHTML = '';
    container.hidden = notices.length === 0;

    for (const notice of notices) {
        const banner = document.createElement('div');
        banner.className = `banner banner--${notice.type || 'info'}`;

        if (notice.title) {
            const heading = document.createElement('div');
            heading.className = 'banner-heading';
            heading.textContent = notice.title;
            banner.appendChild(heading);
        }

        for (const paragraphText of notice.paragraphs || []) {
            const paragraph = document.createElement('p');
            paragraph.textContent = paragraphText;
            banner.appendChild(paragraph);
        }

        if (notice.mods) {
            const list = document.createElement('ul');
            list.className = 'review-notice-mods';
            for (const mod of notice.mods) {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.href = mod.href;
                link.target = '_blank';
                link.rel = 'noopener';
                link.textContent = mod.name;
                item.append(link, ` ${mod.summary}`);
                if (mod.detail) item.append(` ${mod.detail}`);
                list.appendChild(item);
            }
            banner.appendChild(list);
        }

        if (notice.link) {
            const paragraph = document.createElement('p');
            const link = document.createElement('a');
            link.href = notice.link.href;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = notice.link.label;
            paragraph.append('See ', link, ' for details.');
            banner.appendChild(paragraph);
        }

        container.appendChild(banner);
    }
}
