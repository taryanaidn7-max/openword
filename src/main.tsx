/*!
 * Copyright (c) 2026 KangLogic. All Rights Reserved.
 * Hak Cipta Dilindungi Undang-Undang - KangLogic.
 * Dilarang keras menghapus atau mengubah informasi hak cipta ini.
 */

import { useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { enforceKangLogicCopyright } from './systems/copyrightGuard';
import { ErrorBoundary } from './components/ErrorBoundary';

enforceKangLogicCopyright();

(window as Window & { __MLC_APP_MOUNTED__?: boolean }).__MLC_APP_MOUNTED__ = true;

function isTransientModuleFetchError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Load failed|Rate exceeded/i.test(
    msg
  );
}

async function importAppWithRetry(
  onStatus: (text: string) => void
): Promise<ComponentType> {
  const delays = [1500, 3000, 5000, 8000];
  let lastErr: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const mod =
        attempt === 0 || !import.meta.env.DEV
          ? await import('./App.tsx')
          : await import(/* @vite-ignore */ `/src/App.tsx?retry=${attempt}&t=${Date.now()}`);
      try {
        sessionStorage.removeItem('mlc_module_reload_at');
      } catch {
        // Ignore storage restrictions
      }
      return mod.default;
    } catch (err) {
      lastErr = err;
      if (!isTransientModuleFetchError(err) || attempt === delays.length) {
        break;
      }
      const waitMs = delays[attempt];
      onStatus(
        `Server pratinjau sedang sibuk, mencoba menghubungkan ulang (${attempt + 1}/${delays.length})...`
      );
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
  }

  // If a transitive sub-module was cached as failed in Chrome's module map during a 429 burst,
  // perform at most one controlled page reload after a short cooldown.
  if (isTransientModuleFetchError(lastErr)) {
    try {
      const prevAt = Number(sessionStorage.getItem('mlc_module_reload_at') || '0');
      if (!prevAt || Date.now() - prevAt > 30000) {
        sessionStorage.setItem('mlc_module_reload_at', String(Date.now()));
        onStatus('Menyegarkan sesi untuk memuat ulang modul game...');
        await new Promise((resolve) => window.setTimeout(resolve, 1800));
        window.location.reload();
        return await new Promise<ComponentType>(() => {});
      }
    } catch {
      // Ignore storage errors
    }
  }

  throw lastErr;
}

function AppBootstrap() {
  const [LoadedApp, setLoadedApp] = useState<ComponentType | null>(null);
  const [status, setStatus] = useState('Menyiapkan dunia 3D & aset kota...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setErrorMsg(null);
    setStatus('Menyiapkan dunia 3D & aset kota...');

    importAppWithRetry((nextStatus) => {
      if (active) setStatus(nextStatus);
    })
      .then((AppComp) => {
        if (active) {
          setLoadedApp(() => AppComp);
        }
      })
      .catch((err) => {
        if (active) {
          const msg = err instanceof Error ? err.message : String(err || 'Gagal memuat aplikasi.');
          setErrorMsg(msg);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadNonce]);

  if (LoadedApp) {
    return <LoadedApp />;
  }

  if (errorMsg) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#090d16] p-6 text-center">
        <div className="max-w-md w-full bg-[#0f172a] border border-amber-400/40 rounded-2xl p-6 space-y-4 shadow-2xl">
          <h1 className="text-lg font-bold font-display text-white">
            Koneksi Server Pratinjau Sibuk
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Server pratinjau sempat membatasi permintaan saat memuat file game. Tunggu beberapa detik lalu coba muat ulang.
          </p>
          <p className="text-[11px] text-slate-400 break-words max-h-28 overflow-y-auto bg-[#090d16] p-3 rounded-xl border border-white/10 text-left font-mono">
            {errorMsg}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="flex-1 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-3.5 bg-[#090d16] text-slate-100 p-6 text-center">
      <div className="w-10 h-10 rounded-full border-[3px] border-sky-400/25 border-t-sky-400 animate-spin" />
      <div className="text-base font-bold font-display tracking-wide">
        Mini Life City: Adventure City
      </div>
      <div className="text-xs text-slate-400 max-w-sm">{status}</div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AppBootstrap />
  </ErrorBoundary>
);
