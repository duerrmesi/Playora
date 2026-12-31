import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from './config.js';

const jwks = createRemoteJWKSet(new URL(config.oauthJwksUrl));

// Short-lived in-memory PKCE flow store (use Redis/DB if multi-instance)
const pendingFlows = new Map();
const sessions = new Map();
const connectionsCache = new Map(); // sub -> player record

const FLOW_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function cleanupExpired() {
  const now = Date.now();
  for (const [k, v] of pendingFlows) {
    if (now - v.createdAt > FLOW_TTL_MS) pendingFlows.delete(k);
  }
  for (const [k, v] of sessions) {
    if (now > v.expiresAt) sessions.delete(k);
  }
}
setInterval(cleanupExpired, 60_000).unref();

export function createAuthorizeRedirect() {
  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = randomToken();
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  pendingFlows.set(state, { nonce, codeVerifier, createdAt: Date.now() });

  const url = new URL(config.oauthAuthorizeUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: 'openid',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString();

  return { state, url: url.toString() };
}

export async function handleOAuthCallback({ code, state, error }) {
  if (error) {
    return { ok: false, error: error === 'access_denied' ? 'Anmeldung abgebrochen.' : `OAuth-Fehler: ${error}` };
  }
  if (!state || !pendingFlows.has(state)) {
    return { ok: false, error: 'Ungültiger oder abgelaufener Anmelde-Vorgang (state).' };
  }
  const flow = pendingFlows.get(state);
  pendingFlows.delete(state);

  if (!code) {
    return { ok: false, error: 'Autorisierungscode fehlt.' };
  }

  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const tokenRes = await fetch(config.oauthTokenUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: flow.codeVerifier,
      redirect_uri: config.redirectUri,
    }).toString(),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    return { ok: false, error: `Token-Tausch fehlgeschlagen (${tokenRes.status}). ${errText.slice(0, 120)}` };
  }

  const tokens = await tokenRes.json();
  if (!tokens.id_token) {
    return { ok: false, error: 'Kein id_token in der Antwort erhalten.' };
  }

  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    algorithms: ['RS256'],
    issuer: config.oauthIssuer,
    audience: config.clientId,
    requiredClaims: ['exp', 'sub', 'mode'],
  });

  if (payload.nonce !== flow.nonce) {
    return { ok: false, error: 'Sicherheitsprüfung fehlgeschlagen (nonce).' };
  }
  if (config.mode === 'live' && payload.mode !== 'live') {
    return { ok: false, error: 'Auf der Live-Website sind nur Live-Konten erlaubt.' };
  }

  const player = {
    sub: String(payload.sub),
    name: String(payload.name || payload.preferred_username || 'Spieler'),
    uuid: String(payload.uuid || ''),
    edition: payload.edition === 'bedrock' ? 'bedrock' : 'java',
    mode: payload.mode === 'live' ? 'live' : 'test',
    simulated: false,
    connectedAt: new Date().toISOString(),
  };

  connectionsCache.set(player.sub, player);
  const sid = createSession(player);
  return { ok: true, sid, player };
}

export function createSimulatedSession(rawName, edition = 'java') {
  const cleanName = String(rawName || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 16) || 'duerrmecraft';

  const hash = crypto.createHash('sha256').update(`sim:${cleanName.toLowerCase()}`).digest('base64url');
  const uuidHex = crypto.createHash('md5').update(`sim:${cleanName.toLowerCase()}`).digest('hex');
  const uuid = `${uuidHex.slice(0, 8)}-${uuidHex.slice(8, 12)}-4${uuidHex.slice(13, 16)}-a${uuidHex.slice(17, 20)}-${uuidHex.slice(20, 32)}`;

  const player = {
    sub: `sim_${hash.slice(0, 39)}`,
    name: cleanName,
    uuid,
    edition: edition === 'bedrock' ? 'bedrock' : 'java',
    mode: 'test',
    simulated: true,
    connectedAt: new Date().toISOString(),
  };
  connectionsCache.set(player.sub, player);
  const sid = createSession(player);
  return { sid, player };
}

function createSession(player) {
  const sid = randomToken(32);
  sessions.set(sid, {
    player,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return sid;
}

export function getSession(sid) {
  if (!sid) return null;
  const sess = sessions.get(sid);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(sid);
    return null;
  }
  return sess.player;
}

export function destroySession(sid) {
  if (sid) sessions.delete(sid);
}

export function deleteConnectionData(sub) {
  connectionsCache.delete(sub);
  for (const [sid, sess] of sessions) {
    if (sess.player.sub === sub) sessions.delete(sid);
  }
}

export function signWsToken(player) {
  const payload = Buffer.from(JSON.stringify({ sub: player.sub, name: player.name, exp: Date.now() + 60_000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyCookieValue(raw) {
  return raw ? String(raw) : null;
}

export function getSessionCookieName() {
  return 'hsmp_arena_sid';
}
