import { test, expect } from '@playwright/test';
import { visitHost } from '../../support/hosting.js';
import {
    shot,
    SCREENSHOT_DIRS,
    dismissMobileModal,
    connectToDeviceScreen,
    injectMockDevice,
    overrideFirmwareURLs,
    hasFirmwareZip,
} from '../../support/screenshot-helpers.mjs';

test('stable landing page', async ({ page }, testInfo) => {
    await visitHost(page, 'kp.nicoverbruggen.be');
    await dismissMobileModal(page);
    await expect(page.locator('#step-connect')).toBeVisible();
    await expect(page.locator('#firmware-banner')).toHaveCount(0);
    await expect(page.locator('#site-banner')).toHaveCount(0);
    await shot(page, SCREENSHOT_DIRS.edgeConnection, 'stable-landing-page', testInfo);
});

for (const host of ['preview', 'local', 'mirror']) {
    test(`${host} landing page`, async ({ page }, testInfo) => {
        if (host === 'local') await page.goto('/');
        else await visitHost(page, host === 'preview' ? 'kp-dev.nicoverbruggen.be' : 'mirror.example');
        await dismissMobileModal(page);
        await expect(page.locator('#site-banner')).toBeVisible();
        await shot(page, SCREENSHOT_DIRS.edgeConnection, `${host}-landing-page`, testInfo);
    });
}

test('connected nickelmenu installing (busy indicator)', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.connectedNickelMenu;

    await page.goto('/');
    await dismissMobileModal(page);

    // The install step is transient, so force it visible to capture the
    // busy-indicator styling on its own. The message is one of the steps with
    // nothing to measure, which is what leaves the indicator standing alone.
    await page.evaluate(() => {
        for (const step of document.querySelectorAll('.step')) step.hidden = true;
        document.getElementById('step-nm-installing').hidden = false;
        document.getElementById('nm-progress').textContent = 'Preparing Kobo eReader.conf...';
    });

    await expect(page.locator('#step-nm-installing .busy-indicator')).toBeVisible();
    await shot(page, dir, '09a-nickelmenu-installing', testInfo);
});

// Individual asset download (e.g. KOReader): the file being downloaded stays on
// the status line, with the byte/percent progress and its bar on the line below.

test('connected nickelmenu downloading asset (progress detail)', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.connectedNickelMenu;

    await page.goto('/');
    await dismissMobileModal(page);

    await page.evaluate(() => {
        for (const step of document.querySelectorAll('.step')) step.hidden = true;
        document.getElementById('step-nm-installing').hidden = false;
        document.getElementById('nm-progress').textContent = 'Downloading KOReader 2024.04...';
        const detail = document.getElementById('nm-progress-detail');
        detail.hidden = false;
        detail.querySelector('.busy-progress-text').textContent = '6.4 MB / 18.2 MB (35%)';
        detail.querySelector('.busy-progress-fill').style.width = '35%';
    });

    await expect(page.locator('#step-nm-installing #nm-progress-detail')).toBeVisible();
    await shot(page, dir, '09b-nickelmenu-downloading-asset', testInfo);
});

test('connected nickelmenu failed write error', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeDeviceWrite;

    await page.goto('/');
    await dismissMobileModal(page);
    await injectMockDevice(page, {
        failWritePaths: ['KOBOeReader/.kobo/KoboRoot.tgz'],
    });

    await page.click('#btn-connect');
    await page.click('#btn-connect-ready');
    await expect(page.locator('#step-device')).not.toBeHidden();

    await page.click('#btn-device-next');
    await expect(page.locator('#step-mode')).not.toBeHidden();
    await page.click('input[name="mode"][value="nickelmenu"]');
    await page.click('#btn-mode-next');

    await expect(page.locator('#step-nickelmenu')).not.toBeHidden();
    await page.click('input[value="preset"]');
    await page.click('#btn-nm-next');

    await expect(page.locator('#step-nm-features')).not.toBeHidden();
    await page.click('#btn-nm-features-next');

    await expect(page.locator('#step-nm-backup')).not.toBeHidden();
    if (await page.locator('#nm-backup-options').isVisible()) {
        await page.click('input[name="nm-backup-option"][value="skip"]');
    }
    await page.click('#btn-nm-backup-next');

    await expect(page.locator('#step-nm-review')).not.toBeHidden();
    await page.click('#btn-nm-write');

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-title')).toContainText('Writing to your device didn’t work');
    await expect(page.locator('#error-message')).toContainText('partly applied');
    // Connection tips are shown inline, no longer behind a disclosure panel.
    await expect(page.locator('#error-device-write-help')).toBeVisible();
    await expect(page.locator('#error-device-write-help ol li')).toHaveCount(3);
    await expect(page.locator('#btn-error-download-log')).toBeVisible();
    await shot(page, dir, 'failed-write', testInfo);
});

test('connected nickelmenu preflight read error', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeDeviceWrite;

    await page.goto('/');
    await dismissMobileModal(page);
    await injectMockDevice(page, {
        failReadPaths: ['.kobo/Kobo/Kobo eReader.conf'],
    });

    await page.click('#btn-connect');
    await page.click('#btn-connect-ready');
    await expect(page.locator('#step-device')).not.toBeHidden();

    await page.click('#btn-device-next');
    await page.click('input[name="mode"][value="nickelmenu"]');
    await page.click('#btn-mode-next');
    await page.click('input[value="preset"]');
    await page.click('#btn-nm-next');
    await expect(page.locator('#step-nm-features')).not.toBeHidden();
    await page.click('#btn-nm-features-next');

    await expect(page.locator('#step-nm-backup')).not.toBeHidden();
    if (await page.locator('#nm-backup-options').isVisible()) {
        await page.click('input[name="nm-backup-option"][value="skip"]');
    }
    await page.click('#btn-nm-backup-next');

    await expect(page.locator('#step-nm-review')).not.toBeHidden();
    await page.click('#btn-nm-write');

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-message')).toContainText('An important configuration file could not be read');
    await expect(page.locator('#error-device-write-help')).toBeVisible();
    await expect(page.locator('#error-device-write-help ol li')).toHaveCount(3);
    await shot(page, dir, 'preflight-read-failed-no-changes', testInfo);
});

test('connected device failed write probe', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeDeviceWrite;

    await page.goto('/');
    await dismissMobileModal(page);
    // The connect-time write probe writes (and removes) a small file in the
    // device root. Failing that write means a direct install isn't safe, so the
    // flow stops at connect with the device-write recovery guidance.
    await injectMockDevice(page, {
        failWritePaths: ['KOBOeReader/.kobopatch-webui-probe'],
    });

    await page.click('#btn-connect');
    await expect(page.locator('#step-connect-instructions')).not.toBeHidden();
    await page.click('#btn-connect-ready');

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-title')).toContainText('Connection to device failed');
    await expect(page.locator('#error-message')).toContainText('A small test file to verify your device can be written to');
    await expect(page.locator('#error-device-write-help')).not.toBeHidden();
    await shot(page, dir, 'failed-write-probe', testInfo);
});

test('connect blocked permission', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeConnection;

    // Simulate the browser denying read/write access to the picked folder.
    await page.addInitScript(() => {
        window.showDirectoryPicker = async () => {
            const err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            throw err;
        };
    });
    await page.goto('/');
    await dismissMobileModal(page);

    await page.click('#btn-connect');
    await expect(page.locator('#step-connect-instructions')).not.toBeHidden();
    await page.click('#btn-connect-ready');

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-title')).toContainText('Access to your device was blocked');
    await shot(page, dir, 'connect-permission-denied', testInfo);
});

test('unexpected error safety net', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeConnection;

    await page.goto('/');
    await dismissMobileModal(page);
    // An exception escaping every explicit handler still surfaces a screen. The
    // filename has to be one of ours: the handler ignores anything from another
    // origin, so a browser extension cannot put this screen up.
    await page.evaluate(() => {
        window.dispatchEvent(
            new ErrorEvent('error', {
                error: new Error('Something exploded'),
                message: 'Something exploded',
                filename: window.location.origin + '/bundle.js',
            }),
        );
    });

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-title')).toContainText('Something went wrong');
    await shot(page, dir, 'unexpected-error', testInfo);
});

test('download archive failure', async ({ page }, testInfo) => {
    test.skip(!hasFirmwareZip(), 'Firmware zip not available');
    const dir = SCREENSHOT_DIRS.edgeDownload;

    await page.goto('/');
    await injectMockDevice(page);
    await page.waitForFunction(() => !!window.FIRMWARE_DOWNLOADS);
    await overrideFirmwareURLs(page);
    await dismissMobileModal(page);

    await page.click('#btn-manual');
    await expect(page.locator('#step-mode')).not.toBeHidden();
    await page.click('input[name="mode"][value="patches"]');
    await page.click('#btn-mode-next');

    await expect(page.locator('#step-manual-version')).not.toBeHidden();
    await page.selectOption('#manual-version', { index: 1 });
    await expect(page.locator('#manual-model')).not.toBeHidden();
    await page.selectOption('#manual-model', { index: 1 });
    await page.click('#btn-manual-confirm');

    await expect(page.locator('#step-patches')).not.toBeHidden();
    const section = page.locator('.patch-file-section').first();
    await section.locator('summary').click();
    await section
        .locator('label')
        .filter({ has: page.locator('input[type="checkbox"]') })
        .first()
        .locator('input')
        .check();

    await page.click('#btn-patches-next');
    await expect(page.locator('#step-firmware')).not.toBeHidden();
    await page.click('#btn-build');
    await expect(page.locator('#step-done')).toBeVisible({ timeout: 60_000 });

    // Force archive creation to fail, then attempt the download.
    await page.evaluate(() => {
        URL.createObjectURL = () => {
            throw new Error('forced download failure');
        };
    });
    await page.click('#btn-download');

    await expect(page.locator('#step-error')).not.toBeHidden();
    await expect(page.locator('#error-title')).toContainText('Preparing the download didn’t work');
    await shot(page, dir, 'download-failure', testInfo);
});

// ============================================================
// 6. Connected Patches flow
// ============================================================

test('unsupported browser', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeConnection;
    await page.addInitScript(() => {
        delete window.showDirectoryPicker;
    });
    await page.goto('/');
    await dismissMobileModal(page);
    await expect(page.locator('#connect-unsupported-hint')).toBeVisible();
    await shot(page, dir, 'unsupported-browser', testInfo);
});

test('incompatible firmware 5.x', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeCompatibility;
    await connectToDeviceScreen(page, { firmware: '5.18.270971' });
    await shot(page, dir, 'incompatible-firmware', testInfo);
});

// A version below the 4.23 floor gets different wording than a device on an unsupported firmware family.
test('outdated firmware', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeCompatibility;
    await connectToDeviceScreen(page, { firmware: '4.22.99999' });
    await shot(page, dir, 'outdated-firmware', testInfo);
});

test('Sideload Mode too old os', async ({ page }, testInfo) => {
    const dir = SCREENSHOT_DIRS.edgeNickelMenu;
    await page.goto('/');
    await dismissMobileModal(page);
    await injectMockDevice(page, { firmware: '4.28.17820', signedIn: false });
    await page.click('#btn-connect');
    await page.click('#btn-connect-ready');
    await expect(page.locator('#step-device')).not.toBeHidden();
    await page.click('#btn-device-next');
    await page.click('input[name="mode"][value="nickelmenu"]');
    await page.click('#btn-mode-next');
    await page.click('input[value="preset"]');
    await page.click('#btn-nm-next');
    await expect(page.locator('#step-nm-features')).not.toBeHidden();
    // Open the (collapsed) Advanced section so the disabled option is visible.
    // The section can hold several disabled reasons (e.g. an unavailable mod's
    // "Temporarily unavailable." note), so target Sideload Mode's row.
    await page.locator('summary.nm-config-section-heading').filter({ hasText: 'Advanced' }).click();
    const sideloadRow = page.locator('.nm-config-item', { has: page.locator('input[name="nm-cfg-sideloaded-mode"]') });
    await expect(sideloadRow.locator('.nm-config-disabled-reason')).toBeVisible();
    await shot(page, dir, 'sideloaded-mode-too-old-os', testInfo);
});
