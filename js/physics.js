window.TK = window.TK || {};

(function (TK) {
  const {
    L, WD, CEIL, GW, GH, GD, R, CORNER, RAMP_R, CAR_HALF, PADS, KICKOFF_SLOTS,
    GRAVITY, MAX_DRIVE_SPD, MAX_CAR_SPD, SUPERSONIC, MAX_BALL_SPD, BOOST_ACCEL, BOOST_DRAIN,
    clamp, lerp
  } = TK;
  const SQRT2 = Math.SQRT2;

  const hooks = {
    onChat: () => {},
    onMedal: () => {},
    onShake: () => {},
    onGoalScored: () => {},
    onCountdownTick: () => {},
    onKickoffReset: () => {}
  };

  // Reusable math objects (zero GC pressure in 60Hz loop!)
  const _q = new THREE.Quaternion();
  const _dq = new THREE.Quaternion();
  const _invQ = new THREE.Quaternion();
  const _fwd = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _vel = new THREE.Vector3();
  const _norm = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);

  // Instant Goal Replay Ring Buffer (~4.5s at 30fps)
  let replayBuf = [];
  let replayAccum = 0;

  /* ---------- Smooth Curved Rocket League Arena Surface Query ---------- */
  // Smooth continuous interior with RAMP_R = 2.56 floor/wall/ceiling/corner curves
  // and seamless goal-frame transitions (zero goalpost/crossbar snapping!)
  function queryArenaSurface(x, y, z, rad, isBall) {
    const inGoalX = Math.abs(x) > L - 0.35;
    const inGoalMouth = Math.abs(z) < (GW - rad * 0.45) && y < (GH - rad * 0.45);

    // Inside Goal Box
    if (inGoalX && inGoalMouth) {
      let bestDist = 999;
      let nx = 0, ny = 1, nz = 0;
      const checkPlane = (d, px, py, pz) => {
        if (d < bestDist) { bestDist = d; nx = px; ny = py; nz = pz; }
      };
      checkPlane(y - rad, 0, 1, 0);
      checkPlane((GH - rad) - y, 0, -1, 0);
      checkPlane((GW - rad) - z, 0, 0, -1);
      checkPlane(z - (-GW + rad), 0, 0, 1);
      if (!isBall) {
        if (x > 0) checkPlane((L + GD - rad) - x, -1, 0, 0);
        else checkPlane(x - (-(L + GD - rad)), 1, 0, 0);
      }
      return { dist: bestDist, nx, ny, nz };
    }

    // Smoothly taper backboard X-ramp radius near the goal opening to eliminate any sudden 2.56-unit jump!
    const distFromGoalZ = Math.max(0, Math.abs(z) - GW);
    const distFromGoalY = Math.max(0, y - GH);
    const goalEdgeDist = Math.hypot(distFromGoalZ, distFromGoalY);
    const goalBlend = clamp(goalEdgeDist / 3.2, 0, 1); // 0 right at goal mouth, 1 away from goal

    const rr = RAMP_R;
    let cy = clamp(y, rr, CEIL - rr);
    let cz = clamp(z, -(WD - rr), WD - rr);

    // Near the goal opening, backboard X stays flush at ±L (no thick 2.56 bump at the crossbar/post!)
    let cx;
    if (inGoalMouth) {
      cx = x;
    } else {
      const xLim = L - rr * goalBlend;
      cx = clamp(x, -xLim, xLim);
    }

    // 45-degree corner core planes
    const coreCornerLim = (L + WD - CORNER) - rr * SQRT2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const proj = sx * cx + sz * cz;
        if (proj > coreCornerLim) {
          const ex = (proj - coreCornerLim) * 0.5;
          cx -= sx * ex;
          cz -= sz * ex;
        }
      }
    }

    // Also compute exact flat backboard distance when right near the goal frame
    const dx = x - cx, dy = y - cy, dz = z - cz;
    const d = Math.hypot(dx, dy, dz);
    let surf = d > 1e-5
      ? { dist: (rr - rad) - d, nx: -dx / d, ny: -dy / d, nz: -dz / d }
      : { dist: rr - rad, nx: 0, ny: 1, nz: 0 };

    // Crisp goalpost & crossbar plane check outside goal mouth when near ±L
    if (!inGoalMouth && goalBlend < 0.99) {
      const backDist = (L - rad) - Math.abs(x);
      if (backDist < surf.dist) {
        surf = { dist: backDist, nx: x >= 0 ? -1 : 1, ny: 0, nz: 0 };
      }
    }
    return surf;
  }

  function quatFromYaw(yaw) {
    _q.setFromAxisAngle(_worldUp, -yaw);
    return [_q.x, _q.y, _q.z, _q.w];
  }

  function makeCarState(id, team, slotIdx, name, loadout) {
    const slot = KICKOFF_SLOTS[slotIdx % KICKOFF_SLOTS.length];
    const sign = team === 0 ? 1 : -1;
    const yaw = team === 0 ? slot.a : (Math.PI + slot.a);
    const [qx, qy, qz, qw] = quatFromYaw(yaw);
    return {
      id,
      team,
      name,
      x: slot.x * sign,
      y: CAR_HALF.y,
      z: slot.z * sign,
      a: yaw,
      qx, qy, qz, qw,
      vx: 0, vy: 0, vz: 0,
      angPitch: 0, angYaw: 0, angRoll: 0,
      boost: 33,
      grounded: true,
      surfNx: 0, surfNy: 1, surfNz: 0,
      jumped: false,
      jumpCooldown: 0,
      detachCooldown: 0,
      jumpHoldTimer: 0,
      jumpNx: 0, jumpNy: 1, jumpNz: 0,
      jumpedFromSurface: false,
      usedDodge: false,
      dodgeTimer: 0,
      flipTimer: 0,
      flipAngPitch: 0,
      flipAngRoll: 0,
      spin: 0,
      steer: 0,
      fire: false,
      super: false,
      demoTimer: 0,
      shotCd: 0,
      saveCd: 0,
      resetCd: 0,
      body: (loadout && loadout.body) || 'dart',
      decal: (loadout && loadout.decal) || 'vitality',
      paintHex: (loadout && loadout.paintHex) || (team === 0 ? 0x00b4ff : 0xff7a00),
      wheelsStyle: (loadout && loadout.wheelsStyle) || 'apex',
      boostCol: (loadout && loadout.boostCol) || '0xffae00',
      stats: { score: 0, goals: 0, shots: 0, saves: 0, demos: 0 }
    };
  }

  function createMatchState(opts) {
    const {
      teamSize = 1,
      matchLen = 300,
      practice = false,
      local2p = false,
      playerLoadout = {},
      tourneyRound = -1
    } = opts || {};

    const cars = [];
    const bodies = ['dart', 'mule', 'viper'];
    const decals = ['vitality', 'stripes', 'carbon', 'flames'];
    const boosts = ['0xffae00', '0x00e5ff', '0xff2a55', '0x22c55e', '0xa855f7'];
    const countPerTeam = practice || local2p ? 1 : teamSize;
    let id = 0;

    for (let i = 0; i < countPerTeam; i++) {
      const isHuman = i === 0;
      const load = isHuman ? playerLoadout : {
        body: bodies[(i + 1) % 3],
        decal: decals[(i + 1) % 4],
        paintHex: 0x00b4ff,
        wheelsStyle: 'alloy',
        boostCol: boosts[(i + 1) % boosts.length]
      };
      const name = isHuman ? (local2p ? 'P1 (BLUE)' : 'YOU') : TK.BOT_NAMES.blue[i] || `BLUE ${i + 1}`;
      cars.push(makeCarState(id++, 0, i, name, load));
    }

    if (!practice) {
      for (let i = 0; i < countPerTeam; i++) {
        const load = {
          body: bodies[(i + 2) % 3],
          decal: decals[(i + 2) % 4],
          paintHex: 0xff7a00,
          wheelsStyle: 'apex',
          boostCol: boosts[(i + 2) % boosts.length]
        };
        const name = local2p ? 'P2 (ORANGE)' : (TK.BOT_NAMES.orange[i] || `OPP ${i + 1}`);
        cars.push(makeCarState(id++, 1, i, name, load));
      }
    }

    const S = {
      score: [0, 0],
      time: matchLen,
      practice,
      local2p,
      teamSize: countPerTeam,
      tourneyRound,
      kickoffCycle: 0,
      overtime: false,
      ended: false,
      zeroSec: false,
      wait: practice ? 0.4 : 3.1,
      lastBeep: 4,
      goal: '',
      goalPhase: 0,
      goalPos: [0, 0],
      goalFxStyle: 'shock',
      scorer: -1,
      scorerName: '',
      goalSpeed: 0,
      firstTouchDone: false,
      lastTouchIdx: -1,
      lastTouchTeam: -1,
      ball: { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0 },
      pads: PADS.map(() => 0),
      cars,
      replay: null
    };
    replayBuf = [];
    return S;
  }

  function resetKickoff(S) {
    S.kickoffCycle = ((S.kickoffCycle || 0) + 1) % KICKOFF_SLOTS.length;
    let bIdx = 0, oIdx = 0;
    S.cars.forEach(c => {
      const baseIdx = c.team === 0 ? bIdx++ : oIdx++;
      const slot = KICKOFF_SLOTS[(baseIdx + S.kickoffCycle) % KICKOFF_SLOTS.length];
      const sign = c.team === 0 ? 1 : -1;
      const yaw = c.team === 0 ? slot.a : (Math.PI + slot.a);
      const [qx, qy, qz, qw] = quatFromYaw(yaw);

      c.x = slot.x * sign;
      c.y = CAR_HALF.y;
      c.z = slot.z * sign;
      c.a = yaw;
      c.qx = qx; c.qy = qy; c.qz = qz; c.qw = qw;
      c.vx = 0; c.vy = 0; c.vz = 0;
      c.angPitch = 0; c.angYaw = 0; c.angRoll = 0;
      c.boost = 33;
      c.grounded = true;
      c.surfNx = 0; c.surfNy = 1; c.surfNz = 0;
      c.jumped = false; c.jumpCooldown = 0; c.detachCooldown = 0; c.jumpHoldTimer = 0;
      c.jumpedFromSurface = false; c.usedDodge = false; c.dodgeTimer = 0;
      c.flipTimer = 0; c.fire = false; c.super = false; c.demoTimer = 0;
    });
    S.ball = { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0 };
    S.pads = PADS.map(() => 0);
    S.wait = S.practice ? 0.35 : 3.1;
    S.lastBeep = 4;
    S.goal = '';
    S.goalPhase = 0;
    S.firstTouchDone = false;
    S.replay = null;
    replayBuf = [];
    if (TK.Arena.clearBallTrail) TK.Arena.clearBallTrail();
    hooks.onKickoffReset();
  }

  /* ---------- True 3D Rocket League Car Physics (Floor, Walls, Ceiling, Air!) ---------- */
  function driveCar(S, c, inp, dt, now) {
    if (c.shotCd > 0) c.shotCd -= dt;
    if (c.saveCd > 0) c.saveCd -= dt;
    if (c.resetCd > 0) c.resetCd -= dt;
    if (c.jumpCooldown > 0) c.jumpCooldown -= dt;
    if (c.detachCooldown > 0) c.detachCooldown -= dt;

    // Demolished respawn timer
    if (c.demoTimer > 0) {
      c.demoTimer -= dt;
      if (c.demoTimer <= 0) {
        c.demoTimer = 0;
        const sign = c.team === 0 ? -1 : 1;
        const yaw = c.team === 0 ? 0 : Math.PI;
        const [qx, qy, qz, qw] = quatFromYaw(yaw);
        c.x = sign * (L - 7.5);
        c.z = (Math.random() < 0.5 ? -1 : 1) * 18;
        c.y = CAR_HALF.y + 0.1;
        c.a = yaw;
        c.qx = qx; c.qy = qy; c.qz = qz; c.qw = qw;
        c.vx = c.vy = c.vz = 0;
        c.angPitch = c.angYaw = c.angRoll = 0;
        c.boost = 33; c.grounded = true;
        TK.Arena.spawnParticles(c.x, 0.8, c.z, 18, c.team === 0 ? 0x00b4ff : 0xff7a00, 8, 0.45);
      }
      return;
    }

    _q.set(c.qx, c.qy, c.qz, c.qw).normalize();
    _fwd.set(1, 0, 0).applyQuaternion(_q);
    _up.set(0, 1, 0).applyQuaternion(_q);
    _right.set(0, 0, 1).applyQuaternion(_q);
    _vel.set(c.vx, c.vy, c.vz);

    const surf = queryArenaSurface(c.x, c.y, c.z, CAR_HALF.y, false);
    _norm.set(surf.nx, surf.ny, surf.nz);

    const speed = _vel.length();
    const wheelsDot = _up.dot(_norm);
    const isFloor = surf.ny > 0.5;
    const isCeiling = surf.ny < -0.5;
    const isSteepWall = !isFloor && !isCeiling;

    // Never re-stick to wall/ceiling while detachCooldown or jumpCooldown is active!
    const touching = surf.dist <= (isFloor ? 0.14 : 0.1) && c.jumpCooldown <= 0 && (isFloor || c.detachCooldown <= 0);

    // Authentic Rocket League tire adhesion:
    // - Floor/ramps: always grip when wheels face down
    // - Vertical walls: grip when driving with speed >= 3.8 (or actively boosting), peel off cleanly if stalled!
    // - Ceiling: only hold briefly at high speed >= 12.0 (or boosting), drop cleanly with infinite flip when slowing!
    const canStick =
      isFloor ||
      (isSteepWall && (speed >= 3.8 || (inp.b && c.boost > 0))) ||
      (isCeiling && (speed >= 12.0 || (inp.b && c.boost > 0)));

    const fast = !!(inp.b && c.boost > 0);
    c.steer = inp.t || 0;

    // If we were stuck on a wall/ceiling and lost adhesion, give a clean push off + cooldown so zero jitter/re-sticking!
    if (c.grounded && !isFloor && (!canStick || wheelsDot < 0.55)) {
      c.grounded = false;
      c.detachCooldown = 0.28;
      _vel.addScaledVector(_norm, 1.35);
    }

    if (touching && wheelsDot > (isFloor ? 0.45 : 0.62) && canStick) {
      // === GROUNDED ON FLOOR, CURVED RAMP, VERTICAL WALL, CORNER, OR CEILING ===
      c.grounded = true;
      c.surfNx = surf.nx; c.surfNy = surf.ny; c.surfNz = surf.nz;
      c.usedDodge = false;
      c.jumpedFromSurface = false;
      c.dodgeTimer = 0;
      c.flipTimer = 0;
      c.jumpHoldTimer = 0;
      c.angPitch = c.angYaw = c.angRoll = 0;

      // Smoothly align car UP vector to curved arena surface normal!
      _dq.setFromUnitVectors(_up, _norm);
      _dq.premultiply(_q);
      _q.slerp(_dq, 1 - Math.exp(-28 * dt)).normalize();

      // Recompute basis after surface alignment
      _fwd.set(1, 0, 0).applyQuaternion(_q);
      _up.set(0, 1, 0).applyQuaternion(_q);
      _right.set(0, 0, 1).applyQuaternion(_q);

      // Push out if penetrating; gently hug curved floor/ramps only (NEVER magnet-pull into ceiling!)
      if (surf.dist < 0) {
        c.x += surf.nx * (-surf.dist);
        c.y += surf.ny * (-surf.dist);
        c.z += surf.nz * (-surf.dist);
      } else if (!isCeiling && surf.dist > 0.01 && surf.dist < 0.1) {
        c.x -= surf.nx * surf.dist * 0.35;
        c.y -= surf.ny * surf.dist * 0.35;
        c.z -= surf.nz * surf.dist * 0.35;
      }
      const vn = _vel.dot(_norm);
      if (vn < 0) _vel.addScaledVector(_norm, -vn);

      // Project velocity onto car forward & right axes on the surface
      let vFwd = _vel.dot(_fwd);
      let vRight = _vel.dot(_right);

      // Snappy Rocket League steering curve (no stationary tank-spinning, tight Powerslide whips!)
      const spdFrac = clamp(Math.abs(vFwd) / MAX_CAR_SPD, 0, 1);
      const baseTurn = lerp(3.4, 1.55, spdFrac);
      const turnRate = inp.s ? 4.8 : baseTurn;
      const moveFactor = Math.abs(vFwd) < 0.35 ? 0 : clamp(vFwd / 2.2, -1, 1);
      const yawDelta = -inp.t * turnRate * moveFactor * dt;
      if (Math.abs(yawDelta) > 1e-6) {
        _dq.setFromAxisAngle(_norm, yawDelta);
        _q.premultiply(_dq).normalize();
        _fwd.set(1, 0, 0).applyQuaternion(_q);
        _up.set(0, 1, 0).applyQuaternion(_q);
        _right.set(0, 0, 1).applyQuaternion(_q);
      }

      // Snappy RL Throttle / Braking / Coasting Curve (0 -> top drive speed in ~0.75s!)
      if (Math.abs(inp.g) > 0.05) {
        const opposing = inp.g * vFwd < -0.25;
        if (opposing) {
          vFwd += inp.g * 54.0 * dt;
        } else if (inp.g > 0) {
          const accel = vFwd < MAX_DRIVE_SPD ? lerp(38.0, 11.0, clamp(vFwd / MAX_DRIVE_SPD, 0, 1)) : 0;
          vFwd += inp.g * accel * dt;
        } else {
          if (vFwd > -13.5) vFwd += inp.g * 28.0 * dt;
        }
      } else {
        vFwd *= Math.exp(-1.45 * dt);
      }

      // Crisp lateral tire grip (snappy recovery on release, silky slide during Powerslide!)
      const latDamp = inp.s ? 2.6 : 19.0;
      vRight *= Math.exp(-latDamp * dt);

      _vel.copy(_fwd).multiplyScalar(vFwd).addScaledVector(_right, vRight);

      if (isSteepWall) {
        const gDotN = -GRAVITY * surf.ny;
        _vel.y -= GRAVITY * 0.42 * dt;
        _vel.addScaledVector(_norm, -gDotN * 0.42 * dt);
      }

      c.spin = ((c.spin || 0) + vFwd * dt * 3.8) % (Math.PI * 2);

      // === JUMP OFF ANY SURFACE (FLOOR, WALL, CORNER, OR CEILING!) ===
      if (inp.j && !c.jumped) {
        _vel.addScaledVector(_norm, isFloor ? 4.6 : 5.2);
        c.grounded = false;
        c.jumpCooldown = isFloor ? 0.12 : 0.22;
        if (!isFloor) c.detachCooldown = 0.28;
        c.jumpHoldTimer = 0.18;
        c.jumpNx = surf.nx; c.jumpNy = surf.ny; c.jumpNz = surf.nz;
        c.jumpedFromSurface = true;
        c.dodgeTimer = 1.45;
        TK.Audio.jump();
      }
    } else {
      // === AIRBORNE (FULL 3D QUATERNION AERIALS, DODGE FLIPS & FLIP RESETS!) ===
      c.grounded = false;

      // Hold-to-Jump-Higher (0.18s athletic boost window)
      if (inp.j && c.jumpHoldTimer > 0) {
        c.jumpHoldTimer -= dt;
        _vel.x += c.jumpNx * 18.5 * dt;
        _vel.y += c.jumpNy * 18.5 * dt;
        _vel.z += c.jumpNz * 18.5 * dt;
      } else {
        c.jumpHoldTimer = 0;
      }

      // 1.45s dodge window (ONLY expires if you jumped — falling off ceiling keeps INFINITE flip!)
      if (c.jumpedFromSurface && c.dodgeTimer > 0) {
        c.dodgeTimer -= dt;
      }

      // Auto-settle upright when resting on nose/tail/roof on the floor (never balance awkwardly on bumper!)
      if (surf.dist <= 0.14 && surf.ny > 0.75) {
        if (wheelsDot > 0.05 && wheelsDot <= 0.45) {
          _dq.setFromUnitVectors(_up, _worldUp);
          _dq.premultiply(_q);
          _q.slerp(_dq, 1 - Math.exp(-9 * dt)).normalize();
        } else if (wheelsDot <= 0.05 && ((inp.j && !c.jumped) || Math.abs(inp.t) > 0.25 || Math.abs(inp.r) > 0.25)) {
          _vel.y = Math.max(_vel.y, 2.3);
          c.angRoll = 10.5;
          c.jumpCooldown = 0.22;
          if (inp.j && !c.jumped) TK.Audio.jump();
        }
      }

      // === SECOND JUMP / DIRECTIONAL DODGE FLIP ===
      const canDodge = !c.usedDodge && (!c.jumpedFromSurface || c.dodgeTimer > 0);
      if (inp.j && !c.jumped && canDodge && !touching) {
        c.usedDodge = true;
        c.jumpHoldTimer = 0;
        const pIn = inp.g || 0;
        const tIn = inp.t || 0;
        const hasDir = Math.abs(pIn) > 0.25 || Math.abs(tIn) > 0.25;

        if (hasDir) {
          // Compute horizontal car heading for authentic RL dodge impulse!
          _v1.set(_fwd.x, 0, _fwd.z);
          if (_v1.lengthSq() < 0.04) _v1.set(_up.x, 0, _up.z);
          if (_v1.lengthSq() < 0.04) _v1.set(1, 0, 0);
          _v1.normalize(); // flatFwd
          _v2.crossVectors(_v1, _worldUp).normalize(); // flatRight

          _v3.copy(_v1).multiplyScalar(pIn).addScaledVector(_v2, tIn).normalize();
          _vel.addScaledVector(_v3, 7.4);
          // RL dodge cancels downward falling velocity cleanly!
          if (_vel.y < 0) _vel.y *= 0.1;
          else _vel.y = Math.min(_vel.y, 2.4);

          c.flipTimer = 0.48;
          c.flipAngPitch = -pIn * ((Math.PI * 2) / 0.48);
          c.flipAngRoll = tIn * ((Math.PI * 2) / 0.48);
          TK.Audio.flip();
          TK.Arena.spawnParticles(c.x, c.y, c.z, 9, 0xffffff, 7.5, 0.24, 0.85);
        } else {
          // Neutral Double Jump (Fast Aerial!)
          _vel.addScaledVector(_up, 3.4);
          _vel.y += 2.2;
          TK.Audio.jump();
        }
      }

      // Aerial Rotation (Exact RL KBM + Controller: W=pitch down, S=pitch up, Shift=Free Air Roll, Q/E=DAR)
      const pitchIn = inp.g || 0;
      const freeAirRoll = !!inp.s;
      const yawIn = freeAirRoll ? 0 : (inp.t || 0);
      const rollIn = clamp((inp.r || 0) + (freeAirRoll ? (inp.t || 0) : 0), -1, 1);

      if (c.flipTimer > 0) {
        c.flipTimer -= dt;
        // Authentic Rocket League FLIP CANCEL (pulling opposite pitch cancels front/back flip for Half-Flips!)
        if (Math.abs(pitchIn) > 0.35 && Math.sign(-pitchIn) !== Math.sign(c.flipAngPitch)) {
          c.flipAngPitch *= Math.exp(-16 * dt);
        }
        c.angPitch = c.flipAngPitch;
        c.angRoll = c.flipAngRoll + (inp.r || 0) * 4.5;
        c.angYaw *= Math.exp(-8 * dt);
      } else {
        // Crisp responsive RL air rotation with immediate damping
        const targetPitch = -pitchIn * 5.6;
        const targetYaw = -yawIn * 4.8;
        const targetRoll = rollIn * 7.2;
        const airResp = 1 - Math.exp(-16 * dt);
        c.angPitch = lerp(c.angPitch, targetPitch, airResp);
        c.angYaw = lerp(c.angYaw, targetYaw, airResp);
        c.angRoll = lerp(c.angRoll, targetRoll, airResp);
      }

      // Apply local angular velocities (Pitch around local Right/+Z, Yaw around local Up/+Y, Roll around local Fwd/+X)
      if (Math.abs(c.angPitch) > 1e-4) {
        _dq.setFromAxisAngle(_right, c.angPitch * dt);
        _q.premultiply(_dq);
      }
      if (Math.abs(c.angYaw) > 1e-4) {
        _dq.setFromAxisAngle(_up, c.angYaw * dt);
        _q.premultiply(_dq);
      }
      if (Math.abs(c.angRoll) > 1e-4) {
        _dq.setFromAxisAngle(_fwd, c.angRoll * dt);
        _q.premultiply(_dq);
      }
      _q.normalize();
      _fwd.set(1, 0, 0).applyQuaternion(_q);

      // Gravity (exact RL 6.5 units/s²)
      _vel.y -= GRAVITY * dt;

      // Hard collision if hitting wall/floor/roof while airborne (roof/nose bounce — never sticks!)
      if (surf.dist < 0) {
        c.x += surf.nx * (-surf.dist + 0.02);
        c.y += surf.ny * (-surf.dist + 0.02);
        c.z += surf.nz * (-surf.dist + 0.02);
        const vn = _vel.dot(_norm);
        if (vn < 0) {
          _vel.addScaledVector(_norm, -vn * 1.28);
          if (!isFloor) c.detachCooldown = Math.max(c.detachCooldown, 0.2);
        }
      }
    }

    c.jumped = !!inp.j;
    c.fire = fast;

    // === 3D BOOST THRUST (Works identically on Floor, Walls, Ceiling, and Air!) ===
    if (fast) {
      _vel.addScaledVector(_fwd, BOOST_ACCEL * dt);
      if (!S.practice) c.boost = Math.max(0, c.boost - BOOST_DRAIN * dt);
      if (Math.random() < 0.65) {
        const bHex = TK.Cars.getBoostHex(c.boostCol, now);
        TK.Arena.spawnParticles(c.x - _fwd.x * 0.8, c.y - _fwd.y * 0.8, c.z - _fwd.z * 0.8, 1, bHex, 2.2, 0.2, 0.75);
      }
    } else if (S.practice) {
      c.boost = Math.min(100, c.boost + 24 * dt);
    }

    // Exact Rocket League Max Car Speed Cap (23.0 = 2300 UU/s)
    const curSpd = _vel.length();
    if (curSpd > MAX_CAR_SPD) {
      _vel.multiplyScalar(MAX_CAR_SPD / curSpd);
    }

    // Integrate Position
    c.x += _vel.x * dt;
    c.y += _vel.y * dt;
    c.z += _vel.z * dt;

    // Safety Arena Boundary Clamp — also cancels velocity into wall/roof so car NEVER wedges!
    const postSurf = queryArenaSurface(c.x, c.y, c.z, CAR_HALF.y, false);
    if (postSurf.dist < 0) {
      c.x += postSurf.nx * (-postSurf.dist);
      c.y += postSurf.ny * (-postSurf.dist);
      c.z += postSurf.nz * (-postSurf.dist);
      const pvn = _vel.x * postSurf.nx + _vel.y * postSurf.ny + _vel.z * postSurf.nz;
      if (pvn < 0) {
        const bounce = c.grounded ? 1.0 : 1.22;
        _vel.x -= postSurf.nx * pvn * bounce;
        _vel.y -= postSurf.ny * pvn * bounce;
        _vel.z -= postSurf.nz * pvn * bounce;
      }
    }

    // Store updated velocity, quaternion, and planar heading fallback (for AI/HUD)
    c.vx = _vel.x; c.vy = _vel.y; c.vz = _vel.z;
    c.qx = _q.x; c.qy = _q.y; c.qz = _q.z; c.qw = _q.w;
    c.a = Math.atan2(_fwd.z, _fwd.x);

    // Supersonic Check (22.0 = 2200 UU/s!)
    const finalSpd = _vel.length();
    const wasSuper = c.super;
    c.super = finalSpd >= SUPERSONIC || (wasSuper && finalSpd >= SUPERSONIC - 1.2);
    if (c.super && !wasSuper) {
      TK.Audio.supersonicBoom();
      hooks.onShake(0.28);
    }
  }

  /* ---------- Car-vs-Car & Supersonic Demolitions ---------- */
  function collideCarCar(S, a, b) {
    if (a.demoTimer > 0 || b.demoTimer > 0) return;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const min = 1.15;
    if (d >= min) return;

    const nx = dx / d, ny = dy / d, nz = dz / d;
    const relV = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;

    if (a.team !== b.team && relV > 10) {
      const aSpd = Math.hypot(a.vx, a.vy, a.vz);
      const bSpd = Math.hypot(b.vx, b.vy, b.vz);
      if (a.super && aSpd > bSpd + 2) { triggerDemo(a, b); return; }
      if (b.super && bSpd > aSpd + 2) { triggerDemo(b, a); return; }
    }

    const o = min - d;
    b.x += nx * o * 0.5; b.y += ny * o * 0.5; b.z += nz * o * 0.5;
    a.x -= nx * o * 0.5; a.y -= ny * o * 0.5; a.z -= nz * o * 0.5;
    if (relV <= 0) return;
    b.vx += nx * relV * 0.65; b.vy += ny * relV * 0.65; b.vz += nz * relV * 0.65;
    a.vx -= nx * relV * 0.55; a.vy -= ny * relV * 0.55; a.vz -= nz * relV * 0.55;
    if (relV > 4) TK.Audio.hit(relV * 1.4);
  }

  function triggerDemo(attacker, victim) {
    victim.demoTimer = 3.0;
    victim.vx = victim.vy = victim.vz = 0;
    attacker.stats.demos++;
    attacker.stats.score += 25;
    TK.Audio.demo();
    hooks.onShake(0.9);
    TK.Arena.spawnParticles(victim.x, victim.y + 0.4, victim.z, 38, 0xff5500, 14, 0.85, 1.3);
    TK.Arena.spawnParticles(victim.x, victim.y + 0.4, victim.z, 22, 0xffd23f, 10, 0.7, 1.0);
    hooks.onChat(attacker.name, `DEMOLISHED ${victim.name}!`);
    if (attacker.id === 0) hooks.onMedal('DEMOLITION', '+25');
  }

  /* ---------- Oriented-Box Car-vs-Ball Collision (Power Shots, Dribbling, Flicks & Flip Resets!) ---------- */
  function collideCarBall(S, c, b) {
    if (c.demoTimer > 0) return;
    const dx = b.x - c.x, dy = b.y - c.y, dz = b.z - c.z;
    if (dx * dx + dy * dy + dz * dz > (R + 1.0) * (R + 1.0)) return;

    // Transform ball relative position into car's local frame
    _q.set(c.qx, c.qy, c.qz, c.qw);
    _invQ.copy(_q).invert();
    _v1.set(dx, dy, dz).applyQuaternion(_invQ);

    const hx = CAR_HALF.x, hy = CAR_HALF.y, hz = CAR_HALF.z;
    const cx = clamp(_v1.x, -hx, hx);
    const cy = clamp(_v1.y, -hy, hy);
    const cz = clamp(_v1.z, -hz, hz);

    const ldx = _v1.x - cx, ldy = _v1.y - cy, ldz = _v1.z - cz;
    const distSq = ldx * ldx + ldy * ldy + ldz * ldz;
    if (distSq >= R * R) return;

    const dist = Math.sqrt(distSq) || 0.001;

    // Check Save Threat BEFORE modifying ball velocity
    const ownGoalX = c.team === 0 ? -L : L;
    const ownDir = c.team === 0 ? -1 : 1;
    const wasThreat =
      Math.abs(b.x - ownGoalX) < 18 &&
      (b.vx * ownDir > 3.5) &&
      Math.abs(b.z) < GW + 2.5 &&
      b.y < GH + 2.0;
    const epicDist = Math.abs(b.x - ownGoalX) < 7.5;

    // Contact normal in world space
    _norm.set(ldx / dist, ldy / dist, ldz / dist).applyQuaternion(_q).normalize();

    // Push ball cleanly out of car hitbox
    const pen = R - dist;
    b.x += _norm.x * pen * 0.92;
    b.y += _norm.y * pen * 0.92;
    b.z += _norm.z * pen * 0.92;

    // === FLIP RESET DETECTION (All 4 wheels touch ball in mid-air!) ===
    if (!c.grounded && _v1.y < -hy * 0.45 && Math.abs(_v1.x) < hx * 0.85 && Math.abs(_v1.z) < hz * 0.85 && c.resetCd <= 0) {
      c.usedDodge = false;
      c.jumpedFromSurface = false;
      c.resetCd = 0.8;
      c.stats.score += 30;
      TK.Audio.medal();
      if (c.id === 0) hooks.onMedal('FLIP RESET!', '+30');
    }

    const rvx = c.vx - b.vx, rvy = c.vy - b.vy, rvz = c.vz - b.vz;
    const relV = rvx * _norm.x + rvy * _norm.y + rvz * _norm.z;

    // Gentle Roof Dribble Carry vs Crisp Shot Impulse (NO artificial punting on soft touches!)
    const onRoof = _v1.y > hy * 0.58 && Math.abs(_v1.x) < hx * 0.95 && Math.abs(_v1.z) < hz * 0.95;
    if (onRoof && relV < 3.6 && c.flipTimer <= 0) {
      b.vx = lerp(b.vx, c.vx + _v1.x * 2.4, 0.34);
      b.vz = lerp(b.vz, c.vz + _v1.z * 2.4, 0.34);
      if (b.vy < c.vy + 0.5) b.vy = c.vy + 0.5;
      S.lastTouchIdx = c.id;
      S.lastTouchTeam = c.team;
      return;
    }

    if (relV <= 0) return;

    // Rocket League Directional Shot Vector (blends car-to-ball vector + contact normal)
    const dLen = Math.hypot(dx, dy, dz) || 1;
    let sx = lerp(_norm.x, dx / dLen, 0.45);
    let sy = lerp(_norm.y, (dy + 0.28) / dLen, 0.45);
    let sz = lerp(_norm.z, dz / dLen, 0.45);
    const sLen = Math.hypot(sx, sy, sz) || 1;
    sx /= sLen; sy /= sLen; sz /= sLen;

    // Natural proportional impulse: soft touches stay controllable, hard hits & dodge flips BOOM!
    const flipMult = c.flipTimer > 0 ? 1.42 : 1.0;
    const shotImpulse = relV * 1.38 * flipMult + (c.flipTimer > 0 ? 3.5 : 0.45);
    b.vx += sx * shotImpulse;
    b.vy += sy * shotImpulse + (c.grounded && b.y < R + 0.7 && relV > 3.5 ? Math.min(2.4, relV * 0.16) : 0);
    b.vz += sz * shotImpulse;

    // Slight recoil on car
    c.vx -= _norm.x * relV * 0.1;
    c.vy -= _norm.y * relV * 0.1;
    c.vz -= _norm.z * relV * 0.1;

    // Cap ball speed to official RL 60.0 (6000 UU/s)
    const bSpd = Math.hypot(b.vx, b.vy, b.vz);
    if (bSpd > MAX_BALL_SPD) {
      const k = MAX_BALL_SPD / bSpd;
      b.vx *= k; b.vy *= k; b.vz *= k;
    }

    if (relV > 1.8) {
      TK.Audio.hit(relV * 2.1);
      hooks.onShake(Math.min(0.45, relV * 0.025));
      TK.Arena.spawnParticles(b.x - _norm.x * R, b.y - _norm.y * R, b.z - _norm.z * R, 8, 0xffffff, 7, 0.3, 0.8);
      if (relV > 4.5 && TK.Arena.spawnImpactRing) {
        TK.Arena.spawnImpactRing(b.x - _norm.x * R, b.y - _norm.y * R, b.z - _norm.z * R, _norm.x, _norm.y, _norm.z, c.team === 0 ? 0x00d4ff : 0xff8800);
      }

      S.lastTouchIdx = c.id;
      S.lastTouchTeam = c.team;

      if (!S.firstTouchDone) {
        S.firstTouchDone = true;
        c.stats.score += 10;
        if (c.id === 0) hooks.onMedal('FIRST TOUCH', '+10');
      }

      if (!c.grounded && c.y > 4.0 && b.y > 4.2) {
        c.stats.score += 20;
        TK.Audio.medal();
        if (c.id === 0) hooks.onMedal('AERIAL HIT', '+20');
      }

      if (wasThreat && c.saveCd <= 0 && (b.vx * ownDir < 1.2 || Math.abs(b.z + b.vz * 0.7) > GW + 1.5)) {
        c.saveCd = 3.0;
        c.stats.saves++;
        c.stats.score += epicDist ? 75 : 50;
        TK.Audio.medal();
        hooks.onChat(c.name, epicDist ? 'EPIC SAVE!' : 'WHAT A SAVE!');
        if (c.id === 0) hooks.onMedal(epicDist ? 'EPIC SAVE' : 'SAVE', epicDist ? '+75' : '+50');
      }

      const oppGoalX = c.team === 0 ? L : -L;
      const oppDir = c.team === 0 ? 1 : -1;
      if (c.shotCd <= 0 && b.vx * oppDir > 8.5) {
        const tToGoal = (oppGoalX - b.x) / b.vx;
        if (tToGoal > 0 && tToGoal < 3.2) {
          const predZ = b.z + b.vz * tToGoal;
          if (Math.abs(predZ) < GW + 1.8) {
            c.shotCd = 2.8;
            c.stats.shots++;
            c.stats.score += 15;
            if (c.id === 0) hooks.onMedal('SHOT ON GOAL', '+15');
          }
        }
      }

      if (bSpd > 26) {
        c.stats.score += 10;
        hooks.onChat(c.name, 'POWER SHOT!');
      }
    }
  }

  /* ---------- Replay Recording ---------- */
  function recordReplayFrame(S, dt) {
    replayAccum += dt;
    if (replayAccum < 0.033) return;
    replayAccum = 0;
    replayBuf.push({
      ball: [S.ball.x, S.ball.y, S.ball.z, S.ball.vx, S.ball.vz],
      cars: S.cars.map(c => [c.x, c.y, c.z, c.qx, c.qy, c.qz, c.qw, c.fire ? 1 : 0, c.demoTimer, c.grounded ? 1 : 0])
    });
    if (replayBuf.length > 135) replayBuf.shift();
  }

  /* ---------- Main Physics Step ---------- */
  function step(S, inputs, dt, now, allowReplays, goalFxStyle) {
    if (S.ended) return;

    // Replay Playback
    if (S.replay) {
      S.replay.timer += dt * 0.78 * 30;
      const idx = Math.floor(S.replay.timer);
      if (idx >= S.replay.frames.length) {
        if (S.overtime) { S.ended = true; S.replay = null; return; }
        resetKickoff(S);
        return;
      }
      const fr = S.replay.frames[idx];
      S.ball.x = fr.ball[0]; S.ball.y = fr.ball[1]; S.ball.z = fr.ball[2];
      S.ball.vx = fr.ball[3]; S.ball.vz = fr.ball[4];
      fr.cars.forEach((fc, i) => {
        if (!S.cars[i]) return;
        S.cars[i].x = fc[0]; S.cars[i].y = fc[1]; S.cars[i].z = fc[2];
        S.cars[i].qx = fc[3]; S.cars[i].qy = fc[4]; S.cars[i].qz = fc[5]; S.cars[i].qw = fc[6];
        S.cars[i].fire = !!fc[7]; S.cars[i].demoTimer = fc[8]; S.cars[i].grounded = !!fc[9];
      });
      return;
    }

    // Post-goal celebration blast / gravity pull
    if (S.goalPhase > 0) {
      S.goalPhase -= dt;
      const gx = S.goalPos[0], gz = S.goalPos[1];
      S.cars.forEach(c => {
        if (c.demoTimer > 0) return;
        const dx = c.x - gx, dz = c.z - gz, d = Math.hypot(dx, dz) || 1;
        if (S.goalFxStyle === 'gravity' && S.goalPhase > 0.7) {
          c.vx -= (dx / d) * 28 * dt;
          c.vz -= (dz / d) * 28 * dt;
          c.vy += 6 * dt;
        } else if (d < 36) {
          c.vx += (dx / d) * 32 * dt;
          c.vz += (dz / d) * 32 * dt;
          c.vy += 8 * dt;
        }
        c.vy -= GRAVITY * dt;
        c.x += c.vx * dt; c.y = Math.max(CAR_HALF.y, c.y + c.vy * dt); c.z += c.vz * dt;
        _q.set(c.qx, c.qy, c.qz, c.qw);
        _dq.setFromAxisAngle(_worldUp, 4.5 * dt);
        _q.premultiply(_dq).normalize();
        c.qx = _q.x; c.qy = _q.y; c.qz = _q.z; c.qw = _q.w;
      });
      if (S.goalPhase <= 0) {
        if (allowReplays && !S.practice && replayBuf.length > 20) {
          S.replay = { frames: replayBuf.slice(), timer: 0, scorerName: S.scorerName, speed: S.goalSpeed };
        } else {
          if (S.overtime) { S.ended = true; return; }
          resetKickoff(S);
        }
      }
      return;
    }

    // Kickoff countdown
    if (S.wait > 0) {
      S.wait -= dt;
      const ceilSec = Math.ceil(S.wait);
      if (!S.practice && ceilSec < S.lastBeep && ceilSec >= 0) {
        S.lastBeep = ceilSec;
        TK.Audio.countdown(ceilSec === 0);
        hooks.onCountdownTick(ceilSec);
      }
      if (S.wait <= 0) S.goal = '';
      return;
    }

    // Match Clock + Zero-Second Rule + Overtime
    if (!S.practice) {
      if (!S.overtime) {
        if (S.time > 0) {
          S.time -= dt;
          if (S.time <= 0) { S.time = 0; S.zeroSec = true; }
        } else if (S.zeroSec && S.ball.y <= R + 0.12) {
          S.zeroSec = false;
          if (S.score[0] === S.score[1]) {
            S.overtime = true;
            hooks.onChat('MATCH', 'OVERTIME! NEXT GOAL WINS!');
            resetKickoff(S);
            return;
          } else {
            S.ended = true;
            return;
          }
        }
      } else {
        S.time += dt;
      }
    }

    // Sub-step physics (2x substeps for rock-solid wall curves & fast ball hits!)
    const sub = 2;
    const sdt = dt / sub;
    for (let k = 0; k < sub; k++) {
      S.cars.forEach((c, i) => driveCar(S, c, inputs[i] || { t: 0, g: 0, j: false, b: false, s: false, r: 0 }, sdt, now));

      // Car-vs-Car
      for (let i = 0; i < S.cars.length; i++) {
        for (let j = i + 1; j < S.cars.length; j++) {
          collideCarCar(S, S.cars[i], S.cars[j]);
        }
      }

      // Car-vs-Ball
      const b = S.ball;
      S.cars.forEach(c => collideCarBall(S, c, b));

      // Official Rocket League Ball Physics (6.5 gravity, 0.03 air drag, smooth curved walls, 0.60 bounce)
      b.vy -= GRAVITY * sdt;
      const airDrag = Math.exp(-0.035 * sdt);
      b.vx *= airDrag;
      b.vy *= airDrag;
      b.vz *= airDrag;
      b.x += b.vx * sdt;
      b.y += b.vy * sdt;
      b.z += b.vz * sdt;

      const bSurf = queryArenaSurface(b.x, b.y, b.z, R, true);
      if (bSurf.dist < 0) {
        b.x += bSurf.nx * (-bSurf.dist);
        b.y += bSurf.ny * (-bSurf.dist);
        b.z += bSurf.nz * (-bSurf.dist);
        const vn = b.vx * bSurf.nx + b.vy * bSurf.ny + b.vz * bSurf.nz;
        if (vn < 0) {
          const rest = Math.abs(vn) > 1.5 ? 0.68 : 0.0;
          b.vx -= (1 + rest) * vn * bSurf.nx;
          b.vy -= (1 + rest) * vn * bSurf.ny;
          b.vz -= (1 + rest) * vn * bSurf.nz;
          const rollFric = Math.exp(-0.22 * sdt);
          b.vx *= rollFric;
          b.vz *= rollFric;
          if (Math.abs(vn) > 4.0) TK.Audio.wallThud(Math.abs(vn) * 1.6);
        }
      }
    }

    // Boost Pads (Official RL pickup radii!)
    PADS.forEach(([px, pz, add], n) => {
      if (S.pads[n] > 0) { S.pads[n] -= dt; return; }
      const pickR = add > 50 ? 2.08 : 1.55;
      const c = S.cars.find(car => car.demoTimer <= 0 && car.y < 1.3 && car.boost < 100 && Math.hypot(car.x - px, car.z - pz) < pickR);
      if (c) {
        c.boost = Math.min(100, c.boost + add);
        S.pads[n] = add > 50 ? 10 : 4;
        if (c.id === 0) TK.Audio.pad(add > 50);
      }
    });

    recordReplayFrame(S, dt);

    // Goal Detection (Official RL: full ball crosses goal line ±L + R!)
    const b = S.ball;
    if (Math.abs(b.x) > L + R) {
      const scoringTeam = b.x > 0 ? 0 : 1;
      // Convert 100 UU = 1 unit to real RL km/h (RL 1000 UU/s = 36 km/h -> speed * 3.6!)
      const kmh = Math.round(Math.hypot(b.vx, b.vy, b.vz) * 3.6);
      S.score[scoringTeam]++;
      S.scorer = scoringTeam;
      S.goalSpeed = kmh;
      S.goal = (scoringTeam === 0 ? 'BLUE' : 'ORANGE') + ' SCORES!';
      S.goalPos = [scoringTeam === 0 ? L : -L, b.z];
      S.goalFxStyle = goalFxStyle || 'shock';

      let scorerCar = S.cars.find(c => c.id === S.lastTouchIdx && c.team === scoringTeam);
      if (!scorerCar) scorerCar = S.cars.find(c => c.team === scoringTeam);
      if (scorerCar) {
        scorerCar.stats.goals++;
        scorerCar.stats.score += 100;
        S.scorerName = scorerCar.name;
      } else {
        S.scorerName = scoringTeam === 0 ? 'BLUE' : 'ORANGE';
      }

      TK.Audio.goalHorn();
      hooks.onShake(1.6);
      TK.Arena.triggerGoalExplosion(S.goalPos[0], S.goalPos[1], scoringTeam === 0 ? 0x00b4ff : 0xff7a00, S.goalFxStyle);
      hooks.onChat(S.scorerName, `${kmh} KM/H GOAL!`);
      hooks.onGoalScored(scoringTeam, scorerCar, kmh);
      S.goalPhase = 1.45;
    }
  }

  TK.Physics = {
    hooks,
    queryArenaSurface,
    createMatchState,
    resetKickoff,
    step,
    skipReplay(S) {
      if (!S || !S.replay) return;
      if (S.overtime) { S.ended = true; S.replay = null; return; }
      resetKickoff(S);
    }
  };
})(window.TK);
