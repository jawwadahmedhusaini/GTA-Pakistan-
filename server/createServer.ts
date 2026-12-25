import express, { type Express } from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SADDAR_MAP_CONFIG } from '../src/config/mapConfig.ts';
import { MapCacheService } from './mapCacheService.ts';

export type ViteInitializationState =
  | 'initializing'
  | 'ready'
  | 'error'
  | 'disabled_production';

export interface ViteRuntimeStatus {
  state: ViteInitializationState;
  error: string | null;
  startedAt: string;
  initializedAt: string | null;
  durationMs: number | null;
}

export interface ServerReadinessReport {
  ready: boolean;
  status: 'ready' | 'initializing' | 'error';
  httpListening: boolean;
  mode: 'development' | 'production';
  port: number;
  host: string;
  districtId: string;
  uptimeSeconds: number;
  vite: ViteRuntimeStatus;
  staticDistAvailable: boolean | null;
  mapCache: {
    status: 'ready' | 'fetching' | 'fallback_required';
    nonBlocking: true;
    lastError: string | null;
  };
}

export interface MinimalViteDevServer {
  middlewares: express.RequestHandler;
  close: () => Promise<void>;
}

export type ViteServerFactory = () => Promise<MinimalViteDevServer>;

export interface KarachiServerOptions {
  port?: number;
  host?: string;
  production?: boolean;
  cacheDir?: string;
  warmupDelayMs?: number;
  enableAutoWarmup?: boolean;
  distDir?: string;
  autoBuildMissingDist?: boolean;
  viteCacheDir?: string;
  viteServerFactory?: ViteServerFactory;
}

export interface RunningKarachiServer {
  app: Express;
  httpServer: http.Server;
  mapCache: MapCacheService;
  host: string;
  port: number;
  url: string;
  mode: 'development' | 'production';
  getReadiness: () => Promise<ServerReadinessReport>;
  waitForReady: (timeoutMs?: number) => Promise<ServerReadinessReport>;
  shutdown: () => Promise<void>;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function defaultViteFactory(viteCacheDir?: string): ViteServerFactory {
  return async () => {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const resolvedCacheDir = viteCacheDir ?? process.env.KARACHI_VITE_CACHE_DIR;
    const devServer = await createViteServer({
      ...(resolvedCacheDir ? { cacheDir: resolvedCacheDir } : {}),
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    return devServer as unknown as MinimalViteDevServer;
  };
}

export async function startKarachiServer(
  options: KarachiServerOptions = {},
): Promise<RunningKarachiServer> {
  const requestedPort = options.port ?? 3000;
  const host = options.host ?? '0.0.0.0';
  const isProduction = options.production ?? process.env.NODE_ENV === 'production';
  const mode: 'development' | 'production' = isProduction ? 'production' : 'development';
  const moduleRootDist = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'dist',
  );
  const cwdDist = path.resolve(process.cwd(), 'dist');
  const distDir = path.resolve(
    options.distDir ??
      (fs.existsSync(path.join(cwdDist, 'index.html')) ? cwdDist : moduleRootDist),
  );
  const warmupDelayMs = options.warmupDelayMs ?? 1500;
  const enableAutoWarmup = options.enableAutoWarmup ?? true;

  const app = express();
  const mapCache = new MapCacheService(options.cacheDir);
  const startedMs = Date.now();
  const startedAtIso = new Date(startedMs).toISOString();

  let httpListening = false;
  let boundPort = requestedPort;
  let isShuttingDown = false;
  let warmupTimer: ReturnType<typeof setTimeout> | null = null;
  let activeViteServer: MinimalViteDevServer | null = null;

  let activeDistDir = distDir;
  let productionBuildPromise: Promise<boolean> | null = null;
  let productionBuildError: string | null = null;
  let activeBuildChild: ReturnType<typeof execFile> | null = null;

  const shouldAutoBuildDist =
    isProduction &&
    (options.autoBuildMissingDist ?? true) &&
    !fs.existsSync(path.join(activeDistDir, 'index.html'));

  const viteStatus: ViteRuntimeStatus = {
    state: isProduction
      ? shouldAutoBuildDist
        ? 'initializing'
        : 'disabled_production'
      : 'initializing',
    error: null,
    startedAt: startedAtIso,
    initializedAt: isProduction && !shouldAutoBuildDist ? startedAtIso : null,
    durationMs: isProduction && !shouldAutoBuildDist ? 0 : null,
  };

  let viteReadyPromise: Promise<MinimalViteDevServer | null> | null = null;

  if (shouldAutoBuildDist) {
    const buildStartMs = Date.now();
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');

    const runIsolatedViteBuild = (targetDir: string): Promise<void> =>
      new Promise((resolve, reject) => {
        if (!fs.existsSync(viteBin)) {
          reject(new Error(`Vite CLI not found at ${viteBin}; run "npm run build" before deploying.`));
          return;
        }
        const cleanBuildEnv: NodeJS.ProcessEnv = {
          ...process.env,
          MALLOC_ARENA_MAX: '2',
          RAYON_NUM_THREADS: '1',
          UV_THREADPOOL_SIZE: '1',
        };
        delete cleanBuildEnv.NODE_OPTIONS;

        const child = execFile(
          process.execPath,
          [
            '--max-old-space-size=384',
            viteBin,
            'build',
            '--configLoader',
            'native',
            '--outDir',
            targetDir,
            '--emptyOutDir',
          ],
          {
            cwd: projectRoot,
            env: cleanBuildEnv,
            maxBuffer: 4 * 1024 * 1024,
            timeout: 120000,
          },
          (err, _stdout, stderr) => {
            if (activeBuildChild === child) {
              activeBuildChild = null;
            }
            if (err) {
              reject(new Error(stderr?.trim() || err.message));
              return;
            }
            resolve();
          },
        );
        activeBuildChild = child;
      });

    const isWritableFsError = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err);
      return /\b(EACCES|EPERM|EROFS|EBUSY|ENOTDIR)\b/.test(msg);
    };

    productionBuildPromise = (async () => {
      try {
        try {
          await runIsolatedViteBuild(activeDistDir);
        } catch (primaryErr) {
          if (!isWritableFsError(primaryErr)) {
            throw primaryErr;
          }
          const fallbackDist = path.join(os.tmpdir(), 'karachi-open-world-dist');
          console.warn(
            `[Server] Primary dist build failed (${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}), retrying in ${fallbackDist}`,
          );
          await runIsolatedViteBuild(fallbackDist);
          activeDistDir = fallbackDist;
        }

        const ok = fs.existsSync(path.join(activeDistDir, 'index.html'));
        viteStatus.state = ok ? 'disabled_production' : 'error';
        viteStatus.error = ok ? null : 'Auto-build completed without index.html';
        viteStatus.initializedAt = new Date().toISOString();
        viteStatus.durationMs = Date.now() - buildStartMs;
        return ok;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        productionBuildError = message;
        viteStatus.state = 'error';
        viteStatus.error = message;
        viteStatus.initializedAt = new Date().toISOString();
        viteStatus.durationMs = Date.now() - buildStartMs;
        console.error('[Server] Production auto-build failed:', message);
        return false;
      }
    })();
  }

  app.use(express.json({ limit: '25mb' }));

  const buildReadinessReport = async (): Promise<ServerReadinessReport> => {
    const cacheMeta = await mapCache
      .getStatus(SADDAR_MAP_CONFIG.districtId)
      .catch((err) => ({
        status: 'fallback_required' as const,
        lastError: err instanceof Error ? err.message : String(err),
      }));

    if (isProduction) {
      const indexPath = path.join(activeDistDir, 'index.html');
      const staticDistAvailable = fs.existsSync(indexPath);
      const ready = httpListening && staticDistAvailable && !isShuttingDown;
      return {
        ready,
        status: ready
          ? 'ready'
          : viteStatus.state === 'initializing'
            ? 'initializing'
            : 'error',
        httpListening,
        mode,
        port: boundPort,
        host,
        districtId: SADDAR_MAP_CONFIG.districtId,
        uptimeSeconds: Math.round((Date.now() - startedMs) / 10) / 100,
        vite: {
          ...viteStatus,
          error: staticDistAvailable
            ? null
            : productionBuildError ?? `Production static entrypoint missing: ${indexPath}`,
        },
        staticDistAvailable,
        mapCache: {
          status: cacheMeta.status,
          nonBlocking: true,
          lastError: cacheMeta.lastError ?? null,
        },
      };
    }

    const viteReady = viteStatus.state === 'ready';
    const ready = httpListening && viteReady && !isShuttingDown;
    const status: ServerReadinessReport['status'] =
      viteStatus.state === 'error'
        ? 'error'
        : ready
          ? 'ready'
          : 'initializing';

    return {
      ready,
      status,
      httpListening,
      mode,
      port: boundPort,
      host,
      districtId: SADDAR_MAP_CONFIG.districtId,
      uptimeSeconds: Math.round((Date.now() - startedMs) / 10) / 100,
      vite: { ...viteStatus },
      staticDistAvailable: null,
      mapCache: {
        status: cacheMeta.status,
        nonBlocking: true,
        lastError: cacheMeta.lastError ?? null,
      },
    };
  };

  // HTTP liveness probe — always responds 200 while Express listener is up
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      status: isShuttingDown ? 'shutting_down' : 'alive',
      httpListening,
      mode,
      port: boundPort,
      district: SADDAR_MAP_CONFIG.districtId,
      viteState: viteStatus.state,
      uptimeSeconds: Math.round((Date.now() - startedMs) / 10) / 100,
    });
  });

  // Application readiness probe — 503 until Vite (or dist/index.html) is ready, 200 once ready
  app.get('/api/ready', async (_req, res) => {
    try {
      const report = await buildReadinessReport();
      res.status(report.ready ? 200 : 503).json(report);
    } catch (err) {
      res.status(503).json({
        ready: false,
        status: 'error',
        httpListening,
        mode,
        port: boundPort,
        error: err instanceof Error ? err.message : 'Readiness check failed.',
      });
    }
  });

  app.get('/api/map/status', async (req, res) => {
    try {
      const districtId =
        typeof req.query.districtId === 'string'
          ? req.query.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const meta = await mapCache.getStatus(districtId);
      res.json(meta);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to read map status.',
      });
    }
  });

  app.post('/api/map/fetch', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        districtId?: string;
        bbox?: Record<string, unknown>;
      };
      const districtId =
        typeof body.districtId === 'string'
          ? body.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const bbox = body.bbox ?? SADDAR_MAP_CONFIG.boundingBoxWgs84;

      const result = await mapCache.fetchFromOverpass(bbox, districtId);
      if (!result.ok) {
        res.status(502).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Overpass fetch failed.',
      });
    }
  });

  app.post('/api/map/upload', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        filename?: unknown;
        content?: unknown;
        districtId?: unknown;
        bbox?: Record<string, unknown>;
      };
      if (typeof body.content !== 'string' || body.content.trim().length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Upload payload must include non-empty geospatial file content.',
        });
        return;
      }

      const filename =
        typeof body.filename === 'string' ? body.filename : 'uploaded-map.geojson';
      const districtId =
        typeof body.districtId === 'string'
          ? body.districtId
          : SADDAR_MAP_CONFIG.districtId;

      const result = await mapCache.saveUploadedSource(
        filename,
        body.content,
        body.bbox ?? SADDAR_MAP_CONFIG.boundingBoxWgs84,
        districtId,
      );

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Upload processing failed.',
      });
    }
  });

  app.get('/api/map/raw', async (req, res) => {
    try {
      const districtId =
        typeof req.query.districtId === 'string'
          ? req.query.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const cached = await mapCache.readCachedRawSource(districtId);
      if (!cached) {
        res.status(404).json({ error: 'No cached raw geospatial source available.' });
        return;
      }
      res.json({
        metadata: cached.metadata,
        content: cached.content,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load cached source.',
      });
    }
  });

  app.get('/api/map/processed', async (req, res) => {
    try {
      const districtId =
        typeof req.query.districtId === 'string'
          ? req.query.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const dataset = await mapCache.getProcessedDataset(districtId);
      if (!dataset) {
        res.status(404).json({ error: 'No processed geospatial dataset available yet.' });
        return;
      }
      res.json(dataset);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load processed dataset.',
      });
    }
  });

  app.get('/api/map/quality', async (req, res) => {
    try {
      const districtId =
        typeof req.query.districtId === 'string'
          ? req.query.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const report = await mapCache.getQualityReport(districtId);
      if (!report) {
        res.status(404).json({ error: 'No geospatial quality audit report available yet.' });
        return;
      }
      res.json(report);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load quality report.',
      });
    }
  });

  app.get('/api/map/package', async (req, res) => {
    try {
      const districtId =
        typeof req.query.districtId === 'string'
          ? req.query.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const manifest = await mapCache.getDataPackage(districtId);
      if (!manifest) {
        res.status(404).json({ error: 'No reproducible geospatial data package available yet.' });
        return;
      }
      res.json(manifest);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load data package manifest.',
      });
    }
  });

  app.post('/api/map/reprocess', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { districtId?: unknown };
      const districtId =
        typeof body.districtId === 'string'
          ? body.districtId
          : SADDAR_MAP_CONFIG.districtId;
      const result = await mapCache.reprocessCachedSource(districtId);
      if (!result.ok) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Reprocessing failed.',
      });
    }
  });

  if (isProduction) {
    let cachedStaticDir: string | null = null;
    let cachedStaticHandler: express.RequestHandler | null = null;

    app.use(async (req, res, next) => {
      if (productionBuildPromise) {
        await productionBuildPromise;
      }
      if (!cachedStaticHandler || cachedStaticDir !== activeDistDir) {
        cachedStaticDir = activeDistDir;
        cachedStaticHandler = express.static(activeDistDir);
      }
      cachedStaticHandler(req, res, next);
    });

    app.get('*', async (_req, res) => {
      if (productionBuildPromise) {
        await productionBuildPromise;
      }
      const indexPath = path.join(activeDistDir, 'index.html');
      if (!fs.existsSync(indexPath)) {
        res.status(503).send(productionBuildError ?? 'Production bundle dist/index.html is missing.');
        return;
      }
      res.sendFile(indexPath);
    });
  } else {
    const viteFactory = options.viteServerFactory ?? defaultViteFactory(options.viteCacheDir);
    const viteStartMs = Date.now();
    viteReadyPromise = viteFactory()
      .then((devServer) => {
        activeViteServer = devServer;
        viteStatus.state = 'ready';
        viteStatus.error = null;
        viteStatus.initializedAt = new Date().toISOString();
        viteStatus.durationMs = Date.now() - viteStartMs;
        return devServer;
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        viteStatus.state = 'error';
        viteStatus.error = message;
        viteStatus.initializedAt = new Date().toISOString();
        viteStatus.durationMs = Date.now() - viteStartMs;
        console.error('[Server] Vite initialization failed:', message);
        return null;
      });

    app.use(async (req, res, next) => {
      if (isShuttingDown) {
        res.status(503).send('Server is shutting down.');
        return;
      }
      if (activeViteServer) {
        activeViteServer.middlewares(req, res, next);
        return;
      }
      const devServer = await viteReadyPromise;
      if (!devServer) {
        const errorText = viteStatus.error ?? 'Unknown Vite initialization error.';
        res.status(503).type('html').send(
          `<!doctype html><html><head><title>Vite Initialization Error</title></head>` +
            `<body><h1>Vite Dev Server Initialization Failed</h1>` +
            `<pre>${escapeHtml(errorText)}</pre></body></html>`,
        );
        return;
      }
      devServer.middlewares(req, res, next);
    });
  }

  // Bind HTTP port and wait until listener is genuinely bound (or reject on bind error)
  const httpServer = await new Promise<http.Server>((resolve, reject) => {
    const server = app.listen(requestedPort, host);
    const onError = (err: Error) => {
      reject(err);
    };
    server.once('error', onError);
    server.once('listening', () => {
      server.off('error', onError);
      httpListening = true;
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        boundPort = addr.port;
      }
      resolve(server);
    });
  });

  if (enableAutoWarmup) {
    warmupTimer = setTimeout(() => {
      warmupTimer = null;
      if (!isShuttingDown) {
        mapCache.ensureInitialFetchStarted(SADDAR_MAP_CONFIG.districtId);
      }
    }, Math.max(0, warmupDelayMs));
    warmupTimer.unref();
  }

  let shutdownPromise: Promise<void> | null = null;
  const shutdown = (): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    isShuttingDown = true;
    httpListening = false;

    shutdownPromise = (async () => {
      if (warmupTimer) {
        clearTimeout(warmupTimer);
        warmupTimer = null;
      }
      if (activeBuildChild) {
        activeBuildChild.kill('SIGTERM');
        activeBuildChild = null;
      }
      mapCache.abortActiveFetches();

      if (viteReadyPromise) {
        const settledVite = await Promise.race([
          viteReadyPromise.catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
        ]);
        if (settledVite) {
          await settledVite.close().catch(() => {});
        }
        activeViteServer = null;
      }

      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
        httpServer.closeIdleConnections?.();
        httpServer.closeAllConnections?.();
      });
    })();

    return shutdownPromise;
  };

  const waitForReady = async (timeoutMs: number = 30000): Promise<ServerReadinessReport> => {
    const pendingReady = viteReadyPromise ?? productionBuildPromise;
    if (pendingReady) {
      await Promise.race([
        pendingReady,
        new Promise<void>((_, reject) =>
          setTimeout(
            () => reject(new Error(`Timed out waiting ${timeoutMs}ms for server readiness`)),
            timeoutMs,
          ),
        ),
      ]);
    }
    return await buildReadinessReport();
  };

  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  return {
    app,
    httpServer,
    mapCache,
    host,
    port: boundPort,
    url: `http://${displayHost}:${boundPort}`,
    mode,
    getReadiness: buildReadinessReport,
    waitForReady,
    shutdown,
  };
}
