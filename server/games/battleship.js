export const BATTLESHIP_FLEET = [
  { id: 'carrier', name: 'Schlachtschiff', size: 5 },
  { id: 'cruiser', name: 'Kreuzer', size: 4 },
  { id: 'destroyer1', name: 'Zerstörer', size: 3 },
  { id: 'destroyer2', name: 'Fregatte', size: 3 },
  { id: 'sub', name: 'U-Boot', size: 2 },
];

export const meta = {
  id: 'battleship',
  name: 'Schiffe Versenken',
  short: 'Flotte',
  category: 'Strategie',
  minPlayers: 2,
  maxPlayers: 2,
  tagline: 'Aufstellen, zielen, versenken.',
  defaultOptions: { noTouch: true },
  optionSchema: [
    {
      key: 'noTouch',
      label: 'Abstand zwischen Schiffen',
      type: 'boolean',
      default: true,
    },
  ],
  rules: [
    'Jeder setzt 5 Schiffe (Längen 5, 4, 3, 3, 2) auf ein 10×10-Feld.',
    'Mit Rechtsklick oder R drehst du Schiffe vor dem Platzieren.',
    'Bei einem Treffer darfst du direkt noch einmal schießen.',
    'Wer zuerst alle 17 gegnerischen Felder trifft, gewinnt den Topf.',
  ],
};

function emptyBoard() {
  return Array.from({ length: 10 }, () => Array(10).fill(null));
}

function canPlace(board, x, y, size, horizontal, noTouch) {
  for (let i = 0; i < size; i++) {
    const cx = horizontal ? x + i : x;
    const cy = horizontal ? y : y + i;
    if (cx < 0 || cy < 0 || cx >= 10 || cy >= 10) return false;
    if (board[cy][cx] !== null) return false;
    if (noTouch) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < 10 && ny < 10 && board[ny][nx] !== null) {
            return false;
          }
        }
      }
    }
  }
  return true;
}

function randomFleet(noTouch = true) {
  const board = emptyBoard();
  const ships = [];
  for (const spec of BATTLESHIP_FLEET) {
    let placed = false;
    for (let attempt = 0; attempt < 500; attempt++) {
      const horizontal = Math.random() < 0.5;
      const x = Math.floor(Math.random() * 10);
      const y = Math.floor(Math.random() * 10);
      if (canPlace(board, x, y, spec.size, horizontal, noTouch)) {
        const cells = [];
        for (let i = 0; i < spec.size; i++) {
          const cx = horizontal ? x + i : x;
          const cy = horizontal ? y : y + i;
          board[cy][cx] = spec.id;
          cells.push({ x: cx, y: cy, hit: false });
        }
        ships.push({ ...spec, x, y, horizontal, cells, sunk: false });
        placed = true;
        break;
      }
    }
    if (!placed) return randomFleet(false);
  }
  return { board, ships };
}

function validateShips(shipsInput, noTouch) {
  if (!Array.isArray(shipsInput) || shipsInput.length !== BATTLESHIP_FLEET.length) {
    return { ok: false, error: 'Es müssen genau 5 Schiffe platziert sein.' };
  }
  const board = emptyBoard();
  const ships = [];
  for (const spec of BATTLESHIP_FLEET) {
    const inp = shipsInput.find((s) => s.id === spec.id);
    if (!inp) return { ok: false, error: `Schiff fehlt: ${spec.name}` };
    const x = Number.parseInt(inp.x, 10);
    const y = Number.parseInt(inp.y, 10);
    const horizontal = Boolean(inp.horizontal);
    if (!canPlace(board, x, y, spec.size, horizontal, noTouch)) {
      return { ok: false, error: `Ungültige Position für ${spec.name}.` };
    }
    const cells = [];
    for (let i = 0; i < spec.size; i++) {
      const cx = horizontal ? x + i : x;
      const cy = horizontal ? y : y + i;
      board[cy][cx] = spec.id;
      cells.push({ x: cx, y: cy, hit: false });
    }
    ships.push({ ...spec, x, y, horizontal, cells, sunk: false });
  }
  return { ok: true, board, ships };
}

export function createState(players, options = {}) {
  const noTouch = options.noTouch !== false;
  const boards = {};
  for (const p of players) {
    boards[p.sub] = {
      ready: false,
      board: emptyBoard(),
      ships: [],
      shots: emptyBoard(), // shots received on this player's board: null | 'miss' | 'hit' | 'sunk'
      hitsTaken: 0,
    };
  }
  return {
    gameId: 'battleship',
    phase: 'setup', // setup | playing | finished
    noTouch,
    playerSubs: players.map((p) => p.sub),
    turn: players[0]?.sub || null,
    boards,
    lastShot: null,
    winnerSubs: [],
    statusText: 'Platziert eure Flotten.',
  };
}

export function getPlayerView(state, viewerSub) {
  const isPlayer = state.playerSubs.includes(viewerSub);
  const mySub = isPlayer ? viewerSub : state.playerSubs[0];
  const oppSub = state.playerSubs.find((s) => s !== mySub) || mySub;
  const mine = state.boards[mySub];
  const opp = state.boards[oppSub];

  return {
    gameId: 'battleship',
    phase: state.phase,
    noTouch: state.noTouch,
    fleet: BATTLESHIP_FLEET,
    turn: state.turn,
    isMyTurn: state.phase === 'playing' && state.turn === viewerSub,
    myReady: Boolean(mine?.ready),
    oppReady: Boolean(opp?.ready),
    myShips: isPlayer || state.phase === 'finished' ? mine?.ships || [] : [],
    myShotsReceived: mine?.shots || emptyBoard(),
    oppShotsReceived: opp?.shots || emptyBoard(),
    oppSunkShips: opp ? opp.ships.filter((s) => s.sunk || state.phase === 'finished').map((s) => ({
      id: s.id, name: s.name, size: s.size, x: s.x, y: s.y, horizontal: s.horizontal, sunk: s.sunk,
    })) : [],
    oppShipsRemaining: opp ? opp.ships.filter((s) => !s.sunk).length : BATTLESHIP_FLEET.length,
    myShipsRemaining: mine ? mine.ships.filter((s) => !s.sunk).length : BATTLESHIP_FLEET.length,
    lastShot: state.lastShot,
    winnerSubs: state.winnerSubs,
    statusText: state.statusText,
    mySub,
    oppSub,
  };
}

export function applyAction(state, playerSub, action) {
  if (!state.playerSubs.includes(playerSub)) {
    return { ok: false, error: 'Du spielst nicht in dieser Runde mit.' };
  }
  if (state.phase === 'finished') {
    return { ok: false, error: 'Das Spiel ist bereits beendet.' };
  }

  if (action.type === 'random_fleet' && state.phase === 'setup') {
    const r = randomFleet(state.noTouch);
    const b = state.boards[playerSub];
    b.board = r.board;
    b.ships = r.ships;
    return { ok: true };
  }

  if (action.type === 'place_fleet' && state.phase === 'setup') {
    const res = validateShips(action.ships, state.noTouch);
    if (!res.ok) return res;
    const b = state.boards[playerSub];
    b.board = res.board;
    b.ships = res.ships;
    b.ready = true;
    const allReady = state.playerSubs.every((s) => state.boards[s].ready);
    if (allReady) {
      state.phase = 'playing';
      state.turn = state.playerSubs[Math.floor(Math.random() * state.playerSubs.length)];
      state.statusText = 'Beide Flotten sind bereit — Feuer frei!';
    } else {
      state.statusText = 'Warte auf den Gegner beim Aufstellen…';
    }
    return { ok: true };
  }

  if (action.type === 'fire' && state.phase === 'playing') {
    if (state.turn !== playerSub) return { ok: false, error: 'Du bist nicht am Zug.' };
    const x = Number.parseInt(action.x, 10);
    const y = Number.parseInt(action.y, 10);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= 10 || y >= 10) {
      return { ok: false, error: 'Ungültige Koordinate.' };
    }
    const oppSub = state.playerSubs.find((s) => s !== playerSub);
    const opp = state.boards[oppSub];
    if (opp.shots[y][x] !== null) {
      return { ok: false, error: 'Auf dieses Feld hast du schon geschossen.' };
    }

    const shipId = opp.board[y][x];
    if (!shipId) {
      opp.shots[y][x] = 'miss';
      state.lastShot = { by: playerSub, x, y, result: 'miss', shipName: null };
      state.turn = oppSub;
      state.statusText = 'Daneben! Jetzt ist der Gegner dran.';
      return { ok: true };
    }

    opp.shots[y][x] = 'hit';
    opp.hitsTaken += 1;
    const ship = opp.ships.find((s) => s.id === shipId);
    const cell = ship.cells.find((c) => c.x === x && c.y === y);
    if (cell) cell.hit = true;

    let result = 'hit';
    if (ship.cells.every((c) => c.hit)) {
      ship.sunk = true;
      result = 'sunk';
      for (const c of ship.cells) opp.shots[c.y][c.x] = 'sunk';
    }

    state.lastShot = { by: playerSub, x, y, result, shipName: result === 'sunk' ? ship.name : null };

    if (opp.ships.every((s) => s.sunk)) {
      state.phase = 'finished';
      state.winnerSubs = [playerSub];
      state.statusText = 'Alle gegnerischen Schiffe versenkt!';
    } else if (result === 'sunk') {
      state.statusText = `Treffer! ${ship.name} versenkt — nochmal schießen!`;
    } else {
      state.statusText = 'Treffer! Du darfst nochmal schießen.';
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unbekannte Aktion.' };
}

export function botMove(state, botSub) {
  if (state.phase === 'setup') {
    const b = state.boards[botSub];
    if (!b.ready) {
      const r = randomFleet(state.noTouch);
      return { type: 'place_fleet', ships: r.ships.map((s) => ({ id: s.id, x: s.x, y: s.y, horizontal: s.horizontal })) };
    }
    return null;
  }
  if (state.phase === 'playing' && state.turn === botSub) {
    const oppSub = state.playerSubs.find((s) => s !== botSub);
    const shots = state.boards[oppSub].shots;
    // Smart hunt-and-target bot
    const targets = [];
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (shots[y][x] === 'hit') {
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < 10 && ny < 10 && shots[ny][nx] === null) {
              targets.push({ x: nx, y: ny });
            }
          }
        }
      }
    }
    if (targets.length > 0) {
      const t = targets[Math.floor(Math.random() * targets.length)];
      return { type: 'fire', x: t.x, y: t.y };
    }
    const candidates = [];
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        if (shots[y][x] === null && (x + y) % 2 === 0) candidates.push({ x, y });
      }
    }
    const pool = candidates.length > 0 ? candidates : (() => {
      const all = [];
      for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if (shots[y][x] === null) all.push({ x, y });
      return all;
    })();
    if (pool.length === 0) return null;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { type: 'fire', x: pick.x, y: pick.y };
  }
  return null;
}
