/**
 * global-ui.js — Global app UI that lives outside the wizard flow.
 *
 * Owns the modal dialogs (how-it-works, credits, privacy, hint), the mobile
 * warning dialog, the analytics-gated privacy link, the environment pill,
 * the site banner, and the Start Over buttons on the final
 * steps. None of this participates in step navigation.
 */

import { $, trapFocus } from './dom.js';
import { isEnabled as analyticsEnabled } from './analytics.js';

const officialHost = 'kp.nicoverbruggen.be';

function isDevBuild() {
    return typeof globalThis.__DEV_BUILD__ !== 'undefined' && globalThis.__DEV_BUILD__;
}

function hostname() {
    return window.location.hostname.replace(/\.$/, '');
}

function isPreviewDeploy() {
    return hostname() === 'kp-dev.nicoverbruggen.be';
}

function setupDialog(dialogId, openBtnId, closeBtnId) {
    const dlg = $(dialogId);
    trapFocus(dlg);
    $(openBtnId).addEventListener('click', (e) => {
        e.preventDefault();
        dlg.showModal();
        const closeBtn = $(closeBtnId);
        if (closeBtn) closeBtn.focus();
    });
    $(closeBtnId).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
    });
}

function setupCloseOnlyDialog(dialogId, closeBtnId) {
    const dlg = $(dialogId);
    const closeBtn = $(closeBtnId);
    if (!dlg || !closeBtn) return;
    trapFocus(dlg);
    closeBtn.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
    });
}

// The theme follows the OS. The inline <head> script sets data-theme on first
// load; here we keep it in sync if the system theme changes mid-session. The
// swap suppresses transitions so colours flip instantly rather than animating.
function setupTheme() {
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        const root = document.documentElement;
        root.classList.add('theme-no-transition');
        root.setAttribute('data-theme', e.matches ? 'dark' : 'light');
        void root.offsetWidth;
        root.classList.remove('theme-no-transition');
    });
}

function showEnvironmentPill() {
    const pill = $('env-pill');
    if (!pill) return;

    const label = isDevBuild() ? 'Under Development' : isPreviewDeploy() ? 'Preview' : null;
    if (!label) return;

    pill.textContent = label;
    pill.hidden = false;
}

function showSiteBanner() {
    const host = hostname();
    if (isPreviewDeploy() || (host === officialHost && isDevBuild())) {
        injectBanner(
            `<strong>This is a preview version.</strong> You can test upcoming changes here.
            Visit the <a href="https://${officialHost}" target="_blank" rel="noopener">stable version</a>
            instead if you're unsure which one to use.`,
            { dismissible: true },
        );
        return;
    }
    if (host === officialHost) return;

    const local = host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
    const release = '<a href="https://github.com/nicoverbruggen/kobopatch-webui/releases/latest" target="_blank" rel="noopener">latest release on GitHub</a>';
    const site = `<a href="https://${officialHost}" target="_blank" rel="noopener">official website</a>`;
    const message = local
        ? `<strong>You're running a local copy of KoboPatch Web UI.</strong> Make sure you're using the ${release} or visit the ${site}.`
        : `<strong>This is an unofficial mirror of KoboPatch Web UI.</strong> Check the ${release} or the ${site}.`;
    injectBanner(message, { dismissible: local });
}

function injectBanner(message, { dismissible }) {
    const main = $('main-content');
    if (!main || $('site-banner')) return;

    const banner = document.createElement('aside');
    banner.id = 'site-banner';
    banner.className = dismissible ? 'site-banner' : 'site-banner site-banner--persistent';
    banner.innerHTML = `
        <div class="site-banner-inner">
            <div class="site-banner-message">
                <span class="site-banner-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M10 2.5 18 17.5H2z"></path>
                        <path d="M10 7v4.5"></path>
                        <path d="M10 14.5h.01"></path>
                    </svg>
                </span>
                <p class="site-banner-text">${message}</p>
            </div>
            ${dismissible ? '<button class="site-banner-close" type="button" aria-label="Dismiss banner">&times;</button>' : ''}
        </div>
    `;
    banner.querySelector('.site-banner-close')?.addEventListener('click', () => banner.remove());
    main.before(banner);
}

// Every "Start Over" button is a plain page reload, so one delegated handler
// covers all of them however many steps end up carrying the partial.
function setupRestartButtons() {
    document.addEventListener('click', (e) => {
        if (e.target.closest('.restart-button')) location.reload();
    });
}

export function initGlobalUI() {
    setupRestartButtons();
    // The update dialog has no dismiss: reloading is the only way on, so its one
    // button does exactly that, and Escape (which closes a <dialog> by default)
    // is refused rather than leaving the user on a page that cannot continue.
    $('btn-app-updated-reload')?.addEventListener('click', () => location.reload());
    $('app-updated-dialog')?.addEventListener('cancel', (e) => e.preventDefault());
    const isMobileDevice = navigator.maxTouchPoints > 0 && window.innerWidth < 820;
    if (isMobileDevice) {
        const mobileDialog = $('mobile-dialog');
        mobileDialog.showModal();
        $('btn-mobile-continue').addEventListener('click', () => mobileDialog.close());
    }

    setupDialog('how-it-works-dialog', 'btn-how-it-works', 'btn-close-dialog');
    setupDialog('credits-dialog', 'btn-credits', 'btn-close-credits');

    const hintDialog = $('hint-dialog');
    $('btn-hint-close').addEventListener('click', () => hintDialog.close());
    hintDialog.addEventListener('click', (e) => {
        if (e.target === hintDialog) hintDialog.close();
    });

    if (analyticsEnabled()) {
        $('btn-privacy').hidden = false;
        $('privacy-link-separator').hidden = false;
    }
    setupDialog('privacy-dialog', 'btn-privacy', 'btn-close-privacy');
    setupCloseOnlyDialog('patch-blacklist-dialog', 'btn-patch-blacklist-close');

    setupTheme();
    showEnvironmentPill();
    showSiteBanner();
}
