import { esc } from '../api.js';

export function render(container, ctx) {
  const { game, sendAction, notify } = ctx;
  const role = game.myRole || { team: 'spectator', kind: 'spectator' };
  const isMyTeam = role.team === game.turnTeam;
  const canClue = game.phase === 'playing' && isMyTeam && game.turnStep === 'clue' && (role.kind === 'spymaster' || role.kind === 'both');
  const canGuess = game.phase === 'playing' && isMyTeam && game.turnStep === 'guess' && (role.kind === 'operative' || role.kind === 'both');
  const roleLabel =
    role.kind === 'spymaster'
      ? 'Geheimdienstchef'
      : role.kind === 'operative'
      ? 'Ermittler'
      : role.kind === 'both'
      ? 'Chef & Ermittler'
      : 'Zuschauer';

  const cardsHtml = game.cards.map((c) => {
    const cls = ['cn-card'];
    if (c.revealed) {
      cls.push('revealed', `role-${c.role}`);
    } else if (c.role && c.role !== 'hidden') {
      cls.push(`key-${c.role}`);
    }
    return `<button type="button" class="${cls.join(' ')}" data-cn-idx="${c.idx}" ${!canGuess || c.revealed ? 'disabled' : ''}>${esc(c.word)}</button>`;
  }).join('');

  container.innerHTML = `
    <div class="cn-header">
      <div class="cn-score">
        <span class="pill">Team Lila: ${game.violetLeft}</span>
        <span class="pill gold">Team Gold: ${game.goldLeft}</span>
      </div>
      <div class="pill ${role.team === 'gold' ? 'gold' : ''}">
        Deine Rolle: ${esc(roleLabel)} (${role.team === 'violet' ? 'Lila' : role.team === 'gold' ? 'Gold' : 'Gast'})
      </div>
    </div>

    ${game.currentClue ? `
      <div style="margin-bottom:12px;padding:10px 14px;border-radius:12px;background:#fff;border:2px solid #5c2d91;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>Aktueller Hinweis: <strong style="font-size:18px;color:#22104a">${esc(game.currentClue.word)}</strong> <span class="pill gold">${game.currentClue.count}</span></div>
        <div style="font-size:12.5px;color:#6b5a88">Noch ${game.guessesLeft} Tipp${game.guessesLeft === 1 ? '' : 's'}</div>
      </div>
    ` : ''}

    <div class="cn-grid">${cardsHtml}</div>

    ${canClue ? `
      <form class="cn-clue-bar" id="cn-clue-form">
        <input class="input" id="cn-clue-word" type="text" placeholder="Ein Hinweiswort…" maxlength="24" required style="flex:1;min-width:160px">
        <select class="input" id="cn-clue-count" style="width:90px">
          ${[1, 2, 3, 4, 5, 6, 0].map((n) => `<option value="${n}">${n}</option>`).join('')}
        </select>
        <button type="submit" class="btn btn-primary">Hinweis geben</button>
      </form>
    ` : ''}

    ${canGuess ? `
      <div class="cn-clue-bar">
        <button type="button" class="btn btn-soft" id="cn-pass">Zug beenden (Passen)</button>
      </div>
    ` : ''}

    ${game.clueLog.length > 0 ? `
      <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:6px">
        ${game.clueLog.slice(-8).map((cl) => `<span class="pill ${cl.team === 'gold' ? 'gold' : ''}">${esc(cl.word)} · ${cl.count}</span>`).join('')}
      </div>
    ` : ''}
  `;

  container.querySelectorAll('[data-cn-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendAction({ type: 'guess', idx: Number(btn.dataset.cnIdx) });
    });
  });

  container.querySelector('#cn-clue-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const word = container.querySelector('#cn-clue-word').value.trim();
    const count = Number(container.querySelector('#cn-clue-count').value);
    if (!word) {
      notify('Gib ein Hinweiswort ein.', 'error');
      return;
    }
    sendAction({ type: 'clue', word, count });
  });

  container.querySelector('#cn-pass')?.addEventListener('click', () => {
    sendAction({ type: 'pass' });
  });
}
