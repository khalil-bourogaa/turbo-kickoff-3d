window.TK = window.TK || {};

(function (TK) {
  const { L, WD, PADS, clamp } = TK;

  function computeBotInput(S, car, difficulty) {
    if (car.demoTimer > 0) return { t: 0, g: 0, j: false, b: false, s: false, r: 0 };

    const b = S.ball;
    const attackDir = car.team === 0 ? 1 : -1;
    const oppGoalX = car.team === 0 ? L : -L;
    const ownGoalX = car.team === 0 ? -L : L;

    // Dynamic teammate role sorting (0 = Striker, 1 = Support, 2 = Goalie)
    const mates = S.cars
      .filter(c => c.team === car.team && c.demoTimer <= 0)
      .map(c => ({ id: c.id, dist: Math.hypot(b.x - c.x, b.z - c.z) }))
      .sort((a, b2) => a.dist - b2.dist);
    const roleIdx = Math.max(0, mates.findIndex(m => m.id === car.id));

    // Predict ball ahead
    const lead = [0.18, 0.36, 0.55][difficulty] || 0.36;
    const px = clamp(b.x + b.vx * lead, -L + 2.5, L - 2.5);
    const pz = clamp(b.z + b.vz * lead, -WD + 2.5, WD - 2.5);

    let tx = px, tz = pz;
    let wantBoost = false;
    let wantJump = false;

    const distToBall = Math.hypot(px - car.x, pz - car.z);
    const onAttackSide = (px - car.x) * attackDir > 0.8;

    // If bot climbed high on a wall and ball isn't nearby, steer down back to floor
    if (car.y > 4.5 && distToBall > 8) {
      tx = 0; tz = 0;
    } else if (roleIdx === 2 || (roleIdx === 1 && (b.x * attackDir < -12))) {
      // Goalie / Defensive Sweeper
      const threat = (b.x * attackDir < -16) && distToBall < 20;
      if (threat) {
        tx = px; tz = pz;
        wantBoost = difficulty >= 1;
      } else {
        tx = ownGoalX + attackDir * 7.5;
        tz = clamp(pz * 0.3, -7.2, 7.2);
      }
    } else if (roleIdx === 1) {
      // Midfield Support or grab big boost pad
      let padTarget = null;
      if (car.boost < 30) {
        let bestD = 20;
        PADS.forEach(([bx, bz, add], n) => {
          if (add > 50 && !(S.pads[n] > 0)) {
            const d = Math.hypot(bx - car.x, bz - car.z);
            if (d < bestD) { bestD = d; padTarget = [bx, bz]; }
          }
        });
      }
      if (padTarget) {
        tx = padTarget[0]; tz = padTarget[1];
      } else {
        tx = clamp(px - attackDir * 16, -L + 8, L - 8);
        tz = clamp(pz * 0.5, -WD + 7, WD - 7);
      }
    } else {
      // Striker: line up shot through ball toward opponent goal
      if (onAttackSide) {
        const gx = oppGoalX - px, gz = -pz;
        const gd = Math.hypot(gx, gz) || 1;
        const offset = Math.min(distToBall * 0.28, 3.6);
        tx = px - (gx / gd) * offset;
        tz = pz - (gz / gd) * offset;
        wantBoost = difficulty >= 1 && distToBall > 5;
      } else {
        // Rotate backpost wide to avoid own-goaling
        tx = clamp(px - attackDir * 10, -L + 5, L - 5);
        tz = clamp(pz + (car.z < pz ? -8 : 8), -WD + 4, WD - 4);
        wantBoost = difficulty === 2 && distToBall > 12;
      }
    }

    let angDiff = Math.atan2(tz - car.z, tx - car.x) - car.a;
    angDiff = Math.atan2(Math.sin(angDiff), Math.cos(angDiff));

    const speedCap = [0.68, 0.9, 1.0][difficulty] || 0.9;
    const carSpd = Math.hypot(car.vx, car.vz);
    const sharpTurn = Math.abs(angDiff) > 1.2;
    const throttle = sharpTurn && distToBall < 11 ? 0.32 : speedCap;
    const drift = Math.abs(angDiff) > 1.3 && carSpd > 8;

    // Jump for elevated shots or front-flip strike into the ball
    if (roleIdx === 0 && onAttackSide && Math.abs(angDiff) < 0.36 && car.grounded) {
      if (b.y > 1.85 && b.y < 5.5 && distToBall < 5.5) wantJump = true;
      else if (difficulty >= 1 && distToBall < 3.6 && b.y < 2.2 && carSpd > 10) wantJump = true;
    } else if (!car.grounded && !car.usedDodge && distToBall < 3.2 && Math.abs(angDiff) < 0.45 && difficulty >= 1) {
      // Second jump / flip into ball!
      wantJump = true;
    }

    return {
      t: clamp(angDiff * 2.6, -1, 1),
      g: throttle,
      j: wantJump,
      b: wantBoost && Math.abs(angDiff) < 0.4 && car.boost > 4,
      s: drift,
      r: 0
    };
  }

  TK.AI = { computeBotInput };
})(window.TK);
