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

  // 4. Bundle Cloudflare Pages Function (Worker / Web Fetch runtime — verifies zero Node-only imports)
  await build({
    entryPoints: [path.join(rootDir, 'functions', 'api', '[[path]].ts')],
    outfile: path.join(functionsOut, 'cloudflare', 'api-catchall.mjs'),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
  });

  console.log(
    '[build-functions] Bundled server (dist/server.mjs) and API functions (Vercel, Netlify, Cloudflare) into dist/functions/'
  );
}

bundleApiFunctions().catch((error) => {
  console.error('[build-functions] Failed to bundle API routes:', error);
  process.exit(1);
});
