import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

async function bundleApiFunctions() {
  const outRoot = path.join(rootDir, 'dist');
  const functionsOut = path.join(outRoot, 'functions');
  fs.mkdirSync(functionsOut, { recursive: true });

  // 1. Bundle standalone Node/Express production server (dist/server.mjs)
  await build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    outfile: path.join(outRoot, 'server.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    sourcemap: false,
    external: ['express', 'vite', 'dotenv'],
  });

  // 2. Bundle Vercel Serverless Functions (Node runtime)
  await build({
    entryPoints: [
      path.join(rootDir, 'api', 'tallyProxy.ts'),
      path.join(rootDir, 'api', 'tally', '[action].ts'),
    ],
    outdir: path.join(functionsOut, 'vercel'),
    outbase: path.join(rootDir, 'api'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outExtension: { '.js': '.mjs' },
  });

  // 3. Bundle Netlify Function v2 (Web Fetch runtime)
  await build({
    entryPoints: [path.join(rootDir, 'netlify', 'functions', 'tally-proxy.ts')],
    outfile: path.join(functionsOut, 'netlify', 'tally-proxy.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
  });

  // 4. Bundle Cloudflare Worker entry (dist/worker.mjs) — this is the deployed Worker main module
  await build({
    entryPoints: [path.join(rootDir, 'worker.ts')],
    outfile: path.join(outRoot, 'worker.mjs'),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    external: ['cloudflare:sockets'],
  });

  // 5. Prevent Cloudflare Workers static assets upload from exposing server/worker/function bundles publicly
  const assetsIgnoreContent = [
    '# Excluded from Cloudflare Workers static asset uploads',
    'worker.mjs',
    'server.mjs',
    'functions/',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outRoot, '.assetsignore'), assetsIgnoreContent, 'utf8');

  console.log(
    '[build-functions] Bundled server (dist/server.mjs), Cloudflare Worker (dist/worker.mjs) and API functions (Vercel, Netlify) into dist/ (with dist/.assetsignore)'
  );
}

bundleApiFunctions().catch((error) => {
  console.error('[build-functions] Failed to bundle API routes:', error);
  process.exit(1);
});
