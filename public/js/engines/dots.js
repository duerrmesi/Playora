export const meta = {
  id: 'dots',
  name: 'Käsekästchen',
  short: 'Kästchen',
  category: 'Klassiker',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Linien ziehen, Kästchen schließen, nochmal dran!',
  defaultOptions: { size: 4 },
  optionSchema: [
    {
      key: 'size',
      label: 'Spielfeldgröße',
      type: 'select',
      choices: [
        { value: 4, label: '4×4 Kästchen (Schnell)' },
        { value: 5, label: '5×5 Kästchen (Standard)' },
        { value: 6, label: '6×6 Kästchen (Lang)' },
      ],
      default: 4,
    },
  ],
  rules: [
    'Verbinde abwechselnd zwei benachbarte Punkte mit einer Linie.',
    'Schließt du ein Kästchen (alle 4 Seiten), gehört es dir und du bist SOFORT noch einmal dran.',
    'Wer am Ende die meisten Kästchen besitzt, gewinnt den Topf.',
  ],
};

export function createState(players, options = {}) {
  const size = [4, 5, 6].includes(Number(options.size)) ? Number(options.size) : 4;
  // hLines: (size+1) rows x size cols
  // vLines: size rows x (size+1) cols
  // boxes: size rows x size cols
  return {
    gameId: 'dots',
    phase: 'playing',
    size,
    playerSubs: players.map((p) => p.sub),
    colors: {
      [players[0].sub]: 'violet',
      [players[1].sub]: 'gold',
    },
    turn: players[0].sub,
    hLines: Array.from({ length: size + 1 }, () => Array(size).fill(null)),
    vLines: Array.from({ length: size }, () => Array(size + 1).fill(null)),
    boxes: Array.from({ length: size }, () => Array(size).fill(null)),
    scores: {
      [players[0].sub]: 0,
      [players[1].sub]: 0,
    },
    lastEdge: null,
    winnerSubs: [],
    statusText: 'Ziehe die erste Linie zwischen zwei Punkten.',
  };
}

function isBoxComplete(state, r, c) {
  return (
    state.hLines[r][c] !== null &&
    state.hLines[r + 1][c] !== null &&
    state.vLines[r][c] !== null &&
    state.vLines[r][c + 1] !== null
  );
}

function boxEdgeCount(state, r, c) {
  let n = 0;
  if (state.hLines[r][c] !== null) n++;
  if (state.hLines[r + 1][c] !== null) n++;
  if (state.vLines[r][c] !== null) n++;
  if (state.vLines[r][c + 1] !== null) n++;
  return n;
}

export function getPlayerView(state, viewerSub) {
  return {
    gameId: 'dots',
    phase: state.phase,
    size: state.size,
    playerSubs: state.playerSubs,
    colors: state.colors,
    turn: state.turn,
    isMyTurn: state.phase === 'playing' && state.turn === viewerSub,
    hLines: state.hLines,
    vLines: state.vLines,
    boxes: state.boxes,
    scores: state.scores,
    lastEdge: state.lastEdge,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
  };
}

export function applyAction(state, playerSub, action) {
  if (state.phase !== 'playing') return { ok: false, error: 'Spiel ist bereits beendet.' };
  if (state.turn !== playerSub) return { ok: false, error: 'Du bist nicht am Zug.' };
  if (action.type !== 'edge') return { ok: false, error: 'Unbekannte Aktion.' };

  const orientation = action.orientation === 'v' ? 'v' : action.orientation === 'h' ? 'h' : null;
  const r = Number.parseInt(action.r, 10);
  const c = Number.parseInt(action.c, 10);
  const s = state.size;
  if (!orientation) return { ok: false, error: 'Ungültige Linie.' };

  if (orientation === 'h') {
    if (r < 0 || r > s || c < 0 || c >= s || state.hLines[r][c] !== null) {
      return { ok: false, error: 'Diese Linie ist bereits belegt oder ungültig.' };
    }
    state.hLines[r][c] = playerSub;
  } else {
    if (r < 0 || r >= s || c < 0 || c > s || state.vLines[r][c] !== null) {
      return { ok: false, error: 'Diese Linie ist bereits belegt oder ungültig.' };
    }
    state.vLines[r][c] = playerSub;
  }

  state.lastEdge = { orientation, r, c, by: playerSub };
  let claimed = 0;

  if (orientation === 'h') {
    if (r > 0 && state.boxes[r - 1][c] === null && isBoxComplete(state, r - 1, c)) {
      state.boxes[r - 1][c] = playerSub;
      claimed++;
    }
    if (r < s && state.boxes[r][c] === null && isBoxComplete(state, r, c)) {
      state.boxes[r][c] = playerSub;
      claimed++;
    }
  } else {
    if (c > 0 && state.boxes[r][c - 1] === null && isBoxComplete(state, r, c - 1)) {
      state.boxes[r][c - 1] = playerSub;
      claimed++;
    }
    if (c < s && state.boxes[r][c] === null && isBoxComplete(state, r, c)) {
      state.boxes[r][c] = playerSub;
      claimed++;
    }
  }

  if (claimed > 0) {
    state.scores[playerSub] += claimed;
  }

  const totalBoxes = s * s;
  const filledBoxes = Object.values(state.scores).reduce((a, b) => a + b, 0);
  if (filledBoxes === totalBoxes) {
    state.phase = 'finished';
    const [a, b] = state.playerSubs;
    if (state.scores[a] > state.scores[b]) {
      state.winnerSubs = [a];
      state.statusText = `Fertig! ${state.scores[a]} zu ${state.scores[b]}.`;
    } else if (state.scores[b] > state.scores[a]) {
      state.winnerSubs = [b];
      state.statusText = `Fertig! ${state.scores[b]} zu ${state.scores[a]}.`;
    } else {
      state.winnerSubs = [];
      state.statusText = `Unentschieden! ${state.scores[a]} zu ${state.scores[b]}.`;
    }
    return { ok: true };
  }

  if (claimed > 0) {
    state.statusText = `${claimed === 1 ? 'Kästchen' : `${claimed} Kästchen`} geschlossen — nochmal dran!`;
  } else {
    const opp = state.playerSubs.find((p) => p !== playerSub);
    state.turn = opp;
    state.statusText = 'Der andere Spieler ist dran.';
  }
  return { ok: true };
}

export function botMove(state, botSub) {
  if (state.phase !== 'playing' || state.turn !== botSub) return null;
  const s = state.size;
  const edges = [];
  for (let r = 0; r <= s; r++) {
    for (let c = 0; c < s; c++) {
      if (state.hLines[r][c] === null) edges.push({ orientation: 'h', r, c });
    }
  }
  for (let r = 0; r < s; r++) {
    for (let c = 0; c <= s; c++) {
      if (state.vLines[r][c] === null) edges.push({ orientation: 'v', r, c });
    }
  }
  if (edges.length === 0) return null;

  const evalEdge = (e) => {
    const adj = [];
    if (e.orientation === 'h') {
      if (e.r > 0) adj.push([e.r - 1, e.c]);
      if (e.r < s) adj.push([e.r, e.c]);
    } else {
      if (e.c > 0) adj.push([e.r, e.c - 1]);
      if (e.c < s) adj.push([e.r, e.c]);
    }
    let closes = 0;
    let setsUp = 0;
    for (const [br, bc] of adj) {
      const cnt = boxEdgeCount(state, br, bc);
      if (cnt === 3) closes++;
      if (cnt === 2) setsUp++;
    }
    return { closes, setsUp };
  };

  const closing = edges.filter((e) => evalEdge(e).closes > 0);
  if (closing.length > 0) {
    const pick = closing[Math.floor(Math.random() * closing.length)];
    return { type: 'edge', ...pick };
  }
  const safe = edges.filter((e) => evalEdge(e).setsUp === 0);
  const pool = safe.length > 0 ? safe : edges;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return { type: 'edge', ...pick };
}
