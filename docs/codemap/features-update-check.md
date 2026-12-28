# Code map: features/update-check/

Part of the [code map](../CODEMAP.md), generated from the source by `tools/codemap.mjs`: do not edit it by hand.

Modules: [features/update-check/index.js](#mod-index-js)

<a id="mod-index-js"></a>

## features/update-check/index.js

> In-app updates: the app reads its own Homebrew Channel listing (repo.json on GitHub) a while after launch and every few hours while it runs, and tells the user inside the app when a newer release is out. One press in the settings then hands the new package to the Homebrew Channel's installer service, which downloads it from GitHub, verifies its hash and installs it over this app.
>
> The install half needs PalmServiceBridge, which netcast mode hides on webOS 25 and newer: there the app can see the update and say so, but the install itself is the Homebrew Channel's Update button. Older sets that still expose the bridge install from inside the app. The settings row always says which of the two this TV gets; nothing fails silently.

376 lines · imports [core/config.js](core.md#mod-config-js), [core/fetch-timeout.js](core.md#mod-fetch-timeout-js), [core/luna.js](core.md#mod-luna-js), [core/log.js](core.md#mod-log-js), [core/page-state.js](core.md#mod-page-state-js), [core/version.js](core.md#mod-version-js), [core/webos.js](core.md#mod-webos-js), [ui/toast/index.js](ui-toast.md#mod-index-js) · imported by [ui/panel/pages.js](ui-panel.md#mod-pages-js), [userScript.js](app.md#mod-userscript-js)

**At load:**

- **Calls:** [core/log.js › createLogger](core.md#fn-log-js-createlogger)

<a id="fn-index-js-isarabic"></a>
**`isArabic()`** · arrow · L40–40

Whether the TV's language is Arabic, for the update strings.

- **Called by:** [text](#fn-index-js-text)

<a id="fn-index-js-text"></a>
**`text(ar, en)`** · function · L43–45

One update string in the TV's language (Arabic or English).

- **Calls:** [isArabic](#fn-index-js-isarabic)
- **Called by:** [describeUpdateState](#fn-index-js-describeupdatestate), [installUpdate](#fn-index-js-installupdate), [maybeNotify](#fn-index-js-maybenotify)

<a id="fn-index-js-compareversions"></a>
**`compareVersions(a, b)`** · function, exported · L48–57

Compares dotted versions numerically: &lt;0, 0 or >0.

- **Called by:** [isNewerVersion](#fn-index-js-isnewerversion)

<a id="fn-index-js-pickpackage"></a>
**`pickPackage(repo, webOSVersion)`** · function, exported · L65–91

The package of this TV's build from a parsed repo.json: the webOS 22+ package on webOS 22 and newer, the legacy one below that. Returns { version, ipkUrl, ipkHash } or null when the listing has no usable package for this build.

- **Called by:** [checkForUpdates](#fn-index-js-checkforupdates)

<a id="fn-index-js-readstored"></a>
**`readStored()`** · function · L94–101

The stored check result ({ at, latest, ipkUrl, ipkHash, notified, notifiedAt }), or null.

- **Called by:** [checkForUpdates](#fn-index-js-checkforupdates), [maybeNotify](#fn-index-js-maybenotify)
- **Browser:** `localStorage`

<a id="fn-index-js-writestored"></a>
**`writeStored(value)`** · function · L104–110

Stores the check result; a full or refused storage just means the next launch checks again.

- **Called by:** [checkForUpdates](#fn-index-js-checkforupdates), [maybeNotify](#fn-index-js-maybenotify)
- **Browser:** `localStorage`

<a id="fn-index-js-setstate"></a>
**`setState(next)`** · function · L119–122

Publishes a new update state to the settings row.

- **Called by:** [checkForUpdates](#fn-index-js-checkforupdates), [initUpdateCheck](#fn-index-js-initupdatecheck), [installUpdate](#fn-index-js-installupdate)

<a id="fn-index-js-getupdatestate"></a>
**`getUpdateState()`** · function, exported · L125–127

The current update state.

- **Called by:** [ui/panel/pages.js › buildUpdatesSection.sync](ui-panel.md#fn-pages-js-buildupdatessection-sync)

<a id="fn-index-js-onupdatestate"></a>
**`onUpdateState(fn)`** · function, exported · L130–132

Calls `fn(state)` whenever the update state changes.

- **Called by:** [ui/panel/pages.js › buildUpdatesSection](ui-panel.md#fn-pages-js-buildupdatessection)

<a id="fn-index-js-isnewerversion"></a>
**`isNewerVersion(version)`** · function, exported · L135–137

Whether `version` is newer than the installed build.

- **Calls:** [compareVersions](#fn-index-js-compareversions)
- **Called by:** [describeUpdateState](#fn-index-js-describeupdatestate), [installUpdate](#fn-index-js-installupdate), [maybeNotify](#fn-index-js-maybenotify), [ui/panel/pages.js › buildUpdatesSection.sync](ui-panel.md#fn-pages-js-buildupdatessection-sync)

<a id="fn-index-js-caninstallinapp"></a>
**`canInstallInApp()`** · function, exported · L140–142

Whether this TV can install an update from inside the app (it exposes the Luna bridge).

- **Calls:** [core/luna.js › hasLunaBridge](core.md#fn-luna-js-haslunabridge)
- **Called by:** [describeUpdateState](#fn-index-js-describeupdatestate)

<a id="fn-index-js-checkforupdates"></a>
**`checkForUpdates(force)`** · function, exported · L149–198

Checks GitHub for a newer release now (the settings row's press, or the periodic check with `force` off and a fresh cache). Resolves to the newest version, or null when the check failed or is switched off.

- **Calls:** [core/config.js › configRead](core.md#fn-config-js-configread), [core/fetch-timeout.js › fetchJsonWithTimeout](core.md#fn-fetch-timeout-js-fetchjsonwithtimeout), [core/webos.js › getWebOSVersion](core.md#fn-webos-js-getwebosversion), [maybeNotify](#fn-index-js-maybenotify), [pickPackage](#fn-index-js-pickpackage), [readStored](#fn-index-js-readstored), [setState](#fn-index-js-setstate), [writeStored](#fn-index-js-writestored)
- **Called by:** [initUpdateCheck](#fn-index-js-initupdatecheck), [installUpdate](#fn-index-js-installupdate)
- **Settings:** reads `checkForUpdates`

<a id="fn-index-js-maybenotify"></a>
**`maybeNotify(latest)`** · function · L206–225

Announces `latest` inside the app when it is newer, once a day, off the watch page.

- **Calls:** [core/page-state.js › isShortsPage](core.md#fn-page-state-js-isshortspage), [core/page-state.js › isWatchPage](core.md#fn-page-state-js-iswatchpage), [isNewerVersion](#fn-index-js-isnewerversion), [readStored](#fn-index-js-readstored), [text](#fn-index-js-text), [writeStored](#fn-index-js-writestored), [ui/toast/index.js › showNotification](ui-toast.md#fn-index-js-shownotification)
- **Called by:** [checkForUpdates](#fn-index-js-checkforupdates), [initUpdateCheck](#fn-index-js-initupdatecheck)

<a id="fn-index-js-installupdate"></a>
**`installUpdate()`** · function, exported · L234–312

Installs the newest package from inside the app through the Homebrew Channel's installer service: it downloads the .ipk from GitHub, verifies its hash and installs it over this app, reporting progress as it goes. Where the TV hides the Luna bridge (webOS 25+), this instead opens the Homebrew Channel if it can and says plainly where the Update button is.

- **Calls:** [core/luna.js › hasLunaBridge](core.md#fn-luna-js-haslunabridge), [core/luna.js › lunaCall](core.md#fn-luna-js-lunacall), [checkForUpdates](#fn-index-js-checkforupdates), [installUpdate.done](#fn-index-js-installupdate-done), [isNewerVersion](#fn-index-js-isnewerversion), [setState](#fn-index-js-setstate), [text](#fn-index-js-text), [ui/toast/index.js › showNotification](ui-toast.md#fn-index-js-shownotification)
- **Called by:** [ui/panel/pages.js › buildUpdatesSection](ui-panel.md#fn-pages-js-buildupdatessection)
- **Browser:** `setTimeout`

<a id="fn-index-js-installupdate-done"></a>
**`installUpdate.done(res)`** · arrow · L266–266

Whether an installer answer ends the subscription.

- **Called by:** [installUpdate](#fn-index-js-installupdate)

<a id="fn-index-js-describeupdatestate"></a>
**`describeUpdateState()`** · function, exported · L315–355

The settings row's status line for the current state, in the TV's language.

- **Calls:** [canInstallInApp](#fn-index-js-caninstallinapp), [isNewerVersion](#fn-index-js-isnewerversion), [text](#fn-index-js-text)
- **Called by:** [ui/panel/pages.js › buildUpdatesSection](ui-panel.md#fn-pages-js-buildupdatessection), [ui/panel/pages.js › buildUpdatesSection.sync](ui-panel.md#fn-pages-js-buildupdatessection-sync)

<a id="fn-index-js-initupdatecheck"></a>
**`initUpdateCheck()`** · function, exported · L362–376

Starts the update check: once a while after launch, then every few hours while the app runs, following the setting and announcing a deferred update once the user leaves the watch page.

- **Calls:** [core/config.js › configAddChangeListener](core.md#fn-config-js-configaddchangelistener), [core/config.js › configRead](core.md#fn-config-js-configread), [core/page-state.js › isShortsPage](core.md#fn-page-state-js-isshortspage), [core/page-state.js › isWatchPage](core.md#fn-page-state-js-iswatchpage), [checkForUpdates](#fn-index-js-checkforupdates), [maybeNotify](#fn-index-js-maybenotify), [setState](#fn-index-js-setstate)
- **Called by:** [userScript.js (at load)](app.md#mod-userscript-js)
- **Settings:** reads `checkForUpdates`; listens to `checkForUpdates`
- **Events:** listens to `ytaf-page-update`
- **Browser:** `setTimeout`, `setInterval`
