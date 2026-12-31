import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { WebSocketServer } from 'ws';

import { config } from './server/config.js';
import { GAME_LIST } from './server/games/index.js';
import {
  createAuthorizeRedirect,
  handleOAuthCallback,
  createSimulatedSession,
  getSession,
  destroySession,
  getSessionCookieName,
} from './server/hugoauth.js';
import {
  getServerStatus,
  getServerNews,
  previewMatchPot,
  isLivePayments,
} from './server/hugopay.js';
import {
  registerClient,
  unregisterClient,
  setClientPlayer,
  listPublicRooms,
  getActiveStats,
  createRoom,
  joinRoom,
  leaveRoom,
  startFundingForPlayer,
  verifyOrConfirmPayment,
  handleGameAction,
  handleChat,
  handleSurrenderOrAbort,
  handleRematch,
} from './server/rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json());
app.use(cookieParser());

const COOKIE_NAME = getSessionCookieName();
const cookieOpts = {
  httpOnly: true,
  sameSite: 'lax',
  secure: config.publicUrl.startsWith('https://'),
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function currentPlayer(req) {
  return getSession(req.cookies?.[COOKIE_NAME]);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

// HugoSMP domain verification file
app.get('/.well-known/hugosmp.txt', (_req, res) => {
  res.type('text/plain').send(config.verifyToken || 'not-configured');
});

// === HugoAuth OIDC routes ===
app.get('/auth/login', (_req, res) => {
  if (!config.oauthConfigured) {
    return res.redirect('/?auth=demo');
  }
  const { url } = createAuthorizeRedirect();
  res.redirect(url);
});

app.get('/auth/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    const result = await handleOAuthCallback({
      code: typeof code === 'string' ? code : '',
      state: typeof state === 'string' ? state : '',
      error: typeof error === 'string' ? error : '',
    });
    if (!result.ok) {
      return res.redirect(`/?auth_error=${encodeURIComponent(result.error)}`);
    }
    res.cookie(COOKIE_NAME, result.sid, cookieOpts);
    res.redirect('/?auth=ok');
  } catch (err) {
    res.redirect(`/?auth_error=${encodeURIComponent(err.message || 'Login fehlgeschlagen')}`);
  }
});

// Dev/Test simulator login (disabled automatically when real OAuth credentials are configured AND mode=live)
app.post('/api/auth/demo-login', (req, res) => {
  if (config.oauthConfigured && config.mode === 'live') {
    return res.status(403).json({ error: 'Im Live-Betrieb ist nur HugoAuth erlaubt.' });
  }
  const { name, edition } = req.body || {};
  const { sid, player } = createSimulatedSession(name, edition);
  res.cookie(COOKIE_NAME, sid, cookieOpts);
  res.json({ ok: true, player });
});

app.post('/api/auth/logout', (req, res) => {
  destroySession(req.cookies?.[COOKIE_NAME]);
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

// === Public Config & Status ===
app.get('/api/bootstrap', async (req, res) => {
  const player = currentPlayer(req);
  const [server, news] = await Promise.all([getServerStatus(), getServerNews()]);
  res.json({
    site: {
      name: config.siteName,
      operatorName: config.operatorName,
      operatorContact: config.operatorContact,
      mode: config.mode,
      feeBps: config.feeBps,
      minStake: config.minStake,
      maxStake: config.maxStake,
      oauthConfigured: config.oauthConfigured,
      hugopayConfigured: isLivePayments(),
      externalAvatars: config.externalAvatars,
      isSimulator: config.isSimulator,
    },
    player,
    games: GAME_LIST,
    rooms: listPublicRooms(),
    stats: getActiveStats(),
    server,
    news,
  });
});

app.get('/api/pot-preview', (req, res) => {
  const stake = Number(req.query.stake || config.minStake);
  const players = Math.max(2, Math.min(4, Number(req.query.players || 2)));
  res.json(previewMatchPot(stake, players));
});

// === Room REST creation & lookup ===
app.post('/api/rooms', (req, res) => {
  const player = currentPlayer(req);
  if (!player) return res.status(401).json({ error: 'Bitte melde dich zuerst an.' });
  try {
    const { gameId, stake, options, isPrivate, withBot } = req.body || {};
    const room = createRoom({
      host: player,
      gameId,
      stake,
      options,
      isPrivate: Boolean(isPrivate),
      withBot: Boolean(withBot),
    });
    res.json({ ok: true, code: room.code });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:code/pay', async (req, res) => {
  const player = currentPlayer(req);
  if (!player) return res.status(401).json({ error: 'Bitte melde dich zuerst an.' });
  try {
    const payment = await startFundingForPlayer(req.params.code, player);
    res.json({ ok: true, payment });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:code/pay/confirm', async (req, res) => {
  const player = currentPlayer(req);
  if (!player) return res.status(401).json({ error: 'Bitte melde dich zuerst an.' });
  try {
    const payment = await verifyOrConfirmPayment(
      req.params.code,
      player,
      Boolean(req.body?.simulate)
    );
    res.json({ ok: true, payment });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

function escapeHtml(val) {
  return String(val ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function renderLegalPage(fileName) {
  const raw = fs.readFileSync(path.join(__dirname, 'public', fileName), 'utf8');
  return raw
    .replaceAll('{{SITE_NAME}}', escapeHtml(config.siteName))
    .replaceAll('{{OPERATOR_NAME}}', escapeHtml(config.operatorName))
    .replaceAll('{{OPERATOR_STREET}}', escapeHtml(config.operatorStreet))
    .replaceAll('{{OPERATOR_CITY}}', escapeHtml(config.operatorCity))
    .replaceAll('{{OPERATOR_COUNTRY}}', escapeHtml(config.operatorCountry))
    .replaceAll('{{OPERATOR_CONTACT}}', escapeHtml(config.operatorContact))
    .replaceAll('{{HOSTING_PROVIDER}}', escapeHtml(config.hostingProvider));
}

// Standalone German legal pages (always readable without JS — also for HugoSMP's daily automated check)
app.get(['/datenschutz', '/datenschutz.html'], (_req, res) => {
  res.type('text/html; charset=utf-8').send(renderLegalPage('datenschutz.html'));
});
app.get(['/impressum', '/impressum.html'], (_req, res) => {
  res.type('text/html; charset=utf-8').send(renderLegalPage('impressum.html'));
});

// Static assets
app.use(express.static(path.join(__dirname, 'public')));

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const cookies = parseCookies(req.headers.cookie);
  let player = getSession(cookies[COOKIE_NAME]);
  registerClient(ws, player);

  ws.send(JSON.stringify({
    type: 'welcome',
    player,
    rooms: listPublicRooms(),
    stats: getActiveStats(),
  }));

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    // Re-read cookie player if auth happened after WS opened
    if (msg.type === 'refresh_auth') {
      player = getSession(parseCookies(req.headers.cookie)[COOKIE_NAME]);
      setClientPlayer(ws, player);
      ws.send(JSON.stringify({ type: 'auth_refreshed', player }));
      return;
    }

    if (!player) {
      ws.send(JSON.stringify({ type: 'error', error: 'Bitte melde dich zuerst an.' }));
      return;
    }

    try {
      switch (msg.type) {
        case 'join_room':
          joinRoom(ws, msg.code, player);
          break;
        case 'leave_room':
          leaveRoom(ws);
          break;
        case 'game_action': {
          const r = await handleGameAction(msg.code, player, msg.action || {});
          if (!r.ok) ws.send(JSON.stringify({ type: 'error', error: r.error }));
          break;
        }
        case 'chat':
          handleChat(msg.code, player, msg.text);
          break;
        case 'surrender': {
          const r = await handleSurrenderOrAbort(msg.code, player);
          if (!r.ok) ws.send(JSON.stringify({ type: 'error', error: r.error }));
          break;
        }
        case 'rematch': {
          const r = await handleRematch(msg.code, player);
          if (!r.ok) ws.send(JSON.stringify({ type: 'error', error: r.error }));
          break;
        }
        default:
          break;
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'error', error: err.message || 'Fehler.' }));
    }
  });

  ws.on('close', () => unregisterClient(ws));
});

server.listen(config.port, () => {
  console.log(`\n  ${config.siteName} läuft auf ${config.publicUrl}`);
  console.log(`  Modus: ${config.mode.toUpperCase()} | HugoAuth: ${config.oauthConfigured ? 'LIVE' : 'SIMULATOR'} | HugoPay: ${config.hugopayConfigured ? 'LIVE' : 'SIMULATOR'}`);
  console.log(`  Gebühr: ${(config.feeBps / 100).toFixed(1)} % (${(config.feeBps / 200).toFixed(2)} % Steuer / ${(config.feeBps / 200).toFixed(2)} % Website)\n`);
});
