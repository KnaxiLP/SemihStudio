// Updates direkt in der App – ohne Link und ohne Neuinstallation.
//
// Android:            fragt GitHub nach einer neuen Version, lädt die APK in der App herunter und öffnet den
//                     Android-Dialog „Aktualisieren?“ (AppUpdatePlugin in android/…/AppUpdatePlugin.java).
// Windows (Installer): electron-updater lädt im Hintergrund und installiert beim Schließen
//                     bzw. sofort über „Jetzt neu starten“ (siehe electron/main.cjs).
// Windows (portable):  kann sich nicht selbst ersetzen → Hinweis mit Download-Knopf.
// Website:             ist immer automatisch aktuell.
import { registerPlugin } from '@capacitor/core';
import { platform } from './platform.js';
import { esc, toast } from './util.js';

export const RELEASES_API = 'https://api.github.com/repos/KnaxiLP/SemihStudio/releases/latest';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** true, wenn Version a neuer ist als b (z. B. "0.10.0" > "0.9.3"). */
export function isNewer(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff > 0;
  }
  return false;
}

/** Neueste veröffentlichte Version: { version, assets: { dateiname: { url, sha256 } } } oder null. */
export async function fetchLatestRelease() {
  const res = await fetch(RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json();
  const version = String(data.tag_name || '').replace(/^v/, '');
  if (data.draft || data.prerelease || !/^\d+\.\d+\.\d+$/.test(version)) return null;

  const assets = {};
  for (const asset of data.assets || []) {
    if (asset.state !== 'uploaded') continue;
    assets[asset.name] = {
      url: asset.browser_download_url,
      sha256: /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '')?.[1] || '',
    };
  }
  return { version, assets };
}

// ------------------------------------------------------------------ Hinweis-Leiste

function show(banner, html, actions = {}) {
  banner.innerHTML = html;
  banner.hidden = false;
  for (const [name, handler] of Object.entries(actions)) {
    banner.querySelector(`[data-update="${name}"]`)?.addEventListener('click', handler);
  }
}

function hide(banner) {
  banner.hidden = true;
  banner.innerHTML = '';
}

const button = (name, label, primary = false) =>
  `<button type="button" class="btn small${primary ? ' primary' : ''}" data-update="${name}">${label}</button>`;

/** Regelmäßig prüfen: beim Start und wenn die App nach längerer Zeit wieder geöffnet wird. */
function whenVisibleAgain(callback) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') callback();
  });
}

// ------------------------------------------------------------------ Android

export function startAndroidUpdates(banner, { appUpdate, current, fetchRelease = fetchLatestRelease }) {
  let state = 'idle'; // idle | available | downloading | permission | installing | error
  let release = null;
  let apkPath = null;
  let percent = 0;
  let errorText = '';
  let lastCheck = 0;

  function render() {
    const v = esc(release?.version ?? '');
    switch (state) {
      case 'available':
        return show(
          banner,
          `<p><strong>Neue Version ${v}</strong> ist da.</p>
           <div class="actions">${button('start', 'Jetzt aktualisieren', true)}${button('later', 'Später')}</div>`,
          { start: download, later: dismiss },
        );
      case 'downloading':
        return show(
          banner,
          `<p>Update ${v} wird geladen … <span class="update-percent">${percent} %</span></p>
           <progress max="100" value="${percent}"></progress>`,
        );
      case 'permission':
        return show(
          banner,
          `<p><strong>Einmalig nötig:</strong> Erlaube SemihStudio, Updates zu installieren. Tippe auf
             „Erlauben“ und schalte <em>„Aus dieser Quelle zulassen“</em> ein – danach geht es automatisch weiter.</p>
           <div class="actions">${button('settings', 'Erlauben', true)}${button('install', 'Weiter')}</div>`,
          { settings: () => appUpdate.openInstallSettings(), install },
        );
      case 'installing':
        return show(
          banner,
          `<p>Tippe im Android-Fenster auf <strong>„Aktualisieren“</strong> und danach auf
             <strong>„Öffnen“</strong> – dann läuft SemihStudio in Version ${v}.</p>
           <div class="actions">${button('install', 'Fenster nochmal öffnen')}${button('later', 'Später')}</div>`,
          { install, later: dismiss },
        );
      case 'error':
        return show(
          banner,
          `<p>Das Update hat nicht geklappt: ${esc(errorText)}</p>
           <div class="actions">${button('start', 'Erneut versuchen', true)}${button('later', 'Später')}</div>`,
          { start: download, later: dismiss },
        );
      default:
        return hide(banner);
    }
  }

  function dismiss() {
    state = 'idle';
    render();
  }

  async function check() {
    if (state !== 'idle' || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    try {
      const latest = await fetchRelease();
      const fileName = latest && `SemihStudio-${latest.version}.apk`;
      if (latest && isNewer(latest.version, current) && latest.assets[fileName] && state === 'idle') {
        release = { version: latest.version, fileName, ...latest.assets[fileName] };
        state = 'available';
        render();
      }
    } catch {
      lastCheck = 0; // offline oder GitHub nicht erreichbar – beim nächsten Öffnen erneut
    }
  }

  async function download() {
    state = 'downloading';
    percent = 0;
    render();
    const progress = await appUpdate.addListener('progress', (event) => {
      percent = event.percent;
      const label = banner.querySelector('.update-percent');
      const bar = banner.querySelector('progress');
      if (label) label.textContent = `${percent} %`;
      if (bar) bar.value = percent;
    });
    try {
      const result = await appUpdate.download({
        url: release.url,
        fileName: release.fileName,
        sha256: release.sha256,
      });
      apkPath = result.path;
      await install();
    } catch (err) {
      state = 'error';
      errorText = err?.message || 'Unbekannter Fehler';
      render();
    } finally {
      progress.remove();
    }
  }

  async function install() {
    try {
      await appUpdate.install({ path: apkPath });
      state = 'installing';
    } catch (err) {
      if (err?.code === 'NEEDS_PERMISSION') {
        state = 'permission';
      } else if (err?.code === 'NO_FILE') {
        state = 'available';
      } else {
        state = 'error';
        errorText = err?.message || 'Unbekannter Fehler';
      }
    }
    render();
  }

  // Zurück aus den Einstellungen → automatisch weiter installieren
  whenVisibleAgain(() => (state === 'permission' ? install() : check()));
  check();
}

// ------------------------------------------------------------------ Windows

export async function startDesktopUpdates(banner, { updates, current, fetchRelease = fetchLatestRelease }) {
  const unsubscribe = updates.onState(renderInstaller);
  const initial = await updates.getState();

  if (initial.mode === 'installer') {
    renderInstaller(initial);
    return;
  }
  unsubscribe();
  if (initial.mode !== 'portable') return;

  // Portable EXE: kann sich nicht selbst ersetzen → Hinweis mit Download
  let lastCheck = 0;
  let shown = false;
  async function checkPortable() {
    if (shown || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    try {
      const latest = await fetchRelease();
      const asset = latest?.assets[`SemihStudio-${latest.version}-portable.exe`];
      if (latest && asset && isNewer(latest.version, current)) {
        shown = true;
        show(
          banner,
          `<p><strong>Neue Version ${esc(latest.version)}</strong> ist da. Die portable Version kann sich nicht selbst
             aktualisieren – lade die neue Datei herunter oder nutze den Installer (der aktualisiert sich automatisch).</p>
           <div class="actions">${button('get', 'Herunterladen', true)}${button('later', 'Später')}</div>`,
          { get: () => window.open(asset.url, '_blank'), later: () => hide(banner) },
        );
      }
    } catch {
      lastCheck = 0; // offline – beim nächsten Öffnen erneut
    }
  }
  whenVisibleAgain(checkPortable);
  checkPortable();

  function renderInstaller(state) {
    if (state.mode !== 'installer') return;
    if (state.state === 'ready') {
      show(
        banner,
        `<p><strong>Version ${esc(state.version)}</strong> ist geladen und wird beim Schließen installiert.</p>
         <div class="actions">${button('restart', 'Jetzt neu starten', true)}</div>`,
        { restart: () => updates.install() },
      );
    }
  }
}

// ------------------------------------------------------------------ Start

const LAST_VERSION_KEY = 'semihstudio.lastVersion';

/** Nach einem Update einmal kurz bestätigen: „Aktualisiert auf Version …“. */
export function announceUpdate(current, storage = localStorage) {
  try {
    const last = storage.getItem(LAST_VERSION_KEY);
    storage.setItem(LAST_VERSION_KEY, current);
    if (last && isNewer(current, last)) {
      toast(`SemihStudio wurde auf Version ${current} aktualisiert.`, 'success');
      return true;
    }
  } catch {
    /* Speicher nicht verfügbar – dann eben ohne Hinweis */
  }
  return false;
}

export function startUpdates(banner) {
  const current = __APP_VERSION__;
  // Nur in den Apps – die Website aktualisiert sich ohnehin bei jedem Aufruf
  if (platform.id === 'android' || window.desktop?.updates) announceUpdate(current);
  if (platform.id === 'android') {
    startAndroidUpdates(banner, { appUpdate: registerPlugin('AppUpdate'), current });
  } else if (window.desktop?.updates) {
    startDesktopUpdates(banner, { updates: window.desktop.updates, current }).catch(() => {});
  }
}
