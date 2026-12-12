import dotenv from 'dotenv';
import { startKarachiServer } from './server/createServer.ts';

dotenv.config();

function resolveCliFlag(flagName: string): string | undefined {
  const idx = process.argv.indexOf(flagName);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const eqPrefix = `${flagName}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(eqPrefix));
  return eqArg ? eqArg.slice(eqPrefix.length) : undefined;
}

function resolveListenPort(): number {
  const cliPortRaw = resolveCliFlag('--port');
  if (cliPortRaw !== undefined) {
    const cliPort = Number(cliPortRaw);
    if (Number.isInteger(cliPort) && cliPort >= 0 && cliPort <= 65535) {
      return cliPort;
    }
  }

  // Never collide with outer nginx proxy port when PORT=NGINX_PORT in subshells
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (
    Number.isInteger(envPort) &&
    envPort > 0 &&
    envPort <= 65535 &&
    (!Number.isFinite(nginxPort) || envPort !== nginxPort)
  ) {
    return envPort;
  }

  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isInteger(defaultAppPort) && defaultAppPort > 0 && defaultAppPort <= 65535) {
    return defaultAppPort;
  }
  return 3000;
}

async function main() {
  const port = resolveListenPort();
  const host = resolveCliFlag('--host') || '0.0.0.0';
  const cacheDir = resolveCliFlag('--cache-dir') || process.env.KARACHI_CACHE_DIR;

  const server = await startKarachiServer({
    port,
    host,
    cacheDir,
    production: process.env.NODE_ENV === 'production',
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
