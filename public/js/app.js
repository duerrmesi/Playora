import { icon } from './icons.js';
import { renderAvatarInto, renderHeadHtml } from './avatar.js';
import { fmtMoney, esc, apiJson } from './api.js';
import { ArenaSocket } from './ws.js';
import { StaticArenaBackend } from './staticBackend.js';
import { drawHeroArenaCanvas } from './heroArt.js';
import { GAME_VIEWS } from './games/index.js';

let staticBackend = null;

const app = {
  site: null,
  player: null,
  games: [],
  rooms: [],
  stats: { openTables: 0, playingTables: 0, connectedClients: 0 },
  server: { online: true, players: 0, simulated: true },
  news: { items: [], simulated: true },

  view: 'overview', // overview | games | game:<id> | room | rules | news | privacy
  selectedStage: 'games', // open | games | bot
  activeRoom: null,
  socket: null,
  roomKeyHandler: null,
};

const $ = (sel) => document.querySelector(sel);

function toast(msg, kind = 'info') {
  const stack = $('#toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function openModal(html, onBind) {
  const backdrop = $('#modal-backdrop');
  const body = $('#modal-body');
  body.innerHTML = html;
  backdrop.classList.remove('hidden');
  onBind?.(body);
}

function closeModal() {
  $('#modal-backdrop').classList.add('hidden');
  $('#modal-body').innerHTML = '';
}

function setHeader(title, subtitle) {
  $('#page-title').textContent = title;
  $('#page-subtitle').textContent = subtitle;
}

function updateTopAndSideActive() {
  document.querySelectorAll('.top-link').forEach((btn) => {
    const target = btn.dataset.nav;
    const isActive =
      (target === 'overview' && app.view === 'overview') ||
      (target === 'games' && (app.view === 'games' || app.view.startsWith('game:'))) ||
      target === app.view;
    btn.classList.toggle('active', isActive);
  });

  document.querySelectorAll('.side-item').forEach((btn) => {
    const target = btn.dataset.side;
    btn.classList.toggle('active', target === app.view);
  });
}

function renderProfile() {
  const name = app.player?.name || 'Gast';
  $('#profile-name').textContent = name;
  renderAvatarInto($('#profile-avatar'), name, false, Boolean(app.site?.externalAvatars));

  const chip = $('#profile-mode-chip');
  if (app.player?.mode === 'live' && !app.player?.simulated) {
    chip.textContent = 'Live · HugoAuth';
    chip.classList.add('live');
  } else if (app.player) {
    chip.textContent = app.player.simulated ? 'Testmodus (Demo)' : 'Testmodus (Spielgeld)';
    chip.classList.remove('live');
  } else {
    chip.textContent = app.site?.isSimulator ? 'Testmodus' : 'Nicht angemeldet';
    chip.classList.remove('live');
  }

  const authBtn = $('#btn-side-auth');
  if (app.player) {
    authBtn.textContent = 'Abmelden';
    authBtn.classList.remove('login-state');
  } else {
    authBtn.textContent = 'Mit HugoAuth anmelden';
    authBtn.classList.add('login-state');
  }
}

function renderSidebar() {
  const nav = $('#side-nav');
  const openCount = app.rooms.filter((r) => r.status === 'waiting').length;

  nav.innerHTML = `
    <button type="button" class="side-item" data-side="overview">
      <span class="side-icon">${icon('compass')}</span>
      <span>Übersicht</span>
      ${openCount > 0 ? `<span class="side-badge">${openCount}</span>` : ''}
    </button>
    <button type="button" class="side-item" data-side="games">
      <span class="side-icon">${icon('grid')}</span>
      <span>Alle Spiele</span>
    </button>

    <div class="side-label">Spiele</div>
    ${app.games.map((g) => `
      <button type="button" class="side-item" data-side="game:${g.id}">
        <span class="side-icon">${icon(g.id)}</span>
        <span>${esc(g.name)}</span>
      </button>
    `).join('')}

    <div class="side-label">Infos</div>
    <button type="button" class="side-item" data-side="rules">
      <span class="side-icon">${icon('scroll')}</span>
      <span>Regeln &amp; Gebühren</span>
    </button>
    <button type="button" class="side-item" data-side="news">
      <span class="side-icon">${icon('news')}</span>
      <span>Server-News</span>
    </button>
    <a class="side-item" href="./datenschutz.html" style="text-decoration:none">
      <span class="side-icon">${icon('shield')}</span>
      <span>Datenschutz</span>
    </a>
    <a class="side-item" href="./impressum.html" style="text-decoration:none">
      <span class="side-icon">${icon('scroll')}</span>
      <span>Impressum</span>
    </a>
  `;

  nav.querySelectorAll('[data-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.side;
      if (app.activeRoom && target !== 'room') {
        // Keep room open server-side only if playing; leave cleanly if browsing lobby
        if (app.activeRoom.status === 'waiting' || app.activeRoom.status === 'finished' || app.activeRoom.status === 'refunded') {
          app.socket?.send({ type: 'leave_room' });
          app.activeRoom = null;
        }
      }
      navigate(target);
    });
  });

  updateTopAndSideActive();
}

function navigate(view) {
  app.view = view;
  if (view !== 'room' && app.roomKeyHandler) {
    window.removeEventListener('keydown', app.roomKeyHandler);
    app.roomKeyHandler = null;
  }
  renderMain();
  updateTopAndSideActive();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAuthModal() {
  const isSim = Boolean(app.site?.isSimulator || !app.site?.oauthConfigured);
  const canDemo = !(app.site?.oauthConfigured && app.site?.mode === 'live');
  openModal(`
    <h2>Anmelden mit HugoAuth</h2>
    <p style="margin:0 0 10px;font-size:14px;color:#4b3a69">
      Ein Klick, kein Code per <span class="inline-code">/msg</span>. Wir bekommen nur deinen Minecraft-Namen, deine UUID und ob du Java oder Bedrock spielst.
    </p>
    <div class="hugoauth-wrap">
      <div class="hugoauth-box">
        <a class="hugoauth" href="${staticBackend ? 'https://www.hugosmp.net/websites/' : '/auth/login'}" ${staticBackend ? 'target="_blank" rel="noopener"' : ''}><i></i><b>Mit HugoAuth anmelden</b></a>
        <a class="hugoauth-by" href="https://www.hugosmp.net" target="_blank" rel="nofollow noopener">Ein Dienst von <b>HugoSMP.net</b></a>
      </div>
    </div>
    ${staticBackend ? `<p style="margin:6px 0 0;font-size:12.5px;color:#6b5a88;text-align:center">Auf GitHub Pages läuft die statische Vorschau ohne Server — nutze unten den Testnamen zum Ausprobieren. Für den echten HugoAuth-Login bitte den Node.js-Server (<code>server.js</code>) hosten.</p>` : ''}
    ${canDemo ? `
      <div style="border-top:1.5px solid #e6daf6;margin-top:14px;padding-top:14px">
        <div class="pill gold" style="margin-bottom:8px">${isSim ? 'Lokaler Testmodus aktiv' : 'Test-Anmeldung verfügbar'}</div>
        <p style="margin:0 0 10px;font-size:13px;color:#6b5a88">
          ${isSim
            ? 'In .env sind noch keine HugoAuth-Schlüssel hinterlegt. Teste alle 8 Spiele und HugoPay-Töpfe direkt mit einem Testnamen (in zwei Tabs auch gegeneinander!).'
            : 'Für schnelle lokale Tests ohne Redirect:'}
        </p>
        <form id="demo-login-form" style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="input" id="demo-mc-name" type="text" placeholder="Minecraft-Name (z.B. duerrmecraft)" value="${esc(app.player?.name || 'duerrmecraft')}" maxlength="16" required style="flex:1;min-width:170px">
          <select class="input" id="demo-mc-edition" style="width:112px">
            <option value="java">Java</option>
            <option value="bedrock">Bedrock</option>
          </select>
          <button type="submit" class="btn btn-primary">Testen</button>
        </form>
      </div>
    ` : ''}
  `, (body) => {
    body.querySelector('#demo-login-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const name = body.querySelector('#demo-mc-name').value.trim();
      const edition = body.querySelector('#demo-mc-edition').value;
      try {
        const res = staticBackend
          ? staticBackend.demoLogin(name, edition)
          : await apiJson('/api/auth/demo-login', { method: 'POST', body: { name, edition } });
        app.player = res.player;
        app.socket?.send({ type: 'refresh_auth' });
        closeModal();
        renderProfile();
        renderMain();
        toast(`Angemeldet als ${res.player.name} (Testmodus)`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

function renderGameOptionsFields(game, prefix = 'opt') {
  if (!game.optionSchema || game.optionSchema.length === 0) return '';
  return game.optionSchema.map((opt) => {
    if (opt.type === 'boolean') {
      return `
        <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;cursor:pointer;margin-top:4px">
          <input type="checkbox" data-opt-key="${opt.key}" data-opt-type="bool" ${opt.default ? 'checked' : ''}>
          <span>${esc(opt.label)}</span>
        </label>
      `;
    }
    return `
      <div class="form-group">
        <label for="${prefix}-${opt.key}">${esc(opt.label)}</label>
        <select class="input" id="${prefix}-${opt.key}" data-opt-key="${opt.key}" data-opt-type="select">
          ${opt.choices.map((c) => `<option value="${esc(c.value)}" ${c.value === opt.default ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </div>
    `;
  }).join('');
}

function openCreateModal(defaultGameId = 'kakao', defaultWithBot = false) {
  if (!app.player) {
    toast('Melde dich kurz an, um einen Tisch zu erstellen.', 'info');
    openAuthModal();
    return;
  }

  const game = app.games.find((g) => g.id === defaultGameId) || app.games[0];
  const presets = [1000, 5000, 25000, 100000, 500000, 1000000];

  openModal(`
    <h2>Neuen Tisch eröffnen</h2>
    <p style="margin:0 0 10px;font-size:13.5px;color:#6b5a88">
      Lege Spiel, Einsatz und Modus fest. Alle Einsätze landen in einem eigenen HugoPay-Topf.
    </p>
    <form id="create-room-form">
      <div class="form-group">
        <label for="cr-game">Spiel</label>
        <select class="input" id="cr-game">
          ${app.games.map((g) => `<option value="${g.id}" ${g.id === game.id ? 'selected' : ''}>${esc(g.name)} — ${esc(g.tagline)}</option>`).join('')}
        </select>
      </div>

      <div id="cr-options">${renderGameOptionsFields(game)}</div>

      <div class="form-group">
        <label for="cr-stake">Einsatz pro Spieler (mind. ${fmtMoney(app.site.minStake)})</label>
        <input class="input" id="cr-stake" type="number" min="${app.site.minStake}" max="${app.site.maxStake}" step="1000" value="10000" required>
        <div class="stake-presets">
          ${presets.map((p) => `<button type="button" class="btn btn-soft btn-sm" data-preset="${p}">${p >= 1000000 ? `${p / 1000000} Mio` : `${p / 1000}k`}</button>`).join('')}
        </div>
      </div>

      <div style="display:flex;gap:16px;flex-wrap:wrap;margin:10px 0">
        <label style="display:flex;align-items:center;gap:7px;font-size:13.5px;font-weight:600;cursor:pointer">
          <input type="checkbox" id="cr-bot" ${defaultWithBot || staticBackend ? 'checked' : ''} ${staticBackend ? 'disabled' : ''}>
          <span>Gegen Bot testen (sofort)</span>
        </label>
        <label style="display:flex;align-items:center;gap:7px;font-size:13.5px;font-weight:600;cursor:pointer">
          <input type="checkbox" id="cr-private" ${staticBackend ? 'checked disabled' : ''}>
          <span>Privat (nur per Code)</span>
        </label>
      </div>
      ${staticBackend ? `<p style="margin:4px 0 8px;font-size:12.5px;color:#6b5a88">GitHub-Pages-Vorschau: Hier läuft alles lokal im Browser gegen den Bot. Online-PvP mit echtem HugoPay benötigt den Node.js-Server.</p>` : ''}

      <div class="fee-preview" id="cr-fee-preview"></div>

      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button type="button" class="btn btn-ghost" id="cr-cancel">Abbrechen</button>
        <button type="submit" class="btn btn-primary">Tisch öffnen</button>
      </div>
    </form>
  `, (body) => {
    const selGame = body.querySelector('#cr-game');
    const optHost = body.querySelector('#cr-options');
    const stakeInp = body.querySelector('#cr-stake');
    const botChk = body.querySelector('#cr-bot');
    const feeBox = body.querySelector('#cr-fee-preview');

    const updateFee = () => {
      const stake = Math.max(app.site.minStake, Math.floor(Number(stakeInp.value) || 0));
      const g = app.games.find((x) => x.id === selGame.value);
      const modeVal = body.querySelector('[data-opt-key="mode"]')?.value;
      const pCount = botChk.checked ? 1 : (g?.id === 'codenames' && modeVal === 'team' ? 4 : 2);
      const total = stake * pCount;
      const fee = Math.floor((total * app.site.feeBps) / 10000);
      const tax = Math.floor(fee / 2);
      const share = fee - tax;
      const win = total - fee;
      feeBox.innerHTML = `
        <span>Topf gesamt (${pCount} × ${fmtMoney(stake)})</span><strong>${fmtMoney(total)}</strong>
        <span>Gebühr (${(app.site.feeBps / 100).toFixed(1)} %)</span><span>${fmtMoney(fee)}</span>
        <span style="padding-left:10px;color:#6b5a88">davon HugoSMP-Steuer (50 %)</span><span style="color:#6b5a88">${fmtMoney(tax)}</span>
        <span style="padding-left:10px;color:#6b5a88">davon Spielhalle (50 %)</span><span style="color:#6b5a88">${fmtMoney(share)}</span>
        <span style="font-weight:700">Auszahlung an Gewinner</span><strong>${fmtMoney(win)}</strong>
      `;
    };

    selGame.addEventListener('change', () => {
      const g = app.games.find((x) => x.id === selGame.value);
      optHost.innerHTML = renderGameOptionsFields(g);
      optHost.querySelectorAll('select,input').forEach((el) => el.addEventListener('change', updateFee));
      updateFee();
    });
    optHost.querySelectorAll('select,input').forEach((el) => el.addEventListener('change', updateFee));
    stakeInp.addEventListener('input', updateFee);
    botChk.addEventListener('change', updateFee);
    body.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stakeInp.value = btn.dataset.preset;
        updateFee();
      });
    });
    body.querySelector('#cr-cancel').addEventListener('click', closeModal);
    updateFee();

    body.querySelector('#create-room-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const options = {};
      optHost.querySelectorAll('[data-opt-key]').forEach((el) => {
        if (el.dataset.optType === 'bool') options[el.dataset.optKey] = el.checked;
        else {
          const num = Number(el.value);
          options[el.dataset.optKey] = Number.isFinite(num) && String(num) === el.value ? num : el.value;
        }
      });
      try {
        const payload = {
          gameId: selGame.value,
          stake: Number(stakeInp.value),
          options,
          isPrivate: body.querySelector('#cr-private').checked,
          withBot: botChk.checked,
        };
        const res = staticBackend
          ? staticBackend.createRoom(payload)
          : await apiJson('/api/rooms', { method: 'POST', body: payload });
        closeModal();
        joinRoomByCode(res.code);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

function joinRoomByCode(code) {
  if (!app.player) {
    toast('Melde dich zuerst an, um dem Tisch beizutreten.', 'info');
    openAuthModal();
    return;
  }
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return;
  app.socket?.send({ type: 'join_room', code: clean });
}

function openSimPaymentModal(roomCode, pay) {
  openModal(`
    <h2>HugoPay — Testzahlung bestätigen</h2>
    <p style="margin:0 0 10px;font-size:13.5px;color:#6b5a88">
      Simulation der offiziellen Seite <span class="inline-code">hugosmp.net/pay/#${esc(pay.paymentId)}</span> — es fließt kein echtes Ingame-Geld.
    </p>
    <div class="fee-preview">
      <span>Zahlung</span><span class="inline-code">${esc(pay.paymentId)}</span>
      <span>Topf</span><span class="inline-code">${esc(pay.pot)}</span>
      <span>Einsatz</span><strong>${fmtMoney(pay.amount)}</strong>
      <span>Gebühr (${(app.site.feeBps / 100).toFixed(1)} %)</span><span>${fmtMoney(pay.fee)}</span>
      <span style="padding-left:10px;color:#6b5a88">HugoSMP-Steuer</span><span style="color:#6b5a88">${fmtMoney(pay.tax)}</span>
      <span style="padding-left:10px;color:#6b5a88">Spielhalle</span><span style="color:#6b5a88">${fmtMoney(pay.share)}</span>
    </div>
    <p style="font-size:12.5px;color:#6b5a88;margin:0 0 14px">
      Bei Unentschieden oder Abbruch geht der komplette Einsatz ohne Gebühr und ohne Steuer zurück.
    </p>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn btn-ghost" id="sp-cancel">Später</button>
      <button type="button" class="btn btn-green" id="sp-confirm">Mit Spielgeld bestätigen</button>
    </div>
  `, (body) => {
    body.querySelector('#sp-cancel').addEventListener('click', closeModal);
    body.querySelector('#sp-confirm').addEventListener('click', async () => {
      try {
        if (staticBackend) {
          staticBackend.confirmPayment(roomCode);
        } else {
          await apiJson(`/api/rooms/${encodeURIComponent(roomCode)}/pay/confirm`, {
            method: 'POST',
            body: { simulate: true },
          });
        }
        closeModal();
        toast('Einsatz im Test-Topf bestätigt!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

function renderBannerHtml() {
  if (!app.player) {
    return `
      <div class="alert-banner">
        <div class="alert-banner-left">
          <div class="alert-icon">${icon('key', 22)}</div>
          <div>
            <strong>Ein Klick mit HugoAuth</strong>
            <p>Melde dich mit deinem HugoAuth-Konto an — ohne Codes im Chat. Erst alles im Testmodus mit Spielgeld ausprobieren.</p>
          </div>
        </div>
        <button type="button" class="btn-dark" id="banner-login-btn">Anmelden</button>
      </div>
    `;
  }
  if (app.site?.staticMode) {
    return `
      <div class="alert-banner">
        <div class="alert-banner-left">
          <div class="alert-icon">${icon('coin', 22)}</div>
          <div>
            <strong>GitHub-Pages-Vorschau (Testmodus)</strong>
            <p>Alle 8 Spiele sind hier direkt im Browser gegen den Bot spielbar (Spielgeld). Für Online-PvP, echten HugoAuth-Login &amp; HugoPay-Auszahlungen läuft das enthaltene Node.js-Backend (<code>server.js</code>).</p>
          </div>
        </div>
        <button type="button" class="btn-dark" data-nav-inline="rules">So geht’s</button>
      </div>
    `;
  }
  if (app.site?.isSimulator || app.player.mode !== 'live') {
    return `
      <div class="alert-banner">
        <div class="alert-banner-left">
          <div class="alert-icon">${icon('coin', 22)}</div>
          <div>
            <strong>Testmodus mit Spielgeld aktiv</strong>
            <p>Alle Einsätze laufen über <span class="inline-code">p_test_…</span>-Töpfe — es wird kein echtes Ingame-Geld abgebucht. Teste auch in zwei Tabs gegeneinander.</p>
          </div>
        </div>
        <button type="button" class="btn-dark" data-nav-inline="rules">So geht’s</button>
      </div>
    `;
  }
  return '';
}

function renderTableListHtml(rooms, showEmptyCta = true) {
  if (!rooms.length) {
    return `
      <div class="empty-state">
        <strong>Gerade kein offener Tisch</strong>
        <span>Erstell selbst einen mit deinem Wunsch-Einsatz oder probier ein Spiel sofort gegen den Bot aus.</span>
        ${showEmptyCta ? `<div style="margin-top:12px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" id="empty-create">+ Tisch erstellen</button>
          <button type="button" class="btn btn-soft btn-sm" id="empty-bot">Gegen Bot testen</button>
        </div>` : ''}
      </div>
    `;
  }
  return `
    <div class="table-list">
      ${rooms.map((r) => `
        <div class="table-row">
          <div class="table-info">
            <span class="game-tile-icon">${icon(r.gameId, 22)}</span>
            <div>
              <strong>${esc(r.gameName)} <span class="pill" style="margin-left:4px">${esc(r.code)}</span></strong>
              <small>Host: ${esc(r.hostName)} · ${r.playerCount}/${r.maxPlayers} Spieler</small>
            </div>
          </div>
          <div class="table-stake">${fmtMoney(r.stake)}</div>
          <span class="pill ${r.status === 'waiting' ? 'green' : r.status === 'playing' ? 'gold' : ''}">
            ${r.status === 'waiting' ? 'Offen' : r.status === 'funding' ? 'Einzahlung' : r.status === 'playing' ? 'Läuft' : 'Fertig'}
          </span>
          <button type="button" class="btn btn-primary btn-sm" data-join="${esc(r.code)}">
            ${r.status === 'waiting' ? 'Beitreten' : 'Ansehen'}
          </button>
        </div>
      `).join('')}
    </div>
  `;
}

function renderGamesGridHtml() {
  return `
    <div class="game-grid">
      ${app.games.map((g) => `
        <div class="game-tile">
          <div class="game-tile-top">
            <div class="game-tile-icon">${icon(g.id, 24)}</div>
            <div class="game-tile-title">
              <h3>${esc(g.name)}</h3>
              <span>${esc(g.category)} · ${g.minPlayers === g.maxPlayers ? `${g.maxPlayers} Spieler` : `${g.minPlayers}–${g.maxPlayers} Spieler`}</span>
            </div>
          </div>
          <p>${esc(g.tagline)}</p>
          <div class="game-tile-actions">
            <button type="button" class="btn btn-primary btn-sm" data-create-game="${g.id}">Duell</button>
            <button type="button" class="btn btn-soft btn-sm" data-bot-game="${g.id}">vs. Bot</button>
            <button type="button" class="btn btn-ghost btn-sm" data-open-game="${g.id}" title="Infos">?</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function bindCommonActions(root) {
  root.querySelector('#banner-login-btn')?.addEventListener('click', openAuthModal);
  root.querySelectorAll('[data-nav-inline]').forEach((b) => b.addEventListener('click', () => navigate(b.dataset.navInline)));
  root.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => joinRoomByCode(b.dataset.join)));
  root.querySelectorAll('[data-create-game]').forEach((b) => b.addEventListener('click', () => openCreateModal(b.dataset.createGame, false)));
  root.querySelectorAll('[data-bot-game]').forEach((b) => b.addEventListener('click', () => openCreateModal(b.dataset.botGame, true)));
  root.querySelectorAll('[data-open-game]').forEach((b) => b.addEventListener('click', () => navigate(`game:${b.dataset.openGame}`)));
  root.querySelector('#empty-create')?.addEventListener('click', () => openCreateModal('kakao', false));
  root.querySelector('#empty-bot')?.addEventListener('click', () => openCreateModal('kakao', true));
  root.querySelector('#join-code-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    joinRoomByCode(root.querySelector('#join-code-input').value);
  });
}

function renderOverview(main) {
  setHeader('Spielhalle', 'Spiel gegen andere um HugoGeld. Einsatz frei wählbar, Auszahlung direkt über HugoPay.');
  const openCount = app.rooms.filter((r) => r.status === 'waiting').length;
  const stageContent =
    app.selectedStage === 'open'
      ? `
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Offene Tische</h2>
              <p>Beitreten oder per 5-stelligem Code direkt an den Tisch.</p>
            </div>
            <form class="join-code-bar" id="join-code-form">
              <input class="input" id="join-code-input" placeholder="Code z.B. AB4K9" maxlength="6" style="width:140px;text-transform:uppercase">
              <button type="submit" class="btn btn-soft btn-sm">Join</button>
            </form>
          </div>
          ${renderTableListHtml(app.rooms)}
        </div>
      `
      : app.selectedStage === 'bot'
      ? `
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Sofort gegen Bot testen</h2>
              <p>Ideal zum Ausprobieren der Regeln und des HugoPay-Ablaufs mit Spielgeld.</p>
            </div>
          </div>
          <div class="game-grid">
            ${app.games.map((g) => `
              <button type="button" class="game-tile" style="text-align:left;cursor:pointer" data-bot-game="${g.id}">
                <div class="game-tile-top">
                  <div class="game-tile-icon">${icon(g.id, 24)}</div>
                  <div class="game-tile-title"><h3>${esc(g.name)}</h3><span>Sofortstart vs. Bot</span></div>
                </div>
                <p>${esc(g.tagline)}</p>
              </button>
            `).join('')}
          </div>
        </div>
      `
      : `
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Alle 8 Spiele</h2>
              <p>Nur Geschick &amp; Strategie — kein Glücksspiel, 100 % regelkonform.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="ov-new-table">+ Neuer Tisch</button>
          </div>
          ${renderGamesGridHtml()}
        </div>
        <div class="card">
          <div class="card-head">
            <div>
              <h2>Offene Tische</h2>
              <p>Tritt einem bestehenden Duell bei oder gib einen Einladungscode ein.</p>
            </div>
            <form class="join-code-bar" id="join-code-form">
              <input class="input" id="join-code-input" placeholder="Tisch-Code" maxlength="6" style="width:130px;text-transform:uppercase">
              <button type="submit" class="btn btn-soft btn-sm">Beitreten</button>
            </form>
          </div>
          ${renderTableListHtml(app.rooms)}
        </div>
      `;

  main.innerHTML = `
    ${renderBannerHtml()}

    <section class="hero-card">
      <div class="hero-art">
        <canvas id="hero-arena-canvas"></canvas>
        <span class="hero-art-tag">8 Spiele</span>
        <span class="hero-art-tag bottom">ab ${fmtMoney(app.site.minStake)}</span>
      </div>
      <div class="hero-info">
        <span class="hero-pill">Community-Spielhalle</span>
        <h2>Dein Einsatz.<br>Kein Zwischenkonto.</h2>
        <div class="hero-range-bar">
          <span>${fmtMoney(app.site.minStake)}</span>
          <span style="opacity:.6">→</span>
          <span class="accent">${fmtMoney(app.site.maxStake)}</span>
        </div>
        <p>
          Einsätze liegen während des Matches sicher im HugoPay-Topf. Der Gewinner bekommt die Auszahlung automatisch — bei Unentschieden gibt es alles zurück.
        </p>
        <div class="hero-kpis">
          <div class="kpi-box"><b>${(app.server?.players || 0).toLocaleString('de-DE')}</b><span>Online</span></div>
          <div class="kpi-box"><b>${openCount}</b><span>Offen</span></div>
          <div class="kpi-box"><b>${app.games.length}</b><span>Spiele</span></div>
          <div class="kpi-box"><b>${(app.site.feeBps / 100).toFixed(0)} %</b><span>Gebühr</span></div>
        </div>
      </div>
    </section>

    <div class="status-strip ${app.player ? '' : 'warn'}">
      <div class="status-check ${app.player ? '' : 'warn'}">${app.player ? '✓' : 'i'}</div>
      <div>
        <strong>${app.player ? `Bereit zum Spielen, ${esc(app.player.name)}!` : 'Kurz anmelden und loslegen'}</strong>
        <p>
          ${app.player
            ? `Verbunden im ${app.player.mode === 'live' ? 'Live-Modus' : 'Testmodus'}. Serverstatus: <span class="inline-code">${app.server?.online ? 'Online' : 'Offline'}</span> (${(app.server?.players || 0).toLocaleString('de-DE')} Spieler${app.server?.simulated ? ', Beispieldaten' : ''}).`
            : `Spieler melden sich über <span class="inline-code">HugoAuth</span> an. Gebühr: ${(app.site.feeBps / 100).toFixed(1)} % (Hälfte Steuer, Hälfte Website).`}
        </p>
      </div>
    </div>

    <div class="stage-row">
      <button type="button" class="stage-card ${app.selectedStage === 'open' ? 'active' : ''}" data-stage="open">
        <small>Multiplayer</small>
        <b>${openCount}</b>
        <span>Offene Tische</span>
      </button>
      <button type="button" class="stage-card ${app.selectedStage === 'games' ? 'active' : ''}" data-stage="games">
        <small>Auswahl</small>
        <b>8 Spiele</b>
        <span>Mit Kakao-Duell</span>
      </button>
      <button type="button" class="stage-card ${app.selectedStage === 'bot' ? 'active' : ''}" data-stage="bot">
        <small>Testmodus</small>
        <b>vs. Bot</b>
        <span>Sofort ausprobieren</span>
      </button>
    </div>

    ${stageContent}
  `;

  drawHeroArenaCanvas(main.querySelector('#hero-arena-canvas'));
  main.querySelector('#ov-new-table')?.addEventListener('click', () => openCreateModal('kakao', false));
  main.querySelectorAll('[data-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.selectedStage = btn.dataset.stage;
      renderOverview(main);
    });
  });
  bindCommonActions(main);
}

function renderAllGames(main) {
  setHeader('Alle Spiele', 'Wähle ein Spiel für ein Duell mit Einsatz oder eine schnelle Runde gegen den Bot.');
  main.innerHTML = `
    ${renderBannerHtml()}
    <div class="card">
      <div class="card-head">
        <div>
          <h2>Spielauswahl</h2>
          <p>Jedes Spiel läuft serverseitig fair — geheime Schiffe, Wörter und Codes sieht der Gegner nie.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="gm-new">+ Neuer Tisch</button>
      </div>
      ${renderGamesGridHtml()}
    </div>
  `;
  main.querySelector('#gm-new')?.addEventListener('click', () => openCreateModal('kakao', false));
  bindCommonActions(main);
}

function renderSingleGame(main, gameId) {
  const g = app.games.find((x) => x.id === gameId);
  if (!g) return renderAllGames(main);
  setHeader(g.name, g.tagline);
  const matchingRooms = app.rooms.filter((r) => r.gameId === gameId);

  main.innerHTML = `
    ${renderBannerHtml()}
    <div class="card">
      <div class="card-head">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="game-tile-icon" style="width:48px;height:48px">${icon(g.id, 28)}</div>
          <div>
            <h2>${esc(g.name)}</h2>
            <p>${esc(g.category)} · ${g.minPlayers === g.maxPlayers ? `${g.maxPlayers} Spieler` : `${g.minPlayers}–${g.maxPlayers} Spieler`}</p>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" data-create-game="${g.id}">Tisch erstellen</button>
          <button type="button" class="btn btn-yellow" data-bot-game="${g.id}">Gegen Bot testen</button>
        </div>
      </div>

      ${g.story ? `<div class="kakao-story" style="margin-bottom:14px"><strong>Die Geschichte dahinter</strong><p style="margin:6px 0 0">${esc(g.story)}</p></div>` : ''}

      <div class="prose">
        <h3>Regeln</h3>
        <ul>${g.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h2>Offene ${esc(g.name)}-Tische</h2>
          <p>Tritt einem offenen Spiel bei oder erstell deinen eigenen Tisch oben.</p>
        </div>
      </div>
      ${renderTableListHtml(matchingRooms, false)}
    </div>
  `;
  bindCommonActions(main);
}

function renderRoom(main) {
  const room = app.activeRoom;
  if (!room) return navigate('overview');

  const gMeta = room.gameMeta;
  setHeader(gMeta.name, `Tisch ${room.code} · Einsatz ${fmtMoney(room.stake)} pro Spieler`);

  const me = room.players.find((p) => p.sub === room.mySub);
  const needsPay = Boolean(me && !me.paid && (room.status === 'funding' || (room.status === 'waiting' && room.withBot)));
  const shareUrl = `${location.origin}/?room=${room.code}`;
  const playerBySub = (sub) => room.players.find((p) => p.sub === sub) || null;

  let statusClass = '';
  let statusText = '';
  if (room.status === 'waiting') {
    statusText = `Warte auf weitere Spieler (${room.players.length}/${room.maxPlayers}). Teile Code ${room.code}!`;
  } else if (room.status === 'funding') {
    statusText = needsPay
      ? 'Alle Plätze besetzt — bestätige jetzt deinen Einsatz im HugoPay-Topf.'
      : 'Dein Einsatz liegt sicher im Topf — warte auf den anderen Spieler.';
    if (needsPay) statusClass = 'my-turn';
  } else if (room.status === 'refunded') {
    statusText = room.payoutSummary?.note || 'Tisch abgebrochen — Einsätze wurden zurückgezahlt.';
  } else if (room.game) {
    statusText = room.game.statusText;
    if (room.status === 'playing' && room.game.isMyTurn) statusClass = 'my-turn';
    if (room.status === 'finished') {
      const won = (room.game.winnerSubs || []).includes(room.mySub);
      const draw = (room.game.winnerSubs || []).length === 0;
      statusClass = draw ? '' : won ? 'win' : 'loss';
    }
  }

  main.innerHTML = `
    <div class="card">
      <div class="room-header">
        <div class="room-title-group">
          <div class="game-tile-icon" style="width:46px;height:46px">${icon(room.gameId, 26)}</div>
          <div>
            <h2>${esc(gMeta.name)}</h2>
            <div class="room-meta">
              <span class="pill">Code: <strong>${esc(room.code)}</strong></span>
              <span class="pill gold">Topf: ${esc(room.potName)}</span>
              ${room.withBot ? `<span class="pill">Testmodus vs. Bot</span>` : ''}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${room.status === 'waiting' ? `<button type="button" class="btn btn-soft btn-sm" id="rm-copy-link">Link kopieren</button>` : ''}
          ${room.status === 'playing' ? `<button type="button" class="btn btn-ghost btn-sm" id="rm-surrender">Aufgeben</button>` : ''}
          ${(room.status === 'waiting' || room.status === 'funding') ? `<button type="button" class="btn btn-ghost btn-sm" id="rm-abort">Abbrechen</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" id="rm-back">← Lobby</button>
        </div>
      </div>

      <div class="players-strip">
        ${room.players.map((p) => {
          const isTurn = room.status === 'playing' && (room.game?.turn === p.sub);
          const isWin = room.status === 'finished' && (room.game?.winnerSubs || []).includes(p.sub);
          return `
            <div class="player-seat ${isTurn ? 'active-turn' : ''} ${isWin ? 'winner' : ''}">
              <div class="seat-head">${renderHeadHtml(p.name, p.isBot, Boolean(app.site?.externalAvatars))}</div>
              <div class="seat-info">
                <strong>${esc(p.name)} ${p.sub === room.mySub ? '(Du)' : ''}</strong>
                <small>${p.isBot ? 'Test-Bot' : p.paid ? 'Einsatz im Topf' : room.status === 'funding' ? 'Zahlt noch…' : 'Wartet'}</small>
              </div>
            </div>
          `;
        }).join('')}
        ${Array.from({ length: Math.max(0, room.maxPlayers - room.players.length) }, () => `
          <div class="player-seat" style="opacity:.6;border-style:dashed">
            <div class="seat-head" style="background:#e6daf6;color:#5c2d91;font-weight:800">?</div>
            <div class="seat-info"><strong>Freier Platz</strong><small>Code ${esc(room.code)}</small></div>
          </div>
        `).join('')}
      </div>

      <div class="pot-bar">
        <div class="pot-bar-main">
          <strong>${fmtMoney(room.feeBreakdown.total)}</strong>
          <span>Topf · Gewinner bekommt ${fmtMoney(room.feeBreakdown.toShare)} (${(room.feeBps / 100).toFixed(1)} % Gebühr)</span>
        </div>
        ${needsPay ? `
          <button type="button" class="btn btn-yellow" id="rm-pay-btn">
            Einsatz ${fmtMoney(room.stake)} bestätigen
          </button>
        ` : ''}
        ${room.status === 'finished' && room.isMember ? `
          <button type="button" class="btn btn-yellow" id="rm-rematch-btn">Revanche</button>
        ` : ''}
      </div>

      <div class="status-banner ${statusClass}">
        <span>${esc(statusText)}</span>
        ${room.status === 'playing' && room.game?.isMyTurn ? `<span class="pill" style="background:#2b1d07;color:#ffd043">Du bist dran</span>` : ''}
      </div>

      ${room.game ? `<div class="game-stage" id="game-stage"></div>` : `
        <div class="empty-state">
          <strong>${room.status === 'waiting' ? 'Warte auf Mitspieler…' : room.status === 'funding' ? 'Einsatz wird hinterlegt' : 'Runde beendet'}</strong>
          <span>${room.status === 'waiting'
            ? `Schick diesen Link an deinen Freund: ${esc(shareUrl)}`
            : room.status === 'funding'
            ? 'Sobald alle Spieler über HugoPay bestätigt haben, startet die Partie automatisch.'
            : 'Zurück in die Lobby oder neuen Tisch starten.'}</span>
        </div>
      `}

      ${room.payoutSummary ? `
        <div class="payout-box">
          <h3>${room.payoutSummary.kind === 'settled' ? 'Topf abgerechnet (HugoPay)' : 'Topf zurückerstattet'}</h3>
          <p style="margin:0 0 8px;font-size:13.5px">${esc(room.payoutSummary.note)}</p>
          ${Array.isArray(room.payoutSummary.payouts) ? `
            <div class="payout-grid">
              <span>Gesamt: <strong>${fmtMoney(room.payoutSummary.total)}</strong></span>
              <span>Gebühr: <strong>${fmtMoney(room.payoutSummary.fee || 0)}</strong></span>
              <span>Steuer: <strong>${fmtMoney(room.payoutSummary.tax || 0)}</strong></span>
              <span>Website: <strong>${fmtMoney(room.payoutSummary.share || 0)}</strong></span>
              ${room.payoutSummary.payouts.map((p) => `<span>→ ${esc(p.name)}: <strong>${fmtMoney(p.amount)}</strong></span>`).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}

      <div class="room-chat">
        <div class="chat-log" id="chat-log">
          ${room.chat.map((c) => c.sys
            ? `<div class="chat-line sys">${esc(c.text)}</div>`
            : `<div class="chat-line"><strong>${esc(c.by)}:</strong> ${esc(c.text)}</div>`
          ).join('')}
        </div>
        <form class="chat-form" id="chat-form">
          <input class="input" id="chat-input" type="text" placeholder="Nachricht an den Tisch…" maxlength="200">
          <button type="submit" class="btn btn-soft btn-sm">Senden</button>
        </form>
      </div>
    </div>
  `;

  // Bind controls
  main.querySelector('#rm-back')?.addEventListener('click', () => {
    app.socket?.send({ type: 'leave_room' });
    app.activeRoom = null;
    navigate('overview');
  });
  main.querySelector('#rm-copy-link')?.addEventListener('click', async () => {
    await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    toast('Einladungslink kopiert!', 'success');
  });
  main.querySelector('#rm-abort')?.addEventListener('click', () => {
    app.socket?.send({ type: 'surrender', code: room.code });
  });
  main.querySelector('#rm-surrender')?.addEventListener('click', () => {
    if (confirm('Wirklich aufgeben? Der Topf geht an den Gegner.')) {
      app.socket?.send({ type: 'surrender', code: room.code });
    }
  });
  main.querySelector('#rm-rematch-btn')?.addEventListener('click', () => {
    app.socket?.send({ type: 'rematch', code: room.code });
  });
  main.querySelector('#rm-pay-btn')?.addEventListener('click', async () => {
    try {
      const res = staticBackend
        ? staticBackend.startPayment(room.code)
        : await apiJson(`/api/rooms/${encodeURIComponent(room.code)}/pay`, { method: 'POST' });
      const pay = res.payment;
      if (pay.state === 'held') {
        toast('Einsatz direkt bestätigt (Schnell bezahlen)!', 'success');
      } else if (pay.simulated) {
        openSimPaymentModal(room.code, pay);
      } else if (pay.paymentUrl) {
        window.location.href = pay.paymentUrl;
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  main.querySelector('#chat-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const inp = main.querySelector('#chat-input');
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    app.socket?.send({ type: 'chat', code: room.code, text });
  });
  const chatLog = main.querySelector('#chat-log');
  if (chatLog) chatLog.scrollTop = chatLog.scrollHeight;

  // Render active game board
  const stage = main.querySelector('#game-stage');
  if (stage && room.game) {
    const view = GAME_VIEWS[room.gameId];
    const ctx = {
      room,
      game: room.game,
      playerBySub,
      notify: toast,
      sendAction: (action) => app.socket?.send({ type: 'game_action', code: room.code, action }),
    };
    view?.render(stage, ctx);

    if (app.roomKeyHandler) window.removeEventListener('keydown', app.roomKeyHandler);
    if (view?.onKeyDown) {
      app.roomKeyHandler = (e) => view.onKeyDown(e, stage, ctx);
      window.addEventListener('keydown', app.roomKeyHandler);
    }
  }
}

function renderRules(main) {
  setHeader('Regeln & Auszahlung', 'So funktioniert HugoPay, die Gebühren-Teilung und jedes einzelne Spiel.');
  const feePct = (app.site.feeBps / 100).toFixed(1);
  const halfPct = (app.site.feeBps / 200).toFixed(2);
  main.innerHTML = `
    <div class="card prose">
      <h2>Auszahlung über HugoPay</h2>
      <p>
        Es gibt auf dieser Website <strong>kein eigenes Spielerguthaben</strong>. Für jedes Match wird ein eigener offener HugoPay-Topf (<span class="inline-code">match-…</span>) angelegt.
        Erst wenn alle Spieler bestätigt haben, startet die Partie.
      </p>
      <ul>
        <li><strong>Mindesteinsatz:</strong> ${fmtMoney(app.site.minStake)} (ganze Dollar).</li>
        <li><strong>Gebühr:</strong> ${feePct} % vom gesamten Topf — exakt ${halfPct} % gehen als Steuer an HugoSMP, ${halfPct} % bleiben bei der Spielhalle.</li>
        <li><strong>Beispiel ($100.000 je Spieler = $200.000 Topf):</strong> Gebühr ${fmtMoney(Math.floor(200000 * app.site.feeBps / 10000))} (Steuer ${fmtMoney(Math.floor(200000 * app.site.feeBps / 20000))} / Website ${fmtMoney(Math.ceil(200000 * app.site.feeBps / 20000))}) → Gewinner erhält <strong>${fmtMoney(200000 - Math.floor(200000 * app.site.feeBps / 10000))}</strong>.</li>
        <li><strong>Unentschieden / Abbruch:</strong> Der komplette Einsatz wird ohne Gebühr und ohne Steuer zurückerstattet.</li>
        <li><strong>Kein Glücksspiel:</strong> Alle 8 Spiele sind Geschicklichkeits- und Strategiespiele. Keine Slots, Würfel, Münzwürfe, Kisten oder Wetten.</li>
      </ul>

      <h2>Alle 8 Spiele im Überblick</h2>
      ${app.games.map((g) => `
        <h3>${esc(g.name)} <span class="pill" style="vertical-align:middle">${esc(g.category)}</span></h3>
        <ul>${g.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
        ${g.story ? `<p class="kakao-story"><strong>Geschichte:</strong> ${esc(g.story)}</p>` : ''}
      `).join('')}
    </div>
  `;
}

function renderNews(main) {
  setHeader('Server-News', 'Aktuelle Meldungen direkt über die offizielle HugoSMP-API (/v1/news).');
  const items = app.news?.items || [];
  main.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h2>Neuigkeiten von HugoSMP</h2>
          <p>${app.news?.simulated ? 'Hinweis: Noch kein API-Lese-Schlüssel in .env — es werden Beispieldaten angezeigt.' : 'Live abgerufen über api.hugosmp.net/v1/news'}</p>
        </div>
      </div>
      <div class="table-list">
        ${items.map((it) => `
          <a class="table-row" href="${esc(it.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;grid-template-columns:1fr auto">
            <div>
              <strong style="display:block;font-size:15.5px;color:#22104a">${esc(it.title)}</strong>
              <small style="color:#6b5a88">${esc(it.day)}</small>
            </div>
            <span class="pill">Öffnen →</span>
          </a>
        `).join('')}
      </div>
    </div>
  `;
}

function renderPrivacy(main) {
  setHeader('Datenschutz', 'Welche Daten verarbeitet werden und wie du sie löschen lässt (HugoSMP-Regeln §4).');
  main.innerHTML = `
    <div class="card prose">
      <h2>Verantwortlicher</h2>
      <p>
        <strong>${esc(app.site.name)}</strong><br>
        Betreiber: ${esc(app.site.operatorName)}<br>
        Kontakt: ${esc(app.site.operatorContact)}
      </p>

      <h2>Welche Daten wir speichern</h2>
      <ul>
        <li>Von <strong>HugoAuth</strong> erhalten wir ausschließlich: Minecraft-Name, UUID, Edition (Java/Bedrock) und eine seitenspezifische Kennung (<span class="inline-code">sub</span>).</li>
        <li>Wir erhalten <strong>niemals</strong> dein Passwort, deine E-Mail-Adresse, Discord-Daten oder andere verknüpfte Accounts.</li>
        <li>Für laufende Spiele werden Spielzüge, Chat-Nachrichten im Tisch und die HugoPay-Zahlungs-ID temporär im Arbeitsspeicher gehalten.</li>
      </ul>

      <h2>Speicherdauer &amp; Löschung</h2>
      <p>
        Trennt ein Spieler die Verbindung in seinem HugoAuth-Konto oder verlangt die Löschung, werden sämtliche gespeicherten Daten binnen <strong>7 Tagen</strong> entfernt.
        Es werden keine Daten an Dritte oder KI-Dienste weitergegeben.
      </p>
      <p>
        Auskunfts- und Löschanfragen kannst du jederzeit an <strong>${esc(app.site.operatorContact)}</strong> richten.
      </p>

      <h2>Echtgeld-Hinweis</h2>
      <p>
        Auf dieser Community-Website wird nichts aus dem Spiel gegen echtes Geld angeboten. Ingame-Geld hat keinen realen Geldwert.
      </p>
    </div>
  `;
}

function renderMain() {
  const main = $('#main-col');
  if (!main) return;
  if (app.view === 'room') return renderRoom(main);
  if (app.view === 'games') return renderAllGames(main);
  if (app.view.startsWith('game:')) return renderSingleGame(main, app.view.slice(5));
  if (app.view === 'rules') return renderRules(main);
  if (app.view === 'news') return renderNews(main);
  if (app.view === 'privacy') return renderPrivacy(main);
  return renderOverview(main);
}

async function init() {
  $('#home-glyph').innerHTML = icon('home', 18);
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', (ev) => {
    if (ev.target.id === 'modal-backdrop') closeModal();
  });

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });
  $('#btn-top-create').addEventListener('click', () => openCreateModal('kakao', false));
  $('#btn-side-auth').addEventListener('click', async () => {
    if (app.player) {
      if (staticBackend) staticBackend.logout();
      else await apiJson('/api/auth/logout', { method: 'POST' }).catch(() => {});
      app.player = null;
      app.activeRoom = null;
      app.socket?.send({ type: 'refresh_auth' });
      renderProfile();
      navigate('overview');
      toast('Abgemeldet.', 'info');
    } else {
      openAuthModal();
    }
  });

  const handleSocketMsg = (msg) => {
    if (msg.type === 'welcome' || msg.type === 'lobby_update') {
      app.rooms = msg.rooms || [];
      app.stats = msg.stats || app.stats;
      renderSidebar();
      if (app.view === 'overview' || app.view.startsWith('game:')) renderMain();
    } else if (msg.type === 'room_state') {
      app.activeRoom = msg.room;
      app.view = 'room';
      renderMain();
      updateTopAndSideActive();
    } else if (msg.type === 'error') {
      toast(msg.error, 'error');
    }
  };

  try {
    const data = await apiJson('./api/bootstrap');
    app.site = data.site;
    app.player = data.player;
    app.games = data.games;
    app.rooms = data.rooms;
    app.stats = data.stats;
    app.server = data.server;
    app.news = data.news;
    $('#footer-contact').textContent = `Kontakt: ${data.site.operatorContact}`;
  } catch {
    // No Node backend detected (e.g. GitHub Pages): run full browser demo mode
    staticBackend = new StaticArenaBackend(handleSocketMsg);
    const data = staticBackend.getBootstrap();
    app.site = data.site;
    app.player = data.player;
    app.games = data.games;
    app.rooms = data.rooms;
    app.stats = data.stats;
    app.server = data.server;
    app.news = data.news;
    $('#footer-contact').textContent = `Kontakt: ${data.site.operatorContact}`;
  }

  renderProfile();
  renderSidebar();
  renderMain();

  // Handle URL parameters (?room=CODE, ?auth=ok, ?auth_error=..., ?paid=...)
  const params = new URLSearchParams(location.search);
  if (params.get('auth_error')) {
    toast(params.get('auth_error'), 'error');
    history.replaceState({}, '', location.pathname);
  } else if (params.get('auth') === 'ok') {
    toast(`Willkommen, ${app.player?.name || 'Spieler'}!`, 'success');
    history.replaceState({}, '', location.pathname);
  } else if (params.get('auth') === 'demo') {
    openAuthModal();
    history.replaceState({}, '', location.pathname);
  }

  app.socket = staticBackend ? staticBackend : new ArenaSocket(handleSocketMsg);

  const roomParam = params.get('room');
  const paidParam = params.get('paid');
  if (roomParam && app.player) {
    if (paidParam && !staticBackend) {
      await apiJson(`/api/rooms/${encodeURIComponent(roomParam)}/pay/confirm`, {
        method: 'POST',
        body: { simulate: false },
      }).catch(() => {});
    }
    joinRoomByCode(roomParam);
  } else if (roomParam && !app.player) {
    toast(`Für Tisch ${roomParam.toUpperCase()} bitte kurz anmelden.`, 'info');
    openAuthModal();
  }
}

init();
