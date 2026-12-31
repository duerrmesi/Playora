export const meta = {
  id: 'sim',
  name: 'Sim',
  short: 'Dreieck',
  category: 'Strategie',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Färbe Linien auf 6 Punkten — kein eigenes Dreieck!',
  defaultOptions: {},
  optionSchema: [],
  rules: [
    'Es gibt 6 Punkte und alle 15 Verbindungen dazwischen (vollständiger Graph K₆).',
    'Abwechselnd färbst du eine graue Linie in deiner Farbe (Lila oder Gold).',
    'WICHTIG: Wer zuerst ein komplettes Dreieck in seiner eigenen Farbe bildet, VERLIERT sofort!',
    'Ein Unentschieden ist mathematisch unmöglich — es gibt immer einen Gewinner.',
  ],
};

function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

const ALL_EDGES = [];
for (let i = 0; i < 6; i++) {
  for (let j = i + 1; j < 6; j++) {
    ALL_EDGES.push({ a: i, b: j, key: edgeKey(i, j) });
  }
}

function findTriangleForPlayer(edges, playerSub) {
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      if (edges[edgeKey(i, j)] !== playerSub) continue;
      for (let k = j + 1; k < 6; k++) {
        if (edges[edgeKey(i, k)] === playerSub && edges[edgeKey(j, k)] === playerSub) {
          return [edgeKey(i, j), edgeKey(i, k), edgeKey(j, k)];
        }
      }
    }
  }
  return null;
}

export function createState(players) {
  const edges = {};
  for (const e of ALL_EDGES) edges[e.key] = null;
  return {
    gameId: 'sim',
    phase: 'playing',
    playerSubs: players.map((p) => p.sub),
    colors: {
      [players[0].sub]: 'violet',
      [players[1].sub]: 'gold',
    },
    turn: players[0].sub,
    edges,
    lastEdge: null,
    losingTriangle: null,
    loserSub: null,
    winnerSubs: [],
    statusText: 'Wähle eine freie Linie — bilde kein eigenes Dreieck!',
  };
}

export function getPlayerView(state, viewerSub) {
  return {
    gameId: 'sim',
    phase: state.phase,
    playerSubs: state.playerSubs,
    colors: state.colors,
    turn: state.turn,
    isMyTurn: state.phase === 'playing' && state.turn === viewerSub,
    edges: state.edges,
    lastEdge: state.lastEdge,
    losingTriangle: state.losingTriangle,
    loserSub: state.loserSub,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
  };
}

export function applyAction(state, playerSub, action) {
  if (state.phase !== 'playing') return { ok: false, error: 'Spiel ist bereits beendet.' };
  if (state.turn !== playerSub) return { ok: false, error: 'Du bist nicht am Zug.' };
  if (action.type !== 'color') return { ok: false, error: 'Unbekannte Aktion.' };

  const a = Number.parseInt(action.a, 10);
  const b = Number.parseInt(action.b, 10);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b || a < 0 || b < 0 || a > 5 || b > 5) {
    return { ok: false, error: 'Ungültige Verbindung.' };
  }
  const key = edgeKey(a, b);
  if (state.edges[key] !== null) {
    return { ok: false, error: 'Diese Linie ist bereits gefärbt.' };
  }

  state.edges[key] = playerSub;
  state.lastEdge = key;

  const tri = findTriangleForPlayer(state.edges, playerSub);
  const opp = state.playerSubs.find((s) => s !== playerSub);
  if (tri) {
    state.phase = 'finished';
    state.losingTriangle = tri;
    state.loserSub = playerSub;
    state.winnerSubs = [opp];
    state.statusText = 'Eigenes Dreieck gebildet — diese Runde ist entschieden!';
    return { ok: true };
  }

  state.turn = opp;
  state.statusText = 'Linie gefärbt — Gegner ist dran.';
  return { ok: true };
}

export function botMove(state, botSub) {
  if (state.phase !== 'playing' || state.turn !== botSub) return null;
  const opp = state.playerSubs.find((s) => s !== botSub);
  const free = ALL_EDGES.filter((e) => state.edges[e.key] === null);
  if (free.length === 0) return null;

  // Prefer edges that don't make a triangle for self AND don't immediately block weirdly (avoid 2-in-a-row)
  const scored = free.map((e) => {
    state.edges[e.key] = botSub;
    const loses = Boolean(findTriangleForPlayer(state.edges, botSub));
    let oppForced = 0;
    if (!loses) {
      for (let k = 0; k < 6; k++) {
        if (k === e.a || k === e.b) continue;
        if (state.edges[edgeKey(e.a, k)] === botSub && state.edges[edgeKey(e.b, k)] === null) oppForced++;
        if (state.edges[edgeKey(e.b, k)] === botSub && state.edges[edgeKey(e.a, k)] === null) oppForced++;
      }
    }
    state.edges[e.key] = null;

    state.edges[e.key] = opp;
    const blocksOpp = Boolean(findTriangleForPlayer(state.edges, opp));
    state.edges[e.key] = null;

    const score = (loses ? -1000 : 100) + (blocksOpp ? -8 : 0) - oppForced * 3 + Math.random() * 2;
    return { e, score };
  });
  scored.sort((x, y) => y.score - x.score);
  return { type: 'color', a: scored[0].e.a, b: scored[0].e.b };
}
