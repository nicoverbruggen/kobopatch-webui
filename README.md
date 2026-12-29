> [!NOTE]
> If this project has been useful to you, I ask that you **please star the repository**, that way I know that the software is being used. Also, please consider [sponsoring](https://nicoverbruggen.be/sponsor) to support my open source projects, as this is something I work on in my free time. **Thank you!** ⭐️

# KoboPatch Web UI

A web application for customising Kobo e-readers available [here](https://kp.nicoverbruggen.be).

## About this project

What's this about? Well, I have two resources that explain why the project was built:

- **YouTube:** I have recorded a [YouTube video](https://youtu.be/lNtg_GfCups) that includes an explanation and demonstration. Also includes a demo of my [custom fonts](https://github.com/nicoverbruggen/ebook-fonts).

- **Blog:** I have also written a lengthy [blog post](https://nicoverbruggen.be/blog/kobopatch-webui) on the subject. This blog post contains more technical details than the video.

The project itself currently has a few operational modes, depending on what it is that you're trying to do. They're documented below.

## Mode A: NickelMenu

**This mode installs [NickelMenu](https://pgaskin.net/NickelMenu/) and, optionally, a whole selection of standalone mods and a [curated configuration](https://github.com/nicoverbruggen/kobo-config) alongside it.** 

You pick and choose what to apply. On offer: home screen tweaks (via [NickelHome](https://github.com/nicoverbruggen/NickelHome)), a preconfigured NickelMenu, some extra fonts, screensavers, [NickelClock](https://github.com/shermp/NickelClock) (which displays the clock while you're reading), [NickelFix](https://github.com/nicoverbruggen/NickelFix) (which repairs typesetting issues like justification and vertical text rendering), and alternative reading apps like KOReader or Cadmus if you'd like. Each is its own mod, so you only get what you select.

Works with most Kobo devices regardless of software version. If you don't like it and change your mind, you can also remove the modification using the same method.

- <u>This is easily the safest mod to install</u>. These modifications tend to persist with system updates as long as NickelMenu remains functional.
- Every extra mod is optional: **NickelHome**, **NickelFix**, **NickelClock**, **NickelModManager**, **KOReader**, and **Cadmus** all install through this same method.
- Recommended for everyone. Easy to uninstall, too.

On Kobo OS 4, **Better typography and fixes** replaces NickelTypeFix with NickelFix. Selecting it reinstalls the bundled version even if NickelFix is already installed. On a connected Kobo, the installer copies compatible settings from `.adds/nickel-type-fix/config` only if `.adds/nickel-fix/config` does not exist. It keeps the original file. NickelFix does not support `ntf_more_spacing`. For manual downloads, follow the [NickelFix migration guide](https://github.com/nicoverbruggen/NickelFix/blob/v1.2/doc/configuration.md#migrating-from-nickeltypefix). Removing NickelMenu or turning off this option leaves NickelFix installed.

## Mode B: Custom Patches

**This mode applies community [kobopatch](https://github.com/pgaskin/kobopatch) patches to your Kobo's system software.**

You can combine this with option A, if you'd like, but this is a more involved process. This requires a supported software version and device model, which is currently limited to more recent devices.

- This is a <u>more experimental mod</u>: you need to choose what tweaks to apply.
- Changes made by these patches are usually reset when system updates are released. That means you must re-patch whenever your device is updated.
- Gives you a lot of customization options, but not all of them may work correctly, and not all devices are supported.
- Recommended for advanced users and those interested in more technical tweaks. For tinkerers.

## Hosted version

**Want to patch your device?** You don't need to set this project up yourself. I'm hosting the project here: [kp.nicoverbruggen.be](https://kp.nicoverbruggen.be).

If you want to host an unmodified copy of KoboPatch Web UI, please ask my permission first. If you host a mirror or fork, please keep a clear notice at the top of every page that identifies your copy as an unofficial mirror or fork and links back to [the official site](https://kp.nicoverbruggen.be).

Please read the instructions carefully. I've done my best to make this as user-friendly and safe as possible, but there's always a small risk when applying custom mods to your devices.

Here's the obligatory legal disclaimer:

> [!NOTE]
> This project is not affiliated with Rakuten Kobo Inc. Patching modifies system files on your Kobo and will void your warranty. If something goes wrong, you may need to [manually reset your device](https://help.kobo.com/hc/en-us/articles/360017605314).

## How it works

The app uses the **Filesystem Access API** (Chromium) to interface with connected Kobo devices, or falls back to manual model/software version selection with a downloadable ZIP on other browsers.

On Linux, Chromium-based browsers can refuse to open a Kobo mounted under `/run/media`. If the folder picker says the drive contains system files, see [GitHub discussion #225](https://github.com/nicoverbruggen/kobalt/discussions/225) for workarounds.

If you choose to apply custom patches, **patching happens fully client-side** — no backend needed, can be hosted as a static site. Patches are community-contributed via the [MobileRead forums](https://www.mobileread.com/forums/forumdisplay.php?f=247) and need to be manually updated when new Kobo software versions come out.

## Device support

If you want to install **NickelMenu**:

- Kobo OS 4.23 through 4.x supports the existing NickelMenu add-ons.
- Kobo OS 6.x supports NickelMenu (including simplified navigation tabs), NickelHome, NickelModManager, additional fonts and KOReader. It uses [NickelMenu fork-v1.5](https://github.com/nicoverbruggen/NickelMenu/releases/tag/fork-v1.5); other add-ons need compatible updates. NickelModManager is selected by default on OS 6 because it restores enabled mods after supported firmware updates. You can untick it.
- On Kobo OS 4 and 6, choosing **Exit** in KOReader asks to restart your Kobo. This avoids hangs or disabled mods when returning directly to Kobo’s reader. Keep the included KOReader user patch enabled. You can cancel the restart to stay in KOReader.

If you want to apply **custom patches**:

- Software **4.46.23852**: Kobo Libra Colour, Kobo Clara Colour, Kobo Clara BW
- Software **4.45.x**: Kobo Libra Colour, Kobo Clara Colour, Kobo Clara BW
- Software **4.38.x**: Kobo Clara 2E, Kobo Libra 2, Kobo Elipsa 2E, Kobo Sage, Kobo Elipsa

> [!WARNING]
> **Custom patches require a listed 4.x software version.** Kobo OS 5.x is not supported. In manual mode, select Kobo OS 4.x or 6.x before configuring NickelMenu. Connected OS 6 devices show a beta warning, then go directly to NickelMenu configuration. Downloads use the KOReader build for the selected firmware, and contain `KoboRoot.tgz` for OS 4 or `Kobo.tgz` for OS 6. Do not rename these archives.

## User flow

1. **Connect or download**: auto-detect your Kobo via File System Access API on Chromium, or choose manual download mode (any browser)
2. **Choose mode**: NickelMenu (install/configure/remove) or custom patches
3. **Configure**: for NickelMenu: select what mods to install (fonts, screensaver, tab/homescreen tweaks, reading apps) or remove; for patches: enable/disable patches (or select none to restore original software)
4. **Backup**: create or manually confirm a backup before changing NickelMenu files
5. **Review**: confirm your selections before proceeding
6. **Install or remove**: write directly to the device (Chromium auto mode) or download a ZIP/tgz for manual installation

## Technical information

**Note:** This project was built with some assistance of agentic coding tools, some local and some hosted. This was carefully done, and key components have been thoroughly scrutinized.

The author strongly believes in carefully reviewing, scrutinizing and testing anything that is generated by any large language model ("AI"). There's a large suite of tests and a lot of manual testing that has gone into this project. Because the output of what needs to be written to a given device is pretty deterministic, this project is relatively easy to test.

The resulting project has been thoroughly tested by the author on various Kobo devices, including: Kobo Libra 2, Kobo Clara BW, Kobo Clara Colour, Kobo Libra Colour, Kobo Elipsa (1st generation), Kobo Aura ONE.

A comprehensive test suite (unit tests and end-to-end tests) is also included to verify everything works as expected and no regressions occur.

More relevant notes on architecture, file structure, build internals, and detailed testing notes live in [PROJECT.md](PROJECT.md). Instructions for agentic coding tools live in [AGENTS.md](AGENTS.md), and should be read before work on features starts.

## Credits

This project stands on the work of many others. It bundles, builds on, or installs the projects listed below — each remains the property of its respective authors and is used under its own license, and my sincere thanks go to everyone who maintains them.

Some of these are bundled with the app (see `installables.lock`) rather than downloaded at runtime, to avoid CORS issues when fetching release assets from GitHub.

**Patching & menu**

- [kobopatch](https://github.com/pgaskin/kobopatch) — the patching engine, compiled to WebAssembly to patch firmware in the browser. _(MIT)_
- [NickelMenu](https://pgaskin.net/NickelMenu/) — the custom menu framework. _(MIT)_

**Optional add-ons**

- [NickelClock](https://github.com/shermp/NickelClock) — a clock on the reading screen. _(MIT)_
- [KOReader](https://github.com/koreader/koreader) — a feature-rich document and e-book reader. _(AGPL-3.0)_
- [Cadmus](https://github.com/OGKevin/cadmus) — a reading companion app for Kobo, based on [Plato](https://github.com/baskerville/plato). _(AGPL-3.0)_
- [ZenOS](https://github.com/xZenLabs/zen-os) provides an optional home screen and library for KOReader. Its installer includes the [Zen Startup Patch](https://github.com/xZenLabs/zen-startup-patch) (AGPL-3.0) and is withheld from 2.0. The prepared help preview shows the [upstream library screenshot](https://github.com/xZenLabs/zen-os/blob/v4.4.1/images/quickstart/onboarding/library_covers_full.png). _(GPL-3.0)_
- [SimpleUI](https://github.com/doctorhetfield-cmd/simpleui.koplugin) — a KOReader plugin that adds a home screen, a navigation bar and a status bar. _(MIT)_

**Libraries & tooling**

- [JSZip](https://stuk.github.io/jszip/) — client-side ZIP reading and writing. _(MIT or GPL-3.0)_
- [js-yaml](https://github.com/nodeca/js-yaml) — parsing kobopatch patch files. _(MIT)_
- [Vite](https://vite.dev/) — JavaScript bundling and local development. _(MIT)_
- [Go](https://go.dev/) — compiles kobopatch to the WebAssembly module used by this tool. _(BSD-3-Clause)_
- [ESLint](https://eslint.org/) _(MIT)_ and [Playwright](https://playwright.dev/) _(Apache-2.0)_ — linting and end-to-end testing.

**By the author**

Mods and fonts I maintain myself, installed or bundled by this tool:

- [NickelModManager](https://github.com/nicoverbruggen/NickelModManager) adds Manage Mods to the More tab, so you can turn installed mods off and on. _(MIT)_
- [NickelHome](https://github.com/nicoverbruggen/NickelHome) — hides Kobo home-screen widgets (recommendations, suggestions, notices); installed when you enable a home-screen hider. _(MIT)_
- The [curated configuration](https://github.com/nicoverbruggen/kobo-config) — the optional preset this tool can install NickelMenu from. _(MIT)_
- [NickelFix](https://github.com/nicoverbruggen/NickelFix) fixes KEPUB layout and book covers on Kobo OS 4. Select "Better typography and fixes" to install it. _(MIT)_
- [NickelCoverFix](https://github.com/nicoverbruggen/NickelCoverFix) — keeps book covers from blanking to the title/author placeholder, and supports custom covers. _(MIT)_
- [NickelDissolve](https://github.com/nicoverbruggen/NickelDissolve) — adds a Kindle-style directional page-turn animation (experimental). _(MIT)_
- The curated fonts — [Readerly](https://github.com/nicoverbruggen/readerly) _(OFL-1.1)_, [Libron](https://github.com/nicoverbruggen/libron) _(OFL-1.1)_, and [Cartisse](https://github.com/nicoverbruggen/cartisse) _(Bitstream Charter license)_ — part of the [ebook-fonts](https://github.com/nicoverbruggen/ebook-fonts) collection ([website](https://ebook-fonts.nicoverbruggen.be)), repackaged for Kobo.

Patches and discussion come from the [MobileRead forums](https://www.mobileread.com/forums/forumdisplay.php?f=247) community.

## License

[MIT](LICENSE).
