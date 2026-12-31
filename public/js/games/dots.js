import { esc } from '../api.js';

export function render(container, ctx) {
  const { game, sendAction, playerBySub } = ctx;
  const s = game.size;
  const step = 64;
  const pad = 34;
  const dim = pad * 2 + s * step;
  const [pA, pB] = game.playerSubs;

  const colorOf = (sub) => (game.colors[sub] === 'gold' ? '#e59f00' : '#5c2d91');
  const fillOf = (sub) => (game.colors[sub] === 'gold' ? '#fff0bd' : '#eadcf9');

  let boxesSvg = '';
  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) {
      const owner = game.boxes[r][c];
      if (!owner) continue;
      const x = pad + c * step;
      const y = pad + r * step;
      const name = playerBySub(owner)?.name || '?';
      boxesSvg += `
        <rect x="${x + 4}" y="${y + 4}" width="${step - 8}" height="${step - 8}" rx="8" fill="${fillOf(owner)}"/>
        <text x="${x + step / 2}" y="${y + step / 2 + 6}" text-anchor="middle" font-family="Baloo 2, sans-serif" font-weight="800" font-size="18" fill="${colorOf(owner)}">${esc(name.slice(0, 2).toUpperCase())}</text>
      `;
    }
  }

  let edgesSvg = '';
  for (let r = 0; r <= s; r++) {
    for (let c = 0; c < s; c++) {
      const owner = game.hLines[r][c];
      const x1 = pad + c * step;
      const y1 = pad + r * step;
      const x2 = x1 + step;
      const isLast = game.lastEdge && game.lastEdge.orientation === 'h' && game.lastEdge.r === r && game.lastEdge.c === c;
      if (owner) {
        edgesSvg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y1}" stroke="${colorOf(owner)}" stroke-width="${isLast ? 8 : 6}" stroke-linecap="round"/>`;
      } else {
        edgesSvg += `
          <line class="dots-hit" x1="${x1 + 8}" y1="${y1}" x2="${x2 - 8}" y2="${y1}" stroke="#e3daf1" stroke-width="5" stroke-linecap="round"/>
          ${game.isMyTurn ? `<line x1="${x1 + 4}" y1="${y1}" x2="${x2 - 4}" y2="${y1}" stroke="transparent" stroke-width="22" style="cursor:pointer" data-edge="h:${r}:${c}"/>` : ''}
        `;
      }
    }
  }

  for (let r = 0; r < s; r++) {
    for (let c = 0; c <= s; c++) {
      const owner = game.vLines[r][c];
      const x1 = pad + c * step;
      const y1 = pad + r * step;
      const y2 = y1 + step;
      const isLast = game.lastEdge && game.lastEdge.orientation === 'v' && game.lastEdge.r === r && game.lastEdge.c === c;
      if (owner) {
        edgesSvg += `<line x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="${colorOf(owner)}" stroke-width="${isLast ? 8 : 6}" stroke-linecap="round"/>`;
      } else {
        edgesSvg += `
          <line x1="${x1}" y1="${y1 + 8}" x2="${x1}" y2="${y2 - 8}" stroke="#e3daf1" stroke-width="5" stroke-linecap="round"/>
          ${game.isMyTurn ? `<line x1="${x1}" y1="${y1 + 4}" x2="${x1}" y2="${y2 - 4}" stroke="transparent" stroke-width="22" style="cursor:pointer" data-edge="v:${r}:${c}"/>` : ''}
        `;
      }
    }
  }

  let dotsSvg = '';
  for (let r = 0; r <= s; r++) {
    for (let c = 0; c <= s; c++) {
      dotsSvg += `<circle cx="${pad + c * step}" cy="${pad + r * step}" r="6.5" fill="#22104a"/>`;
    }
  }

  container.innerHTML = `
    <div style="display:flex;justify-content:center;gap:12px;margin-bottom:12px;flex-wrap:wrap">
      <span class="pill">${esc(playerBySub(pA)?.name || 'Lila')}: <strong>${game.scores[pA] || 0}</strong></span>
      <span class="pill gold">${esc(playerBySub(pB)?.name || 'Gold')}: <strong>${game.scores[pB] || 0}</strong></span>
    </div>
    <div class="svg-stage">
      <svg viewBox="0 0 ${dim} ${dim}" width="${Math.min(440, dim)}" style="touch-action:manipulation">
        ${boxesSvg}
        ${edgesSvg}
        ${dotsSvg}
      </svg>
    </div>
  `;

  container.querySelectorAll('[data-edge]').forEach((el) => {
    const line = el.previousElementSibling;
    el.addEventListener('mouseenter', () => {
      line?.setAttribute('stroke', '#5c2d91');
      line?.setAttribute('stroke-opacity', '0.5');
    });
    el.addEventListener('mouseleave', () => {
      line?.setAttribute('stroke', '#e3daf1');
      line?.removeAttribute('stroke-opacity');
    });
    el.addEventListener('click', () => {
      const [orientation, r, c] = el.dataset.edge.split(':');
      sendAction({ type: 'edge', orientation, r: Number(r), c: Number(c) });
    });
  });
}
