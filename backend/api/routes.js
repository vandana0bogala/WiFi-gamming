'use strict';

const fs = require('node:fs');
const { isValidId, SlidingWindowRateLimiter } = require('../server/security');
const { timingSafeEqualString } = require('../authentication/sessionAuth');

function extractPlayerAuth(ctx, body) {
  const auth = String(ctx.req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const playerId = String(ctx.req.headers['x-player-id'] || body?.playerId || '').trim();
  const token = bearer || (typeof body?.token === 'string' ? body.token : '');
  return { playerId, token };
}

function createRouteRegistrar({ config, repo, playerManager, roomManager, hub, startedAt }) {
  // Tighter per-IP limit for player registration to prevent DB bloat/flooding
  const registerLimiter = new SlidingWindowRateLimiter(config.rateLimitRegisterPerMin || 12, 60 * 1000);
  const roomCreateLimiter = new SlidingWindowRateLimiter(12, 60 * 1000);

  return function registerRoutes(router) {
    // Public liveness / health endpoint (no secrets exposed)
    router.get('/api/health', (ctx) => {
      const mem = process.memoryUsage();
      ctx.json(200, {
        status: 'ok',
        service: 'vandana-gaming',
        version: config.version,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        wsConnections: hub.getConnectionCount(),
        onlinePlayers: playerManager.getActiveCount(),
        rooms: roomManager.getStats(),
        memoryMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      });
    });

    // Portal bootstrap info
    router.get('/api/info', (ctx) => {
      ctx.json(200, {
        brand: 'Vandana',
        product: 'Commercial Bus Wi-Fi Gaming Hub',
        version: config.version,
        wifiSsid: config.wifiSsid,
        portalUrl: config.portalUrl,
        portalHostname: config.portalHostname,
        maxClients: config.maxClients,
        onlinePlayers: Math.max(playerManager.getActiveCount(), hub.getConnectionCount()),
        rooms: roomManager.getStats(),
        games: roomManager.getGames(),
      });
    });

    router.get('/api/games', (ctx) => {
      ctx.json(200, { games: roomManager.getGames() });
    });

    router.get('/api/rooms', (ctx) => {
      const gameId = ctx.query.gameId || null;
      if (gameId && !isValidId(gameId, 32)) {
        return ctx.json(400, { error: 'Invalid gameId.' });
      }
      // Do NOT expose individual player IDs or display names on the public room listing
      ctx.json(200, { rooms: roomManager.listRooms(gameId, false) });
    });

    router.post('/api/rooms', async (ctx) => {
      if (!roomCreateLimiter.allow(ctx.ip)) {
        return ctx.json(429, { error: 'Too many room creation attempts. Please wait a moment.' });
      }
      const body = await ctx.readBody();
      const { playerId, token } = extractPlayerAuth(ctx, body);
      if (!playerManager.authenticate(playerId, token)) {
        return ctx.json(401, { error: 'Authentication required to create a room.' });
      }
      const gameId = body?.gameId;
      if (!isValidId(gameId, 32)) {
        return ctx.json(400, { error: 'Invalid gameId.' });
      }
      const res = roomManager.createRoom(gameId);
      if (res.error) return ctx.json(400, { error: res.error });
      ctx.json(201, { room: res.room.getSummary(false) });
    });

    router.post('/api/players/register', async (ctx) => {
      if (!registerLimiter.allow(ctx.ip)) {
        return ctx.json(429, { error: 'Too many registrations from this device. Try again shortly.' });
      }
      const body = await ctx.readBody();
      const res = playerManager.register(body?.displayName);
      if (res.error) return ctx.json(400, { error: res.error });
      ctx.json(201, {
        player: res.player,
        token: res.token,
      });
    });

    router.post('/api/players/verify', async (ctx) => {
      const body = await ctx.readBody();
      const p = playerManager.authenticate(body?.playerId, body?.token);
      if (!p) return ctx.json(401, { error: 'Session expired or invalid.' });
      ctx.json(200, { player: { playerId: p.playerId, displayName: p.displayName, roomId: p.roomId } });
    });

    router.get('/api/leaderboard', (ctx) => {
      const gameId = ctx.query.gameId || 'overall';
      if (gameId !== 'overall' && !isValidId(gameId, 32)) {
        return ctx.json(400, { error: 'Invalid gameId.' });
      }
      const limit = Number.parseInt(ctx.query.limit || '15', 10) || 15;
      ctx.json(200, {
        gameId,
        entries: repo.getLeaderboard(gameId, limit),
      });
    });

    // Protected internal metrics endpoint (blocked on passenger subnet by Nginx AND requires token)
    router.get('/api/internal/metrics', (ctx) => {
      const expected = config.internalMetricsToken;
      if (!expected) {
        return ctx.json(404, { error: 'Not enabled' });
      }
      const auth = String(ctx.req.headers.authorization || '');
      const presented = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (!timingSafeEqualString(presented, expected)) {
        return ctx.json(403, { error: 'Forbidden' });
      }
      let hostTelemetry = null;
      if (fs.existsSync(config.telemetryFile)) {
        try { hostTelemetry = JSON.parse(fs.readFileSync(config.telemetryFile, 'utf8')); } catch { /* ignore */ }
      }
      ctx.json(200, {
        busId: config.busId,
        version: config.version,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        wsConnections: hub.getConnectionCount(),
        onlinePlayers: playerManager.getActiveCount(),
        rooms: roomManager.getStats(),
        recentSessions: repo.getRecentSessions(10),
        processMemory: process.memoryUsage(),
        hostTelemetry,
      });
    });

    // Captive-portal OS probe redirects (Android / iOS / Windows)
    const redirectToPortal = (ctx) => {
      ctx.res.statusCode = 302;
      ctx.res.setHeader('Location', config.portalUrl);
      ctx.res.setHeader('Cache-Control', 'no-store');
      ctx.res.end();
    };
    router.get('/generate_204', redirectToPortal);
    router.get('/gen_204', redirectToPortal);
    router.get('/hotspot-detect.html', redirectToPortal);
    router.get('/library/test/success.html', redirectToPortal);
    router.get('/connecttest.txt', redirectToPortal);
    router.get('/ncsi.txt', redirectToPortal);
  };
}

module.exports = { createRouteRegistrar };
