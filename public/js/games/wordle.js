import { esc, fmtTimeMs } from '../api.js';

const ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', 'DEL'],
];

const state = { roomCode: null, buffer: '' };

function keyStates(guesses) {
  const rank = { absent: 1, present: 2, correct: 3 };
  const map = {};
  for (const g of guesses || []) {
    for (let i = 0; i < g.word.length; i++) {
      const ch = g.word[i];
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

  const len = game.wordLength || 5;
  const maxRows = game.maxAttempts || 6;
  const kStates = keyStates(game.myGuesses);

  let rowsHtml = '';
  for (let r = 0; r < maxRows; r++) {
    const g = game.myGuesses[r];
    rowsHtml += '<div class="wl-row">';
    for (let c = 0; c < len; c++) {
      if (g) {
        rowsHtml += `<div class="wl-tile ${g.eval[c]}">${esc(g.word[c] || '')}</div>`;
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

  const kbdHtml = ROWS.map((row) => `
    <div class="wl-kbd-row">
      ${row.map((k) => {
        const cls = ['wl-key'];
        if (k === 'ENTER' || k === 'DEL') cls.push('wide');
        else if (kStates[k]) cls.push(kStates[k]);
        const label = k === 'DEL' ? '⌫' : k === 'ENTER' ? 'OK' : k;
        return `<button type="button" class="${cls.join(' ')}" data-wl-key="${k}" ${game.myDone || game.phase !== 'playing' ? 'disabled' : ''}>${label}</button>`;
      }).join('')}
    </div>
  `).join('');

  container.innerHTML = `
    <div class="wl-wrap">
      <div>
        ${game.secret ? `<div class="pill gold" style="margin:0 auto 10px;display:table">Lösung: <strong>${esc(game.secret)}</strong></div>` : ''}
        <div class="wl-grid">${rowsHtml}</div>
        <div class="wl-kbd">${kbdHtml}</div>
      </div>
      <div class="wl-opp">
        <h4>Gegner live</h4>
        ${oppHtml}
        <div style="margin-top:8px;font-size:12px;color:#6b5a88">
          ${game.oppDone
            ? (game.oppSolved ? `Gelöst in ${fmtTimeMs(game.oppFinishTimeMs)}` : 'Nicht erraten')
            : `${game.oppGrid.length}/${maxRows} Versuche`}
        </div>
        ${game.myDone ? `<div style="margin-top:6px;font-size:12px;font-weight:700;color:#46207a">Du: ${game.mySolved ? fmtTimeMs(game.myFinishTimeMs) : 'Vorbei'}</div>` : ''}
      </div>
    </div>
  `;

  const submit = () => {
    if (state.buffer.length !== len) {
      notify(`Bitte gib ${len} Buchstaben ein.`, 'error');
      return;
    }
    const word = state.buffer;
    state.buffer = '';
    sendAction({ type: 'guess', word });
    render(container, ctx);
  };

  container.querySelectorAll('[data-wl-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.wlKey;
      if (k === 'DEL') {
        state.buffer = state.buffer.slice(0, -1);
        render(container, ctx);
      } else if (k === 'ENTER') {
        submit();
      } else if (state.buffer.length < len) {
        state.buffer += k;
        render(container, ctx);
      }
    });
  });
}

export function onKeyDown(e, container, ctx) {
  if (ctx.game.myDone || ctx.game.phase !== 'playing') return;
  if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
  const len = ctx.game.wordLength || 5;
  if (e.key === 'Backspace') {
    state.buffer = state.buffer.slice(0, -1);
    render(container, ctx);
  } else if (e.key === 'Enter') {
    if (state.buffer.length === len) {
      const word = state.buffer;
      state.buffer = '';
      ctx.sendAction({ type: 'guess', word });
      render(container, ctx);
    }
  } else if (/^[a-zA-Z]$/.test(e.key) && state.buffer.length < len) {
    state.buffer += e.key.toUpperCase();
    render(container, ctx);
  }
}
