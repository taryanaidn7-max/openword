/*!
 * Copyright (c) 2026 KangLogic. All Rights Reserved.
 * Hak Cipta Dilindungi Undang-Undang - KangLogic.
 * Dilarang keras menghapus atau mengubah informasi hak cipta ini.
 */

import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { enforceKangLogicCopyright } from './systems/copyrightGuard';
import { ErrorBoundary } from './components/ErrorBoundary';

const LazyApp = lazy(async () => {
  try {
    return await import('./App.tsx');
  } catch {
    await new Promise((resolve) => window.setTimeout(resolve, 2500));
    return await import('./App.tsx');
  }
});

enforceKangLogicCopyright();

(window as Window & { __MLC_APP_MOUNTED__?: boolean }).__MLC_APP_MOUNTED__ = true;

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <Suspense
      fallback={
        <div className="w-full h-full flex flex-col items-center justify-center gap-3.5 bg-[#090d16] text-slate-100 p-6 text-center">
          <div className="w-10 h-10 rounded-full border-[3px] border-sky-400/25 border-t-sky-400 animate-spin" />
          <div className="text-base font-bold font-display tracking-wide">
            Mini Life City: Adventure City
          </div>
          <div className="text-xs text-slate-400">
            Menyiapkan dunia 3D &amp; aset kota...
          </div>
        </div>
      }
    >
      <LazyApp />
    </Suspense>
  </ErrorBoundary>
);
