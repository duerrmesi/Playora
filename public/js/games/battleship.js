import { esc } from '../api.js';

const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const localState = {
  roomCode: null,
  placed: [], // { id, name, size, x, y, horizontal }
  selectedId: 'carrier',
  horizontal: true,
  hover: null,
};

function canPlaceLocal(placed, ignoreId, x, y, size, horizontal, noTouch) {
  const occupied = new Set();
  for (const s of placed) {
    if (s.id === ignoreId) continue;
    for (let i = 0; i < s.size; i++) {
      occupied.add(`${s.horizontal ? s.x + i : s.x},${s.horizontal ? s.y : s.y + i}`);
    }
  }
  for (let i = 0; i < size; i++) {
    const cx = horizontal ? x + i : x;
    const cy = horizontal ? y : y + i;
    if (cx < 0 || cy < 0 || cx >= 10 || cy >= 10) return false;
    if (occupied.has(`${cx},${cy}`)) return false;
    if (noTouch) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (occupied.has(`${cx + dx},${cy + dy}`)) return false;
        }
      }
    }
  }
  return true;
}

function randomizeLocal(fleet, noTouch) {
  const placed = [];
  for (const spec of fleet) {
    let ok = false;
    for (let i = 0; i < 400; i++) {
      const h = Math.random() < 0.5;
      const x = Math.floor(Math.random() * 10);
      const y = Math.floor(Math.random() * 10);
      if (canPlaceLocal(placed, null, x, y, spec.size, h, noTouch)) {
        placed.push({ ...spec, x, y, horizontal: h });
        ok = true;
        break;
      }
    }
    if (!ok) return randomizeLocal(fleet, false);
  }
  return placed;
}

export function render(container, ctx) {
  const { room, game, sendAction, notify } = ctx;
  if (localState.roomCode !== room.code) {
    localState.roomCode = room.code;
    localState.placed = game.myReady
      ? game.myShips.map((s) => ({ id: s.id, name: s.name, size: s.size, x: s.x, y: s.y, horizontal: s.horizontal }))
      : randomizeLocal(game.fleet, game.noTouch);
    localState.selectedId = game.fleet[0].id;
    localState.horizontal = true;
    localState.hover = null;
  }

  const shipMap = (ships) => {
    const m = new Set();
    for (const s of ships || []) {
      for (let i = 0; i < s.size; i++) {
        m.add(`${s.horizontal ? s.x + i : s.x},${s.horizontal ? s.y : s.y + i}`);
      }
    }
    return m;
  };

  if (game.phase === 'setup') {
    const mineSet = shipMap(localState.placed);
    const activeSpec = game.fleet.find((f) => f.id === localState.selectedId) || game.fleet[0];

    let gridHtml = `<div class="bs-coord"></div>`;
    for (const col of COLS) gridHtml += `<div class="bs-coord">${col}</div>`;
    for (let y = 0; y < 10; y++) {
      gridHtml += `<div class="bs-coord">${y + 1}</div>`;
      for (let x = 0; x < 10; x++) {
        const hasShip = mineSet.has(`${x},${y}`);
        gridHtml += `<button type="button" class="bs-cell ${hasShip ? 'ship' : ''}" data-x="${x}" data-y="${y}" ${game.myReady ? 'disabled' : ''}></button>`;
      }
    }

    container.innerHTML = `
      <div class="bs-fleet-bar">
        ${game.fleet.map((f) => {
          const isPlaced = localState.placed.some((p) => p.id === f.id);
          const isSel = localState.selectedId === f.id && !game.myReady;
          return `<button type="button" class="bs-ship-chip ${isSel ? 'selected' : isPlaced ? 'placed' : ''}" data-ship="${f.id}" ${game.myReady ? 'disabled' : ''}>${esc(f.name)} (${f.size})</button>`;
        }).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn btn-soft btn-sm" id="bs-rotate" ${game.myReady ? 'disabled' : ''}>Ausrichtung: ${localState.horizontal ? 'Waagerecht' : 'Senkrecht'} (R)</button>
        <button type="button" class="btn btn-soft btn-sm" id="bs-random" ${game.myReady ? 'disabled' : ''}>Zufällig verteilen</button>
        <button type="button" class="btn btn-primary btn-sm" id="bs-confirm" ${game.myReady || localState.placed.length !== game.fleet.length ? 'disabled' : ''}>${game.myReady ? 'Flotte bestätigt — warte…' : 'Flotte bestätigen'}</button>
      </div>
      <div class="bs-board-col" style="max-width:380px">
        <h4><span>Deine Flotte</span><span class="pill">${game.oppReady ? 'Gegner bereit' : 'Gegner stellt auf'}</span></h4>
        <div class="bs-grid" id="bs-setup-grid">${gridHtml}</div>
      </div>
    `;

    const setupGrid = container.querySelector('#bs-setup-grid');
    container.querySelectorAll('[data-ship]').forEach((btn) => {
      btn.addEventListener('click', () => {
        localState.selectedId = btn.dataset.ship;
        render(container, ctx);
      });
    });
    container.querySelector('#bs-rotate')?.addEventListener('click', () => {
      localState.horizontal = !localState.horizontal;
      render(container, ctx);
    });
    container.querySelector('#bs-random')?.addEventListener('click', () => {
      localState.placed = randomizeLocal(game.fleet, game.noTouch);
      render(container, ctx);
    });
    container.querySelector('#bs-confirm')?.addEventListener('click', () => {
      if (localState.placed.length !== game.fleet.length) {
        notify('Bitte platziere erst alle 5 Schiffe.', 'error');
        return;
      }
      sendAction({
        type: 'place_fleet',
        ships: localState.placed.map((s) => ({ id: s.id, x: s.x, y: s.y, horizontal: s.horizontal })),
      });
    });

    if (!game.myReady && setupGrid) {
      setupGrid.querySelectorAll('.bs-cell').forEach((cell) => {
        const x = Number(cell.dataset.x);
        const y = Number(cell.dataset.y);
        cell.addEventListener('mouseenter', () => {
          setupGrid.querySelectorAll('.preview-ok,.preview-bad').forEach((el) => el.classList.remove('preview-ok', 'preview-bad'));
          const ok = canPlaceLocal(localState.placed, activeSpec.id, x, y, activeSpec.size, localState.horizontal, game.noTouch);
          for (let i = 0; i < activeSpec.size; i++) {
            const cx = localState.horizontal ? x + i : x;
            const cy = localState.horizontal ? y : y + i;
            if (cx >= 0 && cy >= 0 && cx < 10 && cy < 10) {
              setupGrid.querySelector(`.bs-cell[data-x="${cx}"][data-y="${cy}"]`)?.classList.add(ok ? 'preview-ok' : 'preview-bad');
            }
          }
        });
        cell.addEventListener('click', () => {
          const ok = canPlaceLocal(localState.placed, activeSpec.id, x, y, activeSpec.size, localState.horizontal, game.noTouch);
          if (!ok) {
            notify(game.noTouch ? 'Dort passt das Schiff nicht (Abstandsregel aktiv).' : 'Dort passt das Schiff nicht hin.', 'error');
            return;
          }
          localState.placed = localState.placed.filter((p) => p.id !== activeSpec.id);
          localState.placed.push({ ...activeSpec, x, y, horizontal: localState.horizontal });
          const nextIdx = (game.fleet.findIndex((f) => f.id === activeSpec.id) + 1) % game.fleet.length;
          localState.selectedId = game.fleet[nextIdx].id;
          render(container, ctx);
        });
      });
      setupGrid.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        localState.horizontal = !localState.horizontal;
        render(container, ctx);
      });
    }
    return;
  }

  // Playing or Finished phase
  const myShipCells = shipMap(game.myShips);
  const oppRevealedCells = shipMap(game.oppSunkShips);

  const buildGrid = (shots, shipsSet, interactive) => {
    let h = `<div class="bs-coord"></div>`;
    for (const c of COLS) h += `<div class="bs-coord">${c}</div>`;
    for (let y = 0; y < 10; y++) {
      h += `<div class="bs-coord">${y + 1}</div>`;
      for (let x = 0; x < 10; x++) {
        const s = shots[y]?.[x];
        const cls = ['bs-cell'];
        if (shipsSet.has(`${x},${y}`)) cls.push('ship');
        if (s === 'miss') cls.push('miss');
        if (s === 'hit') cls.push('hit');
        if (s === 'sunk') cls.push('sunk');
        const disabled = !interactive || !game.isMyTurn || s !== null;
        h += `<button type="button" class="${cls.join(' ')}" data-fire-x="${x}" data-fire-y="${y}" ${disabled ? 'disabled' : ''}></button>`;
      }
    }
    return h;
  };

  container.innerHTML = `
    <div class="bs-wrap">
      <div class="bs-board-col">
        <h4><span>Dein Feld</span><span class="pill">${game.myShipsRemaining} übrig</span></h4>
        <div class="bs-grid">${buildGrid(game.myShotsReceived, myShipCells, false)}</div>
      </div>
      <div class="bs-board-col">
        <h4><span>Gegner</span><span class="pill ${game.isMyTurn ? 'gold' : ''}">${game.oppShipsRemaining} übrig</span></h4>
        <div class="bs-grid" id="bs-enemy-grid">${buildGrid(game.oppShotsReceived, oppRevealedCells, game.phase === 'playing')}</div>
      </div>
    </div>
  `;

  container.querySelectorAll('#bs-enemy-grid .bs-cell:not(:disabled)').forEach((cell) => {
    cell.addEventListener('click', () => {
      sendAction({
        type: 'fire',
        x: Number(cell.dataset.fireX),
        y: Number(cell.dataset.fireY),
      });
    });
  });
}

export function onKeyDown(e, container, ctx) {
  if (ctx.game.phase === 'setup' && (e.key === 'r' || e.key === 'R')) {
    localState.horizontal = !localState.horizontal;
    render(container, ctx);
  }
}
