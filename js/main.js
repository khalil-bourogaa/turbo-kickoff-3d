window.TK = window.TK || {};

(function (TK) {
  const { $, L, WD, CEIL, clamp, lerp } = TK;

  // Profile & Settings State
  let profile = TK.loadProfile();
  let teamSize = 1;       // 1, 2, or 3
  let playMode = 'match'; // 'match' | 'freeplay' | '2p' | 'tourney'
  let tourneyRound = -1;
  let ballCam = true;
  let allowReplays = true;
  let highQuality = true;

  // Match State & 3D Meshes
  let S = null;
  let carMeshes = [];
  let keys = {};
  let shake = 0;
  let postMatchShown = false;
  let currentScreen = 'start';

  // Smooth Rocket League Camera State (prevents spinning directly under overhead ball!)
  let lastCamDirX = 1, lastCamDirZ = 0;
  const tmpCamPos = new THREE.Vector3();
  const tmpLookAt = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpFwd = new THREE.Vector3();

  // Initialize 3D Engine
  const { scene, camera } = TK.Arena.initRenderer($('c'), profile.arena, highQuality);

  /* ---------- HUD Helpers ---------- */
  function postChat(who, text) {
    const feed = $('chatFeed');
    if (!feed) return;
    const el = document.createElement('div');
    el.className = 'chat-msg';
    el.innerHTML = `<span>${who}:</span>${text}`;
    feed.appendChild(el);
    while (feed.children.length > 5) feed.removeChild(feed.firstChild);
    setTimeout(() => el.remove(), 4500);
  }

  function showMedal(label, pts) {
    const feed = $('eventFeed');
    if (!feed) return;
    const el = document.createElement('div');
    el.className = 'ev-badge';
    el.innerHTML = `<span>${label}</span><span class="ev-pts">${pts}</span>`;
    feed.appendChild(el);
    while (feed.children.length > 4) feed.removeChild(feed.firstChild);
    setTimeout(() => el.remove(), 2600);
  }

  function say(text) {
    $('status').textContent = text;
  }

  function updateProfileUI() {
    $('profMeta').textContent = `${profile.wins} wins · ${profile.goals} goals · ${profile.saves} saves`;
  }

  function getPlayerLoadout() {
    return {
      body: profile.carBody,
      decal: profile.carDecal,
      paintHex: parseInt(profile.carPaint, 16) || 0x00b4ff,
      wheelsStyle: profile.carWheels,
      boostCol: profile.boostCol
    };
  }

  function syncSettingsDropdowns() {
    $('carBody').value = profile.carBody;
    $('carDecal').value = profile.carDecal;
    $('carPaint').value = profile.carPaint;
    $('carWheels').value = profile.carWheels;
    $('boostCol').value = profile.boostCol;
    $('goalFx').value = profile.goalFx;
    $('arenaSel').value = profile.arena;
    if ($('camPreset')) $('camPreset').value = profile.camPreset || 'pro';
    if ($('kbmScheme')) $('kbmScheme').value = profile.kbmScheme || 'hybrid';
  }

  /* ---------- Car Mesh Sync ---------- */
  function rebuildCarMeshes() {
    carMeshes.forEach(m => TK.Cars.disposeCarMesh(m));
    carMeshes = [];
    if (!S) return;
    S.cars.forEach(c => {
      const m = TK.Cars.makeCarMesh({
        team: c.team,
        body: c.body,
        decal: c.decal,
        paintHex: c.paintHex,
        wheelsStyle: c.wheelsStyle,
        boostCol: c.boostCol
      }, scene);
      scene.add(m);
      carMeshes.push(m);
    });
  }

  function ensureCarMeshesMatch() {
    if (!S) return;
    if (carMeshes.length !== S.cars.length) {
      rebuildCarMeshes();
      if (TK.Arena.clearBallTrail) TK.Arena.clearBallTrail();
      return;
    }
    S.cars.forEach((c, i) => {
      const key = `${c.team}|${c.body}|${c.decal}|${c.paintHex}|${c.wheelsStyle}|${c.boostCol}`;
      if (carMeshes[i].userData.configKey !== key) {
        TK.Cars.disposeCarMesh(carMeshes[i]);
        const m = TK.Cars.makeCarMesh({
          team: c.team,
          body: c.body,
          decal: c.decal,
          paintHex: c.paintHex,
          wheelsStyle: c.wheelsStyle,
          boostCol: c.boostCol
        }, scene);
        scene.add(m);
        carMeshes[i] = m;
      }
    });
  }

  /* ---------- Match Lifecycle ---------- */
  const HELP_HYBRID = 'WASD Drive/Pitch · Space/RMB/K Jump & Flip · LMB/J Boost · Shift Drift & Air Roll · Q/E Air Roll L/R · C Ball Cam';
  const HELP_RL = 'WASD Drive/Pitch · LMB/J Boost · RMB/K Jump & Flip · Shift Drift & Air Roll · Q/E Air Roll L/R · Space/C Ball Cam';
  const HELP_2P = 'P1: WASD · Space Jump/Flip · Left Shift Boost<br>P2: Arrows · Enter Jump/Flip · Right Shift Boost';

  function refreshHelp() {
    if (!S) return;
    const base = profile.kbmScheme === 'rl' ? HELP_RL : HELP_HYBRID;
    $('help').innerHTML = S.local2p ? HELP_2P : (S.practice ? 'Free Play: unlimited boost · R resets ball<br>' + base : base);
  }

  function startMatch(modeType, opts = {}) {
    playMode = modeType;
    postMatchShown = false;

    let matchLen = +$('len').value;
    let practice = modeType === 'freeplay';
    let local2p = modeType === '2p';
    let size = practice || local2p ? 1 : teamSize;

    if (modeType === 'tourney') {
      tourneyRound = opts.round ?? 0;
      const roundCfg = TK.TOURNEY_ROUNDS[tourneyRound];
      $('level').value = String(roundCfg.botLevel);
      TK.Arena.buildArena(roundCfg.arena, highQuality);
      matchLen = Math.min(matchLen, 180);
      $('tourneyBadge').textContent = `Championship Cup · ${roundCfg.name} (${size}v${size})`;
      $('tourneyBadge').hidden = false;
    } else {
      tourneyRound = -1;
      $('tourneyBadge').hidden = true;
      if (TK.Arena.getArenaKey() !== profile.arena) {
        TK.Arena.buildArena(profile.arena, highQuality);
      }
    }

    S = TK.Physics.createMatchState({
      teamSize: size,
      matchLen,
      practice,
      local2p,
      playerLoadout: getPlayerLoadout(),
      tourneyRound
    });
    rebuildCarMeshes();
    if (TK.Arena.clearBallTrail) TK.Arena.clearBallTrail();

    $('modeBtn').textContent = practice ? 'Free Play' : local2p ? 'Local 2P' : `${size}v${size} vs Bot`;
    $('arenaBtn').textContent = 'Arena: ' + (TK.ARENAS[TK.Arena.getArenaKey()]?.name.split(' ')[0] || 'Champions');
    refreshHelp();
    say(practice ? 'Free Play practice arena.' : local2p ? 'Two players, one keyboard.' : `Playing ${size}v${size} match.`);
  }

  function showScreen(id) {
    keys = {};
    currentScreen = id || null;
    ['start', 'settings', 'garage', 'postMatch'].forEach(n => { $(n).hidden = n !== id; });
    const inGame = !id;
    $('menuBtn').hidden = !inGame;
    $('pad').hidden = !inGame;
    $('hud').style.opacity = inGame ? '1' : '0';
    if (!inGame) {
      $('menuDrawer').hidden = true;
      $('ballArrow').style.display = 'none';
      $('speedLines').classList.remove('on');
    }
    if (id === 'start') updateProfileUI();
  }

  function showPostMatchSummary() {
    postMatchShown = true;
    const blueWon = S.score[0] > S.score[1];
    const me = S.cars[TK.Net.getRole() === 'guest' ? 1 : 0] || S.cars[0];
    const isMyWin = (me.team === 0 && blueWon) || (me.team === 1 && !blueWon);

    let xpGain = 60 + me.stats.score + (isMyWin ? 120 : 25);
    if (isMyWin) profile.wins++;
    profile.goals += me.stats.goals;
    profile.saves += me.stats.saves;
    profile.demos += me.stats.demos;

    let title = blueWon ? 'Blue Wins' : 'Orange Wins';
    let summaryNote = `Session totals: ${profile.wins} wins · ${profile.goals} goals`;
    let nextLabel = 'Play Again';

    if (playMode === 'tourney' && tourneyRound >= 0) {
      const roundName = TK.TOURNEY_ROUNDS[tourneyRound].name;
      if (isMyWin && tourneyRound < TK.TOURNEY_ROUNDS.length - 1) {
        title = 'Advancing';
        summaryNote = `${roundName} won · Next: ${TK.TOURNEY_ROUNDS[tourneyRound + 1].name}`;
        nextLabel = `Next: ${TK.TOURNEY_ROUNDS[tourneyRound + 1].name}`;
      } else if (isMyWin && tourneyRound === TK.TOURNEY_ROUNDS.length - 1) {
        title = 'Cup Winner';
        summaryNote = `Championship Cup complete · ${profile.cups + 1} cups won`;
        nextLabel = 'New Tournament';
        profile.cups++;
      } else {
        title = 'Eliminated';
        summaryNote = `Out in ${roundName}`;
        nextLabel = 'Retry Cup';
      }
    }

    profile.xp += xpGain;
    TK.saveProfile(profile);

    $('pmTitle').textContent = title;
    $('pmScore').textContent = `${S.score[0]} — ${S.score[1]}`;
    $('pmXp').textContent = summaryNote;
    $('pmStats').innerHTML = `
      <div class="pm-stat"><b>${me.stats.score}</b><span>Score</span></div>
      <div class="pm-stat"><b>${me.stats.goals}</b><span>Goals</span></div>
      <div class="pm-stat"><b>${me.stats.saves}</b><span>Saves</span></div>
      <div class="pm-stat"><b>${me.stats.demos}</b><span>Demos</span></div>
    `;
    $('pmNext').textContent = nextLabel;
    showScreen('postMatch');
  }

  /* ---------- Physics & Network Hooks ---------- */
  TK.Physics.hooks.onChat = postChat;
  TK.Physics.hooks.onMedal = showMedal;
  TK.Physics.hooks.onShake = amt => { shake = Math.max(shake, amt); };
  TK.Physics.hooks.onGoalScored = () => {};
  TK.Physics.hooks.onKickoffReset = () => { TK.Cars.clearAllTrails(carMeshes); };

  TK.Net.hooks.onStatus = say;
  TK.Net.hooks.onLinkReady = href => {
    $('link').hidden = false;
    $('link').value = href;
    $('link').select();
    try { document.execCommand('copy'); } catch {}
  };
  TK.Net.hooks.onHostStartMatch = () => {
    teamSize = 1;
    startMatch('match');
    showScreen(null);
  };
  TK.Net.hooks.onGuestState = remoteState => {
    S = remoteState;
    ensureCarMeshesMatch();
  };
  TK.Net.hooks.onDisconnect = newRole => {
    if (newRole === 'solo') startMatch('match');
  };

  /* ---------- Exact Rocket League Controls (KBM + Controller) ---------- */
  let padY = false;
  function toggleCam() {
    ballCam = !ballCam;
    $('camBadge').textContent = ballCam ? 'Ball Cam' : 'Car Cam';
  }

  function withPad(inp, car) {
    let p;
    try { p = [...(navigator.getGamepads?.() || [])].find(Boolean); } catch {}
    const txt = $('padText');
    if (!p) { if (txt) txt.textContent = 'Keyboard'; return inp; }
    if (txt) txt.textContent = 'Controller';
    const btn = n => !!p.buttons[n]?.pressed;
    const val = n => p.buttons[n]?.value || 0;
    const sx = Math.abs(p.axes[0] || 0) > 0.12 ? p.axes[0] : 0;
    const sy = Math.abs(p.axes[1] || 0) > 0.12 ? p.axes[1] : 0;
    if (btn(3) && !padY) toggleCam();
    padY = btn(3);
    if (btn(8)) $('tabBoard').hidden = false;

    // Authentic Rocket League Controller Mapping:
    // Ground: RT/LT = throttle/reverse, Left Stick X = steer
    // Air: Left Stick Y (-sy) = nose pitch down/up, Left Stick X = yaw (or roll with X/Shift), LB/RB = Air Roll L/R!
    const grounded = car ? !!car.grounded : true;
    const padG = grounded ? (val(7) - val(6)) : (-sy);
    return {
      t: clamp(inp.t + sx, -1, 1),
      g: clamp(inp.g + padG, -1, 1),
      j: inp.j || btn(0),
      b: inp.b || btn(1),
      s: inp.s || btn(2) || btn(4),
      r: clamp(inp.r + (btn(5) ? 1 : 0) - (btn(4) ? 1 : 0), -1, 1)
    };
  }

  function myInput(car) {
    const k = keys;
    const spaceJump = profile.kbmScheme !== 'rl';
    return withPad({
      t: (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0),
      g: (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0),
      j: !!(k.mousej || k.k || (spaceJump && k[' '])),
      b: !!(k.mouseb || k.j || k.f),
      s: !!k.shift,
      r: (k.e ? 1 : 0) - (k.q ? 1 : 0)
    }, car);
  }

  function twoPlayerInput(idx) {
    const k = keys;
    const p = idx
      ? ['arrowright', 'arrowleft', 'arrowup', 'arrowdown', 'enter', 'ShiftRight']
      : ['d', 'a', 'w', 's', ' ', 'ShiftLeft'];
    return {
      t: (k[p[0]] ? 1 : 0) - (k[p[1]] ? 1 : 0),
      g: (k[p[2]] ? 1 : 0) - (k[p[3]] ? 1 : 0),
      j: !!k[p[4]],
      b: !!k[p[5]],
      s: false,
      r: 0
    };
  }

  /* ---------- Off-Screen Ball Arrow ---------- */
  function updateBallArrow(b, menuOpen) {
    const arrow = $('ballArrow');
    if (menuOpen || !S || S.replay) { arrow.style.display = 'none'; return; }
    tmpProj.set(b.x, b.y, b.z).project(camera);
    const behind = tmpProj.z > 1;
    const onScreen = !behind && Math.abs(tmpProj.x) <= 0.94 && Math.abs(tmpProj.y) <= 0.92;
    if (onScreen) { arrow.style.display = 'none'; return; }
    let sx = tmpProj.x, sy = tmpProj.y;
    if (behind) { sx = -sx; sy = -sy; }
    const ang = Math.atan2(sy, sx);
    const px = window.innerWidth / 2 + Math.cos(ang) * (window.innerWidth * 0.44);
    const py = window.innerHeight / 2 - Math.sin(ang) * (window.innerHeight * 0.42);
    arrow.style.display = 'block';
    arrow.style.left = clamp(px, 36, window.innerWidth - 36) + 'px';
    arrow.style.top = clamp(py, 72, window.innerHeight - 40) + 'px';
    arrow.firstElementChild.style.transform = `translate(-50%,-50%) rotate(${90 - (ang * 180) / Math.PI}deg)`;
  }

  /* ---------- Tab Scoreboard ---------- */
  function updateTabBoard() {
    if ($('tabBoard').hidden || !S) return;
    const arenaName = TK.ARENAS[TK.Arena.getArenaKey()]?.name || 'Arena';
    $('tbHeader').textContent = `${arenaName.toUpperCase()} — ${S.practice ? 'FREE PLAY' : S.local2p ? 'LOCAL 2P' : `${S.teamSize}v${S.teamSize}`}`;
    $('tbRows').innerHTML = S.cars.map(c => `
      <div class="tb-row ${c.team === 0 ? 'blue' : 'orange'}">
        <span>${c.name}</span>
        <span>${c.stats.score}</span>
        <span>${c.stats.goals}</span>
        <span>${c.stats.shots}</span>
        <span>${c.stats.saves}</span>
        <span>${c.stats.demos}</span>
      </div>
    `).join('');
  }

  /* ---------- Main Render & Authentic Rocket League Camera ---------- */
  function renderFrame(dt, now) {
    if (!S) return;
    ensureCarMeshesMatch();
    TK.Arena.updateEffects(dt, now, S);
    TK.Arena.updateBallVisual(S.ball, dt, S.lastTouchTeam);
    TK.Arena.updateJumbotrons(S);

    const role = TK.Net.getRole();
    const myIdx = role === 'guest' ? Math.min(1, S.cars.length - 1) : 0;
    const me = S.cars[myIdx] || S.cars[0];
    const menuOpen = currentScreen !== null;

    S.cars.forEach((c, i) => {
      TK.Cars.syncCarMesh(carMeshes[i], c, now, !menuOpen && !S.local2p && i === myIdx);
    });

    const b = S.ball;
    const preset = TK.CAM_PRESETS[profile.camPreset] || TK.CAM_PRESETS.pro;
    let targetFov = preset.fov;

    if (currentScreen === 'garage') {
      // Close-up 1:1 Scale Live 3D Showcase Camera!
      const ang = now * 0.48;
      camera.position.set(me.x + Math.cos(ang) * 2.55, me.y + 0.95, me.z + Math.sin(ang) * 2.55);
      camera.lookAt(me.x, me.y + 0.12, me.z - 0.35);
      targetFov = 54;
    } else if (menuOpen) {
      const ang = now * 0.25;
      camera.position.set(me.x + Math.cos(ang) * 4.4, me.y + 1.65, me.z + Math.sin(ang) * 4.4);
      camera.lookAt(me.x + 0.6, me.y + 0.25, me.z);
      targetFov = 58;
    } else if (S.replay) {
      // Broadcast Instant Replay Camera
      tmpCamPos.set(clamp(b.x * 0.55, -34, 34), 10.5, b.z > 0 ? -24 : 24);
      camera.position.lerp(tmpCamPos, 0.08);
      camera.lookAt(b.x, Math.max(1.0, b.y), b.z);
      targetFov = 52;
    } else if (S.local2p && role === 'solo') {
      const mx = (S.cars[0].x + S.cars[1].x + b.x) / 3;
      const spread = Math.hypot(S.cars[0].x - S.cars[1].x, S.cars[0].z - S.cars[1].z);
      tmpCamPos.set(clamp(mx * 0.55, -26, 26), clamp(26 + spread * 0.35, 28, 48), clamp(34 + spread * 0.4, 36, 56));
      camera.position.lerp(tmpCamPos, 0.09);
      camera.lookAt(clamp(mx * 0.65, -24, 24), 1.2, b.z * 0.25);
      targetFov = 60;
    } else {
      // === AUTHENTIC ROCKET LEAGUE BALL CAM & CAR CAM (Works smoothly on walls & ceiling!) ===
      let dirX = lastCamDirX, dirZ = lastCamDirZ;

      if (ballCam) {
        const vx = b.x - me.x, vz = b.z - me.z;
        const hDist = Math.hypot(vx, vz);
        if (hDist > 0.75) {
          dirX = vx / hDist;
          dirZ = vz / hDist;
        }
      } else {
        // Car Cam: align smoothly with horizontal velocity when driving, or car nose direction when slow
        const hSpd = Math.hypot(me.vx, me.vz);
        tmpQ.set(me.qx, me.qy, me.qz, me.qw);
        tmpFwd.set(1, 0, 0).applyQuaternion(tmpQ);
        const noseH = Math.hypot(tmpFwd.x, tmpFwd.z);
        if (hSpd > 3.5 && (me.vx * tmpFwd.x + me.vz * tmpFwd.z) > -1.0) {
          dirX = me.vx / hSpd;
          dirZ = me.vz / hSpd;
        } else if (noseH > 0.25) {
          dirX = tmpFwd.x / noseH;
          dirZ = tmpFwd.z / noseH;
        }
      }

      // Frame-rate-independent smooth camera yaw & zero-lag supersonic tracking!
      const yawLerp = 1 - Math.exp(-(ballCam ? 15 : 10) * dt);
      lastCamDirX = lerp(lastCamDirX, dirX, yawLerp);
      lastCamDirZ = lerp(lastCamDirZ, dirZ, yawLerp);
      const normD = Math.hypot(lastCamDirX, lastCamDirZ) || 1;
      lastCamDirX /= normD; lastCamDirZ /= normD;

      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 3.8);

      const camDist = preset.dist + (me.super ? 0.35 : 0);
      const ballElev = ballCam ? clamp((b.y - me.y) / Math.max(2.5, Math.hypot(b.x - me.x, b.z - me.z)), -0.35, 0.72) : 0;
      const desiredY = me.y + preset.height - ballElev * 0.55;

      const inGoalCam = Math.abs(me.z) < TK.GW - 0.6 && me.y < TK.GH - 0.6;
      const maxCamX = inGoalCam ? (L + TK.GD - 0.65) : (L - 0.65);
      tmpCamPos.set(
        clamp(me.x - lastCamDirX * camDist, -maxCamX, maxCamX) + sx,
        clamp(desiredY, 0.45, inGoalCam && Math.abs(me.x) > L ? (TK.GH - 0.5) : (CEIL - 0.65)) + sy,
        clamp(me.z - lastCamDirZ * camDist, -WD + 0.65, WD - 0.65)
      );
      // Tight stiffness (24/s) eliminates supersonic camera lag!
      camera.position.lerp(tmpCamPos, 1 - Math.exp(-24 * dt));

      if (ballCam) {
        tmpLookAt.set(
          lerp(me.x + lastCamDirX * 4.5, b.x, 0.8),
          lerp(me.y + 0.5, b.y, 0.82),
          lerp(me.z + lastCamDirZ * 4.5, b.z, 0.8)
        );
      } else {
        tmpLookAt.set(
          me.x + lastCamDirX * 6.5,
          me.y + 0.48 + preset.pitch * 4.5,
          me.z + lastCamDirZ * 6.5
        );
      }
      camera.lookAt(tmpLookAt);

      if (me.super) targetFov = preset.fov + 7;
      else if (me.fire) targetFov = preset.fov + 3.5;
    }

    if (Math.abs(camera.fov - targetFov) > 0.08) {
      camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
      camera.updateProjectionMatrix();
    }

    // HUD Updates
    $('sc0').textContent = S.score[0];
    $('sc1').textContent = S.score[1];
    const t = Math.max(0, Math.ceil(S.time));
    $('clock').textContent = S.practice
      ? 'FREE PLAY'
      : S.overtime
        ? `+${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
        : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    $('clock').classList.toggle('ot', S.overtime || S.zeroSec);

    let bigMsg = '';
    let subMsg = '';
    if (S.replay) {
      $('replayBanner').hidden = false;
      $('replayTitle').textContent = `GOAL REPLAY • ${S.replay.scorerName} (${S.replay.speed} KM/H)`;
    } else {
      $('replayBanner').hidden = true;
      if (S.goal) {
        bigMsg = S.goal;
        subMsg = `${S.scorerName} • ${S.goalSpeed} KM/H`;
      } else if (S.wait > 0 && !S.practice) {
        const cnt = Math.ceil(S.wait);
        bigMsg = cnt > 0 ? String(cnt) : 'GO!';
        subMsg = S.overtime ? 'OVERTIME — NEXT GOAL WINS' : 'GET READY';
      } else if (me.demoTimer > 0) {
        bigMsg = 'DEMOLISHED!';
        subMsg = `RESPAWNING IN ${me.demoTimer.toFixed(1)}s`;
      } else if (S.zeroSec) {
        subMsg = '0:00 — KEEP IT IN THE AIR!';
      }
    }
    $('msg').textContent = bigMsg;
    $('subMsg').textContent = subMsg;

    const bv = Math.round(me.boost);
    $('boostVal').textContent = bv;
    $('boostArc').style.strokeDashoffset = 289.03 * (1 - bv / 100);
    $('boostWrap').classList.toggle('full', bv >= 99);
    $('boostWrap').classList.toggle('boosting', !!me.fire);

    // Real Rocket League km/h (23.0 units/s = 83 km/h!)
    const kmh = Math.round(Math.hypot(me.vx, me.vy, me.vz) * 3.6);
    $('speedVal').textContent = kmh;
    $('superTag').hidden = !me.super;
    $('speedLines').classList.toggle('on', !menuOpen && !S.replay && !!me.super);

    updateBallArrow(b, menuOpen);
    updateTabBoard();

    // Audio loop (scaled for 1:1 RL speeds 0..23)
    const spd = Math.hypot(me.vx, me.vy, me.vz);
    TK.Audio.updateLoop(spd * 1.65, !!me.fire, !!me.super, menuOpen || S.ended || !!S.replay || me.demoTimer > 0);

    if (S.ended && !postMatchShown && !menuOpen) showPostMatchSummary();

    TK.Arena.renderScene();
  }

  /* ---------- UI Event Bindings ---------- */
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    keys[e.code] = true;
    if (k === 'tab') { e.preventDefault(); $('tabBoard').hidden = false; return; }
    if (currentScreen !== null) return;
    if (S && S.replay && (k === ' ' || k === 'enter' || k === 'k')) {
      e.preventDefault();
      TK.Physics.skipReplay(S);
      return;
    }
    if ('1234'.includes(k) && !e.shiftKey && !e.repeat && S) postChat('YOU', TK.QUICK_CHAT[+k - 1]);
    if (k === 'r' && !e.repeat && S && S.practice) {
      S.ball = { x: 0, y: TK.R + 0.1, z: 0, vx: 0, vy: 0, vz: 0 };
      if (TK.Arena.clearBallTrail) TK.Arena.clearBallTrail();
      postChat('FREE PLAY', 'Ball reset.');
    }
    const spaceIsCam = profile.kbmScheme === 'rl' && !S?.local2p;
    if ((k === 'c' || k === 'v' || (k === ' ' && spaceIsCam)) && !e.repeat) toggleCam();
    if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
  });

  addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    keys[k] = false;
    keys[e.code] = false;
    if (k === 'tab') $('tabBoard').hidden = true;
  });

  addEventListener('blur', () => { keys = {}; });

  const cv = $('c');
  cv.addEventListener('mousedown', e => {
    if (currentScreen === null && S && S.replay) { TK.Physics.skipReplay(S); return; }
    if (e.button === 0) keys.mouseb = true;
    if (e.button === 2) keys.mousej = true;
  });
  addEventListener('mouseup', e => {
    if (e.button === 0) keys.mouseb = false;
    if (e.button === 2) keys.mousej = false;
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());

  // Touch Pad
  document.querySelectorAll('[data-k]').forEach(btn => {
    btn.onpointerdown = () => { keys[btn.dataset.k] = true; };
    btn.onpointerup = btn.onpointerleave = btn.onpointercancel = () => { keys[btn.dataset.k] = false; };
  });
  $('padCam').onclick = toggleCam;

  // Team Size Tabs
  document.querySelectorAll('#teamSizeRow .tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('#teamSizeRow .tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      teamSize = +tab.dataset.size;
    };
  });

  // Main Menu Navigation
  $('btnPlayMatch').onclick = () => { startMatch('match'); showScreen(null); };
  $('btnTournament').onclick = () => { startMatch('tourney', { round: 0 }); showScreen(null); };
  $('btnFreePlay').onclick = () => { startMatch('freeplay'); showScreen(null); };
  $('btnTwoPlayer').onclick = () => { startMatch('2p'); showScreen(null); };
  $('startOnline').onclick = () => { startMatch('match'); showScreen(null); TK.Net.hostRoom(); $('menuDrawer').hidden = false; };
  $('openGarage').onclick = () => { syncSettingsDropdowns(); showScreen('garage'); };
  $('openSettings').onclick = () => { syncSettingsDropdowns(); showScreen('settings'); };

  // Live Garage Preview
  function applyGarageLive() {
    profile.carBody = $('carBody').value;
    profile.carDecal = $('carDecal').value;
    profile.carPaint = $('carPaint').value;
    profile.carWheels = $('carWheels').value;
    profile.boostCol = $('boostCol').value;
    profile.goalFx = $('goalFx').value;
    TK.saveProfile(profile);
    if (S && S.cars[0]) {
      Object.assign(S.cars[0], getPlayerLoadout());
      ensureCarMeshesMatch();
    }
  }
  ['carBody', 'carDecal', 'carPaint', 'carWheels', 'boostCol', 'goalFx'].forEach(id => { $(id).onchange = applyGarageLive; });
  $('closeGarage').onclick = () => { applyGarageLive(); showScreen('start'); };

  // Settings
  $('arenaSel').onchange = e => {
    profile.arena = e.target.value;
    TK.saveProfile(profile);
    TK.Arena.buildArena(profile.arena, highQuality);
  };
  $('cam').onchange = e => {
    ballCam = e.target.value === '1';
    $('camBadge').textContent = ballCam ? 'Ball Cam' : 'Car Cam';
  };
  if ($('camPreset')) {
    $('camPreset').onchange = e => { profile.camPreset = e.target.value; TK.saveProfile(profile); };
  }
  if ($('kbmScheme')) {
    $('kbmScheme').onchange = e => { profile.kbmScheme = e.target.value; TK.saveProfile(profile); refreshHelp(); };
  }
  $('replayToggle').onchange = e => { allowReplays = e.target.value === '1'; };
  $('gfxQual').onchange = e => { highQuality = e.target.value === 'high'; TK.Arena.setQuality(highQuality); };
  $('back').onclick = () => showScreen('start');

  // Sketchfab Modals
  function openModal(id) {
    const m = $(id);
    const iframe = m.querySelector('iframe');
    if (iframe && !iframe.src && iframe.dataset.src) iframe.src = iframe.dataset.src;
    m.hidden = false;
  }
  $('openSketchfab').onclick = () => openModal('sfOctane');
  $('openBallModal').onclick = () => openModal('sfBall');

  // Pause Drawer
  $('menuBtn').onclick = () => { $('menuDrawer').hidden = !$('menuDrawer').hidden; };
  $('home').onclick = () => showScreen('start');
  $('again').onclick = () => {
    if (TK.Net.getRole() !== 'guest') startMatch(playMode, { round: tourneyRound >= 0 ? tourneyRound : 0 });
    $('menuDrawer').hidden = true;
  };
  $('modeBtn').onclick = () => {
    if (TK.Net.getRole() !== 'solo') return;
    const next = playMode === 'match' ? '2p' : playMode === '2p' ? 'freeplay' : 'match';
    startMatch(next);
  };
  $('arenaBtn').onclick = () => {
    const keysArr = Object.keys(TK.ARENAS);
    const nextKey = keysArr[(keysArr.indexOf(TK.Arena.getArenaKey()) + 1) % keysArr.length];
    profile.arena = nextKey;
    TK.saveProfile(profile);
    TK.Arena.buildArena(nextKey, highQuality);
    $('arenaBtn').textContent = 'Arena: ' + TK.ARENAS[nextKey].name.split(' ')[0];
  };
  $('online').onclick = () => TK.Net.hostRoom();
  $('mute').onclick = e => {
    const m = !TK.Audio.isMuted();
    TK.Audio.setMuted(m);
    e.target.textContent = 'Sound: ' + (m ? 'OFF' : 'ON');
  };
  $('full').onclick = () => {
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
  };

  // Post-Match Actions
  $('pmNext').onclick = () => {
    const blueWon = S.score[0] > S.score[1];
    if (playMode === 'tourney' && blueWon && tourneyRound < TK.TOURNEY_ROUNDS.length - 1) {
      startMatch('tourney', { round: tourneyRound + 1 });
    } else if (playMode === 'tourney') {
      startMatch('tourney', { round: 0 });
    } else {
      startMatch(playMode);
    }
    showScreen(null);
  };
  $('pmMenu').onclick = () => showScreen('start');

  /* ---------- Main Loop ---------- */
  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.033);
    last = now;
    const role = TK.Net.getRole();

    if (role === 'guest') {
      TK.Net.sendGuestInput(myInput(S?.cars?.[1]), getPlayerLoadout());
    } else if (role !== 'joining' && (role !== 'solo' || currentScreen === null)) {
      const diff = +$('level').value;
      const inputs = S.cars.map((c, i) => {
        if (i === 0) return S.local2p ? withPad(twoPlayerInput(0), c) : myInput(c);
        if (S.local2p && i === 1) return twoPlayerInput(1);
        if (role === 'host' && i === 1 && TK.Net.hasPeerConn()) {
          const ri = TK.Net.getRemoteInput();
          if (ri && ri.loadout) Object.assign(c, ri.loadout, { paintHex: 0xff7a00 });
          return ri || { t: 0, g: 0, j: false, b: false, s: false, r: 0 };
        }
        return TK.AI.computeBotInput(S, c, diff);
      });

      TK.Physics.step(S, inputs, dt, now / 1000, allowReplays && role === 'solo', profile.goalFx);
      if (role === 'host') TK.Net.sendHostState(S, now);
    }

    renderFrame(dt, now / 1000);
    requestAnimationFrame(loop);
  }

  // Boot
  syncSettingsDropdowns();
  updateProfileUI();
  startMatch('match');

  const room = new URLSearchParams(location.search).get('room');
  if (room) {
    showScreen(null);
    TK.Net.joinRoom(room);
  } else {
    showScreen('start');
  }
  requestAnimationFrame(loop);
})(window.TK);
