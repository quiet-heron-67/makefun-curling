'use strict';
/* Curling Clash — browser game. Logic lives in logic.js (CurlingLogic). */
(function () {
  var L = window.CurlingLogic, S = L.SHEET;
  var canvas = document.getElementById('rink');
  var ctx = canvas.getContext('2d');
  var W = canvas.width, H = canvas.height;
  var CX = W / 2, XSCALE = 94, YSCALE = 40.5, BOTTOM = H - 56;
  function px(x) { return CX + x * XSCALE; }
  function py(y) { return BOTTOM - y * YSCALE; }

  var els = {};
  ['score-player','score-ai','end-label','turn-label','stones-left','banner','hint',
   'aim','power','spin','aim-out','power-out','spin-out','btn-throw','btn-sweep',
   'btn-pause','btn-restart-end','btn-new-match','difficulty','btn-sound','btn-motion',
   'btn-help','help-dialog','btn-help-close','card-player','card-ai','hammer-player','hammer-ai'
  ].forEach(function (id) { els[id] = document.getElementById(id); });

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var state = null;
  var particles = [];
  var sweepHeld = false, sweepKey = false;
  var lastTime = 0, aiTimer = 0, bannerTimer = 0;
  var audio = { ctx: null, muted: false };

  function newMatch() {
    state = {
      phase: 'aim', paused: false,
      end: 1, totalEnds: L.REGULATION_ENDS, extraEnd: false,
      score: { player: 0, ai: 0 }, endScores: [],
      hammer: 'ai', stones: [], thrown: 0, nextId: 1,
      currentId: null, prevStones: [], message: '',
      difficulty: els.difficulty.value, winner: null, lastResult: null
    };
    startEnd();
    setHint('新比赛开始：你先投，AI 握有后手 🔨。拖动赛道瞄准，虚线是预测轨迹。');
  }
  function startEnd() {
    state.stones = []; state.thrown = 0; state.currentId = null;
    state.phase = 'aim'; state.paused = false;
    updateUI();
    maybeAiTurn();
  }
  function restartEnd() {
    if (!state) return;
    // Roll back this end if it was already scored.
    if (state.phase === 'end-over' && state.lastResult && state.lastResult.scoringTeam) {
      state.score[state.lastResult.scoringTeam] -= state.lastResult.points;
      state.endScores.pop();
    }
    state.lastResult = null;
    startEnd();
    setHint('本局已重开。');
  }
  function turn() { return L.turnTeam(state.hammer, state.thrown); }
  function expose() {
    window.__MAKEFUN_STATE__ = {
      phase: state.phase, turn: state.phase === 'aim' || state.phase === 'sliding' ? turn() : null,
      score: { player: state.score.player, ai: state.score.ai },
      end: state.end, totalEnds: state.totalEnds, thrown: state.thrown,
      hammer: state.hammer, stonesInPlay: state.stones.length,
      winner: state.winner, paused: state.paused
    };
  }
  function setHint(t) { els.hint.textContent = t; }
  function showBanner(t, ms) {
    els.banner.textContent = t; els.banner.hidden = false;
    bannerTimer = (ms || 2600) / 1000;
  }

  function updateUI() {
    els['score-player'].textContent = state.score.player;
    els['score-ai'].textContent = state.score.ai;
    els['end-label'].textContent = state.extraEnd ? '加时局' :
      '第 ' + state.end + ' / ' + state.totalEnds + ' 局';
    var t = turn();
    var labels = {
      aim: t === 'player' ? '你的回合' : 'AI 思考中…',
      sliding: t === 'player' ? '冰壶滑行中，扫冰！' : 'AI 的壶滑行中',
      'end-over': '本局结束', 'match-over': '比赛结束'
    };
    els['turn-label'].textContent = state.paused ? '已暂停' : (labels[state.phase] || '');
    var leftP = L.STONES_PER_TEAM - Math.ceil((state.thrown - (L.firstThrower(state.hammer) === 'player' ? 0 : 1)) / 2);
    var thrownP = state.stones.filter(function (s) { return s.team === 'player'; }).length;
    var thrownA = state.stones.filter(function (s) { return s.team === 'ai'; }).length;
    void leftP; void thrownP; void thrownA;
    var remP = L.STONES_PER_TEAM - countThrown('player');
    var remA = L.STONES_PER_TEAM - countThrown('ai');
    els['stones-left'].textContent = '🔴×' + remP + '  🟡×' + remA;
    els['card-player'].classList.toggle('active', (state.phase === 'aim' || state.phase === 'sliding') && t === 'player');
    els['card-ai'].classList.toggle('active', (state.phase === 'aim' || state.phase === 'sliding') && t === 'ai');
    els['hammer-player'].hidden = state.hammer !== 'player';
    els['hammer-ai'].hidden = state.hammer !== 'ai';
    els['btn-throw'].disabled = !(state.phase === 'aim' && t === 'player' && !state.paused);
    els['btn-sweep'].disabled = !(state.phase === 'sliding' && t === 'player' && !state.paused);
    els['btn-pause'].textContent = state.paused ? '继续' : '暂停';
    els['btn-pause'].setAttribute('aria-pressed', String(state.paused));
    expose();
  }
  function countThrown(team) {
    var first = L.firstThrower(state.hammer);
    var n = Math.floor(state.thrown / 2);
    if (state.thrown % 2 === 1 && first === team) n += 1;
    return n;
  }

  /* ---------- audio (WebAudio, generated, no files) ---------- */
  function beep(freq, dur, type, gain) {
    if (audio.muted) return;
    try {
      if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      var o = audio.ctx.createOscillator(), g = audio.ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.08, audio.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.ctx.currentTime + dur);
      o.connect(g); g.connect(audio.ctx.destination);
      o.start(); o.stop(audio.ctx.currentTime + dur);
    } catch (e) { /* audio unavailable: stay silent */ }
  }
  function thock(impact) { beep(140 + Math.min(impact, 2) * 90, 0.12, 'triangle', Math.min(0.16, 0.04 + impact * 0.07)); }

  /* ---------- throwing ---------- */
  function aimValues() {
    return {
      angle: parseFloat(els.aim.value) * Math.PI / 180,
      power: parseFloat(els.power.value) / 100,
      spin: parseFloat(els.spin.value) / 100
    };
  }
  function syncAimLabels() {
    var a = aimValues();
    els['aim-out'].textContent = (a.angle * 180 / Math.PI).toFixed(1).replace(/\.0$/, '') + '°';
    els['power-out'].textContent = Math.round(a.power * 100) + '%';
    els['spin-out'].textContent = a.spin > 0.05 ? '右旋' : a.spin < -0.05 ? '左旋' : '无旋';
  }
  function throwStone(team, shot) {
    state.prevStones = state.stones.map(function (s) {
      return { id: s.id, team: s.team, x: s.x, y: s.y };
    });
    var speed = L.powerToSpeed(shot.power);
    var stone = {
      id: state.nextId++, team: team, x: 0, y: 0.4,
      vx: Math.sin(shot.angle) * speed, vy: Math.cos(shot.angle) * speed,
      spin: shot.spin, angle: 0, touched: false
    };
    state.stones.push(stone);
    state.currentId = stone.id;
    state.thrown += 1;
    state.phase = 'sliding';
    beep(team === 'player' ? 520 : 392, 0.09, 'sine', 0.05);
    updateUI();
  }
  function maybeAiTurn() {
    if (state.phase !== 'aim' || turn() !== 'ai' || state.paused) return;
    aiTimer = reducedMotion ? 0.25 : 0.9;
  }
  function settle() {
    var delivered = state.stones.filter(function (s) { return s.id === state.currentId; })[0];
    var team = delivered ? delivered.team : turn();
    state.stones = L.pruneOutOfPlay(state.stones, state.currentId);
    var fgz = L.applyFreeGuardRule(state.prevStones, state.stones, state.currentId, team, state.thrown);
    state.stones = fgz.stones;
    if (fgz.violation) {
      showBanner('自由防守区犯规：守卫壶复位，你的壶被拿掉');
      setHint('前 4 只壶期间不能击出对方在自由防守区的守卫壶。');
      beep(196, 0.25, 'square', 0.05);
    }
    state.currentId = null;
    if (state.thrown >= L.STONES_PER_TEAM * 2) { finishEnd(); return; }
    state.phase = 'aim';
    updateUI();
    if (turn() === 'player') setHint('你的回合：瞄准后投壶。记住旋向会让壶后段弯曲。');
    maybeAiTurn();
  }
  function finishEnd() {
    var result = L.scoreEnd(state.stones);
    state.lastResult = result;
    if (result.scoringTeam) {
      state.score[result.scoringTeam] += result.points;
      state.endScores.push(result);
    } else state.endScores.push(result);
    state.hammer = L.nextHammer(state.hammer, result);
    var winner = L.matchWinner(state.score, state.end, state.totalEnds);
    var msg = !result.scoringTeam ? '空白局，双方不得分' :
      (result.scoringTeam === 'player' ? '你得 ' : 'AI 得 ') + result.points + ' 分';
    if (winner === 'extra') {
      state.extraEnd = true; state.totalEnds += 1; state.end += 1;
      state.phase = 'end-over';
      showBanner(msg + ' · 总比分打平，进入加时局！', 3400);
      beep(660, 0.2, 'sine', 0.07);
      setTimeout(function () { if (state.phase === 'end-over') startEnd(); }, reducedMotion ? 600 : 3000);
    } else if (winner) {
      state.winner = winner; state.phase = 'match-over';
      showBanner((winner === 'player' ? '🏆 你赢了！' : 'AI 获胜') +
        ' 总比分 ' + state.score.player + ' : ' + state.score.ai, 6000);
      setHint('比赛结束。点「新比赛」再来一场，或换个难度挑战。');
      beep(winner === 'player' ? 784 : 262, 0.35, 'sine', 0.08);
      if (winner === 'player' && !reducedMotion) confetti();
    } else {
      state.end += 1; state.phase = 'end-over';
      showBanner(msg + ' · 总比分 ' + state.score.player + ' : ' + state.score.ai, 3000);
      beep(587, 0.16, 'sine', 0.06);
      setTimeout(function () { if (state.phase === 'end-over') startEnd(); }, reducedMotion ? 600 : 2600);
    }
    updateUI();
  }
  function confetti() {
    for (var i = 0; i < 90; i++) {
      particles.push({
        x: Math.random() * W, y: -10 - Math.random() * 160,
        vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 130,
        r: 3 + Math.random() * 4, life: 3.2,
        color: ['#e23b3b', '#f2b705', '#1c6dd9', '#22b573'][i % 4]
      });
    }
  }

  /* ---------- rendering ---------- */
  function drawIce() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f4faff'); g.addColorStop(0.55, '#e2f1fd'); g.addColorStop(1, '#cfe9fb');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // side boards
    ctx.fillStyle = '#9fc6e8';
    ctx.fillRect(0, 0, px(-S.halfWidth) - 26, H);
    ctx.fillRect(px(S.halfWidth) + 26, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillRect(px(-S.halfWidth) - 26, 0, 5, H);
    ctx.fillRect(px(S.halfWidth) + 21, 0, 5, H);
    // ice texture streaks
    ctx.strokeStyle = 'rgba(140,190,235,.28)'; ctx.lineWidth = 2;
    for (var i = 0; i < 26; i++) {
      var x = px(-S.halfWidth) + ((i * 173) % (S.halfWidth * 2 * XSCALE));
      ctx.beginPath(); ctx.moveTo(x, (i * 211) % H); ctx.lineTo(x + 8, ((i * 211) % H) + 130); ctx.stroke();
    }
    // free guard zone tint
    ctx.fillStyle = 'rgba(242,183,5,.10)';
    ctx.fillRect(px(-S.halfWidth), py(S.teeY), S.halfWidth * 2 * XSCALE, (S.teeY - S.hogY) * YSCALE);
    // house rings (ellipses = perspective)
    var ringColors = ['#2f7fd0', '#ffffff', '#e23b3b', '#ffffff'];
    S.ringRadii.forEach(function (r, i) {
      ctx.beginPath();
      ctx.ellipse(CX, py(S.teeY), r * XSCALE, r * YSCALE, 0, 0, Math.PI * 2);
      ctx.fillStyle = ringColors[i]; ctx.fill();
      ctx.strokeStyle = 'rgba(20,70,130,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    });
    // button
    ctx.beginPath(); ctx.ellipse(CX, py(S.teeY), 7, 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#123a63'; ctx.fill();
    // lines
    function line(y, color, width, dash) {
      ctx.beginPath(); ctx.setLineDash(dash || []);
      ctx.moveTo(px(-S.halfWidth), py(y)); ctx.lineTo(px(S.halfWidth), py(y));
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.setLineDash([]);
    }
    line(S.hogY, '#e23b3b', 5);            // hog line
    line(S.backY, '#33475e', 3);           // back line
    line(S.teeY, 'rgba(51,71,94,.5)', 2);  // tee line
    // centre line
    ctx.beginPath(); ctx.setLineDash([8, 8]);
    ctx.moveTo(CX, py(S.backY)); ctx.lineTo(CX, py(0));
    ctx.strokeStyle = 'rgba(51,71,94,.4)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    // labels
    ctx.fillStyle = 'rgba(30,70,115,.75)';
    ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('HOG 线', px(-S.halfWidth) + 6, py(S.hogY) - 8);
    ctx.fillText('自由防守区', px(-S.halfWidth) + 6, py(S.hogY) - 30);
    ctx.fillText('大本营 House', px(-S.halfWidth) + 6, py(S.backY) - 8);
    ctx.textAlign = 'center';
    ctx.fillText('投壶区', CX, py(0) + 34);
    // hack
    ctx.fillStyle = '#33475e';
    ctx.fillRect(CX - 26, py(0.4) + 12, 52, 7);
  }
  function drawStone(s, highlight) {
    var x = px(s.x), y = py(s.y), r = 16;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y + 5, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,60,110,.25)'; ctx.fill();
    var body = ctx.createRadialGradient(x - 5, y - 6, 3, x, y, r + 2);
    body.addColorStop(0, '#fdfdfd'); body.addColorStop(0.65, '#cfd8e2'); body.addColorStop(1, '#8fa3b8');
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = body; ctx.fill();
    ctx.strokeStyle = 'rgba(40,70,105,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    // coloured top + rotating handle
    ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = s.team === 'player' ? '#e23b3b' : '#f2b705'; ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(s.angle || 0);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-r * 0.55, -3.2, r * 1.1, 6.4, 3.2); else ctx.rect(-r * 0.55, -3.2, r * 1.1, 6.4);
    ctx.fill(); ctx.restore();
    if (highlight) {
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(28,109,217,.85)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  function predictedPath() {
    var a = aimValues();
    var speed = L.powerToSpeed(a.power);
    var ghost = { id: -1, team: 'player', x: 0, y: 0.4,
      vx: Math.sin(a.angle) * speed, vy: Math.cos(a.angle) * speed, spin: a.spin, angle: 0 };
    var sim = state.stones.map(function (s) {
      return { id: s.id, team: s.team, x: s.x, y: s.y, vx: 0, vy: 0, spin: 0, angle: s.angle || 0 };
    });
    sim.push(ghost);
    var pts = [];
    for (var i = 0; i < 60 * 16; i++) {
      L.stepPhysics(sim, { dt: 1 / 60 });
      if (i % 7 === 0) pts.push({ x: ghost.x, y: ghost.y });
      if (L.allStopped(sim)) break;
    }
    return { pts: pts, end: { x: ghost.x, y: ghost.y } };
  }
  function drawAim() {
    if (state.phase !== 'aim' || turn() !== 'player' || state.paused) return;
    var p = predictedPath();
    ctx.save();
    ctx.beginPath();
    p.pts.forEach(function (pt, i) {
      if (i === 0) ctx.moveTo(px(pt.x), py(pt.y)); else ctx.lineTo(px(pt.x), py(pt.y));
    });
    ctx.strokeStyle = 'rgba(28,109,217,.75)'; ctx.lineWidth = 3;
    ctx.setLineDash([2, 9]); ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]);
    // resting marker
    ctx.beginPath(); ctx.arc(px(p.end.x), py(p.end.y), 17, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(226,59,59,.8)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
    drawStone({ team: 'player', x: 0, y: 0.4, angle: 0 }, true);
  }
  function drawSweeping() {
    if (state.phase !== 'sliding' || turn() !== 'player') return;
    var s = state.stones.filter(function (st) { return st.id === state.currentId; })[0];
    if (!s) return;
    var active = sweepHeld || sweepKey;
    var x = px(s.x), y = py(s.y);
    ctx.save();
    ctx.strokeStyle = active ? '#d99e00' : 'rgba(120,140,160,.6)';
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    var wiggle = reducedMotion ? 0 : Math.sin(performance.now() / 45) * (active ? 14 : 5);
    [-1, 1].forEach(function (side) {
      ctx.beginPath();
      ctx.moveTo(x + side * 26, y - 46);
      ctx.lineTo(x + side * 16 + wiggle * side, y - 14);
      ctx.stroke();
      ctx.fillStyle = active ? '#f2b705' : '#aebfd2';
      ctx.fillRect(x + side * 16 + wiggle * side - 13, y - 16, 26, 7);
    });
    if (active) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (var i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc(x + (Math.random() - 0.5) * 56, y - 8 - Math.random() * 22, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function draw() {
    drawIce();
    var sorted = state.stones.slice().sort(function (a, b) { return b.y - a.y; });
    sorted.forEach(function (s) { drawStone(s, s.id === state.currentId); });
    drawAim();
    drawSweeping();
    if (particles.length) {
      particles.forEach(function (p) {
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life);
        ctx.fillRect(p.x, p.y, p.r, p.r * 0.6);
      });
      ctx.globalAlpha = 1;
    }
    if (state.paused) {
      ctx.fillStyle = 'rgba(10,35,65,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '800 44px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('已暂停', CX, H / 2);
    }
  }

  /* ---------- main loop ---------- */
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.033, (ts - lastTime) / 1000 || 0.016);
    lastTime = ts;
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) els.banner.hidden = true; }
    if (particles.length) {
      particles = particles.filter(function (p) { return p.life > 0; });
      particles.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    }
    if (!state.paused) {
      if (state.phase === 'sliding') {
        var sub = 3, events = [];
        for (var i = 0; i < sub; i++) {
          events = events.concat(L.stepPhysics(state.stones, {
            dt: dt / sub,
            sweepingId: (sweepHeld || sweepKey) && turn() === 'player' ? state.currentId : null
          }));
        }
        events.forEach(function (e) {
          var a = state.stones.filter(function (s) { return s.id === e.a; })[0];
          var b = state.stones.filter(function (s) { return s.id === e.b; })[0];
          if (a) a.touched = true;
          if (b) b.touched = true;
          if (e.impact > 0.08) thock(e.impact);
        });
        els['btn-sweep'].setAttribute('aria-pressed', String(sweepHeld || sweepKey));
        if (L.allStopped(state.stones)) settle();
      } else if (state.phase === 'aim' && turn() === 'ai') {
        aiTimer -= dt;
        if (aiTimer <= 0) {
          var shot = L.aiShot({ stones: state.stones, thrownCount: state.thrown }, state.difficulty);
          throwStone('ai', shot);
          setHint(shot.kind === 'takeout' ? 'AI 选择击打！' :
                  shot.kind === 'guard' ? 'AI 放了一只守卫壶。' : 'AI 投向大本营。');
        }
      }
    }
    draw();
    expose();
  }

  /* ---------- controls ---------- */
  ['aim', 'power', 'spin'].forEach(function (id) {
    els[id].addEventListener('input', syncAimLabels);
  });
  els['btn-throw'].addEventListener('click', function () {
    if (state.phase === 'aim' && turn() === 'player' && !state.paused) throwStone('player', aimValues());
  });
  function sweepOn(e) { e.preventDefault(); sweepHeld = true; }
  function sweepOff() { sweepHeld = false; }
  els['btn-sweep'].addEventListener('pointerdown', sweepOn);
  els['btn-sweep'].addEventListener('pointerup', sweepOff);
  els['btn-sweep'].addEventListener('pointerleave', sweepOff);
  els['btn-sweep'].addEventListener('pointercancel', sweepOff);
  els['btn-pause'].addEventListener('click', function () {
    state.paused = !state.paused; updateUI();
    if (!state.paused) maybeAiTurn();
  });
  els['btn-restart-end'].addEventListener('click', restartEnd);
  els['btn-new-match'].addEventListener('click', newMatch);
  els.difficulty.addEventListener('change', function () {
    state.difficulty = els.difficulty.value;
    setHint('难度已切换为「' + els.difficulty.options[els.difficulty.selectedIndex].text + '」。');
  });
  els['btn-sound'].addEventListener('click', function () {
    audio.muted = !audio.muted;
    els['btn-sound'].textContent = audio.muted ? '🔇 静音' : '🔊 音效';
    els['btn-sound'].setAttribute('aria-pressed', String(audio.muted));
    if (!audio.muted) beep(660, 0.08, 'sine', 0.05);
  });
  els['btn-motion'].addEventListener('click', function () {
    reducedMotion = !reducedMotion;
    els['btn-motion'].setAttribute('aria-pressed', String(reducedMotion));
    els['btn-motion'].textContent = reducedMotion ? '减动效·开' : '减动效';
  });
  if (reducedMotion) {
    els['btn-motion'].setAttribute('aria-pressed', 'true');
    els['btn-motion'].textContent = '减动效·开';
  }
  els['btn-help'].addEventListener('click', function () {
    if (els['help-dialog'].showModal) els['help-dialog'].showModal();
  });
  els['btn-help-close'].addEventListener('click', function () { els['help-dialog'].close(); });

  /* Drag on rink to aim: horizontal = angle, vertical = power. */
  var dragging = null;
  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (state.phase !== 'aim' || turn() !== 'player' || state.paused) return;
    dragging = canvasPos(e);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var p = canvasPos(e);
    var angleDeg = Math.max(-14, Math.min(14, (p.x - CX) / XSCALE * 4.2));
    var powerPct = Math.max(5, Math.min(100, (BOTTOM - p.y) / (S.teeY * YSCALE) * 88));
    els.aim.value = angleDeg.toFixed(1);
    els.power.value = Math.round(powerPct);
    syncAimLabels();
  });
  canvas.addEventListener('pointerup', function () { dragging = null; });
  canvas.addEventListener('pointercancel', function () { dragging = null; });

  document.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) {
      if (e.key !== ' ') return;
    }
    var step = e.shiftKey ? 2 : 1;
    switch (e.key) {
      case 'ArrowLeft': els.aim.value = Math.max(-14, parseFloat(els.aim.value) - 0.6 * step); break;
      case 'ArrowRight': els.aim.value = Math.min(14, parseFloat(els.aim.value) + 0.6 * step); break;
      case 'ArrowUp': els.power.value = Math.min(100, parseFloat(els.power.value) + 2 * step); e.preventDefault(); break;
      case 'ArrowDown': els.power.value = Math.max(5, parseFloat(els.power.value) - 2 * step); e.preventDefault(); break;
      case 'q': case 'Q': els.spin.value = Math.max(-100, parseFloat(els.spin.value) - 10); break;
      case 'e': case 'E': els.spin.value = Math.min(100, parseFloat(els.spin.value) + 10); break;
      case ' ':
        e.preventDefault();
        if (state.phase === 'aim' && turn() === 'player' && !state.paused) throwStone('player', aimValues());
        break;
      case 's': case 'S': sweepKey = true; break;
      case 'p': case 'P': els['btn-pause'].click(); break;
      default: return;
    }
    syncAimLabels();
  });
  document.addEventListener('keyup', function (e) {
    if (e.key === 's' || e.key === 'S') sweepKey = false;
  });

  syncAimLabels();
  newMatch();
  requestAnimationFrame(frame);
})();
