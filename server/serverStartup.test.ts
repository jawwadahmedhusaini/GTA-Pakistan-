import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startKarachiServer, type MinimalViteDevServer } from './createServer';

async function allocateEphemeralPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to resolve ephemeral port')));
        return;
      }
      const port = addr.port;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function pollUntil<T>(
  fn: () => Promise<T | null>,
  timeoutMs: number = 25000,
  intervalMs: number = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fn();
      if (res !== null) return res;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms${lastErr instanceof Error ? `: ${lastErr.message}` : ''}`,
  );
}

test('Server reports /api/health immediately while /api/ready stays 503 until Vite initializes, then releases port on shutdown', async () => {
  let resolveVite!: (srv: MinimalViteDevServer) => void;
  let viteClosed = false;

  const vitePromise = new Promise<MinimalViteDevServer>((resolve) => {
    resolveVite = resolve;
  });

  const server = await startKarachiServer({
    port: 0,
    host: '127.0.0.1',
    enableAutoWarmup: false,
    viteServerFactory: () => vitePromise,
  });

  try {
    assert.ok(server.port > 0, 'Bound expected ephemeral port');

    const healthRes = await fetch(`${server.url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      status: string;
      viteState: string;
      httpListening: boolean;
    };
    assert.equal(health.ok, true);
    assert.equal(health.status, 'alive');
    assert.equal(health.httpListening, true);
    assert.equal(health.viteState, 'initializing');

    const readyPendingRes = await fetch(`${server.url}/api/ready`);
    assert.equal(readyPendingRes.status, 503);
    const readyPending = (await readyPendingRes.json()) as {
      ready: boolean;
      status: string;
      vite: { state: string };
    };
    assert.equal(readyPending.ready, false);
    assert.equal(readyPending.status, 'initializing');
    assert.equal(readyPending.vite.state, 'initializing');

    resolveVite({
      middlewares: (_req, res) => {
        res.statusCode = 200;
        res.end('<html><body>ViteStubOK</body></html>');
      },
      close: async () => {
        viteClosed = true;
      },
    });

    const report = await server.waitForReady(5000);
    assert.equal(report.ready, true);
    assert.equal(report.vite.state, 'ready');

    const readyOkRes = await fetch(`${server.url}/api/ready`);
    assert.equal(readyOkRes.status, 200);

    const rootRes = await fetch(`${server.url}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.ok(rootHtml.includes('ViteStubOK'));
  } finally {
    await server.shutdown();
  }

  assert.equal(viteClosed, true, 'Vite dev middleware must close during server shutdown');
  await assert.rejects(() => fetch(`${server.url}/api/health`));
});

test('Vite initialization failure surfaces clearly in /api/ready and root HTTP 503 without silent hang', async () => {
  const server = await startKarachiServer({
    port: 0,
    host: '127.0.0.1',
    enableAutoWarmup: false,
    viteServerFactory: async () => {
      throw new Error('Simulated Vite plugin failure');
    },
  });

  try {
    await server.waitForReady(5000);

    const healthRes = await fetch(`${server.url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { viteState: string };
    assert.equal(health.viteState, 'error');

    const readyRes = await fetch(`${server.url}/api/ready`);
    assert.equal(readyRes.status, 503);
    const readyJson = (await readyRes.json()) as {
      ready: boolean;
      status: string;
      vite: { state: string; error: string | null };
    };
    assert.equal(readyJson.ready, false);
    assert.equal(readyJson.status, 'error');
    assert.equal(readyJson.vite.state, 'error');
    assert.match(readyJson.vite.error ?? '', /Simulated Vite plugin failure/);

    const rootRes = await fetch(`${server.url}/`);
    assert.equal(rootRes.status, 503);
    const rootText = await rootRes.text();
    assert.match(rootText, /Simulated Vite plugin failure/);
  } finally {
    await server.shutdown();
  }
});

test('Failed Overpass fetch never blocks readiness or root SPA loading', async () => {
  const tmpCache = await fs.mkdtemp(path.join(os.tmpdir(), 'karachi-server-fail-overpass-'));
  const tmpViteCache = await fs.mkdtemp(path.join(os.tmpdir(), 'karachi-vite-fail-overpass-'));
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://')) {
      return new Response('Overpass upstream unavailable', { status: 503 });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  let server: Awaited<ReturnType<typeof startKarachiServer>> | null = null;
  try {
    server = await startKarachiServer({
      port: 0,
      host: '127.0.0.1',
      cacheDir: tmpCache,
      viteCacheDir: tmpViteCache,
      warmupDelayMs: 10,
      enableAutoWarmup: true,
    });

    const ready = await server.waitForReady(20000);
    assert.equal(ready.ready, true, 'App must reach ready state despite empty cache / failing Overpass');
    assert.equal(ready.vite.state, 'ready');

    // Wait for non-blocking background warm-up to finish recording its Overpass failure
    const statusJson = await pollUntil<{
      status: string;
      lastError: string | null;
    }>(async () => {
      const res = await originalFetch(`${server!.url}/api/map/status`);
      const body = (await res.json()) as { status: string; lastError: string | null };
      if (body.status === 'fallback_required' && body.lastError?.includes('Overpass fetch failed')) {
        return body;
      }
      return null;
    }, 10000);
    assert.equal(statusJson.status, 'fallback_required');

    // Root SPA and /api/ready remain healthy & ready even after failed Overpass warm-up
    const readyAfter = await originalFetch(`${server.url}/api/ready`);
    assert.equal(readyAfter.status, 200);
    const readyBody = (await readyAfter.json()) as {
      ready: boolean;
      mapCache: { status: string; nonBlocking: boolean; lastError: string | null };
    };
    assert.equal(readyBody.ready, true);
    assert.equal(readyBody.mapCache.nonBlocking, true);
    assert.equal(readyBody.mapCache.status, 'fallback_required');

    const rootRes = await originalFetch(`${server.url}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.match(html, /KARACHI/i);
    assert.match(html, /\/src\/main\.tsx/);

    // Explicit POST /api/map/fetch handles failure with 502 instead of crashing process
    const fetchApiRes = await originalFetch(`${server.url}/api/map/fetch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(fetchApiRes.status, 502);
  } finally {
    globalThis.fetch = originalFetch;
    if (server) {
      await server.shutdown();
    }
    await fs.rm(tmpCache, { recursive: true, force: true });
    await fs.rm(tmpViteCache, { recursive: true, force: true });
  }
});

test('Reproducible npm run dev command starts server, passes readiness, serves root + map APIs, and shuts down cleanly', async () => {
  const port = await allocateEphemeralPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tmpViteCache = await fs.mkdtemp(path.join(os.tmpdir(), 'karachi-vite-devtest-'));

  const child = spawn(
    'npm',
    ['run', 'dev', '--', '--port', String(port), '--host', '127.0.0.1'],
    {
      cwd: process.cwd(),
      detached: true,
      env: {
        ...process.env,
        DISABLE_HMR: 'true',
        KARACHI_VITE_CACHE_DIR: tmpViteCache,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const killGroup = (sig: NodeJS.Signals) => {
    if (child.pid) {
      try {
        process.kill(-child.pid, sig);
      } catch {
        // Process group already exited
      }
    }
  };

  try {
    // 1 & 2. Server binds expected port & /api/health responds
    const health = await pollUntil<{ ok: boolean; port: number }>(async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      if (!res.ok) return null;
      return (await res.json()) as { ok: boolean; port: number };
    }, 20000);
    assert.equal(health.ok, true);
    assert.equal(health.port, port);

    // 3. Vite initializes and /api/ready transitions to 200
    const readiness = await pollUntil<{
      ready: boolean;
      vite: { state: string };
    }>(async () => {
      const res = await fetch(`${baseUrl}/api/ready`);
      if (res.status !== 200) return null;
      const body = (await res.json()) as { ready: boolean; vite: { state: string } };
      return body.ready ? body : null;
    }, 25000);
    assert.equal(readiness.ready, true);
    assert.equal(readiness.vite.state, 'ready');

    // 4. Root application returns HTML + Vite module entry
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /<title>KARACHI — OPEN WORLD<\/title>/);
    assert.match(rootHtml, /\/src\/main\.tsx/);

    // 5. All map APIs respond with valid Saddar data
    const statusRes = await fetch(`${baseUrl}/api/map/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { status: string; elementCount: number };
    assert.equal(statusJson.status, 'ready');
    assert.ok(statusJson.elementCount > 20000);

    const qualityRes = await fetch(`${baseUrl}/api/map/quality`);
    assert.equal(qualityRes.status, 200);
    const qualityJson = (await qualityRes.json()) as { summary: { totalBuildings: number; totalRoads: number } };
    assert.equal(qualityJson.summary.totalBuildings, 2721);
    assert.equal(qualityJson.summary.totalRoads, 703);

    const pkgRes = await fetch(`${baseUrl}/api/map/package`);
    assert.equal(pkgRes.status, 200);
    const pkgJson = (await pkgRes.json()) as { buildings: { reconciliation: { reconciled: boolean } } };
    assert.equal(pkgJson.buildings.reconciliation.reconciled, true);

    const processedRes = await fetch(`${baseUrl}/api/map/processed`);
    assert.equal(processedRes.status, 200);
    const processedJson = (await processedRes.json()) as { roads: unknown[]; buildings: unknown[] };
    assert.equal(processedJson.buildings.length, 2721);
    assert.equal(processedJson.roads.length, 703);

    // 7. SIGTERM shuts down cleanly and frees the bound port
    const closePromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    killGroup('SIGTERM');
    const exitResult = await Promise.race([
      closePromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Server failed to exit after SIGTERM. Logs:\n${logs}`)), 8000),
      ),
    ]);
    assert.ok(
      exitResult.code === 0 || exitResult.signal === 'SIGTERM',
      `Unexpected exit code=${exitResult.code} signal=${exitResult.signal}, logs:\n${logs}`,
    );

    // Wait briefly for OS socket close if needed, then confirm port is unbound
    await pollUntil<boolean>(async () => {
      try {
        await fetch(`${baseUrl}/api/health`);
        return null;
      } catch {
        return true;
      }
    }, 5000, 50);
  } finally {
    killGroup('SIGKILL');
    child.stdout?.destroy();
    child.stderr?.destroy();
    await fs.rm(tmpViteCache, { recursive: true, force: true });
  }
});

test('Production mode auto-builds missing dist and Cloud Run node server.ts binds PORT directly', async () => {
  const tmpDist = await fs.mkdtemp(path.join(os.tmpdir(), 'karachi-prod-dist-'));
  const srv = await startKarachiServer({
    port: 0,
    host: '127.0.0.1',
    production: true,
    enableAutoWarmup: false,
    distDir: tmpDist,
  });

  try {
    const rootRes = await fetch(`${srv.url}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.match(html, /KARACHI/i);

    const readyRes = await fetch(`${srv.url}/api/ready`);
    assert.equal(readyRes.status, 200);
    const readyJson = (await readyRes.json()) as { ready: boolean; staticDistAvailable: boolean };
    assert.equal(readyJson.ready, true);
    assert.equal(readyJson.staticDistAvailable, true);
  } finally {
    await srv.shutdown();
    await fs.rm(tmpDist, { recursive: true, force: true });
  }

  // Also verify direct `node server.ts` under Cloud Run env (K_SERVICE without NGINX_PORT) binds PORT cleanly in production mode
  const port = await allocateEphemeralPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const cloudRunEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'development',
    K_SERVICE: 'ais-pre-karachi-open-world-test',
  };
  delete cloudRunEnv.NGINX_PORT;
  const child = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    detached: true,
    env: cloudRunEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const killGroup = (sig: NodeJS.Signals) => {
    if (child.pid) {
      try {
        process.kill(-child.pid, sig);
      } catch {
        // Already exited
      }
    }
  };

  try {
    const health = await pollUntil<{ ok: boolean; mode: string; port: number }>(async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      if (!res.ok) return null;
      return (await res.json()) as { ok: boolean; mode: string; port: number };
    }, 15000);
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'production');
    assert.equal(health.port, port);

    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);

    const closePromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    killGroup('SIGTERM');
    const exitResult = await Promise.race([
      closePromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Cloud Run node process failed to exit on SIGTERM. Logs:\n${logs}`)), 8000),
      ),
    ]);
    assert.ok(exitResult.code === 0 || exitResult.signal === 'SIGTERM');
  } finally {
    killGroup('SIGKILL');
    child.stdout?.destroy();
    child.stderr?.destroy();
  }
});

test('Production start mode avoids NGINX_PORT collision by falling back to DEFAULT_APP_PORT', async () => {
  const nginxPort = await allocateEphemeralPort();
  const appPort = await allocateEphemeralPort();
  const baseUrl = `http://127.0.0.1:${appPort}`;

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    npm_lifecycle_event: 'start',
    NODE_ENV: 'production',
    PORT: String(nginxPort),
    NGINX_PORT: String(nginxPort),
    DEFAULT_APP_PORT: String(appPort),
    K_SERVICE: 'ais-pre-karachi-open-world-proxy-test',
  };

  const child = spawn('node', ['server.ts'], {
    cwd: process.cwd(),
    detached: true,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const killGroup = (sig: NodeJS.Signals) => {
    if (child.pid) {
      try {
        process.kill(-child.pid, sig);
      } catch {
        // Already exited
      }
    }
  };

  try {
    const health = await pollUntil<{ ok: boolean; mode: string; port: number }>(async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      if (!res.ok) return null;
      return (await res.json()) as { ok: boolean; mode: string; port: number };
    }, 15000);
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'production');
    assert.equal(health.port, appPort, `Expected fallback to DEFAULT_APP_PORT (${appPort}). Logs:\n${logs}`);

    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);

    const closePromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    killGroup('SIGTERM');
    const exitResult = await Promise.race([
      closePromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Proxied production node process failed to exit on SIGTERM. Logs:\n${logs}`)), 8000),
      ),
    ]);
    assert.ok(exitResult.code === 0 || exitResult.signal === 'SIGTERM');
  } finally {
    killGroup('SIGKILL');
    child.stdout?.destroy();
    child.stderr?.destroy();
  }
});
