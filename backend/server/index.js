'use strict';

const http = require('node:http');
const os = require('node:os');
const { loadConfig } = require('./config');
const { Logger } = require('./logger');
const { createApp } = require('./app');
const { createDatabase, Repository } = require('../services/database');
const { PlayerManager } = require('../players/playerManager');
const { RoomManager } = require('../rooms/roomManager');
const { WsServer } = require('../websocket/wsServer');
const { MultiplayerHub } = require('../websocket/hub');
const { createRouteRegistrar } = require('../api/routes');

function createServerInstance(overrides = {}) {
  const config = loadConfig(overrides);
  const logger = new Logger(config.logLevel);
  const startedAt = Date.now();

  const db = createDatabase({
    dbPath: config.dbPath,
    schemaPath: config.schemaPath,
    driver: config.dbDriver,
    logger,
  });
  const repo = new Repository(db);

  const playerManager = new PlayerManager({
    repo,
    ttlMs: config.sessionTtlMs,
    maxPlayers: config.maxClients,
    disconnectedTimeoutMs: config.disconnectedTimeoutMs,
  });

  let hub = null;
  const roomManager = new RoomManager({
    gamesConfig: config.gamesConfig,
    quizBank: config.quizBank,
    wordBank: config.wordBank,
    leaderboardTtlMs: config.leaderboardTtlMs,
    maxRooms: config.maxRooms,
    repo,
    logger,
    onBroadcast: (roomId, payload) => {
      if (hub) hub.broadcastToRoom(roomId, payload);
    },
  });

  const wsServer = new WsServer({
    maxConnections: config.maxWsConnections,
    path: '/ws',
  });

  hub = new MultiplayerHub({
    wsServer,
    playerManager,
    roomManager,
    logger,
    config,
  });

  const registerRoutes = createRouteRegistrar({
    config,
    repo,
    playerManager,
    roomManager,
    hub,
    startedAt,
  });

  const app = createApp({ config, logger, registerRoutes });
  const server = http.createServer(app);
  wsServer.attach(server);

  // Periodic privacy cleanup: remove disconnected sessions, expired leaderboard scores & old aggregate events
  const maintenanceTimer = setInterval(() => {
    const now = Date.now();
    playerManager.prune(now);
    repo.purgeExpiredData(now, config.sessionRetentionMs);
  }, 5 * 60 * 1000);
  if (maintenanceTimer.unref) maintenanceTimer.unref();

  repo.logEvent('info', 'server', `Vandana Wi-Fi Gaming Hub v${config.version} starting`);

function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

  function start() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        const addr = server.address();
        const lanUrls = addr.address === '0.0.0.0' || addr.address === '::'
          ? getLanUrls(addr.port)
          : [];
        logger.info('server', 'Vandana Wi-Fi Gaming Hub listening', {
          version: config.version,
          host: addr.address,
          port: addr.port,
          localUrl: `http://127.0.0.1:${addr.port}`,
          lanUrls,
          portalUrl: config.portalUrl,
          maxClients: config.maxClients,
        });
        resolve(addr);
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      clearInterval(maintenanceTimer);
      app.cleanup();
      hub.shutdown();
      roomManager.destroyAll();
      wsServer.closeAll();
      server.close(() => {
        try { db.checkpoint(); db.close(); } catch { /* ignore */ }
        resolve();
      });
      server.closeAllConnections?.();
    });
  }

  return { config, logger, server, db, repo, playerManager, roomManager, wsServer, hub, start, stop };
}

if (require.main === module) {
  const instance = createServerInstance();
  instance.start().catch((err) => {
    instance.logger.error('server', 'Fatal startup error', { err });
    process.exit(1);
  });

  let shuttingDown = false;
  const onSignal = (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    instance.logger.info('server', 'Received shutdown signal', { signal: sig });
    instance.stop().then(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));
}

module.exports = { createServerInstance };
