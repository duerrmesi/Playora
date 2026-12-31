import crypto from 'node:crypto';
import { config, calcFeeBreakdown } from './config.js';
import { getGameModule } from './games/index.js';
import {
  createPotPayment,
  confirmSimPayment,
  getPayment,
  settlePot,
  refundPot,
} from './hugopay.js';

const rooms = new Map(); // code -> room
const clients = new Map(); // ws -> { player, roomCode }
const botTimers = new Map(); // roomCode -> timeout

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? genRoomCode() : code;
}

function makeBotPlayer(slot = 1) {
  const names = ['HugoBot_Alex', 'HugoBot_Mia', 'HugoBot_Ben'];
  const name = names[(slot - 1) % names.length];
  return {
    sub: `bot_${slot}_${name.toLowerCase()}`,
    name,
    edition: 'java',
    isBot: true,
    paid: true,
    paymentId: null,
    paymentUrl: null,
    paymentState: 'held',
    connected: true,
  };
}

export function registerClient(ws, player) {
  clients.set(ws, { player, roomCode: null });
}

export function unregisterClient(ws) {
  const info = clients.get(ws);
  if (!info) return;
  if (info.roomCode) {
    const room = rooms.get(info.roomCode);
    if (room && info.player) {
      const p = room.players.find((pl) => pl.sub === info.player.sub);
      if (p) p.connected = false;
      broadcastRoom(room);
    }
  }
  clients.delete(ws);
}

export function setClientPlayer(ws, player) {
  const info = clients.get(ws);
  if (info) info.player = player;
}

export function listPublicRooms() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.isPrivate) continue;
    if (room.status === 'cancelled' || room.status === 'refunded') continue;
    const mod = getGameModule(room.gameId);
    list.push({
      code: room.code,
      gameId: room.gameId,
      gameName: mod?.meta?.name || room.gameId,
      stake: room.stake,
      withBot: room.withBot,
      status: room.status,
      maxPlayers: room.maxPlayers,
      playerCount: room.players.length,
      hostName: room.players[0]?.name || '—',
      players: room.players.map((p) => ({ name: p.name, isBot: Boolean(p.isBot) })),
      options: room.options,
      createdAt: room.createdAt,
      feeBreakdown: calcFeeBreakdown(room.stake, room.maxPlayers, config.feeBps),
    });
  }
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export function getRoom(code) {
  return rooms.get(String(code || '').toUpperCase()) || null;
}

export function getActiveStats() {
  let openTables = 0;
  let playingTables = 0;
  for (const r of rooms.values()) {
    if (r.status === 'waiting' || r.status === 'funding') openTables++;
    if (r.status === 'playing') playingTables++;
  }
  return {
    openTables,
    playingTables,
    connectedClients: clients.size,
  };
}

function sendJson(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

export function broadcastLobby() {
  const payload = {
    type: 'lobby_update',
    rooms: listPublicRooms(),
    stats: getActiveStats(),
  };
  for (const ws of clients.keys()) {
    sendJson(ws, payload);
  }
}

function serializeRoomFor(room, viewerSub) {
  const mod = getGameModule(room.gameId);
  const realPlayers = room.players.filter((p) => !p.isBot);
  const fee = calcFeeBreakdown(room.stake, Math.max(1, room.withBot ? 1 : room.maxPlayers), config.feeBps);
  const gameView = room.state ? mod.getPlayerView(room.state, viewerSub) : null;
  const me = room.players.find((p) => p.sub === viewerSub) || null;

  return {
    code: room.code,
    gameId: room.gameId,
    gameMeta: mod.meta,
    stake: room.stake,
    potName: room.potName,
    potState: room.potState,
    payoutSummary: room.payoutSummary,
    feeBps: config.feeBps,
    feeBreakdown: fee,
    withBot: room.withBot,
    isPrivate: room.isPrivate,
    options: room.options,
    status: room.status, // waiting | funding | playing | finished | refunded
    maxPlayers: room.maxPlayers,
    hostSub: room.hostSub,
    players: room.players.map((p) => ({
      sub: p.sub,
      name: p.name,
      edition: p.edition,
      isBot: Boolean(p.isBot),
      paid: Boolean(p.paid),
      paymentState: p.paymentState,
      paymentId: p.sub === viewerSub ? p.paymentId : null,
      paymentUrl: p.sub === viewerSub ? p.paymentUrl : null,
      simulatedPayment: p.sub === viewerSub ? Boolean(p.simulatedPayment) : false,
      connected: p.connected !== false,
    })),
    realPlayerCount: realPlayers.length,
    isMember: Boolean(me),
    mySub: viewerSub || null,
    chat: room.chat.slice(-40),
    game: gameView,
    createdAt: room.createdAt,
  };
}

export function broadcastRoom(room) {
  for (const [ws, info] of clients) {
    if (info.roomCode === room.code) {
      sendJson(ws, {
        type: 'room_state',
        room: serializeRoomFor(room, info.player?.sub || null),
      });
    }
  }
}

function clearBotTimer(code) {
  const t = botTimers.get(code);
  if (t) {
    clearTimeout(t);
    botTimers.delete(code);
  }
}

export function createRoom({ host, gameId, stake, options = {}, isPrivate = false, withBot = false }) {
  const mod = getGameModule(gameId);
  if (!mod) throw new Error('Unbekanntes Spiel.');

  const safeStake = Math.floor(Number(stake));
  if (!Number.isFinite(safeStake) || safeStake < config.minStake || safeStake > config.maxStake) {
    throw new Error(`Einsatz muss zwischen $${config.minStake.toLocaleString('de-DE')} und $${config.maxStake.toLocaleString('de-DE')} liegen.`);
  }

  let maxPlayers = 2;
  if (gameId === 'codenames' && options.mode === 'team' && !withBot) {
    maxPlayers = 4;
  }

  const code = genRoomCode();
  const potName = `match-${code.toLowerCase()}-${crypto.randomBytes(3).toString('hex')}`;

  const mergedOptions = { ...mod.meta.defaultOptions, ...(options || {}) };
  if (withBot && gameId === 'codenames') {
    mergedOptions.mode = 'duell';
    maxPlayers = 2;
  }

  const room = {
    code,
    gameId,
    stake: safeStake,
    potName,
    potState: 'none',
    payoutSummary: null,
    withBot: Boolean(withBot),
    isPrivate: Boolean(isPrivate) || Boolean(withBot),
    options: mergedOptions,
    status: 'waiting',
    maxPlayers,
    hostSub: host.sub,
    players: [
      {
        sub: host.sub,
        name: host.name,
        edition: host.edition || 'java',
        isBot: false,
        paid: false,
        paymentId: null,
        paymentUrl: null,
        paymentState: 'none',
        simulatedPayment: false,
        connected: true,
      },
    ],
    state: null,
    chat: [],
    createdAt: Date.now(),
  };

  if (room.withBot) {
    while (room.players.length < maxPlayers) {
      room.players.push(makeBotPlayer(room.players.length));
    }
    room.status = 'funding';
  }

  rooms.set(code, room);
  broadcastLobby();
  return room;
}

export function joinRoom(ws, code, player) {
  const room = getRoom(code);
  if (!room) throw new Error('Tisch nicht gefunden.');

  const info = clients.get(ws);
  if (info?.roomCode && info.roomCode !== room.code) {
    leaveRoom(ws);
  }

  let member = room.players.find((p) => p.sub === player.sub);
  if (!member) {
    if (room.players.length < room.maxPlayers && (room.status === 'waiting' || room.status === 'funding')) {
      member = {
        sub: player.sub,
        name: player.name,
        edition: player.edition || 'java',
        isBot: false,
        paid: false,
        paymentId: null,
        paymentUrl: null,
        paymentState: 'none',
        simulatedPayment: false,
        connected: true,
      };
      room.players.push(member);
      if (room.players.length === room.maxPlayers) {
        room.status = 'funding';
      }
      room.chat.push({ sys: true, text: `${player.name} ist dem Tisch beigetreten.`, at: Date.now() });
    }
  } else {
    member.connected = true;
    member.name = player.name;
  }

  if (info) info.roomCode = room.code;
  sendJson(ws, { type: 'room_state', room: serializeRoomFor(room, player.sub) });
  broadcastRoom(room);
  broadcastLobby();
  return room;
}

export function leaveRoom(ws) {
  const info = clients.get(ws);
  if (!info || !info.roomCode) return;
  const room = rooms.get(info.roomCode);
  info.roomCode = null;
  if (!room) return;

  const p = room.players.find((pl) => pl.sub === info.player?.sub);
  if (p) {
    if (room.status === 'waiting' || (room.status === 'funding' && !room.players.some((x) => !x.isBot && x.paid))) {
      room.players = room.players.filter((pl) => pl.sub !== p.sub);
      if (room.players.filter((x) => !x.isBot).length === 0) {
        clearBotTimer(room.code);
        rooms.delete(room.code);
      } else {
        if (room.hostSub === p.sub) {
          room.hostSub = room.players.find((x) => !x.isBot)?.sub || room.players[0].sub;
        }
        if (room.players.length < room.maxPlayers && room.status === 'funding') {
          room.status = 'waiting';
        }
        broadcastRoom(room);
      }
    } else {
      p.connected = false;
      broadcastRoom(room);
    }
  }
  broadcastLobby();
}

export async function startFundingForPlayer(roomCode, player) {
  const room = getRoom(roomCode);
  if (!room) throw new Error('Tisch nicht gefunden.');
  const member = room.players.find((p) => p.sub === player.sub);
  if (!member) throw new Error('Du sitzt nicht an diesem Tisch.');
  if (member.paid) return member;
  if (room.status !== 'funding' && room.status !== 'waiting') {
    throw new Error('Einzahlung ist in diesem Status nicht möglich.');
  }

  const mod = getGameModule(room.gameId);
  const order = `sp-${room.code}-${crypto.randomBytes(4).toString('hex')}`;
  const payment = await createPotPayment({
    order,
    payerSub: player.sub,
    amount: room.stake,
    pot: room.potName,
    title: `${mod.meta.name} (${room.code})`,
    returnUrl: `${config.publicUrl}/?room=${room.code}&paid=${order}`,
    holdHours: 4,
  });

  member.paymentId = payment.id;
  member.paymentUrl = payment.url;
  member.paymentState = payment.state;
  member.simulatedPayment = Boolean(payment.simulated);
  room.potState = payment.state === 'held' ? 'held' : 'waiting';

  if (payment.state === 'held') {
    member.paid = true;
    await maybeStartMatch(room);
  }
  broadcastRoom(room);
  return {
    paymentId: payment.id,
    paymentUrl: payment.url,
    state: payment.state,
    simulated: Boolean(payment.simulated),
    amount: payment.amount,
    fee: payment.fee,
    tax: payment.tax,
    share: payment.share,
    pot: room.potName,
  };
}

export async function verifyOrConfirmPayment(roomCode, player, simulateConfirm = false) {
  const room = getRoom(roomCode);
  if (!room) throw new Error('Tisch nicht gefunden.');
  const member = room.players.find((p) => p.sub === player.sub);
  if (!member || !member.paymentId) throw new Error('Keine offene Zahlung gefunden.');

  let payment;
  if (simulateConfirm && member.simulatedPayment) {
    payment = await confirmSimPayment(member.paymentId, player.sub);
  } else {
    payment = await getPayment(member.paymentId);
  }

  member.paymentState = payment.state;
  if (payment.state === 'held') {
    member.paid = true;
    room.potState = 'held';
    room.chat.push({ sys: true, text: `${member.name} hat den Einsatz im HugoPay-Topf bestätigt.`, at: Date.now() });
    await maybeStartMatch(room);
  }
  broadcastRoom(room);
  broadcastLobby();
  return payment;
}

async function maybeStartMatch(room) {
  if (room.players.length < room.maxPlayers) return;
  const allPaid = room.players.every((p) => p.paid || p.isBot);
  if (!allPaid) return;

  const mod = getGameModule(room.gameId);
  room.state = mod.createState(room.players, room.options);
  room.status = 'playing';
  room.chat.push({ sys: true, text: `Alle Einsätze liegen sicher im Topf (${room.potName}). Viel Erfolg!`, at: Date.now() });
  broadcastRoom(room);
  broadcastLobby();
  scheduleBotIfNeeded(room);
}

async function finalizeRoomIfNeeded(room) {
  if (!room.state || room.state.phase !== 'finished' || room.status === 'finished') return;
  room.status = 'finished';
  clearBotTimer(room.code);

  const winners = room.state.winnerSubs || [];
  const realWinners = winners
    .map((sub) => room.players.find((p) => p.sub === sub))
    .filter((p) => p && !p.isBot);
  const realPlayers = room.players.filter((p) => !p.isBot);

  try {
    if (winners.length === 0 || (room.withBot && realWinners.length === 0)) {
      // Draw or player lost to bot in test mode -> refund test pot cleanly (no real money lost to bot!)
      const res = await refundPot(room.potName);
      room.potState = 'refunded';
      room.payoutSummary = {
        kind: winners.length === 0 ? 'draw_refund' : 'bot_test_refund',
        winners: winners.map((s) => room.players.find((p) => p.sub === s)?.name || 'Spieler'),
        total: room.stake * realPlayers.length,
        fee: 0,
        tax: 0,
        share: 0,
        payouts: realPlayers.map((p) => ({ name: p.name, amount: room.stake })),
        note:
          winners.length === 0
            ? 'Unentschieden — alle Einsätze wurden ohne Gebühr & Steuer zurückerstattet.'
            : 'Testmatch gegen Bot beendet — Spielgeld wurde automatisch zurückgebucht.',
      };
    } else {
      const total = room.stake * realPlayers.length;
      const fee = Math.floor((total * config.feeBps) / 10000);
      const tax = Math.floor(fee / 2);
      const share = fee - tax;
      const toShare = total - fee;

      const each = Math.floor(toShare / realWinners.length);
      const payouts = realWinners.map((w, idx) => ({
        sub: w.sub,
        amount: idx === 0 ? toShare - each * (realWinners.length - 1) : each,
      }));

      await settlePot(room.potName, payouts);
      room.potState = 'settled';
      room.payoutSummary = {
        kind: 'settled',
        winners: realWinners.map((w) => w.name),
        total,
        fee,
        tax,
        share,
        payouts: payouts.map((po) => ({
          name: room.players.find((p) => p.sub === po.sub)?.name || 'Spieler',
          amount: po.amount,
        })),
        note: room.withBot
          ? 'Testmatch gewonnen — so würde HugoPay deinen Topf abrechnen!'
          : 'Über HugoPay abgerechnet und ausgezahlt.',
      };
    }
  } catch (err) {
    room.payoutSummary = {
      kind: 'error',
      note: `Abrechnungsfehler: ${err.message}`,
    };
  }

  broadcastRoom(room);
  broadcastLobby();
}

export async function handleGameAction(roomCode, player, action) {
  const room = getRoom(roomCode);
  if (!room || !room.state) return { ok: false, error: 'Kein aktives Spiel.' };
  if (room.status !== 'playing') return { ok: false, error: 'Das Spiel läuft gerade nicht.' };

  const mod = getGameModule(room.gameId);
  const res = mod.applyAction(room.state, player.sub, action);
  if (!res.ok) return res;

  await finalizeRoomIfNeeded(room);
  if (room.status === 'playing') {
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
  }
  return { ok: true };
}

export function handleChat(roomCode, player, text) {
  const room = getRoom(roomCode);
  if (!room) return;
  const clean = String(text || '').trim().slice(0, 200);
  if (!clean) return;
  room.chat.push({ by: player.name, text: clean, at: Date.now() });
  if (room.chat.length > 60) room.chat.shift();
  broadcastRoom(room);
}

export async function handleSurrenderOrAbort(roomCode, player) {
  const room = getRoom(roomCode);
  if (!room) return { ok: false, error: 'Tisch nicht gefunden.' };
  const member = room.players.find((p) => p.sub === player.sub);
  if (!member) return { ok: false, error: 'Nicht am Tisch.' };

  if (room.status === 'funding' || room.status === 'waiting') {
    clearBotTimer(room.code);
    await refundPot(room.potName).catch(() => {});
    room.status = 'refunded';
    room.potState = 'refunded';
    room.payoutSummary = {
      kind: 'refunded',
      note: `${player.name} hat den Tisch abgebrochen — alle Einsätze gehen ohne Gebühr zurück.`,
    };
    broadcastRoom(room);
    broadcastLobby();
    return { ok: true };
  }

  if (room.status === 'playing' && room.state) {
    const opponents = room.players.filter((p) => p.sub !== player.sub);
    room.state.phase = 'finished';
    room.state.winnerSubs = opponents.map((o) => o.sub);
    room.state.statusText = `${player.name} hat aufgegeben.`;
    await finalizeRoomIfNeeded(room);
    return { ok: true };
  }

  return { ok: false, error: 'Aktion nicht möglich.' };
}

export async function handleRematch(roomCode, player) {
  const room = getRoom(roomCode);
  if (!room || room.status !== 'finished') return { ok: false, error: 'Kein beendetes Spiel.' };
  if (!room.players.some((p) => p.sub === player.sub)) return { ok: false, error: 'Nicht am Tisch.' };

  clearBotTimer(room.code);
  room.potName = `match-${room.code.toLowerCase()}-${crypto.randomBytes(3).toString('hex')}`;
  room.potState = 'none';
  room.payoutSummary = null;
  room.state = null;
  room.status = 'funding';
  for (const p of room.players) {
    p.paid = Boolean(p.isBot);
    p.paymentId = null;
    p.paymentUrl = null;
    p.paymentState = p.isBot ? 'held' : 'none';
    p.simulatedPayment = false;
  }
  room.chat.push({ sys: true, text: `${player.name} hat eine Revanche gestartet!`, at: Date.now() });
  broadcastRoom(room);
  broadcastLobby();
  return { ok: true };
}

function scheduleBotIfNeeded(room) {
  clearBotTimer(room.code);
  if (room.status !== 'playing' || !room.state) return;
  const bots = room.players.filter((p) => p.isBot);
  if (bots.length === 0) return;

  const mod = getGameModule(room.gameId);
  const nextBot = bots.find((b) => {
    const move = mod.botMove(room.state, b.sub);
    return Boolean(move);
  });
  if (!nextBot) return;

  const delay = room.gameId === 'wordle' || room.gameId === 'codebreaker' ? 2800 + Math.random() * 2400 : 750 + Math.random() * 550;
  const timer = setTimeout(async () => {
    botTimers.delete(room.code);
    if (room.status !== 'playing' || !room.state) return;
    const move = mod.botMove(room.state, nextBot.sub);
    if (!move) return;
    const res = mod.applyAction(room.state, nextBot.sub, move);
    if (res.ok) {
      await finalizeRoomIfNeeded(room);
      if (room.status === 'playing') {
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
      }
    }
  }, delay);
  botTimers.set(room.code, timer);
}
