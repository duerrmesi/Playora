// Draws the bespoke pixel-textured duel arena card echoing HugoSMP's End-Erweiterung visual
export function drawHeroArenaCanvas(canvas) {
  if (!canvas) return;
  const w = 160;
  const h = 105;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Deep violet layered pixel terrain
  ctx.fillStyle = '#331960';
  ctx.fillRect(0, 0, w, h);

  // Deterministic pseudo-random patches (End-stone / obsidian style)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 140; i++) {
    const px = Math.floor(rand() * w / 4) * 4;
    const py = Math.floor(rand() * h / 4) * 4;
    const rw = (2 + Math.floor(rand() * 5)) * 4;
    const rh = (2 + Math.floor(rand() * 4)) * 4;
    ctx.fillStyle = i % 3 === 0 ? '#45247d' : i % 3 === 1 ? '#573196' : '#28124d';
    ctx.fillRect(px, py, rw, rh);
  }

  // Bright inner bordered arena courtyard
  const bx = 28;
  const by = 14;
  const bw = w - 56;
  const bh = h - 28;

  ctx.fillStyle = '#1b0a38';
  ctx.fillRect(bx, by, bw, bh);

  // Checkerboard miniature duel tiles inside courtyard
  for (let y = 0; y < bh; y += 6) {
    for (let x = 0; x < bw; x += 6) {
      const dist = Math.hypot(x + 3 - bw / 2, y + 3 - bh / 2);
      if (dist < 18) {
        ctx.fillStyle = '#e7e2a8'; // central island glow
      } else if (rand() > 0.56) {
        ctx.fillStyle = (x + y) % 12 === 0 ? '#c8c08e' : '#8d6eb5';
      } else {
        ctx.fillStyle = (x + y) % 12 === 0 ? '#241046' : '#30165c';
      }
      ctx.fillRect(bx + x, by + y, 5, 5);
    }
  }

  // Inner central arena ring with golden trophy diamond
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  ctx.fillStyle = '#f3e9b5';
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c2d91';
  ctx.fillRect(cx - 5, cy - 5, 10, 10);
  ctx.fillStyle = '#ffd043';
  ctx.fillRect(cx - 3, cy - 3, 6, 6);

  // Tiny corner game markers (Ships, Words, Dots, Marshmallows)
  ctx.fillStyle = '#12813a';
  ctx.fillRect(bx + 6, by + 6, 10, 10);
  ctx.fillStyle = '#ffd043';
  ctx.fillRect(bx + bw - 16, by + 6, 10, 10);
  ctx.fillStyle = '#d00307';
  ctx.fillRect(bx + 6, by + bh - 16, 10, 10);
  ctx.fillStyle = '#e6d5fb';
  ctx.fillRect(bx + bw - 16, by + bh - 16, 10, 10);

  // Glowing magenta-pink border frame matching HugoSMP End card
  ctx.strokeStyle = '#ee92ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
}
