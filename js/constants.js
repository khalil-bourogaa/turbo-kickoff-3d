window.TK = window.TK || {};

(function (TK) {
  TK.$ = id => document.getElementById(id);
  TK.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  TK.lerp = (a, b, t) => a + (b - a) * t;

  // === ROCKET LEAGUE ARENA PROPORTIONS (Snappy, Crisp Game-Feel Scale) ===
  TK.L = 51.2;        // Half-length
  TK.WD = 40.96;      // Half-width
  TK.CEIL = 20.44;    // Ceiling height
  TK.GW = 8.93;       // Half goal width
  TK.GH = 6.43;       // Goal height
  TK.GD = 8.8;        // Goal depth
  TK.CORNER = 11.52;  // 45-deg corner bevel
  TK.RAMP_R = 3.2;    // Silky smooth curved floor-to-wall & corner ramp radius

  // Authentic Rocket League Car-to-Ball Ratio (Ball diameter 2.16 vs Car length ~1.40 = 1.54x exact RL ratio!)
  TK.R = 1.08;
  TK.CAR_SCALE = 0.34;
  TK.CAR_HALF = { x: 0.72, y: 0.26, z: 0.50 };

  // Snappy, Athletic Rocket League Physics Tuning (Zero sluggishness, zero moon-gravity!)
  TK.GRAVITY = 10.8;         // Crisp athletic gravity (single jump ~0.85s, double jump ~1.25s!)
  TK.MAX_DRIVE_SPD = 17.5;   // Fast responsive top throttle speed
  TK.MAX_CAR_SPD = 27.5;     // Exhilarating supersonic cap (~99 km/h)
  TK.SUPERSONIC = 25.5;      // Supersonic threshold
  TK.MAX_BALL_SPD = 62.0;    // Booming power shot ceiling
  TK.BOOST_ACCEL = 21.5;     // Instant, punchy rocket boost (effortless fast aerials!)
  TK.BOOST_DRAIN = 33.33;    // 100 boost = 3.0s

  // Exact 34-Pad Rocket League Boost Layout (6 Full 100 + 28 Small 12)
  TK.PADS = [
    [-30.72, -30.72, 100], [30.72, -30.72, 100],
    [-30.72,  30.72, 100], [30.72,  30.72, 100],
    [0, -35.84, 100],      [0,  35.84, 100],
    [-17.92, -36.8, 12],   [17.92, -36.8, 12],
    [-20.48, -25.6, 12],   [20.48, -25.6, 12],
    [-20.48,  25.6, 12],   [20.48,  25.6, 12],
    [-10.24, -10.24, 12],  [10.24, -10.24, 12],
    [-10.24,  10.24, 12],  [10.24,  10.24, 12],
    [-28.16, 0, 12],       [28.16, 0, 12],
    [0, -20.48, 12],       [0,  20.48, 12],
    [-10.24, 0, 12],       [10.24, 0, 12],
    [-35.84, -15.36, 12],  [-35.84, 15.36, 12],
    [35.84, -15.36, 12],   [35.84,  15.36, 12],
    [-42.4, -8.2, 12],     [-42.4,  8.2, 12],
    [42.4, -8.2, 12],      [42.4,   8.2, 12],
    [-10.24, -30.72, 12],  [10.24, -30.72, 12],
    [-10.24,  30.72, 12],  [10.24,  30.72, 12]
  ];

  // Official Rocket League Kickoff Positions
  TK.KICKOFF_SLOTS = [
    { x: -20.48, z: -20.48, a: Math.PI / 4 },
    { x: -38.40, z:  2.56,  a: 0 },
    { x: -46.08, z:  0,     a: 0 },
    { x: -20.48, z:  20.48, a: -Math.PI / 4 },
    { x: -38.40, z: -2.56,  a: 0 }
  ];

  // Authentic Pro Rocket League Camera Presets
  TK.CAM_PRESETS = {
    pro:    { dist: 3.7, height: 1.28, fov: 74, pitch: -0.08 },
    wide:   { dist: 4.3, height: 1.48, fov: 78, pitch: -0.10 },
    close:  { dist: 3.1, height: 1.05, fov: 70, pitch: -0.06 }
  };

  TK.QUICK_CHAT = ['Nice shot!', 'What a save!', 'Great pass!', 'Calculated.'];

  TK.BOT_NAMES = {
    blue: ['YOU', 'NOVA (BOT)', 'APEX (BOT)'],
    orange: ['STRIKER', 'BLAZE', 'VORTEX']
  };

  TK.TOURNEY_ROUNDS = [
    { name: 'Quarterfinal', botLevel: 0, arena: 'mannfield' },
    { name: 'Semifinal',    botLevel: 1, arena: 'neotokyo' },
    { name: 'Grand Final',  botLevel: 2, arena: 'champions' }
  ];

  TK.ARENAS = {
    champions: {
      name: 'Champions Field',
      bg: 0x0b1024,
      fogColor: 0x161b38,
      fogDensity: 0.0014,
      skyStops: ['#090d22', '#1e1b4b', '#7c2d64', '#ea580c', '#fbbf24'],
      hemiSky: 0xdbeafe,
      hemiGround: 0x0f1f18,
      sunColor: 0xffedd5,
      sunIntensity: 1.45,
      grassDark: '#124621',
      grassLight: '#185b2b',
      grid: false,
      domeColor: 0x60a5fa,
      standColor: 0x111827,
      accentBlue: 0x00b4ff,
      accentOrange: 0xff7a00
    },
    neotokyo: {
      name: 'Neo Tokyo',
      bg: 0x050314,
      fogColor: 0x0b0624,
      fogDensity: 0.0019,
      skyStops: ['#02010a', '#0f072e', '#3b0764', '#be185d', '#06b6d4'],
      hemiSky: 0xa5f3fc,
      hemiGround: 0x1e0836,
      sunColor: 0xf0abfc,
      sunIntensity: 1.25,
      grassDark: '#0d122e',
      grassLight: '#141c45',
      grid: true,
      domeColor: 0xec4899,
      standColor: 0x0c0a20,
      accentBlue: 0x00e5ff,
      accentOrange: 0xff2a85
    },
    mannfield: {
      name: 'Mannfield Day',
      bg: 0x1e88e5,
      fogColor: 0x7dd3fc,
      fogDensity: 0.0011,
      skyStops: ['#0369a1', '#0ea5e9', '#38bdf8', '#bae6fd', '#fef9c3'],
      hemiSky: 0xffffff,
      hemiGround: 0x14532d,
      sunColor: 0xfffbeb,
      sunIntensity: 1.65,
      grassDark: '#17612d',
      grassLight: '#1f7a3a',
      grid: false,
      domeColor: 0xe0f2fe,
      standColor: 0x1e293b,
      accentBlue: 0x00b4ff,
      accentOrange: 0xff7a00
    }
  };

  TK.RANKS = [
    { name: 'BRONZE I',    icon: 'B', minXp: 0 },
    { name: 'SILVER I',    icon: 'S', minXp: 400 },
    { name: 'GOLD I',      icon: 'G', minXp: 1000 },
    { name: 'PLATINUM I',  icon: 'P', minXp: 1900 },
    { name: 'DIAMOND I',   icon: 'D', minXp: 3200 },
    { name: 'CHAMPION I',  icon: 'C', minXp: 5000 },
    { name: 'GRAND CHAMP', icon: '★', minXp: 7500 }
  ];

  const STORAGE_KEY = 'tk3d_profile_v4';
  TK.defaultProfile = () => ({
    xp: 0,
    wins: 0,
    goals: 0,
    saves: 0,
    demos: 0,
    cups: 0,
    carBody: 'dart',
    carDecal: 'vitality',
    carPaint: '0x00b4ff',
    carWheels: 'apex',
    boostCol: '0xffae00',
    goalFx: 'shock',
    arena: 'champions',
    camPreset: 'pro',
    kbmScheme: 'hybrid' // Space/RMB Jump, LMB/J Boost, C Ball Cam!
  });

  TK.loadProfile = function () {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('tk3d_profile_v3');
      if (!raw) return TK.defaultProfile();
      return Object.assign(TK.defaultProfile(), JSON.parse(raw));
    } catch {
      return TK.defaultProfile();
    }
  };

  TK.saveProfile = function (p) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch {}
  };

  TK.getRankInfo = function (xp) {
    let rank = TK.RANKS[0];
    let next = TK.RANKS[1];
    for (let i = 0; i < TK.RANKS.length; i++) {
      if (xp >= TK.RANKS[i].minXp) {
        rank = TK.RANKS[i];
        next = TK.RANKS[i + 1] || null;
      }
    }
    const level = Math.floor(xp / 180) + 1;
    const pct = next ? TK.clamp(((xp - rank.minXp) / (next.minXp - rank.minXp)) * 100, 5, 100) : 100;
    return { rank, level, pct };
  };
})(window.TK);
