export const meta = {
  id: 'kakao',
  name: 'Kakao-Duell',
  short: 'Kakao',
  category: 'Zahlenspiel',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: '50 Mini-Marshmallows. Wer legt den letzten in die Tasse?',
  defaultOptions: { mode: 'rematch', total: 50 },
  optionSchema: [
    {
      key: 'mode',
      label: 'Spielvariante',
      type: 'select',
      choices: [
        { value: 'rematch', label: 'Rematch (jede Zahl 1–10 nur 1×)' },
        { value: 'classic', label: 'Klassisch (beliebig oft, max. Rest)' },
      ],
      default: 'rematch',
    },
    {
      key: 'total',
      label: 'Start-Marshmallows',
      type: 'select',
      choices: [
        { value: 30, label: '30 Stück' },
        { value: 40, label: '40 Stück' },
        { value: 50, label: '50 Stück (Original)' },
        { value: 60, label: '60 Stück' },
      ],
      default: 50,
    },
  ],
  rules: [
    'Mrs. Claus und Santa haben 50 Mini-Marshmallows und zwei Tassen heißen Kakao.',
    'Rematch-Modus (Standard): Wählt abwechselnd eine Zahl von 1 bis 10. Jede Zahl darf im gesamten Spiel von BEIDEN Spielern zusammen nur EINMAL genutzt werden! Ist die gewählte Zahl größer als der Rest, nimmst du einfach alle übrigen Marshmallows.',
    'Klassisch-Modus: Wählt abwechselnd 1 bis 10 Marshmallows (aber nicht mehr als übrig).',
    'Wer den letzten Marshmallow in seine Tasse legt, gewinnt!',
  ],
  story:
    'Mrs. Claus wollte dieses Jahr endlich einmal allein die Kinder in den Berliner Einkaufszentren besuchen. Bei zwei Tassen heißem Kakao forderte sie Santa zu einem Spiel mit 50 Mini-Marshmallows heraus: Abwechselnd 1 bis 10 in die eigene Tasse legen — wer den letzten nimmt, gewinnt. Santa lächelte und gewann. Weil sie so traurig schaute, erfand er sofort das Rematch: Jede Zahl darf nur noch einmal benutzt werden, und man darf sogar mehr nehmen, als noch da sind — dann landen alle restlichen in der eigenen Tasse.',
};

export function createState(players, options = {}) {
  const mode = options.mode === 'classic' ? 'classic' : 'rematch';
  const total = [30, 40, 50, 60].includes(Number(options.total)) ? Number(options.total) : 50;
  return {
    gameId: 'kakao',
    phase: 'playing',
    mode,
    startTotal: total,
    remaining: total,
    usedNumbers: [], // only enforced in 'rematch'
    playerSubs: players.map((p) => p.sub),
    mugs: {
      [players[0].sub]: 0,
      [players[1].sub]: 0,
    },
    history: [], // { by, chosen, taken, remainingAfter }
    turn: players[0].sub,
    winnerSubs: [],
    statusText:
      mode === 'rematch'
        ? `Rematch! ${total} Marshmallows übrig — jede Zahl 1–10 nur einmal.`
        : `Klassisch! ${total} Marshmallows übrig — nimm 1 bis 10.`,
  };
}

export function getPlayerView(state, viewerSub) {
  return {
    gameId: 'kakao',
    phase: state.phase,
    mode: state.mode,
    startTotal: state.startTotal,
    remaining: state.remaining,
    usedNumbers: state.usedNumbers,
    playerSubs: state.playerSubs,
    mugs: state.mugs,
    history: state.history,
    turn: state.turn,
    isMyTurn: state.phase === 'playing' && state.turn === viewerSub,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
  };
}

export function applyAction(state, playerSub, action) {
  if (state.phase !== 'playing') return { ok: false, error: 'Spiel ist bereits beendet.' };
  if (state.turn !== playerSub) return { ok: false, error: 'Du bist nicht am Zug.' };
  if (action.type !== 'take') return { ok: false, error: 'Unbekannte Aktion.' };

  const chosen = Number.parseInt(action.count, 10);
  if (!Number.isFinite(chosen) || chosen < 1 || chosen > 10) {
    return { ok: false, error: 'Wähle eine Zahl zwischen 1 und 10.' };
  }

  if (state.mode === 'rematch') {
    if (state.usedNumbers.includes(chosen)) {
      return { ok: false, error: `Die Zahl ${chosen} wurde schon benutzt.` };
    }
    state.usedNumbers.push(chosen);
  } else {
    if (chosen > state.remaining) {
      return { ok: false, error: `Es sind nur noch ${state.remaining} Marshmallows übrig.` };
    }
  }

  const taken = Math.min(chosen, state.remaining);
  state.remaining -= taken;
  state.mugs[playerSub] = (state.mugs[playerSub] || 0) + taken;
  state.history.push({
    by: playerSub,
    chosen,
    taken,
    remainingAfter: state.remaining,
  });

  if (state.remaining === 0) {
    state.phase = 'finished';
    state.winnerSubs = [playerSub];
    state.statusText =
      chosen > taken
        ? `${chosen} gewählt — alle letzten ${taken} Marshmallows landen in der Tasse! Sieg!`
        : `Der letzte Marshmallow landet in der Tasse! Sieg!`;
    return { ok: true };
  }

  const opp = state.playerSubs.find((s) => s !== playerSub);
  state.turn = opp;
  state.statusText = `${taken} Marshmallow${taken === 1 ? '' : 's'} genommen — noch ${state.remaining} übrig.`;
  return { ok: true };
}

// Simple alpha-beta/memoized solver for Rematch mode at small remaining or smart heuristic
const memo = new Map();
function canWinRematch(rem, usedMask) {
  if (rem <= 0) return false;
  // Can win immediately if any unused number >= rem
  for (let n = 1; n <= 10; n++) {
    if ((usedMask & (1 << n)) === 0 && n >= rem) return true;
  }
  const key = (rem << 11) | usedMask;
  if (memo.has(key)) return memo.get(key);
  let win = false;
  for (let n = 1; n <= 10; n++) {
    if ((usedMask & (1 << n)) === 0) {
      if (!canWinRematch(rem - n, usedMask | (1 << n))) {
        win = true;
        break;
      }
    }
  }
  memo.set(key, win);
  return win;
}

export function botMove(state, botSub) {
  if (state.phase !== 'playing' || state.turn !== botSub) return null;

  if (state.mode === 'classic') {
    if (state.remaining <= 10) return { type: 'take', count: state.remaining };
    // Play smartly sometimes, not oppressively perfect so matches stay fun
    const ideal = state.remaining % 11;
    if (ideal >= 1 && ideal <= 10 && Math.random() < 0.72) {
      return { type: 'take', count: ideal };
    }
    const max = Math.min(10, state.remaining);
    return { type: 'take', count: 1 + Math.floor(Math.random() * max) };
  }

  // Rematch mode: always finish if possible!
  const available = [];
  let mask = 0;
  for (let n = 1; n <= 10; n++) {
    if (state.usedNumbers.includes(n)) mask |= 1 << n;
    else available.push(n);
  }
  const finisher = available.find((n) => n >= state.remaining);
  if (finisher) return { type: 'take', count: finisher };

  // Avoid immediately handing over a win when possible (light difficulty so humans can beat it)
  if (available.length <= 6 || state.remaining <= 28) {
    const winning = available.filter((n) => !canWinRematch(state.remaining - n, mask | (1 << n)));
    if (winning.length > 0 && Math.random() < 0.65) {
      return { type: 'take', count: winning[Math.floor(Math.random() * winning.length)] };
    }
  }
  const safe = available.filter((n) => {
    const nextRem = state.remaining - n;
    const maxLeft = Math.max(0, ...available.filter((x) => x !== n));
    return nextRem > maxLeft;
  });
  const pool = safe.length > 0 ? safe : available;
  return { type: 'take', count: pool[Math.floor(Math.random() * pool.length)] };
}
