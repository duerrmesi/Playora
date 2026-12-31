import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GAMES, GAME_LIST } from '../server/games/index.js';
import { calcFeeBreakdown } from '../server/config.js';

// 1. Syntax check all server and client JS files
function collectJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...collectJs(full));
    else if (ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const files = ['server.js', ...collectJs('server'), ...collectJs('public/js')];
for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
console.log(`OK syntax check (${files.length} files)`);

// 2. HugoPay fee calculation check (4-10%, 50/50 tax split)
const fee = calcFeeBreakdown(100000, 2, 500);
assert.equal(fee.total, 200000);
assert.equal(fee.fee, 10000);
assert.equal(fee.tax, 5000);
assert.equal(fee.share, 5000);
assert.equal(fee.toShare, 190000);
console.log('OK fee breakdown');

// 3. Verify all 8 game engines finish cleanly and redact secrets
const p1 = { sub: 'p1', name: 'Alice' };
const p2 = { sub: 'p2', name: 'Bob' };
for (const meta of GAME_LIST) {
  const mod = GAMES[meta.id];
  const state = mod.createState([p1, p2], meta.defaultOptions);
  const v1 = mod.getPlayerView(state, 'p1');
  const v2 = mod.getPlayerView(state, 'p2');
  if (meta.id === 'wordle' || meta.id === 'codebreaker') {
    assert.equal(v1.secret, null);
    assert.equal(v2.secret, null);
  }
  if (meta.id === 'codenames') {
    assert.ok(v1.cards.every((c) => c.role === 'hidden'));
    assert.ok(v2.cards.some((c) => c.role !== 'hidden'));
  }
  let steps = 0;
  while (state.phase !== 'finished' && steps < 400) {
    let moved = false;
    for (const p of [p1, p2]) {
      const m = mod.botMove(state, p.sub);
      if (m) {
        const res = mod.applyAction(state, p.sub, m);
        assert.equal(res.ok, true, `${meta.id}: ${res.error}`);
        moved = true;
        break;
      }
    }
    if (!moved) break;
    steps++;
  }
  assert.equal(state.phase, 'finished', `${meta.id} did not finish`);
}
console.log(`OK all ${GAME_LIST.length} game engines`);

// 4. Kakao-Duell Rematch & Classic edge cases
{
  const k = GAMES.kakao;
  const st = k.createState([p1, p2], { mode: 'rematch', total: 50 });
  assert.equal(k.applyAction(st, 'p1', { type: 'take', count: 10 }).ok, true);
  assert.equal(k.applyAction(st, 'p2', { type: 'take', count: 10 }).ok, false);
  const st2 = k.createState([p1, p2], { mode: 'classic', total: 30 });
  st2.remaining = 3;
  assert.equal(k.applyAction(st2, 'p1', { type: 'take', count: 5 }).ok, false);
  assert.equal(k.applyAction(st2, 'p1', { type: 'take', count: 3 }).ok, true);
  assert.equal(st2.phase, 'finished');
}
console.log('OK Kakao-Duell edge cases');
