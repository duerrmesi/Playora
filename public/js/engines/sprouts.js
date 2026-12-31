export const meta = {
  id: 'sprouts',
  name: 'Sprouts',
  short: 'Kurven',
  category: 'Topologie',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Kurven ziehen, neuen Punkt setzen, nichts kreuzen!',
  defaultOptions: { dots: 3 },
  optionSchema: [
    {
      key: 'dots',
      label: 'Startpunkte',
      type: 'select',
      choices: [
        { value: 2, label: '2 Punkte (sehr schnell)' },
        { value: 3, label: '3 Punkte (Klassisch)' },
        { value: 4, label: '4 Punkte (lang)' },
      ],
      default: 3,
    },
  ],
  rules: [
    'Ziehe eine Kurve von einem freien Punkt zu einem anderen freien Punkt (oder als Schleife zu ihm selbst).',
    'Kurven dürfen sich NIEMALS kreuzen und keinen anderen Punkt berühren.',
    'Jeder Punkt darf höchstens 3 Linien-Enden haben (eine Schleife zählt doppelt).',
    'In der Mitte jeder neuen Kurve entsteht automatisch ein neuer Punkt (startet mit 2 belegten Enden = 1 frei).',
    'Wer keinen legalen Zug mehr hat, verliert!',
  ],
};

// Coordinate space: 0..640 x 0..420
const W = 640;
const H = 420;
const DOT_RADIUS = 13;

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function orient(p, q, r) {
  return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
}

function onSegment(p, q, r) {
  return (
    Math.min(p.x, r.x) - 1e-6 <= q.x &&
    q.x <= Math.max(p.x, r.x) + 1e-6 &&
    Math.min(p.y, r.y) - 1e-6 <= q.y &&
    q.y <= Math.max(p.y, r.y) + 1e-6
  );
}

function segmentsIntersect(p1, q1, p2, q2) {
  const o1 = orient(p1, q1, p2);
  const o2 = orient(p1, q1, q2);
  const o3 = orient(p2, q2, p1);
  const o4 = orient(p2, q2, q1);
  if ((o1 > 1e-6 && o2 < -1e-6 || o1 < -1e-6 && o2 > 1e-6) &&
      (o3 > 1e-6 && o4 < -1e-6 || o3 < -1e-6 && o4 > 1e-6)) {
    return true;
  }
  if (Math.abs(o1) <= 1e-6 && onSegment(p1, p2, q1)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(p1, q2, q1)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(p2, p1, q2)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(p2, q1, q2)) return true;
  return false;
}

function pointToSegDist(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function simplifyPolyline(pts, minStep = 8) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    if (dist(out[out.length - 1], pts[i]) >= minStep) {
      out.push(pts[i]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function polylineMidpoint(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  const target = total / 2;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i]);
    if (acc + seg >= target && seg > 0) {
      const t = (target - acc) / seg;
      return {
        x: Math.round(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t),
        y: Math.round(pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t),
      };
    }
    acc += seg;
  }
  const mid = pts[Math.floor(pts.length / 2)];
  return { x: Math.round(mid.x), y: Math.round(mid.y) };
}

function initialDots(count) {
  const cx = W / 2;
  const cy = H / 2;
  if (count === 2) {
    return [
      { id: 0, x: Math.round(cx - 120), y: cy, degree: 0 },
      { id: 1, x: Math.round(cx + 120), y: cy, degree: 0 },
    ];
  }
  if (count === 4) {
    return [
      { id: 0, x: Math.round(cx - 130), y: Math.round(cy - 90), degree: 0 },
      { id: 1, x: Math.round(cx + 130), y: Math.round(cy - 90), degree: 0 },
      { id: 2, x: Math.round(cx - 130), y: Math.round(cy + 90), degree: 0 },
      { id: 3, x: Math.round(cx + 130), y: Math.round(cy + 90), degree: 0 },
    ];
  }
  return [
    { id: 0, x: cx, y: Math.round(cy - 105), degree: 0 },
    { id: 1, x: Math.round(cx - 125), y: Math.round(cy + 85), degree: 0 },
    { id: 2, x: Math.round(cx + 125), y: Math.round(cy + 85), degree: 0 },
  ];
}

function validateCurve(state, fromId, toId, rawPoints) {
  const fromDot = state.dots.find((d) => d.id === fromId);
  const toDot = state.dots.find((d) => d.id === toId);
  if (!fromDot || !toDot) return { ok: false, error: 'Ungültiger Start- oder Endpunkt.' };
  const isLoop = fromId === toId;
  if (isLoop && fromDot.degree > 1) {
    return { ok: false, error: 'Für eine Schleife muss der Punkt mindestens 2 freie Anschlüsse haben.' };
  }
  if (!isLoop && (fromDot.degree >= 3 || toDot.degree >= 3)) {
    return { ok: false, error: 'Einer der Punkte hat schon 3 Linien.' };
  }

  const pts = simplifyPolyline(
    (rawPoints || []).map((p) => ({
      x: Math.max(16, Math.min(W - 16, Number(p.x) || 0)),
      y: Math.max(16, Math.min(H - 16, Number(p.y) || 0)),
    })),
    10
  );
  if (pts.length < (isLoop ? 5 : 2)) {
    return { ok: false, error: isLoop ? 'Ziehe eine erkennbare Schleife um einen freien Bereich.' : 'Kurve ist zu kurz.' };
  }

  // Snap endpoints accurately to dots
  pts[0] = { x: fromDot.x, y: fromDot.y };
  pts[pts.length - 1] = { x: toDot.x, y: toDot.y };

  // Check total length
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  if (len < (isLoop ? 65 : 24)) {
    return { ok: false, error: 'Die Kurve ist zu kurz.' };
  }

  // Prevent self-intersection of the new curve
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = i + 2; j < pts.length - 1; j++) {
      if (i === 0 && j === pts.length - 2 && isLoop) continue;
      if (segmentsIntersect(pts[i], pts[i + 1], pts[j], pts[j + 1])) {
        return { ok: false, error: 'Die Kurve darf sich nicht selbst kreuzen.' };
      }
    }
  }

  // Prevent passing through any other dot
  for (const d of state.dots) {
    for (let i = 0; i < pts.length - 1; i++) {
      if (i === 0 && d.id === fromId) continue;
      if (i === pts.length - 2 && d.id === toId) continue;
      const minD = d.id === fromId || d.id === toId ? DOT_RADIUS * 0.45 : DOT_RADIUS + 2;
      if (pointToSegDist(d, pts[i], pts[i + 1]) < minD) {
        return { ok: false, error: 'Die Kurve darf keinen anderen Punkt berühren.' };
      }
    }
  }

  // Prevent crossing any existing curve
  for (const edge of state.edges) {
    const ePts = edge.points;
    for (let i = 0; i < pts.length - 1; i++) {
      for (let j = 0; j < ePts.length - 1; j++) {
        // Ignore exact shared start/end vertex touches
        const sharesStart = (i === 0) && ((j === 0 && edge.fromId === fromId) || (j === ePts.length - 2 && edge.toId === fromId));
        const sharesEnd = (i === pts.length - 2) && ((j === 0 && edge.fromId === toId) || (j === ePts.length - 2 && edge.toId === toId));
        if (sharesStart || sharesEnd) continue;
        if (segmentsIntersect(pts[i], pts[i + 1], ePts[j], ePts[j + 1])) {
          return { ok: false, error: 'Die Kurve darf keine bestehende Linie kreuzen!' };
        }
      }
    }
  }

  const mid = polylineMidpoint(pts);
  // Make sure the new midpoint dot isn't right on top of an existing dot
  for (const d of state.dots) {
    if (dist(mid, d) < DOT_RADIUS * 1.45) {
      return { ok: false, error: 'Die Kurve braucht etwas mehr Platz für den neuen Punkt.' };
    }
  }

  return { ok: true, points: pts, midpoint: mid };
}

export function createState(players, options = {}) {
  const count = [2, 3, 4].includes(Number(options.dots)) ? Number(options.dots) : 3;
  return {
    gameId: 'sprouts',
    phase: 'playing',
    width: W,
    height: H,
    startDots: count,
    maxMoves: 3 * count - 1,
    playerSubs: players.map((p) => p.sub),
    colors: {
      [players[0].sub]: 'violet',
      [players[1].sub]: 'gold',
    },
    turn: players[0].sub,
    dots: initialDots(count),
    edges: [],
    nextDotId: count,
    winnerSubs: [],
    statusText: 'Ziehe eine freie Kurve zwischen zwei Punkten (oder als Schleife).',
  };
}

export function getPlayerView(state, viewerSub) {
  const freeLives = state.dots.reduce((sum, d) => sum + Math.max(0, 3 - d.degree), 0);
  return {
    gameId: 'sprouts',
    phase: state.phase,
    width: state.width,
    height: state.height,
    startDots: state.startDots,
    maxMoves: state.maxMoves,
    movesPlayed: state.edges.length,
    freeLives,
    playerSubs: state.playerSubs,
    colors: state.colors,
    turn: state.turn,
    isMyTurn: state.phase === 'playing' && state.turn === viewerSub,
    dots: state.dots,
    edges: state.edges,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
  };
}

export function applyAction(state, playerSub, action) {
  if (state.phase !== 'playing') return { ok: false, error: 'Spiel ist bereits beendet.' };
  if (state.turn !== playerSub) return { ok: false, error: 'Du bist nicht am Zug.' };

  if (action.type === 'no_moves') {
    const opp = state.playerSubs.find((s) => s !== playerSub);
    state.phase = 'finished';
    state.winnerSubs = [opp];
    state.statusText = 'Kein legaler Zug mehr — der Gegner gewinnt!';
    return { ok: true };
  }

  if (action.type !== 'move') return { ok: false, error: 'Unbekannte Aktion.' };

  const fromId = Number.parseInt(action.fromId, 10);
  const toId = Number.parseInt(action.toId, 10);
  const check = validateCurve(state, fromId, toId, action.points);
  if (!check.ok) return check;

  const fromDot = state.dots.find((d) => d.id === fromId);
  const toDot = state.dots.find((d) => d.id === toId);
  fromDot.degree += 1;
  toDot.degree += 1;

  const newDot = { id: state.nextDotId++, x: check.midpoint.x, y: check.midpoint.y, degree: 2 };
  state.dots.push(newDot);
  state.edges.push({
    id: state.edges.length,
    fromId,
    toId,
    newDotId: newDot.id,
    by: playerSub,
    color: state.colors[playerSub],
    points: check.points,
  });

  const freeLives = state.dots.reduce((sum, d) => sum + Math.max(0, 3 - d.degree), 0);
  if (freeLives < 2) {
    state.phase = 'finished';
    state.winnerSubs = [playerSub];
    state.statusText = 'Alle Verbindungen erschöpft — du gewinnst!';
    return { ok: true };
  }

  const opp = state.playerSubs.find((s) => s !== playerSub);
  state.turn = opp;
  state.statusText = `Kurve gesetzt! Noch ${freeLives} freie Anschlüsse im Spiel.`;
  return { ok: true };
}

function makeArcPoints(a, b, bend = 0, steps = 16) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * bend;
  const cy = my + ny * bend;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
    const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y;
    pts.push({ x, y });
  }
  return pts;
}

function makeLoopPoints(d, angle, radius = 44, steps = 16) {
  const cx = d.x + Math.cos(angle) * radius;
  const cy = d.y + Math.sin(angle) * radius;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = angle + Math.PI + (i / steps) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  pts[0] = { x: d.x, y: d.y };
  pts[pts.length - 1] = { x: d.x, y: d.y };
  return pts;
}

export function botMove(state, botSub) {
  if (state.phase !== 'playing' || state.turn !== botSub) return null;
  const freeDots = state.dots.filter((d) => d.degree < 3);
  const bends = [0, 40, -40, 80, -80, 120, -120, 170, -170];

  // Try connecting two distinct free dots with smooth arcs
  const pairs = [];
  for (let i = 0; i < freeDots.length; i++) {
    for (let j = i + 1; j < freeDots.length; j++) {
      pairs.push([freeDots[i], freeDots[j]]);
    }
  }
  pairs.sort(() => Math.random() - 0.5);
  for (const [a, b] of pairs) {
    for (const bend of bends) {
      const pts = makeArcPoints(a, b, bend);
      if (validateCurve(state, a.id, b.id, pts).ok) {
        return { type: 'move', fromId: a.id, toId: b.id, points: pts };
      }
    }
  }
  // Try self-loops
  for (const d of freeDots) {
    if (d.degree > 1) continue;
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * Math.PI * 2;
      for (const r of [36, 48, 62]) {
        const pts = makeLoopPoints(d, angle, r);
        if (validateCurve(state, d.id, d.id, pts).ok) {
          return { type: 'move', fromId: d.id, toId: d.id, points: pts };
        }
      }
    }
  }
  return { type: 'no_moves' };
}
