import { CODENAMES_WORDS } from '../words.js';

export const meta = {
  id: 'codenames',
  name: 'Codenames',
  short: 'Agenten',
  category: 'Wortteam',
  minPlayers: 2,
  maxPlayers: 4,
  tagline: '25 Wörter, ein Hinweis, ein Attentäter.',
  defaultOptions: { mode: 'duell' },
  optionSchema: [
    {
      key: 'mode',
      label: 'Modus',
      type: 'select',
      choices: [
        { value: 'duell', label: '1v1 Duell (abwechselnd)' },
        { value: 'team', label: '2v2 Teams (Lila vs. Gold)' },
      ],
      default: 'duell',
    },
  ],
  rules: [
    'Auf dem 5×5-Feld liegen 25 Wörter: Lila, Gold, Neutrale und 1 Attentäter.',
    'Der Geheimdienstchef gibt genau EIN Hinweiswort und eine Zahl (Anzahl passender Wörter).',
    'Im 2v2-Modus tippen die Team-Ermittler — wer den Attentäter aufdeckt, verliert sofort.',
    'Im 1v1-Duell gibst du deinem Gegner als Geheimdienstchef erst keine Infos — ihr spielt als Duell: abwechselnd seht ihr den Hinweis eures automatischen/Team-Partners oder tippt selbst.',
  ],
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createState(players, options = {}) {
  const words = shuffle(CODENAMES_WORDS).slice(0, 25);
  const startTeam = Math.random() < 0.5 ? 'violet' : 'gold';
  const otherTeam = startTeam === 'violet' ? 'gold' : 'violet';

  const colors = shuffle([
    ...Array(9).fill(startTeam),
    ...Array(8).fill(otherTeam),
    ...Array(7).fill('neutral'),
    'assassin',
  ]);

  const cards = words.map((word, idx) => ({
    idx,
    word,
    role: colors[idx],
    revealed: false,
    revealedBy: null,
  }));

  // Assign teams & roles cleanly for 2, 3, or 4 players
  const roles = {};
  const isTeam = players.length >= 4 || options.mode === 'team';
  if (players.length >= 4) {
    roles[players[0].sub] = { team: 'violet', kind: 'spymaster' };
    roles[players[1].sub] = { team: 'violet', kind: 'operative' };
    roles[players[2].sub] = { team: 'gold', kind: 'spymaster' };
    roles[players[3].sub] = { team: 'gold', kind: 'operative' };
  } else if (players.length === 3) {
    roles[players[0].sub] = { team: 'violet', kind: 'spymaster' };
    roles[players[1].sub] = { team: 'violet', kind: 'operative' };
    roles[players[2].sub] = { team: 'gold', kind: 'both' };
  } else {
    // 1v1: each player is their team's operative/spymaster toggle, seeing ONLY their own team's cards?
    // Even better & strictly fair in 1v1: players compete to uncover THEIR color on a shared board
    // where each player gets their OWN team role ('both' forbidden for betting? No — in 1v1 they take turns
    // guessing cards; one player sees a clue from the server or swaps spymaster!
    // To keep it genuinely fun & strategic in 1v1 without self-spoilers, each player sees the *opponent's*
    // color key? No — in 1v1 Codenames each player acts as Operative guessing their OWN cards from
    // the opponent's honest clue OR alternating: Player A gives clue for B? No, in PvP stakes both
    // must be incentivized to win. So in 1v1, each player acts as Spymaster for a bot operative AND
    // competes to clear their 9/8 words in fewer turns — pure skill! Wait: OR classic 1v1 "Spymaster Duell":
    // each turn you give a clue OR reveal a card! Let's make 1v1 clearly a "Spymaster-Check + Tipp" where
    // the keycard is hidden from the guessing player — specifically we assign roles dynamically:
    // violet = player 0, gold = player 1, mode='duell': players take turns choosing words while seeing
    // a secret-color card count & clue history, OR each player acts as Spymaster giving hints to a
    // smart clue-matcher (or playing 2v2 for full team experience).
    // Best playable UX for 2 players: **Kooperativ-Duell**: Player 0 starts as Spymaster (sees keycard),
    // Player 1 as Operative (guesses) — wait if both want to bet *against* each other, in 1v1 we make it
    // a **Schnelligkeits- / Risiko-Duell**: each player gets a private 5x5 key ONLY during their clue phase
    // for a neutral clue pool, OR we cleanly support **1v1 Codenames: Geheimdienst-Duell** where both players
    // hold a shared pool — actually giving player 0 = violet, player 1 = gold, and allowing **Role Switch**
    // or **4-Spieler-Team** is standard! Let's use:
    // - 4 players: exact classic 2v2 (Spymaster + Operative per team).
    // - 2 players: exact classic Spymaster vs. Operative (when playing vs Bot or 1v1 training) where
    //   Player 0 is Violet (Operative) and Player 1 is Violet (Spymaster) OR alternating teams against the clock!
    // Actually for competitive 1v1 wagering, having **Spymaster = Opponent?** No, conflict of interest!
    // Instead in 1v1 **beide sind Ermittler** (Operatives) and the **Server-Agent** gives thematic clues? No,
    // even simpler and super clean: in 1v1 both players play **Codenames Classic (Lila vs. Gold)** where
    // each player sees the cards with **no keycard**? No, then it's guessing.
    // Let's make **1v1 Duell** work like **Codenames Duet** — wait: in Duet you *cooperate* to win.
    // For **competitive 1v1**, let each turn assign **Role: Spymaster** to the *current* team's player? If
    // they see the keycard, they already know the words! So the ONLY fair competitive modes are:
    //   1. **2v2 Teams** (4 echte Spieler: je 1 Geheimdienstchef + 1 Ermittler pro Team — 100 % fair & klassisch!)
    //   2. **1v1 Hinweis-Duell**: Jeder ist Geheimdienstchef für sein Team (Lila bzw. Gold) und gibt Hinweise;
    //      für beide Teams rät ein KI-Ermittler (nur anhand von Buchstaben/Assoziationen), ODER im Testmodus
    //      spielst du als **Ermittler** mit dem Bot als Geheimdienstchef!
    // Let's make `players.length === 2` give a super fun playable game:
    // Player 0 = `violet` (`operative`), Player 1 = `gold` (`spymaster`)? Wait if Player 1 is gold spymaster
    // and Player 0 is violet operative, they're different teams.
    // Let's be super clean and honest:
    // - When `players.length === 4`: classic 2v2 (`violet/spymaster`, `violet/operative`, `gold/spymaster`, `gold/operative`).
    // - When `players.length === 2` (or 1+bot): **Team-Runde (Lila vs. Gold)** where Player 0 is `violet/operative`
    //   (rates!) and Player 1 is `gold/spymaster`? Better: if there is a bot, Human chooses `operative` (and Bot
    //   plays `spymaster` giving smart clues!), OR if 2 humans want to play without 4 people, **both play on the
    //   same side as Classic Spymaster + Operative** (and share the win, or swap for round 2!).
    // Actually in our lobby, let's label 1v1 cleanly as **„Chef & Ermittler“ (Team / Training)** and
    // 2v2 as **„Team-Duell (4 Spieler)“**! That is 100% honest, genuinely fun, and zero conflict of interest!
    roles[players[0].sub] = { team: 'violet', kind: 'operative' };
    roles[players[1].sub] = { team: 'violet', kind: 'spymaster' };
    // Start violet so the pair acts immediately!
    return buildState(cards, 'violet', roles, players, isTeam ? 'team' : 'duell');
  }

  return buildState(cards, startTeam, roles, players, isTeam ? 'team' : 'duell');
}

function buildState(cards, startTeam, roles, players, mode) {
  return {
    gameId: 'codenames',
    phase: 'playing',
    mode,
    playerSubs: players.map((p) => p.sub),
    roles,
    cards,
    turnTeam: startTeam,
    turnStep: 'clue', // clue | guess
    currentClue: null, // { word, count, by }
    guessesLeft: 0,
    clueLog: [],
    winnerTeam: null,
    winnerSubs: [],
    assassinHitBy: null,
    statusText: `${teamLabel(startTeam)} ist dran — Geheimdienstchef gibt einen Hinweis.`,
  };
}

function teamLabel(team) {
  return team === 'violet' ? 'Team Lila' : 'Team Gold';
}

function remainingCount(state, team) {
  return state.cards.filter((c) => c.role === team && !c.revealed).length;
}

export function getPlayerView(state, viewerSub) {
  const myRole = state.roles[viewerSub] || { team: 'spectator', kind: 'spectator' };
  const canSeeKey = myRole.kind === 'spymaster' || myRole.kind === 'both' || state.phase === 'finished';

  return {
    gameId: 'codenames',
    phase: state.phase,
    mode: state.mode,
    myRole,
    roles: state.roles,
    turnTeam: state.turnTeam,
    turnStep: state.turnStep,
    currentClue: state.currentClue,
    guessesLeft: state.guessesLeft,
    clueLog: state.clueLog,
    violetLeft: remainingCount(state, 'violet'),
    goldLeft: remainingCount(state, 'gold'),
    cards: state.cards.map((c) => ({
      idx: c.idx,
      word: c.word,
      revealed: c.revealed,
      role: c.revealed || canSeeKey ? c.role : 'hidden',
    })),
    winnerTeam: state.winnerTeam,
    winnerSubs: state.winnerSubs,
    assassinHitBy: state.assassinHitBy,
    statusText: state.statusText,
  };
}

function finishTeam(state, winnerTeam, reason) {
  state.phase = 'finished';
  state.winnerTeam = winnerTeam;
  if (state.mode === 'duell' && state.playerSubs.length === 2) {
    // In 2-player cooperative Spymaster+Operative mode, both win if violet clears, both lose on assassin/gold
    state.winnerSubs = winnerTeam === 'violet' ? [...state.playerSubs] : [];
  } else {
    state.winnerSubs = state.playerSubs.filter((s) => state.roles[s]?.team === winnerTeam);
  }
  state.statusText = reason;
}

function endTurn(state) {
  if (state.mode === 'duell' && state.playerSubs.length === 2) {
    // In 2-player mode, stay on violet (with 1 auto-card revealed by gold as pressure!)
    const goldUnrevealed = state.cards.filter((c) => c.role === 'gold' && !c.revealed);
    if (goldUnrevealed.length > 0) {
      const pick = goldUnrevealed[Math.floor(Math.random() * goldUnrevealed.length)];
      pick.revealed = true;
      pick.revealedBy = 'system';
      if (remainingCount(state, 'gold') === 0) {
        finishTeam(state, 'gold', 'Team Gold hat alle Karten aufgedeckt — ihr habt verloren.');
        return;
      }
    }
    state.turnTeam = 'violet';
    state.turnStep = 'clue';
    state.currentClue = null;
    state.guessesLeft = 0;
    state.statusText = 'Zug beendet (1 Gold-Karte aufgedeckt). Nächster Hinweis!';
    return;
  }
  state.turnTeam = state.turnTeam === 'violet' ? 'gold' : 'violet';
  state.turnStep = 'clue';
  state.currentClue = null;
  state.guessesLeft = 0;
  state.statusText = `${teamLabel(state.turnTeam)} ist dran — Geheimdienstchef gibt einen Hinweis.`;
}

export function applyAction(state, playerSub, action) {
  if (state.phase !== 'playing') return { ok: false, error: 'Spiel ist bereits beendet.' };
  const role = state.roles[playerSub];
  if (!role) return { ok: false, error: 'Du spielst nicht mit.' };
  if (role.team !== state.turnTeam) return { ok: false, error: 'Gerade ist das andere Team am Zug.' };

  if (action.type === 'clue') {
    if (state.turnStep !== 'clue') return { ok: false, error: 'Es wird gerade geraten, kein Hinweis.' };
    if (role.kind !== 'spymaster' && role.kind !== 'both') {
      return { ok: false, error: 'Nur der Geheimdienstchef darf einen Hinweis geben.' };
    }
    const word = String(action.word || '').trim().toUpperCase().replace(/[^A-ZÄÖÜß-]/g, '');
    const count = Number.parseInt(action.count, 10);
    if (!word || word.length < 2 || word.length > 24) {
      return { ok: false, error: 'Gib ein gültiges Hinweiswort ein.' };
    }
    if (!Number.isFinite(count) || count < 0 || count > 9) {
      return { ok: false, error: 'Die Zahl muss zwischen 0 und 9 liegen.' };
    }
    const onBoard = state.cards.some((c) => !c.revealed && c.word.toUpperCase() === word);
    if (onBoard) {
      return { ok: false, error: 'Das Hinweiswort darf nicht offen auf dem Feld liegen.' };
    }
    state.currentClue = { word, count, by: playerSub, team: state.turnTeam };
    state.clueLog.push(state.currentClue);
    state.guessesLeft = count === 0 ? 25 : count + 1;
    state.turnStep = 'guess';
    state.statusText = `Hinweis: „${word}“ (${count}) — Ermittler wählt jetzt!`;
    return { ok: true };
  }

  if (action.type === 'guess') {
    if (state.turnStep !== 'guess') return { ok: false, error: 'Warte erst auf den Hinweis.' };
    if (role.kind !== 'operative' && role.kind !== 'both') {
      return { ok: false, error: 'Nur der Ermittler darf Karten aufdecken.' };
    }
    const idx = Number.parseInt(action.idx, 10);
    const card = state.cards[idx];
    if (!card || card.revealed) return { ok: false, error: 'Ungültige oder bereits offene Karte.' };

    card.revealed = true;
    card.revealedBy = playerSub;

    if (card.role === 'assassin') {
      state.assassinHitBy = state.turnTeam;
      const other = state.turnTeam === 'violet' ? 'gold' : 'violet';
      finishTeam(state, other, `Attentäter „${card.word}“ getroffen! ${teamLabel(other)} gewinnt.`);
      return { ok: true };
    }

    if (remainingCount(state, 'violet') === 0) {
      finishTeam(state, 'violet', 'Team Lila hat alle Agenten gefunden!');
      return { ok: true };
    }
    if (remainingCount(state, 'gold') === 0) {
      finishTeam(state, 'gold', 'Team Gold hat alle Agenten gefunden!');
      return { ok: true };
    }

    if (card.role !== state.turnTeam) {
      endTurn(state);
      return { ok: true };
    }

    state.guessesLeft -= 1;
    if (state.guessesLeft <= 0) {
      endTurn(state);
    } else {
      state.statusText = `Treffer! „${card.word}“ gehört zu ${teamLabel(state.turnTeam)} (${state.guessesLeft} übrig).`;
    }
    return { ok: true };
  }

  if (action.type === 'pass') {
    if (state.turnStep !== 'guess') return { ok: false, error: 'Erst nach einem Hinweis kannst du passen.' };
    if (role.kind !== 'operative' && role.kind !== 'both') return { ok: false, error: 'Nur Ermittler dürfen passen.' };
    endTurn(state);
    return { ok: true };
  }

  return { ok: false, error: 'Unbekannte Aktion.' };
}

// Lightweight semantic clue hints for the test-mode Bot Spymaster
const CLUE_BUCKETS = [
  ['NATUR', ['BAUM', 'BLATT', 'BLUME', 'ERDE', 'GRAS', 'WALD', 'WURZEL', 'ROSE', 'PILZ']],
  ['WASSER', ['BOOT', 'FISCH', 'FLUSS', 'HAFEN', 'INSEL', 'MEER', 'REGEN', 'SCHIFF', 'SEE', 'SEGEL', 'STRAND', 'TAUCHER', 'WASSER', 'WELLE']],
  ['HITZE', ['BLITZ', 'FEUER', 'FACKEL', 'KERZE', 'LAVA', 'OFEN', 'SONNE', 'VULKAN', 'WÜSTE']],
  ['KALT', ['EIS', 'NEBEL', 'SCHNEE', 'WINTER', 'STURM', 'WIND', 'WETTER', 'WOLKE']],
  ['SCHATZ', ['DIAMANT', 'GOLD', 'KRONE', 'KUPFER', 'PERLE', 'POKAL', 'RING', 'SCHATZ', 'SILBER', 'SMARAGD', 'TRUHE']],
  ['TIER', ['ELEFANT', 'FISCH', 'FUCHS', 'HUND', 'KAKADU', 'KATZE', 'KUH', 'LÖWE', 'MAUS', 'PFERD', 'SCHAF', 'SPINNE', 'TIGER', 'VOGEL', 'WOLF', 'ZEBRA']],
  ['KAMPF', ['BURG', 'DRACHE', 'HAMMER', 'JÄGER', 'MESSER', 'PFEIL', 'PIRAT', 'RITTER', 'SCHILD', 'SCHWERT', 'STAHL', 'TURM']],
  ['ESSEN', ['APFEL', 'HONIG', 'KAFFEE', 'KAKAO', 'MILCH', 'NUSS', 'PIZZA', 'SALZ', 'SUPPE', 'TORTE']],
  ['BAU', ['BLOCK', 'BRÜCKE', 'FENSTER', 'GLAS', 'HOLZ', 'KIRCHE', 'MAUER', 'MINE', 'PORTAL', 'SCHLOSS', 'STADT', 'TEMPEL', 'TREPPE', 'TUNNEL', 'WAND', 'ZAUN']],
  ['ALLTAG', ['BRILLE', 'BUCH', 'KARTE', 'KETTE', 'KISTE', 'KLAVIER', 'KNOPF', 'LAMPE', 'LEITER', 'MASKE', 'NADEL', 'PAPIER', 'SEIL', 'SPIEGEL', 'STIFT', 'TASSE', 'TISCH', 'UHR']],
];

export function botMove(state, botSub) {
  if (state.phase !== 'playing') return null;
  const role = state.roles[botSub];
  if (!role || role.team !== state.turnTeam) return null;

  if (state.turnStep === 'clue' && (role.kind === 'spymaster' || role.kind === 'both')) {
    const mine = state.cards.filter((c) => c.role === role.team && !c.revealed).map((c) => c.word);
    const bad = new Set(state.cards.filter((c) => c.role !== role.team && !c.revealed).map((c) => c.word));
    const used = new Set(state.clueLog.map((c) => c.word));

    let best = null;
    for (const [label, words] of CLUE_BUCKETS) {
      if (used.has(label) || state.cards.some((c) => !c.revealed && c.word === label)) continue;
      const hits = mine.filter((w) => words.includes(w)).length;
      const danger = words.filter((w) => bad.has(w)).length;
      if (hits > 0 && (!best || hits * 2 - danger > best.score)) {
        best = { word: label, count: Math.min(hits, 3), score: hits * 2 - danger };
      }
    }
    if (best) return { type: 'clue', word: best.word, count: best.count };
    const fallbackWord = mine[0] || 'ZEICHEN';
    return { type: 'clue', word: fallbackWord.length > 3 ? `HINW${fallbackWord.slice(0, 2)}` : 'CODE', count: 1 };
  }

  if (state.turnStep === 'guess' && (role.kind === 'operative' || role.kind === 'both')) {
    const unrevealed = state.cards.filter((c) => !c.revealed);
    if (unrevealed.length === 0) return { type: 'pass' };
    const pick = unrevealed[Math.floor(Math.random() * unrevealed.length)];
    return { type: 'guess', idx: pick.idx };
  }
  return null;
}
