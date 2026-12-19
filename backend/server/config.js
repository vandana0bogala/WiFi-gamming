'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function intEnv(key, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number.parseInt(process.env[key] ?? '', 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function loadConfig(overrides = {}) {
  loadEnvFile(path.join(ROOT_DIR, 'config', 'vandana-gaming.env'));

  const versionPath = path.join(ROOT_DIR, 'VERSION');
  const version = fs.existsSync(versionPath)
    ? fs.readFileSync(versionPath, 'utf8').trim()
    : '1.0.0';

  const gamesConfigPath = overrides.gamesConfigPath || path.join(ROOT_DIR, 'config', 'games.json');
  const gamesConfig = JSON.parse(fs.readFileSync(gamesConfigPath, 'utf8'));

  const quizBankPath = overrides.quizBankPath || path.join(ROOT_DIR, 'config', 'quiz-questions.json');
  const quizBank = JSON.parse(fs.readFileSync(quizBankPath, 'utf8'));

  const wordBankPath = overrides.wordBankPath || path.join(ROOT_DIR, 'config', 'words.json');
  const wordBank = JSON.parse(fs.readFileSync(wordBankPath, 'utf8'));

  const dataDir = overrides.dataDir || process.env.VANDANA_DATA_DIR || path.join(ROOT_DIR, 'data');

  const env = overrides.env || process.env.VANDANA_ENV || 'development';
  const defaultHost = env === 'production' ? '127.0.0.1' : '0.0.0.0';
  const defaultTrustProxy = env === 'production';

  return {
    rootDir: ROOT_DIR,
    version,
    env,
    host: overrides.host || process.env.VANDANA_HOST || defaultHost,
    port: overrides.port !== undefined ? overrides.port : intEnv('VANDANA_PORT', 3000, 0, 65535),
    trustProxy: process.env.VANDANA_TRUST_PROXY !== undefined
      ? process.env.VANDANA_TRUST_PROXY === 'true'
      : defaultTrustProxy,

    portalUrl: process.env.VANDANA_PORTAL_URL || 'http://192.168.50.1',
    portalHostname: process.env.VANDANA_PORTAL_HOSTNAME || 'play.vandana.local',
    wifiSsid: process.env.VANDANA_WIFI_SSID || 'Vandana_Gaming',
    busId: process.env.VANDANA_BUS_ID || 'UNASSIGNED',

    dataDir,
    dbPath: overrides.dbPath || process.env.VANDANA_DB_PATH || path.join(dataDir, 'vandana-gaming.db'),
    dbDriver: overrides.dbDriver || process.env.VANDANA_DB_DRIVER || 'auto',
    logDir: process.env.VANDANA_LOG_DIR || path.join(ROOT_DIR, 'logs'),
    logLevel: overrides.logLevel || process.env.VANDANA_LOG_LEVEL || 'info',
    telemetryFile: overrides.telemetryFile || process.env.VANDANA_TELEMETRY_FILE || path.join(dataDir, 'telemetry.json'),

    maxClients: overrides.maxClients || intEnv('VANDANA_MAX_CLIENTS', gamesConfig.maxSimultaneousPlayers || 20, 2, 100),
    maxWsConnections: overrides.maxWsConnections || intEnv('VANDANA_MAX_WS_CONNECTIONS', 32, 2, 200),
    maxRooms: overrides.maxRooms || intEnv('VANDANA_MAX_ROOMS', 12, 1, 50),
    sessionTtlMs: overrides.sessionTtlMs || intEnv('VANDANA_SESSION_TTL_MS', 4 * 60 * 60 * 1000, 60000),
    disconnectedTimeoutMs: overrides.disconnectedTimeoutMs || intEnv('VANDANA_DISCONNECTED_TIMEOUT_MS', 10 * 60 * 1000, 10000),
    leaderboardTtlMs: overrides.leaderboardTtlMs || intEnv('VANDANA_LEADERBOARD_TTL_MS', 4 * 60 * 60 * 1000, 60000),
    sessionRetentionMs: overrides.sessionRetentionMs || intEnv('VANDANA_SESSION_RETENTION_MS', 24 * 60 * 60 * 1000, 60000),
    wsHeartbeatMs: overrides.wsHeartbeatMs || intEnv('VANDANA_WS_HEARTBEAT_MS', 15000, 1000),
    wsTimeoutMs: overrides.wsTimeoutMs || intEnv('VANDANA_WS_TIMEOUT_MS', 45000, 3000),
    rateLimitHttpPerMin: overrides.rateLimitHttpPerMin || intEnv('VANDANA_RATE_LIMIT_HTTP_PER_MIN', 180, 10),
    rateLimitRegisterPerMin: overrides.rateLimitRegisterPerMin || intEnv('VANDANA_RATE_LIMIT_REGISTER_PER_MIN', 12, 2),
    rateLimitWsMsgPerSec: overrides.rateLimitWsMsgPerSec || intEnv('VANDANA_RATE_LIMIT_WS_MSG_PER_SEC', 25, 2),
    internalMetricsToken: overrides.internalMetricsToken !== undefined
      ? overrides.internalMetricsToken
      : (process.env.VANDANA_INTERNAL_METRICS_TOKEN || ''),

    gamesConfig,
    quizBank,
    wordBank,
    schemaPath: path.join(ROOT_DIR, 'database', 'schema.sql'),
    frontendDir: path.join(ROOT_DIR, 'frontend'),
    gamesDir: path.join(ROOT_DIR, 'games'),
  };
}

module.exports = { loadConfig, ROOT_DIR };
