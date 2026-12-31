// Pixel-art Minecraft bust SVG fallback (when offline or for Gast/Bot)
export function fallbackAvatarSvg(name = 'Gast', isBot = false) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const palettes = [
    { hair: '#5a3a22', skin: '#f1c29b', shirt: '#3f7eb3', accent: '#62a4db', eye: '#2a6bb5' },
    { hair: '#2e1f19', skin: '#f3cfb0', shirt: '#5c2d91', accent: '#8e57cc', eye: '#6a2bd6' },
    { hair: '#c98e2b', skin: '#f5ccb0', shirt: '#12813a', accent: '#36b563', eye: '#1a7a44' },
    { hair: '#7c321d', skin: '#e8b58d', shirt: '#c9383b', accent: '#ea6063', eye: '#2e2b36' },
  ];
  const p = isBot
    ? { hair: '#2b1a4a', skin: '#d8c5f0', shirt: '#ffd043', accent: '#ffea9a', eye: '#5c2d91' }
    : palettes[Math.abs(hash) % palettes.length];

  return `
    <svg viewBox="0 0 64 76" width="96" height="114" style="image-rendering:pixelated" aria-hidden="true">
      <rect x="16" y="4" width="32" height="32" fill="${p.skin}"/>
      <rect x="16" y="4" width="32" height="10" fill="${p.hair}"/>
      <rect x="16" y="14" width="6" height="6" fill="${p.hair}"/>
      <rect x="42" y="14" width="6" height="6" fill="${p.hair}"/>
      <rect x="22" y="20" width="6" height="5" fill="#fff"/>
      <rect x="36" y="20" width="6" height="5" fill="#fff"/>
      <rect x="25" y="20" width="3" height="5" fill="${p.eye}"/>
      <rect x="36" y="20" width="3" height="5" fill="${p.eye}"/>
      <rect x="28" y="29" width="8" height="2" fill="#c98e70"/>
      <rect x="16" y="36" width="32" height="36" fill="${p.shirt}"/>
      <rect x="24" y="36" width="16" height="8" fill="${p.accent}"/>
      <rect x="4" y="36" width="12" height="28" fill="${p.shirt}"/>
      <rect x="4" y="58" width="12" height="8" fill="${p.skin}"/>
      <rect x="48" y="20" width="12" height="28" fill="${p.shirt}"/>
      <rect x="48" y="12" width="12" height="8" fill="${p.skin}"/>
    </svg>
  `;
}

export function renderAvatarInto(container, name, isBot = false, allowExternal = false) {
  if (!container) return;
  container.innerHTML = fallbackAvatarSvg(name || 'Gast', isBot);
  if (!allowExternal || isBot || !name || name === 'Gast') return;
  const safe = encodeURIComponent(name.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16) || 'Steve');
  const img = new Image();
  img.alt = name;
  img.loading = 'lazy';
  img.src = `https://mc-heads.net/body/${safe}/110`;
  img.onload = () => {
    container.innerHTML = '';
    container.appendChild(img);
  };
}

export function renderHeadHtml(name, isBot = false, allowExternal = false) {
  if (isBot) {
    return `<span style="font-weight:800;color:#ffd043;font-size:13px">BOT</span>`;
  }
  const initial = escapeAttr((name || '?').slice(0, 1).toUpperCase());
  if (!allowExternal) {
    return `<span style="font-weight:800;color:#ffd043;font-size:14px">${initial}</span>`;
  }
  const safe = encodeURIComponent((name || 'Steve').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16));
  return `<img src="https://mc-heads.net/avatar/${safe}/40" alt="${escapeAttr(name)}" onerror="this.replaceWith(document.createTextNode('${initial}'))">`;
}

function escapeAttr(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
