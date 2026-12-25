import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
  ExternalLink,
} from 'lucide-react';
import { LeagueLogo } from './ClubCrest';
import { sendTelemetryPing } from '../api';

const INSTALLED_STORAGE_KEY = 'ffl_pwa_installed';

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  const modes = ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay'];
  if (modes.some((mode) => window.matchMedia?.(`(display-mode: ${mode})`).matches)) return true;
  if (window.navigator?.standalone === true) return true;
  if (typeof document !== 'undefined' && document.referrer?.startsWith('android-app://')) return true;
  return false;
}

function getStoredInstalledFlag() {
  try {
    return localStorage.getItem(INSTALLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function setStoredInstalledFlag(value) {
  try {
    if (value) {
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function isAppInstalled() {
  if (isRunningStandalone()) {
    setStoredInstalledFlag(true);
    return true;
  }
  return getStoredInstalledFlag();
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isIOSSafari: false, isInApp: false };
  }
  const ua = navigator.userAgent || '';
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPadOS;
  const isAndroid = /Android/i.test(ua);
  const isIOSSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS|GSA/i.test(ua);
  const isInApp = /WhatsApp|Instagram|FBAN|FBAV|Line|Telegram|MicroMessenger|; wv\)/i.test(ua);
  return { isIOS, isAndroid, isIOSSafari, isInApp };
}

export function InstallAppButton() {
  const [installed, setInstalled] = useState(() => isAppInstalled());
  const [deferredPrompt, setDeferredPrompt] = useState(
    () => (typeof window !== 'undefined' ? window.__fflInstallPrompt || null : null)
  );
  const [showModal, setShowModal] = useState(false);

  const { isIOS, isAndroid, isIOSSafari, isInApp } = detectPlatform();

  useEffect(() => {
    const syncInstalled = () => {
      if (isRunningStandalone()) {
        setStoredInstalledFlag(true);
        setInstalled(true);
        setShowModal(false);
      }
    };

    const mq = window.matchMedia?.('(display-mode: standalone)');
    mq?.addEventListener?.('change', syncInstalled);

    // Check Chromium's installed related apps API when available
    if (typeof navigator !== 'undefined' && typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setStoredInstalledFlag(true);
            setInstalled(true);
            setShowModal(false);
          }
        })
        .catch(() => {});
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      window.__fflInstallPrompt = e;
      // Browser only fires beforeinstallprompt when the app is NOT currently installed
      setStoredInstalledFlag(false);
      setInstalled(false);
      setDeferredPrompt(e);
    };

    const onStoredPrompt = () => {
      if (window.__fflInstallPrompt) {
        setStoredInstalledFlag(false);
        setInstalled(false);
        setDeferredPrompt(window.__fflInstallPrompt);
      }
    };

    const onInstalled = () => {
      window.__fflInstallPrompt = null;
      setDeferredPrompt(null);
      setStoredInstalledFlag(true);
      setInstalled(true);
      setShowModal(false);
    };

    // If an early prompt fired before React mounted, honor it
    if (window.__fflInstallPrompt) {
      setStoredInstalledFlag(false);
      setInstalled(false);
      setDeferredPrompt(window.__fflInstallPrompt);
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('ffl-install-prompt-ready', onStoredPrompt);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      mq?.removeEventListener?.('change', syncInstalled);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('ffl-install-prompt-ready', onStoredPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Lock background scrolling and allow Escape to close when modal is open
  useEffect(() => {
    if (!showModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showModal]);

  if (installed) {
    return null;
  }

  async function handleClick() {
    const promptEvent = deferredPrompt || window.__fflInstallPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        window.__fflInstallPrompt = null;
        setDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          setStoredInstalledFlag(true);
          setInstalled(true);
          setShowModal(false);
          sendTelemetryPing('installed');
          return;
        }
      } catch {
        setShowModal(true);
      }
      return;
    }
    setShowModal(true);
  }

  const modal = showModal
    ? createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          style={{
            paddingTop: 'max(1rem, env(safe-area-inset-top))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
          onClick={() => setShowModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
        >
          <div
            className="w-full max-w-sm max-h-[85vh] overflow-y-auto rounded-3xl border border-[#097379]/50 bg-[#082038] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="relative bg-gradient-to-br from-[#097379]/40 via-[#082038] to-[#050d18] px-5 pt-5 pb-4 border-b border-white/10">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close install guide"
                className="absolute right-4 top-4 rounded-full bg-white/10 hover:bg-white/20 p-1.5 text-slate-200 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-3.5 pr-8">
                <LeagueLogo size="md" />
                <div>
                  <h3 id="install-app-title" className="text-base font-extrabold text-white leading-tight">
                    Install Focus League
                  </h3>
                  <p className="text-[11px] text-teal-200/90 mt-0.5">
                    Quick access from your home screen with live scores.
                  </p>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {isInApp && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2.5">
                  <ExternalLink className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    You&apos;re viewing this inside an in-app browser. Tap the menu icon and choose{' '}
                    <strong>Open in {isIOS ? 'Safari' : 'Chrome'}</strong> to install smoothly.
                  </div>
                </div>
              )}

              {isIOS ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Smartphone className="h-4 w-4 text-teal-300" />
                    How to install on iPhone / iPad
                  </p>
                  {!isIOSSafari && !isInApp && (
                    <p className="text-[11px] text-amber-300/95 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                      For best results on iPhone, open this page in <strong>Safari</strong> (or use the Share icon in your browser&apos;s address bar).
                    </p>
                  )}
                  <ol className="space-y-2.5 text-xs text-slate-200">
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        1
                      </span>
                      <div className="leading-relaxed">
                        Tap the{' '}
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-bold text-white align-middle">
                          <Share className="h-3.5 w-3.5 text-teal-300" /> Share
                        </span>{' '}
                        button in {isIOSSafari ? "Safari's bottom toolbar" : 'the browser bar'}.
                      </div>
                    </li>
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        2
                      </span>
                      <div className="leading-relaxed">
                        Scroll down and tap{' '}
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-bold text-white align-middle">
                          <PlusSquare className="h-3.5 w-3.5 text-teal-300" /> Add to Home Screen
                        </span>
                        .
                      </div>
                    </li>
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        3
                      </span>
                      <div className="leading-relaxed">
                        Tap <strong className="text-white">Add</strong> in the top-right corner to finish.
                      </div>
                    </li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Smartphone className="h-4 w-4 text-teal-300" />
                    How to install on Android
                  </p>
                  <ol className="space-y-2.5 text-xs text-slate-200">
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        1
                      </span>
                      <div className="leading-relaxed">
                        Tap the browser menu{' '}
                        <span className="inline-flex items-center rounded-md bg-white/10 px-1.5 py-0.5 font-bold text-white align-middle">
                          <MoreVertical className="h-3.5 w-3.5 text-teal-300" />
                        </span>{' '}
                        in the top-right corner.
                      </div>
                    </li>
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        2
                      </span>
                      <div className="leading-relaxed">
                        Tap <strong className="text-white">Install app</strong> or{' '}
                        <strong className="text-white">Add to Home screen</strong>.
                      </div>
                    </li>
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        3
                      </span>
                      <div className="leading-relaxed">
                        Confirm by tapping <strong className="text-white">Install</strong>.
                      </div>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Download className="h-4 w-4 text-teal-300" />
                    How to install on your browser
                  </p>
                  <ol className="space-y-2.5 text-xs text-slate-200">
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        1
                      </span>
                      <div className="leading-relaxed">
                        Click the <strong className="text-white">Install</strong> icon in your browser&apos;s address bar, or open the menu (<MoreVertical className="inline h-3.5 w-3.5" />).
                      </div>
                    </li>
                    <li className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/20 text-[11px] font-bold text-teal-300">
                        2
                      </span>
                      <div className="leading-relaxed">
                        Select <strong className="text-white">Install Focus Football League</strong> and confirm.
                      </div>
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-full rounded-xl bg-teal-400 hover:bg-teal-300 py-2.5 text-xs font-bold text-[#082038] transition cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install Focus League App"
        title="Install App"
        className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/40 bg-teal-500/15 hover:bg-teal-500/25 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-teal-200 transition shrink-0 shadow-sm cursor-pointer"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install</span>
      </button>
      {modal}
    </>
  );
}
