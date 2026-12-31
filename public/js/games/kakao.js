import { esc } from '../api.js';

function mugSvg(count, startTotal, accent = '#5c2d91') {
  const maxShow = Math.min(28, count);
  const ratio = Math.min(1, count / Math.max(10, startTotal * 0.65));
  let mallows = '';
  for (let i = 0; i < maxShow; i++) {
    const col = i % 7;
    const row = Math.floor(i / 7);
    const jitter = ((i * 17) % 5) - 2;
    const x = 28 + col * 11 + (row % 2) * 3;
    const y = 66 - row * 6 + jitter * 0.6 - ratio * 4;
    mallows += `<rect x="${x}" y="${y}" width="8.5" height="6.5" rx="2.5" fill="#fffaf5" stroke="#e4d5c8" stroke-width="0.9"/>`;
  }
  return `
    <svg viewBox="0 0 140 124" width="128" height="114" aria-hidden="true">
      <ellipse cx="70" cy="112" rx="46" ry="8" fill="rgba(70,35,18,0.12)"/>
      <path d="M104 60h12a12 12 0 0 1 0 24h-12" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round"/>
      <rect x="20" y="54" width="84" height="58" rx="16" fill="${accent}"/>
      <ellipse cx="62" cy="58" rx="42" ry="12" fill="#3f1e10"/>
      <ellipse cx="62" cy="60" rx="38" ry="9" fill="#6b3820"/>
      ${mallows}
      <path d="M26 70c4 22 10 30 16 32" stroke="rgba(255,255,255,0.28)" stroke-width="4" stroke-linecap="round" fill="none"/>
    </svg>
  `;
}

export function render(container, ctx) {
  const { game, sendAction, playerBySub } = ctx;
  const [pA, pB] = game.playerSubs;
  const isRematch = game.mode === 'rematch';

  const numsHtml = Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    const used = isRematch && game.usedNumbers.includes(n);
    const overClassic = !isRematch && n > game.remaining;
    const willWin = !used && (isRematch ? n >= game.remaining : n === game.remaining);
    const disabled = !game.isMyTurn || used || overClassic;
    const cls = ['kakao-num-btn'];
    if (used) cls.push('used');
    if (willWin && !disabled) cls.push('over-take');
    const sub = used
      ? 'weg'
      : willWin
      ? (n > game.remaining ? `alle ${game.remaining}` : 'Sieg!')
      : '';
    return `
      <button type="button" class="${cls.join(' ')}" data-kakao="${n}" ${disabled ? 'disabled' : ''}>
        <div>${n}</div>
        ${sub ? `<div style="font-family:Rubik,sans-serif;font-size:10.5px;font-weight:700;margin-top:2px">${sub}</div>` : ''}
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="kakao-wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="pill ${isRematch ? '' : 'gold'}">
          ${isRematch ? 'Rematch-Modus: Jede Zahl 1–10 nur 1×' : 'Klassischer Modus: Zahlen beliebig oft'}
        </span>
        <span class="pill green">Start: ${game.startTotal} Mini-Marshmallows</span>
      </div>

      <div class="kakao-arena">
        <div class="kakao-mug-card">
          ${mugSvg(game.mugs[pA] || 0, game.startTotal, '#5c2d91')}
          <strong>${esc(playerBySub(pA)?.name || 'Spieler 1')}</strong>
          <span class="mug-count">${game.mugs[pA] || 0}</span>
        </div>

        <div class="kakao-pile">
          <b>${game.remaining}</b>
          <span>übrig</span>
        </div>

        <div class="kakao-mug-card">
          ${mugSvg(game.mugs[pB] || 0, game.startTotal, '#d88c00')}
          <strong>${esc(playerBySub(pB)?.name || 'Spieler 2')}</strong>
          <span class="mug-count">${game.mugs[pB] || 0}</span>
        </div>
      </div>

      <div class="kakao-nums">${numsHtml}</div>

      ${game.history.length > 0 ? `
        <div class="kakao-history">
          ${game.history.map((h) => {
            const name = playerBySub(h.by)?.name || '?';
            const label = h.chosen > h.taken ? `${h.chosen} (→${h.taken})` : `${h.taken}`;
            return `<span class="pill">${esc(name)}: +${label}</span>`;
          }).join('')}
        </div>
      ` : ''}

      <details class="kakao-story">
        <summary style="cursor:pointer;font-weight:700">Die Geschichte hinter dem Kakao-Duell</summary>
        <p style="margin:8px 0 0">
          ${esc(ctx.room.gameMeta.story || '')}
        </p>
      </details>
    </div>
  `;

  container.querySelectorAll('[data-kakao]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendAction({ type: 'take', count: Number(btn.dataset.kakao) });
    });
  });
}
