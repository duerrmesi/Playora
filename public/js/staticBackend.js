import { GAMES, GAME_LIST } from './engines/index.js';

const STORAGE_KEY = 'hsmp_static_player';

const FEE_BPS = 500;
const MIN_STAKE = 1000;
const MAX_STAKE = 50_000_000;

function calcFee(stake, playerCount = 1) {
  const total = stake * playerCount;
  const fee = Math.floor((total * FEE_BPS) / 10000);
  const tax = Math.floor(fee / 2);
  const share = fee - tax;
  return { stakePerPlayer: stake, playerCount, total, feeBps: FEE_BPS, fee, tax, share, toShare: total - fee };
}

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function makePayId() {
  return `p_test_${Math.random().toString(36).slice(2, 12).toUpperCase()}`;
}

export class StaticArenaBackend {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.player = this.loadPlayer();
    this.rooms = new Map();
    this.botTimer = null;
  }

  loadPlayer() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  savePlayer(player) {
    this.player = player;
    try {
      if (player) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(player));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  getBootstrap() {
    return {
      site: {
        name: 'Spielhalle für HugoSMP',
        operatorName: '[Vor- und Nachname eintragen]',
        operatorContact: 'kontakt@example.de',
        mode: 'test',
        feeBps: FEE_BPS,
        minStake: MIN_STAKE,
        maxStake: MAX_STAKE,
        oauthConfigured: false,
        hugopayConfigured: false,
        externalAvatars: false,
        isSimulator: true,
        staticMode: true,
      },
      player: this.player,
      games: GAME_LIST,
      rooms: this.listRooms(),
      stats: { openTables: 0, playingTables: 0, connectedClients: 1 },
      server: { online: true, players: 1284, simulated: true },
      news: {
        simulated: true,
        items: [
          { title: 'Community-Websites & HugoPay gestartet', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/' },
          { title: 'HugoPay senkt die Gebühren-Steuer auf 50 %', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/docs/' },
          { title: 'Alle Websites wechseln bis 1. Februar auf HugoAuth', day: '2026-12-27', url: 'https://www.hugosmp.net/websites/rules/' },
        ],
      },
    };
  }

  listRooms() {
    return [...this.rooms.values()].map((r) => ({
      code: r.code,
      gameId: r.gameId,
      gameName: GAMES[r.gameId].meta.name,
      stake: r.stake,
      withBot: true,
      status: r.status,
      maxPlayers: r.maxPlayers,
      playerCount: r.players.length,
      hostName: r.players[0]?.name || '—',
      players: r.players.map((p) => ({ name: p.name, isBot: Boolean(p.isBot) })),
      options: r.options,
      createdAt: r.createdAt,
      feeBreakdown: calcFee(r.stake, 1),
    }));
  }

  demoLogin(rawName, edition = 'java') {
    const clean = String(rawName || '').trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16) || 'Gast';
    const player = {
      sub: `static_${clean.toLowerCase()}`,
      name: clean,
      uuid: '00000000-0000-4000-a000-000000000000',
      edition: edition === 'bedrock' ? 'bedrock' : 'java',
      mode: 'test',
      simulated: true,
    };
    this.savePlayer(player);
    return { ok: true, player };
  }

  logout() {
    this.clearBotTimer();
    this.savePlayer(null);
    return { ok: true };
  }

  createRoom({ gameId, stake, options = {} }) {
    const mod = GAMES[gameId];
    if (!mod) throw new Error('Unbekanntes Spiel.');
    if (!this.player) throw new Error('Bitte melde dich zuerst mit einem Testnamen an.');

    const safeStake = Math.max(MIN_STAKE, Math.min(MAX_STAKE, Math.floor(Number(stake) || MIN_STAKE)));
    const code = makeCode();
    const mergedOptions = { ...mod.meta.defaultOptions, ...options };
    if (gameId === 'codenames') mergedOptions.mode = 'duell';

    const room = {
      code,
      gameId,
      stake: safeStake,
      potName: `match-${code.toLowerCase()}-demo`,
      potState: 'none',
      payoutSummary: null,
      withBot: true,
      isPrivate: true,
      options: mergedOptions,
      status: 'funding',
      maxPlayers: 2,
      hostSub: this.player.sub,
      players: [
        {
          sub: this.player.sub,
          name: this.player.name,
          edition: this.player.edition,
          isBot: false,
          paid: false,
          paymentId: null,
          paymentUrl: null,
          paymentState: 'none',
          simulatedPayment: true,
          connected: true,
        },
        {
          sub: 'bot_1_hugobot_alex',
          name: 'HugoBot_Alex',
          edition: 'java',
          isBot: true,
          paid: true,
          paymentId: null,
          paymentUrl: null,
          paymentState: 'held',
          simulatedPayment: true,
          connected: true,
        },
      ],
      state: null,
      chat: [
        { sys: true, text: 'GitHub-Pages-Vorschau: Du spielst lokal im Browser gegen den Bot (Spielgeld).', at: Date.now() },
      ],
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return { ok: true, code };
  }

  startPayment(code) {
    const room = this.rooms.get(String(code).toUpperCase());
    if (!room) throw new Error('Tisch nicht gefunden.');
    const me = room.players[0];
    const id = makePayId();
    const fee = Math.floor((room.stake * FEE_BPS) / 10000);
    const tax = Math.floor(fee / 2);
    const share = fee - tax;
    me.paymentId = id;
    me.paymentState = 'waiting';
    room.potState = 'waiting';
    this.emitRoom(room);
    return {
      ok: true,
      payment: {
        paymentId: id,
        paymentUrl: `#sim-pay/${id}`,
        state: 'waiting',
        simulated: true,
        amount: room.stake,
        fee,
        tax,
        share,
        pot: room.potName,
      },
    };
  }

  confirmPayment(code) {
    const room = this.rooms.get(String(code).toUpperCase());
    if (!room) throw new Error('Tisch nicht gefunden.');
    const me = room.players[0];
    me.paid = true;
    me.paymentState = 'held';
    room.potState = 'held';
    room.state = GAMES[room.gameId].createState(room.players, room.options);
    room.status = 'playing';
    room.chat.push({ sys: true, text: 'Spielgeld im Test-Topf bestätigt — viel Erfolg!', at: Date.now() });
    this.emitRoom(room);
    this.scheduleBot(room);
    return { ok: true, payment: { id: me.paymentId, state: 'held' } };
  }

  serializeRoom(room) {
    const mod = GAMES[room.gameId];
    return {
      code: room.code,
      gameId: room.gameId,
      gameMeta: mod.meta,
      stake: room.stake,
      potName: room.potName,
      potState: room.potState,
      payoutSummary: room.payoutSummary,
      feeBps: FEE_BPS,
      feeBreakdown: calcFee(room.stake, 1),
      withBot: true,
      isPrivate: true,
      options: room.options,
      status: room.status,
      maxPlayers: room.maxPlayers,
      hostSub: room.hostSub,
      players: room.players,
      realPlayerCount: 1,
      isMember: true,
      mySub: this.player?.sub || null,
      chat: room.chat.slice(-40),
      game: room.state ? mod.getPlayerView(room.state, this.player?.sub) : null,
      createdAt: room.createdAt,
    };
  }

  emitRoom(room) {
    this.onMessage({ type: 'room_state', room: this.serializeRoom(room) });
  }

  finalizeIfNeeded(room) {
    if (!room.state || room.state.phase !== 'finished' || room.status === 'finished') return;
    room.status = 'finished';
    this.clearBotTimer();
    const won = room.state.winnerSubs.includes(this.player?.sub);
    const fee = Math.floor((room.stake * FEE_BPS) / 10000);
    const tax = Math.floor(fee / 2);
    const share = fee - tax;
    if (won) {
      room.potState = 'settled';
      room.payoutSummary = {
        kind: 'settled',
        winners: [this.player.name],
        total: room.stake,
        fee,
        tax,
        share,
        payouts: [{ name: this.player.name, amount: room.stake - fee }],
        note: 'Testmatch gewonnen — so würde HugoPay deinen Topf abrechnen!',
      };
    } else {
      room.potState = 'refunded';
      room.payoutSummary = {
        kind: 'draw_refund',
        winners: [],
        total: room.stake,
        fee: 0,
        tax: 0,
        share: 0,
        payouts: [{ name: this.player.name, amount: room.stake }],
        note: 'Testmatch im Browser beendet — Spielgeld wurde automatisch zurückgebucht.',
      };
    }
    this.emitRoom(room);
  }

  clearBotTimer() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  scheduleBot(room) {
    this.clearBotTimer();
    if (room.status !== 'playing' || !room.state) return;
    const mod = GAMES[room.gameId];
    const bot = room.players.find((p) => p.isBot);
    if (!bot || !mod.botMove(room.state, bot.sub)) return;

    const delay = room.gameId === 'wordle' || room.gameId === 'codebreaker' ? 2400 : 650;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (room.status !== 'playing' || !room.state) return;
      const move = mod.botMove(room.state, bot.sub);
      if (!move) return;
      const res = mod.applyAction(room.state, bot.sub, move);
      if (res.ok) {
        this.finalizeIfNeeded(room);
        if (room.status === 'playing') {
          this.emitRoom(room);
          this.scheduleBot(room);
        }
      }
    }, delay);
  }

  send(msg) {
    if (msg.type === 'join_room') {
      const room = this.rooms.get(String(msg.code || '').toUpperCase());
      if (!room) {
        this.onMessage({
          type: 'error',
          error: 'In der GitHub-Pages-Vorschau sind nur eigene Testtische gegen den Bot verfügbar.',
        });
        return;
      }
      this.emitRoom(room);
      return;
    }
    if (msg.type === 'leave_room') {
      this.clearBotTimer();
      return;
    }
    if (msg.type === 'game_action') {
      const room = this.rooms.get(String(msg.code || '').toUpperCase());
      if (!room || !room.state || room.status !== 'playing') return;
      const res = GAMES[room.gameId].applyAction(room.state, this.player.sub, msg.action || {});
      if (!res.ok) {
        this.onMessage({ type: 'error', error: res.error });
        return;
      }
      this.finalizeIfNeeded(room);
      if (room.status === 'playing') {
        this.emitRoom(room);
        this.scheduleBot(room);
      }
      return;
    }
    if (msg.type === 'chat') {
      const room = this.rooms.get(String(msg.code || '').toUpperCase());
      if (!room) return;
      const text = String(msg.text || '').trim().slice(0, 200);
      if (!text) return;
      room.chat.push({ by: this.player?.name || 'Du', text, at: Date.now() });
      this.emitRoom(room);
      return;
    }
    if (msg.type === 'surrender') {
      const room = this.rooms.get(String(msg.code || '').toUpperCase());
      if (!room) return;
      this.clearBotTimer();
      if (room.status === 'playing' && room.state) {
        room.state.phase = 'finished';
        room.state.winnerSubs = [room.players[1].sub];
        room.state.statusText = `${this.player.name} hat aufgegeben.`;
        this.finalizeIfNeeded(room);
      } else {
        room.status = 'refunded';
        room.potState = 'refunded';
        room.payoutSummary = { kind: 'refunded', note: 'Testtisch abgebrochen.' };
        this.emitRoom(room);
      }
      return;
    }
    if (msg.type === 'rematch') {
      const room = this.rooms.get(String(msg.code || '').toUpperCase());
      if (!room) return;
      this.clearBotTimer();
      room.status = 'funding';
      room.potState = 'none';
      room.payoutSummary = null;
      room.state = null;
      room.players[0].paid = false;
      room.players[0].paymentId = null;
      room.players[0].paymentState = 'none';
      this.emitRoom(room);
    }
  }
}
