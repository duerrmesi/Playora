function pathFromPoints(pts) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  return d;
}

export function render(container, ctx) {
  const { game, sendAction, notify } = ctx;
  const W = game.width || 640;
  const H = game.height || 420;

  const edgesSvg = game.edges.map((e) => {
    const stroke = e.color === 'gold' ? '#e59f00' : '#5c2d91';
    return `<path d="${pathFromPoints(e.points)}" fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }).join('');

  const dotsSvg = game.dots.map((d) => {
    const lives = Math.max(0, 3 - d.degree);
    const fill = lives === 0 ? '#9c92b0' : '#22104a';
    const ring = lives === 0 ? '#d8d2e5' : '#ffd043';
    return `
      <g class="sprout-dot" data-dot-id="${d.id}" style="cursor:${game.isMyTurn && lives > 0 ? 'crosshair' : 'default'}">
        <circle cx="${d.x}" cy="${d.y}" r="14" fill="${fill}" stroke="${ring}" stroke-width="3"/>
        <text x="${d.x}" y="${d.y + 5}" text-anchor="middle" fill="#fff" font-family="Baloo 2, sans-serif" font-weight="800" font-size="13">${lives}</text>
      </g>
    `;
  }).join('');

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <span class="pill">Züge: ${game.movesPlayed} / max ${game.maxMoves}</span>
        <span class="pill gold">Freie Anschlüsse: ${game.freeLives}</span>
      </div>
      ${game.isMyTurn ? `<button type="button" class="btn btn-soft btn-sm" id="sp-no-moves">Kein Zug mehr möglich</button>` : ''}
    </div>
    <p style="margin:0 0 10px;font-size:13px;color:#6b5a88">
      Halte die Maustaste (oder den Finger) auf einem Punkt mit Zahl &gt; 0 gedrückt und ziehe eine Kurve zu einem anderen freien Punkt (oder als Schleife zurück zum selben Punkt). Die Zahl zeigt die freien Anschlüsse.
    </p>
    <div class="svg-stage">
      <svg id="sprouts-svg" viewBox="0 0 ${W} ${H}" width="${W}" style="touch-action:none;user-select:none">
        <rect width="${W}" height="${H}" fill="#fbf8ff"/>
        ${edgesSvg}
        <path id="sprouts-preview" fill="none" stroke="#12813a" stroke-width="4" stroke-dasharray="8 5" stroke-linecap="round" d=""/>
        ${dotsSvg}
      </svg>
    </div>
  `;

  container.querySelector('#sp-no-moves')?.addEventListener('click', () => {
    sendAction({ type: 'no_moves' });
  });

  if (!game.isMyTurn) return;

  const svg = container.querySelector('#sprouts-svg');
  const preview = container.querySelector('#sprouts-preview');
  let drawing = false;
  let startDot = null;
  let points = [];

  const svgPoint = (ev) => {
    const rect = svg.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * W,
      y: ((ev.clientY - rect.top) / rect.height) * H,
    };
  };

  const nearestDot = (p, maxDist = 26) => {
    let best = null;
    let bestD = maxDist;
    for (const d of game.dots) {
      if (d.degree >= 3) continue;
      const dist = Math.hypot(p.x - d.x, p.y - d.y);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  };

  svg.addEventListener('pointerdown', (ev) => {
    const p = svgPoint(ev);
    const d = nearestDot(p, 28);
    if (!d) return;
    drawing = true;
    startDot = d;
    points = [{ x: d.x, y: d.y }];
    svg.setPointerCapture(ev.pointerId);
    preview.setAttribute('d', '');
  });

  svg.addEventListener('pointermove', (ev) => {
    if (!drawing) return;
    const p = svgPoint(ev);
    const last = points[points.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 7) {
      points.push(p);
      preview.setAttribute('d', pathFromPoints(points));
    }
  });

  const endDraw = (ev) => {
    if (!drawing) return;
    drawing = false;
    const p = svgPoint(ev);
    const endDot = nearestDot(p, 30);
    preview.setAttribute('d', '');
    if (!endDot) {
      notify('Lass die Kurve auf einem freien Punkt (Zahl > 0) los.', 'error');
      return;
    }
    if (endDot.id === startDot.id && startDot.degree > 1) {
      notify('Für eine Schleife braucht der Punkt mindestens 2 freie Anschlüsse.', 'error');
      return;
    }
    points.push({ x: endDot.x, y: endDot.y });
    sendAction({ type: 'move', fromId: startDot.id, toId: endDot.id, points });
    points = [];
    startDot = null;
  };

  svg.addEventListener('pointerup', endDraw);
  svg.addEventListener('pointercancel', () => {
    drawing = false;
    preview.setAttribute('d', '');
  });
}
