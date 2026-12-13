import test from 'node:test';
import assert from 'node:assert/strict';

import { JSDOM } from 'jsdom';

function installDialogStub(window) {
    const Dialog = window.HTMLDialogElement;
    if (!Dialog) return;

    Dialog.prototype.show = function show() {
        this.open = true;
    };
    Dialog.prototype.showModal = function showModal() {
        this.open = true;
    };
    Dialog.prototype.close = function close(returnValue) {
        if (returnValue !== undefined) this.returnValue = returnValue;
        this.open = false;
        this.dispatchEvent(new window.Event('close'));
    };
}

function createChromeDom(hostname) {
    const dom = new JSDOM(
        `<!doctype html><html><body>
        <span id="env-pill" hidden></span>
        <a href="#main-content" class="skip-link">Skip to content</a>
        <main id="main-content" tabindex="-1"></main>
        <a id="btn-how-it-works" href="#"></a>
        <dialog id="how-it-works-dialog"><button id="btn-close-dialog" type="button"></button></dialog>
        <a id="btn-credits" href="#"></a>
        <dialog id="credits-dialog"><button id="btn-close-credits" type="button"></button></dialog>
        <dialog id="hint-dialog"><button id="btn-hint-close" type="button"></button></dialog>
        <a id="btn-privacy" href="#" hidden></a>
        <span id="privacy-link-separator" hidden></span>
        <dialog id="privacy-dialog"><button id="btn-close-privacy" type="button"></button></dialog>
        <dialog id="mobile-dialog"><button id="btn-mobile-continue" type="button"></button></dialog>
    </body></html>`,
        {
            url: `https://${hostname}/`,
            pretendToBeVisual: true,
        },
    );
    installDialogStub(dom.window);
    return dom;
}

async function withChromeDom(hostname, run) {
    const dom = createChromeDom(hostname);
    const previousWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const previousDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const previousNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: dom.window,
    });
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        writable: true,
        value: dom.window.document,
    });
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        writable: true,
        value: dom.window.navigator,
    });
    window.__ANALYTICS_ENABLED = false;

    try {
        const { initGlobalUI } = await import(`../../src/js/shell/global-ui.js?host=${hostname}&t=${Date.now()}`);
        initGlobalUI();
        await run(dom.window.document);
    } finally {
        if (previousWindowDescriptor) Object.defineProperty(globalThis, 'window', previousWindowDescriptor);
        else delete globalThis.window;

        if (previousDocumentDescriptor) Object.defineProperty(globalThis, 'document', previousDocumentDescriptor);
        else delete globalThis.document;

        if (previousNavigatorDescriptor) Object.defineProperty(globalThis, 'navigator', previousNavigatorDescriptor);
        else delete globalThis.navigator;
    }
}

test('preview host shows both the preview pill and banner', async () => {
    await withChromeDom('kp-dev.nicoverbruggen.be', async (document) => {
        const pill = document.getElementById('env-pill');
        const banner = document.getElementById('site-banner');

        assert.equal(pill.hidden, false);
        assert.equal(pill.textContent, 'Preview');
        assert.match(banner.textContent, /This is a preview version/);
        assert.equal(document.getElementById('firmware-banner'), null);
        assert.equal(banner.hidden, false);
    });
});

test('preview banner can be dismissed', async () => {
    await withChromeDom('kp-dev.nicoverbruggen.be', async (document) => {
        document.querySelector('#site-banner button').click();
        assert.equal(document.getElementById('site-banner'), null);
    });
});

test('dev builds keep the dev pill and show only the notice for their host', async () => {
    globalThis.__DEV_BUILD__ = true;

    try {
        await withChromeDom('localhost', async (document) => {
            const pill = document.getElementById('env-pill');

            assert.equal(pill.hidden, false);
            assert.equal(pill.textContent, 'Under Development');
            assert.equal(document.querySelectorAll('.site-banner').length, 1);
            assert.match(document.getElementById('site-banner').textContent, /local copy/);
        });
        await withChromeDom('mirror.example', (document) => {
            assert.equal(document.querySelectorAll('.site-banner').length, 1);
            assert.match(document.getElementById('site-banner').textContent, /unofficial mirror/);
            assert.equal(document.querySelector('#site-banner button'), null);
        });
    } finally {
        delete globalThis.__DEV_BUILD__;
    }
});

test('the official site has no banners', async () => {
    await withChromeDom('kp.nicoverbruggen.be', async (document) => {
        assert.equal(document.getElementById('site-banner'), null);
        assert.equal(document.getElementById('env-pill').hidden, true);
        assert.equal(document.getElementById('firmware-banner'), null);
    });
});

test('localhost names and loopback addresses get the local update reminder', async () => {
    for (const host of ['localhost:8888', 'app.localhost.', '127.0.0.1', '127.0.0.2', '[::1]:8888']) {
        await withChromeDom(host, (document) => {
            const banner = document.getElementById('site-banner');
            assert.match(banner.textContent, /local copy of KoboPatch Web UI/, host);
            assert.match(banner.textContent, /latest release on GitHub/, host);
            banner.querySelector('button').click();
            assert.equal(banner.isConnected, false, host);
        });
    }
});

test('other hosts, including lookalikes, get the mirror notice', async () => {
    for (const host of ['mirror.example', 'kp.nicoverbruggen.be.example', 'localhost.example', '127.0.0.1.example', '192.168.1.1']) {
        await withChromeDom(host, (document) => {
            const banner = document.getElementById('site-banner');
            assert.match(banner.querySelector('strong').textContent, /unofficial mirror of KoboPatch Web UI/, host);
            assert.equal(banner.querySelector('button'), null);
        });
    }
});
