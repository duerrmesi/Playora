import { WORDLE_ANSWERS } from '../words.js';

export const meta = {
  id: 'wordle',
  name: 'Wordle',
  short: 'Wörter',
  category: 'Wortduell',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Gleiches 5-Buchstaben-Wort. Wer knackt es zuerst?',
  defaultOptions: { maxAttempts: 6 },
  optionSchema: [
    {
      key: 'maxAttempts',
      label: 'Versuche',
      type: 'select',
      choices: [
        { value: 5, label: '5 Versuche' },
        { value: 6, label: '6 Versuche (Klassisch)' },
        { value: 7, label: '7 Versuche' },
      ],
      default: 6,
    },
  ],
  rules: [
    'Beide Spieler erhalten gleichzeitig dasselbe geheime 5-Buchstaben-Wort.',
    'Grün = richtiger Buchstabe an richtiger Stelle, Gelb = kommt woanders vor, Grau = nicht enthalten.',
    'Du siehst live das Farbgitter deines Gegners — aber nicht seine Buchstaben.',
    'Es gewinnt, wer weniger Versuche braucht (bei Gleichstand die schnellere Zeit).',
  ],
};

function evaluateGuess(guess, secret) {
  const result = Array(secret.length).fill('absent');
  const counts = {};
  for (let i = 0; i < secret.length; i++) {
    counts[secret[i]] = (counts[secret[i]] || 0) + 1;
  }
  for (let i = 0; i < secret.length; i++) {
    if (guess[i] === secret[i]) {
      result[i] = 'correct';
      counts[guess[i]] -= 1;
    }
  }
  for (let i = 0; i < secret.length; i++) {
    if (result[i] === 'correct') continue;
    if (counts[guess[i]] > 0) {
      result[i] = 'present';
      counts[guess[i]] -= 1;
    }
  }
  return result;
}

export function createState(players, options = {}) {
  const maxAttempts = [5, 6, 7].includes(Number(options.maxAttempts)) ? Number(options.maxAttempts) : 6;
  const secret = WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)];
  const startedAt = Date.now();
  const boards = {};
  for (const p of players) {
    boards[p.sub] = {
      guesses: [], // { word, eval: ['correct'|'present'|'absent'], at }
      solved: false,
      done: false,
      finishTimeMs: null,
    };
  }
  return {
    gameId: 'wordle',
    phase: 'playing',
    maxAttempts,
    wordLength: 5,
    secret,
    startedAt,
    playerSubs: players.map((p) => p.sub),
    boards,
    winnerSubs: [],
    statusText: 'Erratet das geheime 5-Buchstaben-Wort!',
  };
}

function resolveWinner(state) {
  const [a, b] = state.playerSubs;
  const ba = state.boards[a];
  const bb = state.boards[b];
  if (!ba.done || !bb.done) return;

  state.phase = 'finished';
  if (ba.solved && !bb.solved) {
    state.winnerSubs = [a];
    state.statusText = `Wort war ${state.secret} — gelöst in ${ba.guesses.length} Versuchen!`;
  } else if (bb.solved && !ba.solved) {
    state.winnerSubs = [b];
    state.statusText = `Wort war ${state.secret} — gelöst in ${bb.guesses.length} Versuchen!`;
  } else if (ba.solved && bb.solved) {
    if (ba.guesses.length < bb.guesses.length) {
      state.winnerSubs = [a];
      state.statusText = `Wort war ${state.secret} — weniger Versuche entscheiden!`;
    } else if (bb.guesses.length < ba.guesses.length) {
      state.winnerSubs = [b];
      state.statusText = `Wort war ${state.secret} — weniger Versuche entscheiden!`;
    } else if (ba.finishTimeMs < bb.finishTimeMs) {
      state.winnerSubs = [a];
      state.statusText = `Wort war ${state.secret} — Gleichstand bei Versuchen, schneller gelöst!`;
    } else if (bb.finishTimeMs < ba.finishTimeMs) {
      state.winnerSubs = [b];
      state.statusText = `Wort war ${state.secret} — Gleichstand bei Versuchen, schneller gelöst!`;
    } else {
      state.winnerSubs = [];
      state.statusText = `Unentschieden! Das Wort war ${state.secret}.`;
    }
  } else {
    state.winnerSubs = [];
    state.statusText = `Niemand hat es erraten — das Wort war ${state.secret}.`;
  }
}

export function getPlayerView(state, viewerSub) {
  const isPlayer = state.playerSubs.includes(viewerSub);
  const mySub = isPlayer ? viewerSub : state.playerSubs[0];
  const oppSub = state.playerSubs.find((s) => s !== mySub) || mySub;
  const mine = state.boards[mySub];
  const opp = state.boards[oppSub];

  return {
    gameId: 'wordle',
    phase: state.phase,
    maxAttempts: state.maxAttempts,
    wordLength: state.wordLength,
    startedAt: state.startedAt,
    myGuesses: mine ? mine.guesses.map((g) => ({ word: isPlayer || state.phase === 'finished' ? g.word : '     ', eval: g.eval })) : [],
    myDone: Boolean(mine?.done),
    mySolved: Boolean(mine?.solved),
    myFinishTimeMs: mine?.finishTimeMs || null,
    oppGrid: opp ? opp.guesses.map((g) => g.eval) : [],
    oppDone: Boolean(opp?.done),
    oppSolved: Boolean(opp?.solved),
    oppFinishTimeMs: opp?.finishTimeMs || null,
    secret: state.phase === 'finished' ? state.secret : null,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
    mySub,
    oppSub,
  };
}

export function applyAction(state, playerSub, action) {
  if (!state.playerSubs.includes(playerSub)) {
    return { ok: false, error: 'Du spielst nicht mit.' };
  }
  if (state.phase !== 'playing') return { ok: false, error: 'Das Spiel ist vorbei.' };
  if (action.type !== 'guess') return { ok: false, error: 'Unbekannte Aktion.' };

  const b = state.boards[playerSub];
  if (b.done) return { ok: false, error: 'Du bist bereits fertig.' };

  const word = String(action.word || '')
    .trim()
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE');

  if (!/^[A-Z]{5}$/.test(word)) {
    return { ok: false, error: 'Bitte gib genau 5 Buchstaben (A–Z) ein.' };
  }

  const evalRes = evaluateGuess(word, state.secret);
  const now = Date.now();
  b.guesses.push({ word, eval: evalRes, at: now });

  if (word === state.secret) {
    b.solved = true;
    b.done = true;
    b.finishTimeMs = now - state.startedAt;
    state.statusText = 'Ein Spieler hat das Wort geknackt!';
  } else if (b.guesses.length >= state.maxAttempts) {
    b.done = true;
    b.finishTimeMs = now - state.startedAt;
  }

  resolveWinner(state);
  return { ok: true };
}

export function botMove(state, botSub) {
  if (state.phase !== 'playing') return null;
  const b = state.boards[botSub];
  if (!b || b.done) return null;
  // Filter WORDLE_ANSWERS consistent with previous feedback
  let candidates = WORDLE_ANSWERS.filter((w) => {
    for (const g of b.guesses) {
      const ev = evaluateGuess(g.word, w);
      if (ev.some((e, i) => e !== g.eval[i])) return false;
    }
    return true;
  });
  if (b.guesses.length === 0) {
    candidates = ['STERN', 'SALAT', 'TRAUM', 'BLUME', 'KARTE', 'STEIN'];
  }
  if (candidates.length === 0) candidates = [state.secret];
  // Slight imperfection so human players can beat the bot fairly
  const pick = b.guesses.length >= 2 && candidates.length > 3 && Math.random() < 0.35
    ? WORDLE_ANSWERS[Math.floor(Math.random() * WORDLE_ANSWERS.length)]
    : candidates[Math.floor(Math.random() * candidates.length)];
  return { type: 'guess', word: pick };
}
