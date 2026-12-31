import { esc, fmtTimeMs } from '../api.js';

const state = { roomCode: null, buffer: '' };

function keyStates(guesses) {
  const rank = { absent: 1, present: 2, correct: 3 };
  const map = {};
  for (const g of guesses || []) {
    for (let i = 0; i < g.code.length; i++) {
      const ch = g.code[i];
      const st = g.eval[i];
      if (!map[ch] || rank[st] > rank[map[ch]]) map[ch] = st;
    }
  }
  return map;
}

export function render(container, ctx) {
  const { room, game, sendAction, notify } = ctx;
  if (state.roomCode !== room.code) {
    state.roomCode = room.code;
    state.buffer = '';
  }

  const len = game.digits || 4;
  const maxRows = game.maxAttempts || 7;
  const kStates = keyStates(game.myGuesses);

  let rowsHtml = '';
  for (let r = 0; r < maxRows; r++) {
    const g = game.myGuesses[r];
    rowsHtml += '<div class="wl-row">';
    for (let c = 0; c < len; c++) {
      if (g) {
        rowsHtml += `<div class="wl-tile ${g.eval[c]}">${esc(g.code[c] || '')}</div>`;
      } else if (r === game.myGuesses.length && !game.myDone && game.phase === 'playing') {
        const ch = state.buffer[c] || '';
        rowsHtml += `<div class="wl-tile ${ch ? 'filled' : ''}">${esc(ch)}</div>`;
      } else {
        rowsHtml += `<div class="wl-tile"></div>`;
      }
    }
    rowsHtml += '</div>';
  }

  let oppHtml = '';
  for (let r = 0; r < maxRows; r++) {
    const ev = game.oppGrid[r];
    oppHtml += '<div class="wl-mini-row">';
    for (let c = 0; c < len; c++) {
      oppHtml += `<div class="wl-mini-tile ${ev ? ev[c] : ''}"></div>`;
    }
    oppHtml += '</div>';
  }

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'DEL', '0', 'ENTER'];
  const padHtml = `
    <div style="display:grid;grid-template-columns:repeat(3,64px);gap:6px;justify-content:center">
      ${digits.map((k) => {
        const cls = ['wl-key'];
        if (kStates[k]) cls.push(kStates[k]);
        const label = k === 'DEL' ? '⌫' : k === 'ENTER' ? 'OK' : k;
        return `<button type="button" class="${cls.join(' ')}" style="height:44px;font-size:17px" data-cb-key="${k}" ${game.myDone || game.phase !== 'playing' ? 'disabled' : ''}>${label}</button>`;
      }).join('')}
    </div>
  `;

  container.innerHTML = `
    <div class="wl-wrap">
      <div>
        <div style="text-align:center;margin-bottom:8px;font-size:12.5px;color:#6b5a88">
          ${game.allowRepeat ? 'Doppelte Ziffern erlaubt' : 'Jede Ziffer nur einmal'}
        </div>
        ${game.secret ? `<div class="pill gold" style="margin:0 auto 10px;display:table">Geheimcode: <strong>${esc(game.secret)}</strong></div>` : ''}
        <div class="wl-grid">${rowsHtml}</div>
        ${padHtml}
      </div>
      <div class="wl-opp">
        <h4>Gegner live</h4>
        ${oppHtml}
        <div style="margin-top:8px;font-size:12px;color:#6b5a88">
          ${game.oppDone
            ? (game.oppSolved ? `Gelöst in ${fmtTimeMs(game.oppFinishTimeMs)}` : 'Nicht geknackt')
            : `${game.oppGrid.length}/${maxRows} Versuche`}
        </div>
      </div>
    </div>
  `;

  const submit = () => {
    if (state.buffer.length !== len) {
      notify(`Bitte gib ${len} Ziffern ein.`, 'error');
      return;
    }
    if (!game.allowRepeat && new Set(state.buffer).size !== state.buffer.length) {
      notify('Jede Ziffer darf nur einmal vorkommen.', 'error');
      return;
    }
    const code = state.buffer;
    state.buffer = '';
    sendAction({ type: 'guess', code });
    render(container, ctx);
  };

  container.querySelectorAll('[data-cb-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.cbKey;
      if (k === 'DEL') {
        state.buffer = state.buffer.slice(0, -1);
        render(container, ctx);
      } else if (k === 'ENTER') {
        submit();
      } else if (state.buffer.length < len) {
        if (!game.allowRepeat && state.buffer.includes(k)) {
          notify('Ziffer schon verwendet.', 'error');
          return;
        }
        state.buffer += k;
        render(container, ctx);
      }
    });
  });
}

export function onKeyDown(e, container, ctx) {
  if (ctx.game.myDone || ctx.game.phase !== 'playing') return;
  if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
  const len = ctx.game.digits || 4;
  if (e.key === 'Backspace') {
    state.buffer = state.buffer.slice(0, -1);
    render(container, ctx);
  } else if (e.key === 'Enter') {
    if (state.buffer.length === len) {
      const code = state.buffer;
      state.buffer = '';
      ctx.sendAction({ type: 'guess', code });
      render(container, ctx);
    }
  } else if (/^[0-9]$/.test(e.key) && state.buffer.length < len) {
    if (!ctx.game.allowRepeat && state.buffer.includes(e.key)) return;
    state.buffer += e.key;
    render(container, ctx);
  }
}
