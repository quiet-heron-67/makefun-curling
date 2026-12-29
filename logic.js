'use strict';
/* Pure curling logic: shared by the browser game (classic script) and Node tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CurlingLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  var SHEET = {
    halfWidth: 2.375,        // metres from centre line to side line
    hackY: 0,
    hogY: 6.4,               // far hog line (from hack)
    teeY: 19.0,              // house centre / button
    backY: 20.83,            // back line
    houseRadius: 1.83,       // 12-foot ring
    ringRadii: [1.83, 1.22, 0.61, 0.15],
    stoneRadius: 0.145,
    fgzFrontY: 6.4           // free guard zone: hog line to tee, excluding house
  };
  var TEAMS = ['player', 'ai'];
  var STONES_PER_TEAM = 8;
  var REGULATION_ENDS = 8;

  function distToButton(s) {
    var dx = s.x, dy = s.y - SHEET.teeY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function inHouse(s) { return distToButton(s) <= SHEET.houseRadius + SHEET.stoneRadius; }
  function inPlay(s) {
    return Math.abs(s.x) <= SHEET.halfWidth && s.y >= SHEET.hogY - 0.001 && s.y <= SHEET.backY + SHEET.stoneRadius;
  }
  function inFreeGuardZone(s) {
    return s.y > SHEET.hogY && s.y < SHEET.teeY && !inHouse(s) && Math.abs(s.x) <= SHEET.halfWidth;
  }

  /* Score one end. stones: [{team,x,y}] settled & in play.
     Returns {scoringTeam|null, points, counting:[stone...]} */
  function scoreEnd(stones) {
    var live = stones.filter(function (s) { return inPlay(s) && inHouse(s); })
      .map(function (s) { return { stone: s, d: distToButton(s) }; })
      .sort(function (a, b) { return a.d - b.d; });
    if (!live.length) return { scoringTeam: null, points: 0, counting: [] };
    var team = live[0].stone.team;
    var counting = [];
    for (var i = 0; i < live.length; i++) {
      if (live[i].stone.team !== team) break;
      counting.push(live[i].stone);
    }
    return { scoringTeam: team, points: counting.length, counting: counting };
  }

  /* Who throws next / hammer. Player throws first stone of every end
     (per brief); hammer = last stone. If player is first, AI holds hammer
     unless hammerTeam says otherwise — first thrower is the non-hammer team. */
  function firstThrower(hammerTeam) { return hammerTeam === 'player' ? 'ai' : 'player'; }
  function nextHammer(prevHammer, result) {
    if (!result.scoringTeam) return prevHammer;              // blank end: hammer stays
    return result.scoringTeam === 'player' ? 'ai' : 'player'; // scorer gives up hammer
  }
  function turnTeam(hammerTeam, thrownCount) {
    var first = firstThrower(hammerTeam);
    return thrownCount % 2 === 0 ? first : (first === 'player' ? 'ai' : 'player');
  }
  function matchWinner(score, endsPlayed, totalEnds) {
    if (endsPlayed < totalEnds) return null;
    if (score.player === score.ai) return 'extra';           // tied -> extra end
    return score.player > score.ai ? 'player' : 'ai';
  }

  /* Free guard zone rule: before the 5th stone of the end is delivered
     (i.e. while thrownCount < 5 counting the delivered stone), an opponent
     stone resting in the FGZ may not be removed from play. If it is, the
     removed stone is replaced and the delivered stone is taken out.
     prev: stones before delivery [{id,team,x,y}]; after: settled stones.
     Returns {violation, stones} with corrected stone list. */
  function applyFreeGuardRule(prev, after, deliveredId, deliveredTeam, thrownCount) {
    if (thrownCount >= 5) return { violation: false, stones: after };
    var afterIds = {};
    after.forEach(function (s) { afterIds[s.id] = s; });
    var removed = prev.filter(function (s) {
      return s.team !== deliveredTeam && inFreeGuardZone(s) && !afterIds[s.id];
    });
    if (!removed.length) return { violation: false, stones: after };
    var corrected = after.filter(function (s) { return s.id !== deliveredId; });
    removed.forEach(function (s) { corrected.push({ id: s.id, team: s.team, x: s.x, y: s.y, vx: 0, vy: 0, spin: 0 }); });
    return { violation: true, stones: corrected, replaced: removed.map(function (s) { return s.id; }) };
  }

  /* Physics step. stones mutated in place; opts: {dt, sweepingId, friction}
     Returns array of collision events [{a,b,impact}]. */
  function stepPhysics(stones, opts) {
    var dt = opts.dt;
    var baseFriction = opts.friction != null ? opts.friction : 0.16; // m/s^2
    var events = [];
    stones.forEach(function (s) {
      var speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      if (speed <= 0) return;
      var sweeping = opts.sweepingId === s.id;
      var friction = baseFriction * (sweeping ? 0.55 : 1);
      // Curl: lateral acceleration from rotation, stronger as stone slows.
      var curlAccel = (s.spin || 0) * 0.055 * (sweeping ? 0.45 : 1) * Math.min(1, 1.6 / Math.max(speed, 0.4));
      var px = -s.vy / speed, py = s.vx / speed; // perpendicular (left of travel)
      s.vx += px * curlAccel * dt;
      s.vy += py * curlAccel * dt;
      speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      var newSpeed = Math.max(0, speed - friction * dt);
      if (speed > 0) { s.vx *= newSpeed / speed; s.vy *= newSpeed / speed; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle = (s.angle || 0) + (s.spin || 0) * dt * 1.4;
    });
    // Collisions: equal mass, near-elastic.
    for (var i = 0; i < stones.length; i++) {
      for (var j = i + 1; j < stones.length; j++) {
        var a = stones[i], b = stones[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var minD = SHEET.stoneRadius * 2;
        var d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD || d2 === 0) continue;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        var overlap = (minD - d) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        var rvx = b.vx - a.vx, rvy = b.vy - a.vy;
        var vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          var restitution = 0.96;
          var impulse = -(1 + restitution) * vn / 2;
          a.vx -= impulse * nx; a.vy -= impulse * ny;
          b.vx += impulse * nx; b.vy += impulse * ny;
          events.push({ a: a.id, b: b.id, impact: Math.abs(vn) });
        }
      }
    }
    return events;
  }

  function allStopped(stones) {
    return stones.every(function (s) { return Math.abs(s.vx) < 0.005 && Math.abs(s.vy) < 0.005; });
  }
  function pruneOutOfPlay(stones, deliveredId) {
    // A delivered stone that never crosses the hog line (and touches nothing)
    // is removed; any stone beyond back/side lines is removed.
    return stones.filter(function (s) {
      if (Math.abs(s.x) > SHEET.halfWidth + SHEET.stoneRadius) return false;
      if (s.y > SHEET.backY + SHEET.stoneRadius) return false;
      if (s.id === deliveredId && s.y < SHEET.hogY && !s.touched) return false;
      if (s.y < SHEET.hogY - 2.5) return false;
      return true;
    });
  }

  /* Aim helper: given target point and desired arrival, suggest power 0..1.
     Launch speed needed to stop near distance d with friction f: v=sqrt(2 f d). */
  function speedForDistance(d, friction) { return Math.sqrt(2 * (friction || 0.16) * Math.max(d, 0)); }
  function powerToSpeed(power) { return 1.1 + power * 2.6; }   // m/s, power 0..1
  function speedToPower(speed) { return Math.max(0, Math.min(1, (speed - 1.1) / 2.6)); }

  /* AI shot selection. difficulty: 'easy'|'normal'|'hard'.
     rng: function returning 0..1 (injectable for tests).
     Returns {angle(rad from +y axis), power 0..1, spin -1..1, kind}. */
  function aiShot(state, difficulty, rng) {
    rng = rng || Math.random;
    var err = difficulty === 'hard' ? 0.35 : difficulty === 'easy' ? 1.5 : 0.8;
    var gauss = function () { return (rng() + rng() + rng() - 1.5) / 1.5; }; // -1..1
    var stones = state.stones;
    var mine = stones.filter(function (s) { return s.team === 'ai' && inHouse(s); });
    var theirs = stones.filter(function (s) { return s.team === 'player' && inHouse(s); })
      .sort(function (a, b) { return distToButton(a) - distToButton(b); });
    var thrown = state.thrownCount;
    var kind = 'draw', tx = 0, ty = SHEET.teeY;
    if (theirs.length && thrown >= 4 && (!mine.length || distToButton(theirs[0]) < Math.min.apply(null, mine.map(distToButton)))) {
      kind = 'takeout'; tx = theirs[0].x; ty = theirs[0].y;
    } else if (mine.length && thrown < 6) {
      kind = 'guard'; tx = mine[0].x * 0.8; ty = SHEET.teeY - 3.4;
    } else {
      tx = gauss() * 0.35; ty = SHEET.teeY + gauss() * 0.3;
    }
    tx += gauss() * 0.14 * err;
    var dist = Math.sqrt(tx * tx + ty * ty);
    var arrival = kind === 'takeout' ? 1.15 : 0;
    var speed = Math.sqrt(Math.pow(speedForDistance(dist), 2) + arrival * arrival);
    speed *= 1 + gauss() * 0.035 * err;
    var spin = (rng() < 0.5 ? -1 : 1) * (0.35 + rng() * 0.4);
    // Aim off-line opposite the curl so the stone bends back to target.
    var curlOffset = spin * 0.55;
    var angle = Math.atan2(tx - curlOffset, ty);
    return { angle: angle, power: speedToPower(speed), spin: spin, kind: kind };
  }

  return {
    SHEET: SHEET, TEAMS: TEAMS, STONES_PER_TEAM: STONES_PER_TEAM,
    REGULATION_ENDS: REGULATION_ENDS,
    distToButton: distToButton, inHouse: inHouse, inPlay: inPlay,
    inFreeGuardZone: inFreeGuardZone, scoreEnd: scoreEnd,
    firstThrower: firstThrower, nextHammer: nextHammer, turnTeam: turnTeam,
    matchWinner: matchWinner, applyFreeGuardRule: applyFreeGuardRule,
    stepPhysics: stepPhysics, allStopped: allStopped, pruneOutOfPlay: pruneOutOfPlay,
    speedForDistance: speedForDistance, powerToSpeed: powerToSpeed,
    speedToPower: speedToPower, aiShot: aiShot
  };
});
