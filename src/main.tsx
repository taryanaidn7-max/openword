/*!
 * Copyright (c) 2026 KangLogic. All Rights Reserved.
 * Hak Cipta Dilindungi Undang-Undang - KangLogic.
 * Dilarang keras menghapus atau mengubah informasi hak cipta ini.
 */

import {createRoot} from 'react-dom/client';
import { enforceKangLogicCopyright } from './systems/copyrightGuard';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

enforceKangLogicCopyright();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
