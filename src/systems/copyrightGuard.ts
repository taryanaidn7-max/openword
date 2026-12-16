/*!
 * Copyright (c) 2026 KangLogic. All Rights Reserved.
 * Hak Cipta Dilindungi Undang-Undang - KangLogic.
 * Dilarang keras menghapus atau mengubah informasi hak cipta ini.
 */

import {
  KANGLOGIC_COPYRIGHT_BANNER,
  KANGLOGIC_HTML_COMMENT,
  KANGLOGIC_META_COPYRIGHT,
} from '../copyright';

const EXPECTED_BANNER_LEN = 179;
const EXPECTED_BANNER_HASH = '7bea6c085c527b84';
const EXPECTED_HTML_COMMENT_HASH = '04572867bd9ad18f';
const EXPECTED_META_HASH = 'ebc3ac55168e4e3a';

declare global {
  interface Window {
    __KL_PROTECTED_CHUNKS__?: string[];
  }
}

function computeIntegrityDigest(input: string): string {
  const normalized = input.replace(/\r\n/g, '\n');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function triggerFatalCopyrightViolation(reason: string): never {
  if (typeof document !== 'undefined') {
    try {
      const root = document.getElementById('root');
      if (root) {
        root.textContent = '';
      }
      document.body.textContent = '';
      const overlay = document.createElement('div');
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#090d16;color:#f87171;font-family:monospace;padding:24px;text-align:center;';
      const box = document.createElement('div');
      box.style.cssText =
        'max-width:520px;border:1px solid #ef4444;border-radius:12px;padding:24px;background:#111827;';
      const title = document.createElement('h1');
      title.style.cssText = 'font-size:18px;font-weight:700;margin:0 0 10px;color:#fca5a5;';
      title.textContent = 'INTEGRITY ERROR — HAK CIPTA KANGLOGIC';
      const msg = document.createElement('p');
      msg.style.cssText = 'font-size:13px;line-height:1.6;margin:0;color:#e5e7eb;';
      msg.textContent = `Aplikasi dihentikan karena informasi hak cipta KangLogic dihapus atau diubah (${reason}).`;
      box.appendChild(title);
      box.appendChild(msg);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
    } catch {
      // Ignore DOM cleanup issues and still throw fatal error
    }
  }
  throw new Error(`FATAL_COPYRIGHT_INTEGRITY_ERROR: KangLogic copyright notice tampered (${reason})`);
}

function verifyDocumentCopyrightSync(): void {
  if (typeof document === 'undefined') return;

  // 1. Verify exact HTML top comment node (1-character sensitivity)
  let foundValidComment = false;
  for (let i = 0; i < document.childNodes.length; i++) {
    const node = document.childNodes[i];
    if (node.nodeType === Node.COMMENT_NODE) {
      const val = node.nodeValue ?? '';
      if (computeIntegrityDigest(val) === EXPECTED_HTML_COMMENT_HASH) {
        foundValidComment = true;
        break;
      }
    }
  }
  if (!foundValidComment) {
    triggerFatalCopyrightViolation('HTML_HEADER');
  }

  // 2. Verify exact <meta name="copyright"> tag
  const meta = document.querySelector('meta[name="copyright"]');
  const metaVal = meta?.getAttribute('content') ?? '';
  if (computeIntegrityDigest(metaVal) !== EXPECTED_META_HASH) {
    triggerFatalCopyrightViolation('META_COPYRIGHT');
  }
}

async function verifyBundleScriptBannersAsync(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (!import.meta.env.PROD) return;

  const urlsToVerify = new Set<string>();
  if (import.meta.url && /^https?:\/\//i.test(import.meta.url)) {
    urlsToVerify.add(import.meta.url);
  }

  const protectedChunks = window.__KL_PROTECTED_CHUNKS__;
  if (Array.isArray(protectedChunks)) {
    for (const relPath of protectedChunks) {
      if (typeof relPath === 'string' && relPath.length > 0) {
        try {
          urlsToVerify.add(new URL(relPath, window.location.origin).href);
        } catch {
          // Ignore malformed relative path
        }
      }
    }
  }

  for (const scriptUrl of urlsToVerify) {
    try {
      const res = await fetch(scriptUrl, { cache: 'no-store' });
      if (!res.ok) continue;
      const rawText = await res.text();
      const headSlice = rawText.replace(/\r\n/g, '\n').slice(0, EXPECTED_BANNER_LEN);
      if (computeIntegrityDigest(headSlice) !== EXPECTED_BANNER_HASH) {
        triggerFatalCopyrightViolation('JS_BANNER');
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('FATAL_COPYRIGHT_INTEGRITY_ERROR')) {
        throw err;
      }
      // Ignore transient offline fetch failures
    }
  }
}

export function enforceKangLogicCopyright(): void {
  // 1. Synchronous verification of embedded copyright constants (1-character sensitivity)
  if (
    KANGLOGIC_COPYRIGHT_BANNER.length !== EXPECTED_BANNER_LEN ||
    computeIntegrityDigest(KANGLOGIC_COPYRIGHT_BANNER) !== EXPECTED_BANNER_HASH ||
    computeIntegrityDigest(KANGLOGIC_HTML_COMMENT) !== EXPECTED_HTML_COMMENT_HASH ||
    computeIntegrityDigest(KANGLOGIC_META_COPYRIGHT) !== EXPECTED_META_HASH
  ) {
    triggerFatalCopyrightViolation('SOURCE_CONSTANT');
  }

  // 2. Synchronous verification of DOM copyright header comment & meta tag
  verifyDocumentCopyrightSync();

  // 3. Production self-verification of the top KangLogic banner on built JS bundles
  void verifyBundleScriptBannersAsync();
}
