// In-app updates: the app reads its own Homebrew Channel listing (repo.json
// on GitHub) a while after launch and every few hours while it runs, and
// tells the user inside the app when a newer release is out. One press in
// the settings then hands the new package to the Homebrew Channel's
// installer service, which downloads it from GitHub, verifies its hash and
// installs it over this app.
//
// The install half needs PalmServiceBridge, which netcast mode hides on
// webOS 25 and newer: there the app can see the update and say so, but the
// install itself is the Homebrew Channel's Update button. Older sets that
// still expose the bridge install from inside the app. The settings row
// always says which of the two this TV gets; nothing fails silently.
import { configRead, configAddChangeListener } from '../../core/config.js';
import { fetchJsonWithTimeout } from '../../core/fetch-timeout.js';
import { hasLunaBridge, lunaCall } from '../../core/luna.js';
import { createLogger } from '../../core/log.js';
import { isWatchPage, isShortsPage } from '../../core/page-state.js';
import { VERSION_LABEL } from '../../core/version.js';
import { getWebOSVersion } from '../../core/webos.js';
import { showNotification } from '../../ui/toast/index.js';

const log = createLogger('UpdateCheck');

const REPO_JSON_URL =
  'https://raw.githubusercontent.com/gsmarb1/youtube-webos-gsmarb/main/repo.json';
const APP_ID = 'youtube.leanback.v4';
// A while after launch, so the check never competes with the first page
// load; then every 6 hours while the app stays open. A result younger than
// 20 hours is reused instead of fetched again.
const LAUNCH_DELAY_MS = 15000;
const RECHECK_MS = 6 * 60 * 60 * 1000;
const CACHE_MS = 20 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;
const STORE_KEY = 'ytaf-update-check';

/** The installed version, without a test-build suffix ("0.8.7"); '' in a dev build. */
export const INSTALLED_VERSION = (VERSION_LABEL.match(/^\d+(?:\.\d+)*/) || [''])[0];

/** Whether the TV's language is Arabic, for the update strings. */
const isArabic = () => typeof navigator !== 'undefined' && /^ar\b/i.test(navigator.language || '');

/** One update string in the TV's language (Arabic or English). */
function text(ar, en) {
  return isArabic() ? ar : en;
}

/** Compares dotted versions numerically: <0, 0 or >0. */
export function compareVersions(a, b) {
  const pa = String(a).split('.');
  const pb = String(b).split('.');
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
    if (d) return d;
  }
  return 0;
}

/**
 * The package of this TV's build from a parsed repo.json: the webOS 22+
 * package on webOS 22 and newer, the legacy one below that. Returns
 * { version, ipkUrl, ipkHash } or null when the listing has no usable
 * package for this build.
 */
export function pickPackage(repo, webOSVersion) {
  const packages = repo && Array.isArray(repo.packages) ? repo.packages : [];
  const wantModern = webOSVersion >= 22;
  let fallback = null;
  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i] || {};
    const manifest = pkg.manifest || {};
    const version = manifest.version;
    if (typeof version !== 'string' || !/^\d+(?:\.\d+)*$/.test(version)) continue;
    const ipkUrl =
      typeof manifest.ipkUrl === 'string' && /^https:\/\//.test(manifest.ipkUrl)
        ? manifest.ipkUrl
        : null;
    const entry = {
      version,
      ipkUrl,
      ipkHash:
        manifest.ipkHash && typeof manifest.ipkHash.sha256 === 'string'
          ? manifest.ipkHash.sha256
          : null
    };
    const isModern = /\.webos22$/.test(pkg.id || '') || /webOS22/.test(ipkUrl || '');
    if (isModern === wantModern) return entry;
    if (!fallback) fallback = entry;
  }
  return fallback;
}

/** The stored check result ({ at, latest, ipkUrl, ipkHash, notified, notifiedAt }), or null. */
function readStored() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE_KEY));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Stores the check result; a full or refused storage just means the next launch checks again. */
function writeStored(value) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

// The update state the settings row shows: idle, checking, done, error or
// off, with the newest version and its package once known, and the install
// progress line while an install runs.
let state = { status: 'idle', latest: null, ipkUrl: null, ipkHash: null, progress: '' };
const listeners = [];

/** Publishes a new update state to the settings row. */
function setState(next) {
  state = Object.assign({}, state, next);
  for (let i = 0; i < listeners.length; i++) listeners[i](state);
}

/** The current update state. */
export function getUpdateState() {
  return state;
}

/** Calls `fn(state)` whenever the update state changes. */
export function onUpdateState(fn) {
  listeners.push(fn);
}

/** Whether `version` is newer than the installed build. */
export function isNewerVersion(version) {
  return !!version && !!INSTALLED_VERSION && compareVersions(version, INSTALLED_VERSION) > 0;
}

/** Whether this TV can install an update from inside the app (it exposes the Luna bridge). */
export function canInstallInApp() {
  return hasLunaBridge();
}

/**
 * Checks GitHub for a newer release now (the settings row's press, or the
 * periodic check with `force` off and a fresh cache). Resolves to the
 * newest version, or null when the check failed or is switched off.
 */
export function checkForUpdates(force) {
  if (!configRead('checkForUpdates')) {
    setState({ status: 'off' });
    return Promise.resolve(null);
  }
  const stored = readStored();
  if (!force && stored && stored.latest && Date.now() - (stored.at || 0) < CACHE_MS) {
    setState({
      status: 'done',
      latest: stored.latest,
      ipkUrl: stored.ipkUrl || null,
      ipkHash: stored.ipkHash || null
    });
    maybeNotify(stored.latest);
    return Promise.resolve(stored.latest);
  }
  setState({ status: 'checking' });
  // No fetch at all (a test page, a broken engine) is a failed check, not a crash.
  if (typeof fetch !== 'function') {
    setState({ status: 'error' });
    return Promise.resolve(null);
  }
  return fetchJsonWithTimeout(REPO_JSON_URL, REQUEST_TIMEOUT_MS)
    .promise.then((result) => {
      if (!result.ok) throw new Error('HTTP ' + result.status);
      const entry = pickPackage(result.data, getWebOSVersion());
      if (!entry) throw new Error('no package in listing');
      const next = Object.assign({}, stored, {
        at: Date.now(),
        latest: entry.version,
        ipkUrl: entry.ipkUrl,
        ipkHash: entry.ipkHash
      });
      writeStored(next);
      setState({
        status: 'done',
        latest: entry.version,
        ipkUrl: entry.ipkUrl,
        ipkHash: entry.ipkHash
      });
      log.info('Latest release:', entry.version, 'installed:', INSTALLED_VERSION);
      maybeNotify(entry.version);
      return entry.version;
    })
    .catch((err) => {
      log.warn('Update check failed:', err && err.message);
      setState({ status: 'error' });
      return null;
    });
}

// A newer release is announced once a day per version, and never over a
// video or a Short: while either is showing, the announcement waits for
// the next page change.
let pendingNotify = null;

/** Announces `latest` inside the app when it is newer, once a day, off the watch page. */
function maybeNotify(latest) {
  if (!isNewerVersion(latest)) return;
  const stored = readStored() || {};
  if (stored.notified === latest && Date.now() - (stored.notifiedAt || 0) < CACHE_MS) return;
  if (isWatchPage() || isShortsPage()) {
    pendingNotify = latest;
    return;
  }
  pendingNotify = null;
  stored.notified = latest;
  stored.notifiedAt = Date.now();
  writeStored(stored);
  showNotification(
    text(
      'يوجد تحديث جديد ' + latest + ' — افتح الإعدادات بالزر الأخضر للتحديث',
      'Update ' + latest + ' is available — press Green for settings to update'
    ),
    8000
  );
}

/**
 * Installs the newest package from inside the app through the Homebrew
 * Channel's installer service: it downloads the .ipk from GitHub, verifies
 * its hash and installs it over this app, reporting progress as it goes.
 * Where the TV hides the Luna bridge (webOS 25+), this instead opens the
 * Homebrew Channel if it can and says plainly where the Update button is.
 */
export function installUpdate() {
  const latest = state.latest;
  if (!isNewerVersion(latest)) {
    checkForUpdates(true);
    return;
  }
  if (!hasLunaBridge()) {
    // webOS 25+: the app cannot reach the installer, or even launch the
    // Homebrew Channel. Say where the update is instead of failing quietly.
    const message = text(
      'هذا التلفزيون لا يسمح للتطبيق بالتثبيت بنفسه. افتح Homebrew Channel واضغط Update على التطبيق لتثبيت ' +
        latest,
      'This TV does not let the app install itself. Open the Homebrew Channel and press Update on the app to install ' +
        latest
    );
    setState({ progress: message });
    showNotification(message, 8000);
    return;
  }
  if (!state.ipkUrl) {
    setState({
      progress: text(
        'لا توجد حزمة تثبيت في قائمة التحديث.',
        'No install package in the update listing.'
      )
    });
    return;
  }
  const params = { ipkUrl: state.ipkUrl, subscribe: true };
  if (state.ipkHash) params.ipkHash = state.ipkHash;
  setState({ progress: text('جارٍ تنزيل التحديث…', 'Downloading the update…') });
  /** Whether an installer answer ends the subscription. */
  const done = (res) => res.returnValue === false || res.finished === true;
  const bridge = lunaCall(
    'luna://org.webosbrew.hbchannel.service/install',
    params,
    (res) => {
      if (res.returnValue === false) {
        const message = text(
          'تعذر التثبيت: ' +
            (res.errorText || 'رفض Homebrew Channel الطلب') +
            '. حدّث من Homebrew Channel بدلًا من ذلك.',
          'Could not install: ' +
            (res.errorText || 'the Homebrew Channel refused the request') +
            '. Update from the Homebrew Channel instead.'
        );
        setState({ progress: message });
        showNotification(message, 8000);
      } else if (res.finished) {
        const message = text(
          'تم تثبيت التحديث ' + latest + '. سيُغلق التطبيق، افتحه من جديد.',
          'Update ' + latest + ' installed. The app closes now; start it again.'
        );
        setState({ progress: message });
        showNotification(message, 8000);
        // Best effort: bring the updated app back up. Installing over a
        // running app usually closes it first, so this may simply relaunch.
        setTimeout(() => {
          lunaCall('luna://com.webos.applicationManager/launch', { id: APP_ID }, null);
        }, 3000);
      } else if (res.statusText || typeof res.progress === 'number') {
        setState({
          progress:
            (res.statusText || text('جارٍ التثبيت', 'Installing')) +
            (typeof res.progress === 'number' ? ' ' + Math.round(res.progress) + '%' : '')
        });
      }
    },
    (res) => !done(res)
  );
  if (!bridge) {
    const message = text(
      'تعذر الوصول إلى مثبّت Homebrew Channel. حدّث من Homebrew Channel بدلًا من ذلك.',
      'Could not reach the Homebrew Channel installer. Update from the Homebrew Channel instead.'
    );
    setState({ progress: message });
    showNotification(message, 8000);
  }
}

/** The settings row's status line for the current state, in the TV's language. */
export function describeUpdateState() {
  if (state.progress) return state.progress;
  switch (state.status) {
    case 'off':
      return text('فحص التحديثات متوقف.', 'Update check is off.');
    case 'checking':
      return text('جارٍ فحص التحديثات…', 'Checking for updates…');
    case 'error':
      return text(
        'تعذر فحص التحديثات (لا اتصال بـ GitHub).',
        'Could not check for updates (no connection to GitHub).'
      );
    case 'done':
      if (isNewerVersion(state.latest)) {
        return canInstallInApp()
          ? text(
              'النسخة ' + state.latest + ' متاحة. اضغط الزر لتنزيلها وتثبيتها من هنا.',
              'Version ' +
                state.latest +
                ' is available. Press the button to download and install it here.'
            )
          : text(
              'النسخة ' +
                state.latest +
                ' متاحة. هذا التلفزيون لا يسمح للتطبيق بالتثبيت بنفسه: حدّث من Homebrew Channel.',
              'Version ' +
                state.latest +
                ' is available. This TV does not let the app install itself: update from the Homebrew Channel.'
            );
      }
      return text(
        'التطبيق محدّث (أحدث نسخة: ' + state.latest + ').',
        'Up to date (latest release: ' + state.latest + ').'
      );
    default:
      return text(
        'النسخة الحالية ' + (INSTALLED_VERSION || VERSION_LABEL) + '.',
        'Current version ' + (INSTALLED_VERSION || VERSION_LABEL) + '.'
      );
  }
}

/**
 * Starts the update check: once a while after launch, then every few hours
 * while the app runs, following the setting and announcing a deferred
 * update once the user leaves the watch page.
 */
export function initUpdateCheck() {
  if (!configRead('checkForUpdates')) setState({ status: 'off' });
  setTimeout(() => checkForUpdates(false), LAUNCH_DELAY_MS);
  setInterval(() => checkForUpdates(false), RECHECK_MS);
  configAddChangeListener('checkForUpdates', (evt) => {
    if (evt.detail.newValue) checkForUpdates(true);
    else setState({ status: 'off' });
  });
  window.addEventListener('ytaf-page-update', () => {
    if (pendingNotify && !isWatchPage() && !isShortsPage()) maybeNotify(pendingNotify);
  });
  // Test hooks: the behaviour tests drive a check and read the state.
  window.ytaf_checkForUpdates = checkForUpdates;
  window.ytaf_updateState = getUpdateState;
}
