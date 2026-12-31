import { esc } from '../api.js';

export function render(container, ctx) {
  const { game, sendAction, playerBySub } = ctx;
  const cx = 210;
  const cy = 190;
  const R = 140;
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 6;
    return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, label: i + 1 };
  });

  const colorOf = (sub) => (game.colors[sub] === 'gold' ? '#e59f00' : '#5c2d91');
  const triSet = new Set(game.losingTriangle || []);
  const [pA, pB] = game.playerSubs;

  let edgesSvg = '';
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      const key = `${i}-${j}`;
      const owner = game.edges[key];
      const isTri = triSet.has(key);
      const isLast = game.lastEdge === key;
      const p1 = pts[i];
      const p2 = pts[j];
      if (owner) {
        const stroke = isTri ? '#d00307' : colorOf(owner);
        edgesSvg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${stroke}" stroke-width="${isTri ? 9 : isLast ? 7 : 5.5}" stroke-linecap="round"/>`;
      } else {
        edgesSvg += `
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="#dfd7ec" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 5"/>
          ${game.isMyTurn ? `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="transparent" stroke-width="18" style="cursor:pointer" data-sim="${i}-${j}"/>` : ''}
        `;
      }
    }
  }

  const nodesSvg = pts.map((p) => `
    <circle cx="${p.x}" cy="${p.y}" r="14" fill="#22104a" stroke="#fff" stroke-width="3"/>
    <text x="${p.x}" y="${p.y + 5}" text-anchor="middle" fill="#ffd043" font-family="Baloo 2, sans-serif" font-weight="800" font-size="14">${p.label}</text>
  `).join('');

  container.innerHTML = `
    <div style="display:flex;justify-content:center;gap:12px;margin-bottom:10px;flex-wrap:wrap">
      <span class="pill">${esc(playerBySub(pA)?.name || 'Lila')} · Lila</span>
      <span class="pill gold">${esc(playerBySub(pB)?.name || 'Gold')} · Gold</span>
    </div>
    <p style="text-align:center;margin:0 0 12px;font-size:13px;color:#6b5a88">
      Achtung: Wer ein komplettes Dreieck in seiner <strong>eigenen</strong> Farbe bildet, verliert sofort!
    </p>
    <div class="svg-stage">
      <svg viewBox="0 0 420 380" width="420" style="touch-action:manipulation">
        ${edgesSvg}
        ${nodesSvg}
      </svg>
    </div>
  `;

  container.querySelectorAll('[data-sim]').forEach((el) => {
    const visual = el.previousElementSibling;
    el.addEventListener('mouseenter', () => {
      visual?.setAttribute('stroke', '#5c2d91');
      visual?.setAttribute('stroke-width', '6');
      visual?.removeAttribute('stroke-dasharray');
    });
    el.addEventListener('mouseleave', () => {
      visual?.setAttribute('stroke', '#dfd7ec');
      visual?.setAttribute('stroke-width', '4');
      visual?.setAttribute('stroke-dasharray', '6 5');
    });
    el.addEventListener('click', () => {
      const [a, b] = el.dataset.sim.split('-').map(Number);
      sendAction({ type: 'color', a, b });
    });
  });
}
