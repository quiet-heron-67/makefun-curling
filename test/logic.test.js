'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const T = L.SHEET.teeY;
const stone = (id, team, x, y, extra) => Object.assign({ id, team, x, y, vx: 0, vy: 0, spin: 0 }, extra || {});

test('house / button geometry', () => {
  assert.equal(L.distToButton(stone(1, 'player', 0, T)), 0);
  assert.ok(L.inHouse(stone(1, 'player', 0, T)));
  assert.ok(!L.inHouse(stone(1, 'player', 0, T - 3)));
  assert.ok(L.inFreeGuardZone(stone(1, 'player', 0.2, T - 3)));
  assert.ok(!L.inFreeGuardZone(stone(1, 'player', 0, T)));
});

test('scoring counts only closest team stones in house', () => {
  const r = L.scoreEnd([
    stone(1, 'player', 0.1, T), stone(2, 'player', -0.4, T + 0.3),
    stone(3, 'ai', 0.8, T), stone(4, 'player', 0, T - 4)
  ]);
  assert.equal(r.scoringTeam, 'player');
  assert.equal(r.points, 2);
});

test('blank end when house empty; hammer stays', () => {
  const r = L.scoreEnd([stone(1, 'ai', 0, T - 4)]);
  assert.equal(r.scoringTeam, null);
  assert.equal(L.nextHammer('ai', r), 'ai');
  assert.equal(L.nextHammer('ai', { scoringTeam: 'ai' }), 'player');
});

test('turn order alternates, hammer throws last', () => {
  assert.equal(L.turnTeam('ai', 0), 'player'); // player first, AI hammer
  assert.equal(L.turnTeam('ai', 15), 'ai');
  assert.equal(L.turnTeam('player', 15), 'player');
});

test('match winner and extra end on tie', () => {
  assert.equal(L.matchWinner({ player: 5, ai: 3 }, 8, 8), 'player');
  assert.equal(L.matchWinner({ player: 4, ai: 4 }, 8, 8), 'extra');
  assert.equal(L.matchWinner({ player: 9, ai: 0 }, 4, 8), null);
});

test('free guard zone: early removal is replaced, shooter removed', () => {
  const guard = stone(1, 'player', 0.1, T - 3);
  const after = [stone(2, 'ai', 0.1, T - 3.2)]; // guard knocked out
  const r = L.applyFreeGuardRule([guard], after, 2, 'ai', 3);
  assert.equal(r.violation, true);
  assert.deepEqual(r.stones.map(s => s.id), [1]);
  const late = L.applyFreeGuardRule([guard], after, 2, 'ai', 6);
  assert.equal(late.violation, false);
});

test('physics: friction stops a stone near predicted distance', () => {
  const s = stone(1, 'player', 0, 0, { vy: L.speedForDistance(19) });
  for (let i = 0; i < 60 * 30 && !L.allStopped([s]); i++) L.stepPhysics([s], { dt: 1 / 60 });
  assert.ok(Math.abs(s.y - 19) < 0.6, 'stopped at ' + s.y);
});

test('physics: sweeping extends travel, spin curls sideways', () => {
  const run = (opts) => {
    const s = stone(1, 'player', 0, 0, { vy: 2.4, spin: opts.spin || 0 });
    for (let i = 0; i < 60 * 30 && !L.allStopped([s]); i++)
      L.stepPhysics([s], { dt: 1 / 60, sweepingId: opts.sweep ? 1 : null });
    return s;
  };
  assert.ok(run({ sweep: true }).y > run({}).y + 1);
  assert.ok(Math.abs(run({ spin: 1 }).x) > 0.15);
  assert.ok(run({ spin: 1 }).x * run({ spin: -1 }).x < 0);
});

test('physics: head-on collision transfers momentum', () => {
  const a = stone(1, 'player', 0, 10, { vy: 1.5 });
  const b = stone(2, 'ai', 0, 11);
  let events = [];
  for (let i = 0; i < 120; i++) events = events.concat(L.stepPhysics([a, b], { dt: 1 / 60 }));
  assert.ok(events.length >= 1);
  assert.ok(b.y > 11.3, 'target moved to ' + b.y);
  assert.ok(a.y < b.y);
});

test('prune: short delivered stone and out-of-bounds removed', () => {
  const kept = L.pruneOutOfPlay([
    stone(1, 'player', 0, 3),                 // delivered, short of hog
    stone(2, 'ai', 3.5, T),                   // side out
    stone(3, 'ai', 0, T)                      // in house
  ], 1);
  assert.deepEqual(kept.map(s => s.id), [3]);
});

test('power mapping round-trips and draw weight reaches house', () => {
  assert.ok(Math.abs(L.speedToPower(L.powerToSpeed(0.7)) - 0.7) < 1e-9);
  const drawPower = L.speedToPower(L.speedForDistance(T));
  assert.ok(drawPower > 0.3 && drawPower < 0.85);
});

test('AI chooses takeout vs guard vs draw sensibly', () => {
  let seed = 42; const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const draw = L.aiShot({ stones: [], thrownCount: 0 }, 'normal', rng);
  assert.equal(draw.kind, 'draw');
  assert.ok(draw.power > 0 && draw.power <= 1);
  const take = L.aiShot({ stones: [stone(1, 'player', 0.1, T)], thrownCount: 8 }, 'hard', rng);
  assert.equal(take.kind, 'takeout');
  assert.ok(take.power > draw.power);
});
