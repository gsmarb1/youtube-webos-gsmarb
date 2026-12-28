/**
 * features/update-check/index.js as a unit in a vm sandbox: version compare,
 * package picking for each build, a newer/same/failed repo.json answer, the
 * notification deferral off the watch page, and the install hand-off to the
 * Homebrew Channel service (and its absence on a TV without the bridge).
 *
 * Run: node tests/unit/update-check-test.cjs
 */
const path = require('path');
const { createReport } = require('../harness/report.cjs');
const { loadSources } = require('../harness/sandbox.cjs');
const { SRC, loggerStub, storageStub } = require('../harness/stubs.cjs');

const report = createReport();
const t = report.check;

const REPO = {
  packages: [
    {
      id: 'youtube.leanback.v4',
      manifest: {
        version: '0.9.0',
        ipkUrl: 'https://example.test/app_0.9.0_all.ipk',
        ipkHash: { sha256: 'legacyhash' }
      }
    },
    {
      id: 'youtube.leanback.v4.webos22',
      manifest: {
        version: '0.9.0',
        ipkUrl: 'https://example.test/app_0.9.0_all_webOS22+.ipk',
        ipkHash: { sha256: 'modernhash' }
      }
    }
  ]
};

/** Loads the module with a scripted fetch answer and records toasts and Luna calls. */
function load(fetchAnswer, extra) {
  const { createLogger } = loggerStub();
  const storage = storageStub();
  const toasts = [];
  const lunaCalls = [];
  let watch = false;
  const globals = Object.assign(
    {
      createLogger,
      configRead: () => true,
      fetch: () => {},
      configAddChangeListener: () => {},
      fetchJsonWithTimeout: () => ({ promise: fetchAnswer }),
      hasLunaBridge: () => true,
      lunaCall: (uri, params, onResponse, keep) => {
        lunaCalls.push({ uri, params, onResponse, keep });
        return {};
      },
      isWatchPage: () => watch,
      isShortsPage: () => false,
      VERSION_LABEL: '0.8.7',
      getWebOSVersion: () => 26,
      showNotification: (text) => toasts.push(text),
      navigator: { language: 'en' },
      window: {
        localStorage: storage,
        addEventListener: () => {}
      },
      setTimeout,
      setInterval: () => 0,
      Promise,
      Date,
      JSON,
      Math,
      Array,
      Object,
      String,
      parseInt
    },
    extra
  );
  const { sandbox } = loadSources(
    [path.join(SRC, 'features', 'update-check', 'index.js')],
    globals
  );
  return {
    sb: sandbox,
    storage,
    toasts,
    lunaCalls,
    setWatch: (v) => {
      watch = v;
    }
  };
}

(async () => {
  // ---- pure helpers ---------------------------------------------------------
  {
    const { sb } = load(Promise.resolve({ ok: true, status: 200, data: REPO }));
    t('compareVersions orders dotted versions', sb.compareVersions('0.9.0', '0.8.7') > 0);
    t('compareVersions equal is 0', sb.compareVersions('0.8.7', '0.8.7') === 0);
    t('compareVersions older is negative', sb.compareVersions('0.8.6', '0.8.7') < 0);
    t('webOS 26 picks the webOS 22+ package', sb.pickPackage(REPO, 26).ipkHash === 'modernhash');
    t('webOS 6 picks the legacy package', sb.pickPackage(REPO, 6).ipkHash === 'legacyhash');
    t('an empty listing picks nothing', sb.pickPackage({ packages: [] }, 26) === null);
    t(
      'isNewerVersion against the installed build',
      sb.isNewerVersion('0.9.0') && !sb.isNewerVersion('0.8.7')
    );
  }

  // ---- a newer release --------------------------------------------------------
  {
    const env = load(Promise.resolve({ ok: true, status: 200, data: REPO }));
    const latest = await env.sb.checkForUpdates(true);
    t('a newer repo.json resolves to its version', latest === '0.9.0');
    t(
      'state carries the modern package',
      env.sb.getUpdateState().ipkUrl.indexOf('webOS22') !== -1 &&
        env.sb.getUpdateState().ipkHash === 'modernhash'
    );
    t(
      'the update is announced inside the app',
      env.toasts.some((text) => /Update 0\.9\.0 is available/.test(text)),
      env.toasts.join(' | ')
    );
    t(
      'the status line offers the in-app install where the bridge exists',
      /Press the button to download and install/.test(env.sb.describeUpdateState())
    );

    // Install hand-off: one press sends ipkUrl + hash to the installer.
    env.sb.installUpdate();
    const call = env.lunaCalls[0];
    t(
      'install hands the package to the Homebrew Channel installer',
      call &&
        call.uri === 'luna://org.webosbrew.hbchannel.service/install' &&
        call.params.ipkHash === 'modernhash' &&
        call.params.subscribe === true
    );
    call.onResponse({ statusText: 'Downloading', progress: 42 });
    t('install progress shows', /Downloading 42%/.test(env.sb.getUpdateState().progress));
    call.onResponse({ finished: true });
    t(
      'install success is reported',
      /installed\. The app closes now/.test(env.sb.getUpdateState().progress)
    );
  }

  // ---- same version, failed check, watch-page deferral -----------------------
  {
    const same = JSON.parse(JSON.stringify(REPO));
    same.packages.forEach((p) => {
      p.manifest.version = '0.8.7';
    });
    const env = load(Promise.resolve({ ok: true, status: 200, data: same }));
    await env.sb.checkForUpdates(true);
    t('the same version announces nothing', env.toasts.length === 0);
    t('the status line says up to date', /Up to date/.test(env.sb.describeUpdateState()));
  }
  {
    const env = load(Promise.reject(new Error('network')));
    const latest = await env.sb.checkForUpdates(true);
    t(
      'a failed check resolves null and says so',
      latest === null && env.sb.getUpdateState().status === 'error'
    );
    t('a failed check announces nothing', env.toasts.length === 0);
  }
  {
    const env = load(Promise.resolve({ ok: true, status: 200, data: REPO }));
    env.setWatch(true);
    await env.sb.checkForUpdates(true);
    t('no announcement over a video', env.toasts.length === 0);
  }

  // ---- no bridge (webOS 25+): plain direction, no silent failure -------------
  {
    const env = load(Promise.resolve({ ok: true, status: 200, data: REPO }), {
      hasLunaBridge: () => false
    });
    await env.sb.checkForUpdates(true);
    t(
      'without the bridge the status line names the Homebrew Channel',
      /does not let the app install itself: update from the Homebrew Channel/.test(
        env.sb.describeUpdateState()
      )
    );
    env.sb.installUpdate();
    t('without the bridge no install call is made', env.lunaCalls.length === 0);
    t(
      'without the bridge the press explains where Update is',
      env.toasts.some((text) => /press Update on the app/.test(text)),
      env.toasts.join(' | ')
    );
  }

  report.finish();
})();
