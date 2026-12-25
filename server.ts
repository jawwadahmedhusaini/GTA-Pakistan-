import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startKarachiServer } from './server/createServer.ts';

dotenv.config();

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

function resolveCliFlag(flagName: string): string | undefined {
  const idx = process.argv.indexOf(flagName);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const eqPrefix = `${flagName}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(eqPrefix));
  return eqArg ? eqArg.slice(eqPrefix.length) : undefined;
}

function hasCliFlag(flagName: string): boolean {
  return process.argv.includes(flagName);
}

function isCloudRunRuntimeWithoutDevProxy(): boolean {
  return Boolean((process.env.K_SERVICE || process.env.K_REVISION) && !process.env.NGINX_PORT);
}

function resolveProductionMode(): boolean {
  if (hasCliFlag('--prod') || hasCliFlag('--production')) return true;
  if (hasCliFlag('--dev')) return false;

  const lifecycle = process.env.npm_lifecycle_event;
  if (lifecycle === 'dev') return false;
  if (lifecycle === 'start') return true;

  if (isCloudRunRuntimeWithoutDevProxy()) return true;

  if (process.env.NODE_ENV === 'production') return true;
  if (process.env.NODE_ENV === 'development') return false;

  // Fallback for direct `node server.ts` execution in built containers
  return fs.existsSync(path.join(ROOT_DIR, 'dist', 'index.html'));
}

function resolveListenPort(): number {
  const cliPortRaw = resolveCliFlag('--port');
  if (cliPortRaw !== undefined) {
    const cliPort = Number(cliPortRaw);
    if (Number.isInteger(cliPort) && cliPort >= 0 && cliPort <= 65535) {
      return cliPort;
    }
  }

  // Honor PORT on standalone Cloud Run (where NGINX_PORT is unset or different).
  // Never collide with the outer nginx proxy when NGINX_PORT matches PORT, even in production/start mode.
  const envPortRaw = process.env.PORT?.trim();
  const envPort = envPortRaw ? Number(envPortRaw) : NaN;
  const nginxPortRaw = process.env.NGINX_PORT?.trim();
  const nginxPort = nginxPortRaw ? Number(nginxPortRaw) : NaN;
  const conflictsWithNginx =
    Number.isFinite(nginxPort) && nginxPort > 0 && envPort === nginxPort;
  if (
    Number.isInteger(envPort) &&
    envPort > 0 &&
    envPort <= 65535 &&
    !conflictsWithNginx
  ) {
    return envPort;
  }

  const defaultAppPortRaw = process.env.DEFAULT_APP_PORT?.trim();
  const defaultAppPort = defaultAppPortRaw ? Number(defaultAppPortRaw) : NaN;
  const defaultConflictsWithNginx =
    Number.isFinite(nginxPort) && nginxPort > 0 && defaultAppPort === nginxPort;
  if (
    Number.isInteger(defaultAppPort) &&
    defaultAppPort > 0 &&
    defaultAppPort <= 65535 &&
    !defaultConflictsWithNginx
  ) {
    return defaultAppPort;
  }
  return nginxPort === 3000 ? 3001 : 3000;
}

async function main() {
  const isProduction = resolveProductionMode();
  const port = resolveListenPort();
  const host = resolveCliFlag('--host') || '0.0.0.0';
  const cwdCacheDir = path.join(process.cwd(), 'data', 'karachi-cache');
  const rootCacheDir = path.join(ROOT_DIR, 'data', 'karachi-cache');
  const cacheDir =
    resolveCliFlag('--cache-dir') ||
    process.env.KARACHI_CACHE_DIR ||
    (fs.existsSync(cwdCacheDir) || !fs.existsSync(rootCacheDir)
      ? undefined
      : rootCacheDir);

  const server = await startKarachiServer({
    port,
    host,
    cacheDir,
    production: isProduction,
  });

  console.log(
    `[Karachi Open World] HTTP bound on http://${server.host}:${server.port} (mode=${server.mode})`,
  );

  // Surface Vite startup readiness or failure explicitly in logs
  void server.waitForReady(60000).then(
    (report) => {
      if (report.ready) {
        console.log(
          `[Karachi Open World] Application ready (vite=${report.vite.state}, durationMs=${report.vite.durationMs ?? 0})`,
        );
      } else {
        console.error(
          `[Karachi Open World] Application NOT ready: status=${report.status} error=${report.vite.error ?? 'unknown'}`,
        );
      }
    },
    (err) => {
      console.error('[Karachi Open World] Readiness check error:', err);
    },
  );

  let exiting = false;
  const handleSignal = (signal: string) => {
    if (exiting) return;
    exiting = true;
    console.log(`[Karachi Open World] Received ${signal}, releasing server resources...`);
    void server.shutdown().then(
      () => process.exit(0),
      (err) => {
        console.error('[Karachi Open World] Shutdown error:', err);
        process.exit(1);
      },
    );
  };

  process.once('SIGTERM', () => handleSignal('SIGTERM'));
  process.once('SIGINT', () => handleSignal('SIGINT'));
}

main().catch((err) => {
  console.error('[Karachi Open World] Fatal startup error:', err);
  process.exit(1);
});
