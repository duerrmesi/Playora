export const meta = {
  id: 'codebreaker',
  name: 'Codebreaker',
  short: 'Zahlen',
  category: 'Logikduell',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Wie Wordle — nur mit geheimen Zahlen.',
  defaultOptions: { digits: 4, maxAttempts: 7, allowRepeat: false },
  optionSchema: [
    {
      key: 'digits',
      label: 'Codelänge',
      type: 'select',
      choices: [
        { value: 4, label: '4 Ziffern' },
        { value: 5, label: '5 Ziffern' },
      ],
      default: 4,
    },
    {
      key: 'maxAttempts',
      label: 'Versuche',
      type: 'select',
      choices: [
        { value: 6, label: '6 Versuche' },
        { value: 7, label: '7 Versuche' },
        { value: 8, label: '8 Versuche' },
      ],
      default: 7,
    },
    {
      key: 'allowRepeat',
      label: 'Doppelte Ziffern erlauben',
      type: 'boolean',
      default: false,
    },
  ],
  rules: [
    'Beide knacken denselben geheimen Zahlencode (Ziffern 0–9).',
    'Grün = Ziffer exakt richtig, Gelb = Ziffer an anderer Stelle, Grau = nicht im Code.',
    'Du siehst live nur die Farbfelder des Gegners.',
    'Weniger Versuche gewinnen — bei Gleichstand zählt die schnellere Zeit.',
  ],
};

function generateSecret(digits, allowRepeat) {
  if (!allowRepeat) {
    const pool = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    let out = '';
    for (let i = 0; i < digits; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      out += pool.splice(idx, 1)[0];
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < digits; i++) out += String(Math.floor(Math.random() * 10));
  return out;
}

function evaluateCode(guess, secret) {
  const result = Array(secret.length).fill('absent');
  const counts = {};
  for (const ch of secret) counts[ch] = (counts[ch] || 0) + 1;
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
  const digits = Number(options.digits) === 5 ? 5 : 4;
  const maxAttempts = [6, 7, 8].includes(Number(options.maxAttempts)) ? Number(options.maxAttempts) : 7;
  const allowRepeat = Boolean(options.allowRepeat);
  const secret = generateSecret(digits, allowRepeat);
  const boards = {};
  for (const p of players) {
    boards[p.sub] = { guesses: [], solved: false, done: false, finishTimeMs: null };
  }
  return {
    gameId: 'codebreaker',
    phase: 'playing',
    digits,
    maxAttempts,
    allowRepeat,
    secret,
    startedAt: Date.now(),
    playerSubs: players.map((p) => p.sub),
    boards,
    winnerSubs: [],
    statusText: `Knackt den ${digits}-stelligen Code!`,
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
    state.statusText = `Code war ${state.secret}!`;
  } else if (bb.solved && !ba.solved) {
    state.winnerSubs = [b];
    state.statusText = `Code war ${state.secret}!`;
  } else if (ba.solved && bb.solved) {
    if (ba.guesses.length !== bb.guesses.length) {
      state.winnerSubs = [ba.guesses.length < bb.guesses.length ? a : b];
      state.statusText = `Code war ${state.secret} — weniger Versuche!`;
    } else if (ba.finishTimeMs !== bb.finishTimeMs) {
      state.winnerSubs = [ba.finishTimeMs < bb.finishTimeMs ? a : b];
      state.statusText = `Code war ${state.secret} — schneller geknackt!`;
    } else {
      state.winnerSubs = [];
      state.statusText = `Unentschieden! Code war ${state.secret}.`;
    }
  } else {
    state.winnerSubs = [];
    state.statusText = `Niemand hat den Code ${state.secret} geknackt.`;
  }
}

export function getPlayerView(state, viewerSub) {
  const isPlayer = state.playerSubs.includes(viewerSub);
  const mySub = isPlayer ? viewerSub : state.playerSubs[0];
  const oppSub = state.playerSubs.find((s) => s !== mySub) || mySub;
  const mine = state.boards[mySub];
  const opp = state.boards[oppSub];

  return {
    gameId: 'codebreaker',
    phase: state.phase,
    digits: state.digits,
    maxAttempts: state.maxAttempts,
    allowRepeat: state.allowRepeat,
    startedAt: state.startedAt,
    myGuesses: mine ? mine.guesses.map((g) => ({ code: isPlayer || state.phase === 'finished' ? g.code : '•'.repeat(state.digits), eval: g.eval })) : [],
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
  if (!state.playerSubs.includes(playerSub)) return { ok: false, error: 'Du spielst nicht mit.' };
  if (state.phase !== 'playing') return { ok: false, error: 'Das Spiel ist beendet.' };
  if (action.type !== 'guess') return { ok: false, error: 'Unbekannte Aktion.' };

  const b = state.boards[playerSub];
  if (b.done) return { ok: false, error: 'Du bist bereits fertig.' };

  const code = String(action.code || '').trim();
  if (!new RegExp(`^[0-9]{${state.digits}}$`).test(code)) {
    return { ok: false, error: `Gib genau ${state.digits} Ziffern (0–9) ein.` };
  }
  if (!state.allowRepeat && new Set(code).size !== code.length) {
    return { ok: false, error: 'Jede Ziffer darf in diesem Modus nur einmal vorkommen.' };
  }

  const evalRes = evaluateCode(code, state.secret);
  const now = Date.now();
  b.guesses.push({ code, eval: evalRes, at: now });
  if (code === state.secret) {
    b.solved = true;
    b.done = true;
    b.finishTimeMs = now - state.startedAt;
    state.statusText = 'Ein Spieler hat den Code geknackt!';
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

  const isConsistent = (candidate) => {
    for (const g of b.guesses) {
      const ev = evaluateCode(g.code, candidate);
      if (ev.some((e, i) => e !== g.eval[i])) return false;
    }
    return true;
  };

  for (let i = 0; i < 600; i++) {
    const c = generateSecret(state.digits, state.allowRepeat);
    if (isConsistent(c)) return { type: 'guess', code: c };
  }
  return { type: 'guess', code: generateSecret(state.digits, state.allowRepeat) };
}
