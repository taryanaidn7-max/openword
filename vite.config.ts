import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import JavaScriptObfuscator from 'javascript-obfuscator';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

const KANGLOGIC_BANNER = [
  '/*!',
  ' * Copyright (c) 2026 KangLogic. All Rights Reserved.',
  ' * Hak Cipta Dilindungi Undang-Undang - KangLogic.',
  ' * Dilarang keras menghapus atau mengubah informasi hak cipta ini.',
  ' */',
].join('\n');

const EXPECTED_BANNER_LEN = 179;
const EXPECTED_BANNER_HASH = '7bea6c085c527b84';
const EXPECTED_HTML_COMMENT =
  '<!-- Copyright (c) 2026 KangLogic. All Rights Reserved. | Hak Cipta Dilindungi - KangLogic -->';
const EXPECTED_HTML_COMMENT_INNER_HASH = '04572867bd9ad18f';
const EXPECTED_META_TAG =
  '<meta name="copyright" content="Copyright (c) 2026 KangLogic. All Rights Reserved." />';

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

// Performance-critical 60 FPS 3D/physics/geometry/animation/audio & large static preset modules
// excluded from heavy obfuscation so frame rate and load speed remain smooth
const PERF_EXEMPT_PATH_FRAGMENTS = [
  '/src/game/GameEngine.ts',
  '/src/game/AssetBuilder.ts',
  '/src/game/WorldBuilder.ts',
  '/src/game/ChunkManager.ts',
  '/src/game/PersonalCityBuilder.ts',
  '/src/game/FirstPersonCockpitBuilder.ts',
  '/src/game/SoundSystem.ts',
  '/src/engine/',
  '/src/components/Viewport3D.tsx',
  '/src/character/',
];

const VENDOR_OR_RUNTIME_PREFIXES = [
  'three-vendor',
  'firebase-vendor',
  'react-vendor',
  'rolldown-runtime',
];

const UNOBFUSCATED_CHUNK_PREFIXES = [
  ...VENDOR_OR_RUNTIME_PREFIXES,
  'game-engine-hot',
];

function isPerfExemptModule(id: string): boolean {
  const normalized = id.replace(/\\/g, '/');
  return PERF_EXEMPT_PATH_FRAGMENTS.some((frag) => normalized.includes(frag));
}

function isVendorOrRuntimeChunk(chunkName: string): boolean {
  return VENDOR_OR_RUNTIME_PREFIXES.some((prefix) => chunkName.startsWith(prefix));
}

function verifySourceCopyrightHeaders(): void {
  const rootDir = __dirname;

  // 1. Verify exact top banner in src/copyright.ts, src/systems/copyrightGuard.ts, and src/main.tsx
  const guardedSourceFiles = [
    'src/copyright.ts',
    'src/systems/copyrightGuard.ts',
    'src/main.tsx',
  ];
  for (const relPath of guardedSourceFiles) {
    const fullPath = path.resolve(rootDir, relPath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`[KangLogic Integrity] File hak cipta tidak ditemukan: ${relPath}`);
    }
    const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
    const head = content.slice(0, EXPECTED_BANNER_LEN);
    if (computeIntegrityDigest(head) !== EXPECTED_BANNER_HASH) {
      throw new Error(
        `[KangLogic Integrity] Build dibatalkan! Header hak cipta KangLogic di ${relPath} telah dihapus atau diubah.`
      );
    }
  }

  // 2. Verify exact KangLogic HTML comment and meta tag in index.html
  const indexHtmlPath = path.resolve(rootDir, 'index.html');
  const htmlContent = fs.readFileSync(indexHtmlPath, 'utf8').replace(/\r\n/g, '\n');
  const commentMatch = htmlContent.match(/<!--([\s\S]*?)-->/);
  if (
    !commentMatch ||
    computeIntegrityDigest(commentMatch[1]) !== EXPECTED_HTML_COMMENT_INNER_HASH ||
    !htmlContent.includes(EXPECTED_HTML_COMMENT) ||
    !htmlContent.includes(EXPECTED_META_TAG)
  ) {
    throw new Error(
      '[KangLogic Integrity] Build dibatalkan! Informasi hak cipta KangLogic di index.html telah dihapus atau diubah.'
    );
  }
}

function kangLogicProtectPlugin(): Plugin {
  let isProdBuild = false;

  return {
    name: 'kanglogic-copyright-and-obfuscator',
    enforce: 'post',
    configResolved(config) {
      isProdBuild = config.command === 'build';
    },
    buildStart() {
      verifySourceCopyrightHeaders();
    },
    transformIndexHtml(html) {
      const normalized = html.replace(/\r\n/g, '\n');
      if (
        !normalized.includes(EXPECTED_HTML_COMMENT) ||
        !normalized.includes(EXPECTED_META_TAG)
      ) {
        throw new Error(
          '[KangLogic Integrity] Build dibatalkan! Output index.html kehilangan header hak cipta KangLogic.'
        );
      }
      return html;
    },
    generateBundle(_, bundle) {
      if (!isProdBuild) return;

      // Verify boot-loaded first-party chunks at runtime without eagerly downloading lazy modals
      const protectedBootChunkPaths: string[] = [];
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'chunk' || !fileName.endsWith('.js')) continue;
        if (output.isEntry || output.name.startsWith('game-engine-hot')) {
          protectedBootChunkPaths.push(`/${fileName}`);
        }
      }

      const chunkRegistrySnippet = `globalThis.__KL_PROTECTED_CHUNKS__=${JSON.stringify(protectedBootChunkPaths)};`;

      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'chunk' || !fileName.endsWith('.js')) continue;

        // Leave 3rd-party vendor libraries & Vite runtime helper untouched
        if (isVendorOrRuntimeChunk(output.name)) continue;

        const skipHeavyObfuscation = UNOBFUSCATED_CHUNK_PREFIXES.some((prefix) =>
          output.name.startsWith(prefix)
        );

        let chunkCode = output.code;
        if (output.isEntry) {
          chunkCode = `${chunkRegistrySnippet}\n${chunkCode}`;
        }

        if (!skipHeavyObfuscation) {
          // Strict obfuscation for UI, auth, economy, saves, portal, and copyright guard logic
          const obfuscated = JavaScriptObfuscator.obfuscate(chunkCode, {
            compact: true,
            controlFlowFlattening: true,
            controlFlowFlatteningThreshold: 0.6,
            deadCodeInjection: true,
            deadCodeInjectionThreshold: 0.2,
            debugProtection: false,
            disableConsoleOutput: false,
            identifierNamesGenerator: 'hexadecimal',
            log: false,
            numbersToExpressions: true,
            renameGlobals: false,
            selfDefending: true,
            simplify: true,
            splitStrings: true,
            splitStringsChunkLength: 8,
            stringArray: true,
            stringArrayCallsTransform: true,
            stringArrayCallsTransformThreshold: 0.75,
            stringArrayEncoding: ['rc4'],
            stringArrayIndexShift: true,
            stringArrayRotate: true,
            stringArrayShuffle: true,
            stringArrayWrappersCount: 2,
            stringArrayWrappersChainedCalls: true,
            stringArrayWrappersParametersMaxCount: 3,
            stringArrayWrappersType: 'function',
            stringArrayThreshold: 0.85,
            transformObjectKeys: false,
            unicodeEscapeSequence: false,
            target: 'browser',
          });
          chunkCode = obfuscated.getObfuscatedCode();
        }

        // Prepend exact KangLogic copyright banner at byte 0 (verified at runtime by copyrightGuard)
        output.code = `${KANGLOGIC_BANNER}\n${chunkCode}`;
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), kangLogicProtectPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three')) return 'three-vendor';
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase-vendor';
            }
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/lucide-react') ||
              id.includes('node_modules/motion')
            ) {
              return 'react-vendor';
            }
            // Isolate heavy 60 FPS 3D engine/mesh/animation/audio modules so they stay fast & unobfuscated
            if (isPerfExemptModule(id)) return 'game-engine-hot';
          },
        },
      },
    },
    server: {
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
