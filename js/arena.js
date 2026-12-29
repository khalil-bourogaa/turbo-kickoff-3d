window.TK = window.TK || {};

(function (TK) {
  const { L, WD, CEIL, GW, GH, GD, R, CORNER, RAMP_R, PADS } = TK;

  let scene, renderer, camera, pmremGen = null, envRT = null;
  let arenaGroup = null;
  let currentArenaKey = null;
  let padObjects = [];
  let jumbotronCtxs = [], jumbotronTexs = [], lastJumboKey = '';
  let ledBoardTex = null;
  let crowdMesh = null, crowdBase = [], crowdJump = 0;

  let ballGroup, ballEyes = [], ballRing, ballOuterRing, ballHeightLine, ballTrail = null;
  let goalFlashLight = null, flashIntensity = 0;
  let shockwave, shockDome, riftSphere, impactRing, waveT = 0, riftT = 0, impactT = 0;

  const MAX_PARTICLES = 300;
  const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const matCache = new Map();
  const activeParticles = [];
  const freeMeshes = [];

  function getCachedMat(hex) {
    let m = matCache.get(hex);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 1 });
      matCache.set(hex, m);
    }
    return m;
  }

  function makeGlowTex() {
    if (TK.Cars && TK.Cars.getGlowSpriteTex) return TK.Cars.getGlowSpriteTex();
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /* ---------- Procedural HDR-Like Stadium Reflections (PMREM) ---------- */
  function buildStadiumEnvMap(cfg) {
    if (!pmremGen) return;
    if (envRT) { envRT.dispose(); envRT = null; }
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0.0, cfg.skyStops[0]);
    gr.addColorStop(0.32, cfg.skyStops[1]);
    gr.addColorStop(0.47, cfg.skyStops[3]);
    gr.addColorStop(0.52, '#cbd5e1');
    gr.addColorStop(0.60, cfg.grassDark);
    gr.addColorStop(1.0, '#050a08');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 256);

    const drawSpot = (x, y, rad, col) => {
      const rg = g.createRadialGradient(x, y, 2, x, y, rad);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    };
    drawSpot(90, 62, 42, 'rgba(255,250,235,0.85)');
    drawSpot(210, 54, 38, 'rgba(255,250,235,0.8)');
    drawSpot(330, 54, 38, 'rgba(255,250,235,0.8)');
    drawSpot(440, 62, 42, 'rgba(255,250,235,0.85)');
    drawSpot(128, 128, 56, 'rgba(0,180,255,0.45)');
    drawSpot(384, 128, 56, 'rgba(255,122,0,0.45)');

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    envRT = pmremGen.fromEquirectangular(tex);
    scene.environment = envRT.texture;
    tex.dispose();
  }

  /* ---------- Crisp Saturated Stadium Pitch Texture ---------- */
  function makePitchTex(cfg) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 819;
    const g = c.getContext('2d');
    g.fillStyle = cfg.grassDark;
    g.fillRect(0, 0, c.width, c.height);

    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? cfg.grassLight : cfg.grassDark;
      g.fillRect(i * (c.width / 16), 0, c.width / 16, c.height);
    }
    for (let j = 0; j < 12; j++) {
      g.fillStyle = j % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      g.fillRect(0, j * (c.height / 12), c.width, c.height / 12);
    }

    if (cfg.grid) {
      g.strokeStyle = 'rgba(0, 229, 255, 0.3)';
      g.lineWidth = 2.2;
      for (let x = 0; x <= c.width; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke(); }
      for (let y = 0; y <= c.height; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }
      g.strokeStyle = 'rgba(236, 72, 153, 0.24)';
      for (let r = 80; r < 520; r += 80) { g.beginPath(); g.arc(c.width / 2, c.height / 2, r, 0, Math.PI * 2); g.stroke(); }
    } else {
      for (let r = 64; r < 640; r += 54) {
        g.strokeStyle = 'rgba(255,255,255,0.045)';
        g.lineWidth = 22;
        g.beginPath(); g.arc(c.width / 2, c.height / 2, r, 0, Math.PI * 2); g.stroke();
      }
      for (let i = 0; i < 10000; i++) {
        g.fillStyle = i % 2 ? 'rgba(130,255,160,0.04)' : 'rgba(0,12,4,0.075)';
        g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 3);
      }
    }

    // Stadium center spotlight contrast vignette
    const vig = g.createRadialGradient(c.width / 2, c.height / 2, 95, c.width / 2, c.height / 2, 610);
    vig.addColorStop(0, 'rgba(255,255,255,0.09)');
    vig.addColorStop(0.62, 'rgba(0,0,0,0.0)');
    vig.addColorStop(1, 'rgba(0,6,18,0.46)');
    g.fillStyle = vig;
    g.fillRect(0, 0, c.width, c.height);

    // Vivid Blue/Orange Center Circle
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 96, Math.PI / 2, Math.PI * 1.5);
    g.fillStyle = 'rgba(0,180,255,0.34)'; g.fill();
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 96, -Math.PI / 2, Math.PI / 2);
    g.fillStyle = 'rgba(255,122,0,0.34)'; g.fill();

    // Crisp Painted Stadium Lines
    g.strokeStyle = cfg.grid ? 'rgba(0,229,255,0.95)' : 'rgba(255,255,255,0.92)';
    g.lineWidth = 6;
    g.strokeRect(20, 20, c.width - 40, c.height - 40);
    g.beginPath(); g.moveTo(c.width / 2, 20); g.lineTo(c.width / 2, c.height - 20); g.stroke();
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 96, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 16, 0, Math.PI * 2); g.stroke();

    // Goal Boxes
    g.fillStyle = 'rgba(0,180,255,0.28)'; g.fillRect(20, c.height / 2 - 150, 155, 300);
    g.fillStyle = 'rgba(255,122,0,0.28)'; g.fillRect(c.width - 175, c.height / 2 - 150, 155, 300);
    g.strokeRect(20, c.height / 2 - 150, 155, 300);
    g.strokeRect(c.width - 175, c.height / 2 - 150, 155, 300);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  function makeGrassBumpTex() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      const v = 90 + Math.floor(Math.random() * 75);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 11);
    return tex;
  }

  function makeHexWallTex(gridCol) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = gridCol;
    g.lineWidth = 2.0;
    const r = 22, dx = r * 1.5, dy = r * Math.sqrt(3);
    for (let row = -1; row < 10; row++) {
      for (let col = -1; col < 10; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 ? dy / 2 : 0);
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 2.5);
    return tex;
  }

  function makeLedBannerTex() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 1024, 0);
    gr.addColorStop(0, '#004cb8');
    gr.addColorStop(0.25, '#00b4ff');
    gr.addColorStop(0.5, '#070e1f');
    gr.addColorStop(0.75, '#ff7a00');
    gr.addColorStop(1, '#004cb8');
    g.fillStyle = gr;
    g.fillRect(0, 0, 1024, 64);

    g.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = 0; x < 1024; x += 48) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 24, 0); g.lineTo(x + 6, 64); g.lineTo(x - 18, 64); g.fill();
    }
    g.fillStyle = '#ffffff';
    g.font = '800 34px Rajdhani,sans-serif';
    g.textAlign = 'center';
    g.fillText('TURBO KICKOFF 3D   •   CHAMPIONSHIP ARENA   •   SUPERSONIC LEAGUE   •', 512, 44);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }

  function makeBallTextures() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#1e293b';
    g.fillRect(0, 0, 512, 256);

    const r = 20, dx = r * 1.5, dy = r * Math.sqrt(3);
    for (let row = -1; row < 10; row++) {
      for (let col = -1; col < 20; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 ? dy / 2 : 0);
        g.fillStyle = (row + col) % 2 ? '#29374c' : '#182130';
        g.strokeStyle = '#cbd5e1';
        g.lineWidth = 2.6;
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = cx + Math.cos(a) * (r - 1.5), py = cy + Math.sin(a) * (r - 1.5);
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.stroke();
      }
    }
    const map = new THREE.CanvasTexture(c);
    map.encoding = THREE.sRGBEncoding;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
  }

  function makeSkyTex(cfg) {
    const stops = cfg.skyStops;
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512);
    const pts = [0, 0.32, 0.54, 0.72, 0.90];
    stops.forEach((col, i) => gr.addColorStop(pts[i], col));
    g.fillStyle = gr;
    g.fillRect(0, 0, 1024, 512);

    if (!cfg.name.includes('Day')) {
      for (let i = 0; i < 260; i++) {
        const sy = Math.random() * 200;
        g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.65})`;
        const sz = Math.random() > 0.85 ? 2.2 : 1.2;
        g.fillRect(Math.random() * 1024, sy, sz, sz);
      }
    }

    const sunX = 260, sunY = cfg.name.includes('Day') ? 160 : 265;
    const sunHalo = g.createRadialGradient(sunX, sunY, 8, sunX, sunY, 170);
    sunHalo.addColorStop(0, cfg.grid ? 'rgba(232,121,249,0.9)' : 'rgba(255,248,215,0.95)');
    sunHalo.addColorStop(0.24, cfg.grid ? 'rgba(56,189,248,0.42)' : 'rgba(255,155,55,0.5)');
    sunHalo.addColorStop(1, 'rgba(255,120,60,0)');
    g.fillStyle = sunHalo;
    g.fillRect(0, 0, 1024, 512);

    // Layered smooth horizon clouds
    for (let i = 0; i < 28; i++) {
      const cx = (i * 47 + 30) % 1024;
      const cy = 195 + (i % 5) * 24;
      const rx = 60 + (i % 4) * 32;
      const ry = 10 + (i % 3) * 6;
      const cg = g.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, cfg.grid ? 'rgba(192,132,252,0.18)' : (cfg.name.includes('Day') ? 'rgba(255,255,255,0.48)' : 'rgba(255,195,140,0.22)'));
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = cg;
      g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function disposeGroup(grp) {
    if (!grp) return;
    grp.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => {
          if (m.map && m.map !== TK.Cars?.getGlowSpriteTex?.()) m.map.dispose();
          if (m.bumpMap) m.bumpMap.dispose();
          m.dispose();
        });
      }
    });
    scene.remove(grp);
  }

  function buildArena(arenaKey, highQuality) {
    const cfg = TK.ARENAS[arenaKey] || TK.ARENAS.champions;
    currentArenaKey = arenaKey;
    disposeGroup(arenaGroup);
    arenaGroup = new THREE.Group();
    jumbotronCtxs = [];
    jumbotronTexs = [];
    lastJumboKey = '';
    padObjects = [];
    crowdMesh = null;
    crowdBase = [];

    scene.background = new THREE.Color(cfg.bg);
    scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    buildStadiumEnvMap(cfg);

    // High-Res Sky Dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(295, 32, 22),
      new THREE.MeshBasicMaterial({ map: makeSkyTex(cfg), side: THREE.BackSide, fog: false })
    );
    arenaGroup.add(sky);

    // Crisp Stadium Lighting
    const hemi = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, 0.85);
    arenaGroup.add(hemi);

    const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
    sun.position.set(44, 76, 30);
    sun.castShadow = !!highQuality;
    sun.shadow.mapSize.set(highQuality ? 2048 : 1024, highQuality ? 2048 : 1024);
    sun.shadow.bias = -0.0004;
    sun.shadow.camera.left = -64; sun.shadow.camera.right = 64;
    sun.shadow.camera.top = 54; sun.shadow.camera.bottom = -54;
    arenaGroup.add(sun);

    const blueGlow = new THREE.PointLight(cfg.accentBlue, 2.2, 76);
    blueGlow.position.set(-L + 5, 9, 0);
    arenaGroup.add(blueGlow);
    const orangeGlow = new THREE.PointLight(cfg.accentOrange, 2.2, 76);
    orangeGlow.position.set(L - 5, 9, 0);
    arenaGroup.add(orangeGlow);

    // Rich Saturated PBR Pitch
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(L * 2, WD * 2),
      new THREE.MeshStandardMaterial({
        map: makePitchTex(cfg),
        bumpMap: makeGrassBumpTex(),
        bumpScale: cfg.grid ? 0.04 : 0.14,
        roughness: cfg.grid ? 0.36 : 0.86,
        metalness: cfg.grid ? 0.32 : 0.04,
        envMapIntensity: cfg.grid ? 0.55 : 0.25
      })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    arenaGroup.add(pitch);

    // Translucent Hex Forcefield Walls & Sleek Curved Ramps
    const hexTex = makeHexWallTex(cfg.grid ? 'rgba(232,121,249,0.42)' : 'rgba(120,210,255,0.34)');
    const wallMat = new THREE.MeshPhysicalMaterial({
      color: cfg.grid ? 0xc084fc : 0x7dd3fc,
      map: hexTex,
      transparent: true,
      opacity: 0.28,
      roughness: 0.12,
      metalness: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x162033, metalness: 0.88, roughness: 0.22 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: cfg.standColor, roughness: 0.85, metalness: 0.12 });
    const rampMat = new THREE.MeshPhysicalMaterial({
      color: cfg.grid ? 0x581c87 : 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      metalness: 0.35,
      roughness: 0.12,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    ledBoardTex = makeLedBannerTex();
    const ledMat = new THREE.MeshBasicMaterial({ map: ledBoardTex });
    const glowTex = makeGlowTex();

    // Quarter-Pipe Curved Wall Ramp Geometry (matches physics RAMP_R = 3.2!)
    function makeQuarterPipeGeo(length) {
      const rr = RAMP_R || 3.2;
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(rr, 0);
      sh.lineTo(rr, rr);
      const segs = 10;
      for (let i = 1; i <= segs; i++) {
        const t = -(i / segs) * (Math.PI / 2);
        sh.lineTo(Math.cos(t) * rr, rr + Math.sin(t) * rr);
      }
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: length, bevelEnabled: false });
      geo.translate(0, 0, -length / 2);
      return geo;
    }

    const sideLen = (L - CORNER) * 2;
    const sidePipeGeo = makeQuarterPipeGeo(sideLen);

    for (const s of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, CEIL), wallMat);
      sw.position.set(0, CEIL / 2, s * WD);
      if (s > 0) sw.rotation.y = Math.PI;
      arenaGroup.add(sw);

      const ramp = new THREE.Mesh(sidePipeGeo, rampMat);
      ramp.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      ramp.position.set(0, 0, s * (WD - RAMP_R));
      arenaGroup.add(ramp);

      // Scrolling LED Perimeter Board
      const led = new THREE.Mesh(new THREE.BoxGeometry(sideLen, 1.8, 0.45), ledMat);
      led.position.set(0, 1.25, s * (WD + 0.55));
      arenaGroup.add(led);

      // Sleek Perimeter Speed Pillars
      const pGlowMat = new THREE.MeshBasicMaterial({ color: s < 0 ? cfg.accentBlue : cfg.accentOrange });
      for (let px = -32; px <= 32; px += 16) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, CEIL, 0.45), frameMat);
        pil.position.set(px, CEIL / 2, s * (WD + 0.3));
        arenaGroup.add(pil);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, CEIL * 0.78, 0.14), pGlowMat);
        strip.position.set(px, CEIL / 2, s * (WD + 0.08));
        arenaGroup.add(strip);
      }

      // 360° Lower + Upper Stadium Grandstand Tiers (DFH / Champions Field Architecture!)
      for (let r = 0; r < 5; r++) {
        const stand = new THREE.Mesh(new THREE.BoxGeometry(L * 2.05, 2.4 + r * 2.5, 4.6), concreteMat);
        stand.position.set(0, 1.1 + r * 1.35, s * (WD + 7.2 + r * 4.9));
        arenaGroup.add(stand);

        if (r === 0 || r === 2 || r === 4) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(L * 2.0, 0.24, 0.24),
            new THREE.MeshBasicMaterial({ color: s < 0 ? cfg.accentBlue : cfg.accentOrange })
          );
          rail.position.set(0, 2.5 + r * 2.55, s * (WD + 5.0 + r * 4.9));
          arenaGroup.add(rail);
        }
      }

      // Overhanging Upper Stadium Roof Canopy Fascia
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(L * 2.15, 2.4, 18), frameMat);
      canopy.position.set(0, CEIL + 14, s * (WD + 18));
      canopy.rotation.x = s * 0.14;
      arenaGroup.add(canopy);

      // Giant Floodlight Towers + Soft Additive Lens-Flare Glow Halos!
      for (const e of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 38, 10), frameMat);
        pole.position.set(e * (L + 6), 19, s * (WD + 12));
        arenaGroup.add(pole);

        const lampBox = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.6, 1.4), frameMat);
        lampBox.position.set(e * (L + 6), 38, s * (WD + 12));
        lampBox.lookAt(0, 0, 0);
        arenaGroup.add(lampBox);

        const lampGlow = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 3.0), new THREE.MeshBasicMaterial({ color: 0xfffce8 }));
        lampGlow.position.set(e * (L + 5.1), 37.5, s * (WD + 11.1));
        lampGlow.lookAt(0, 0, 0);
        arenaGroup.add(lampGlow);

        const flare = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xfff4cc, transparent: true, opacity: 0.58,
          depthWrite: false, blending: THREE.AdditiveBlending
        }));
        flare.scale.set(28, 18, 1);
        flare.position.set(e * (L + 4.5), 37.2, s * (WD + 10.6));
        arenaGroup.add(flare);
      }
    }

    // End-Zone Grandstands behind BOTH goals (completing the true 360° Rocket League Stadium Bowl!)
    for (const s of [-1, 1]) {
      const col = s < 0 ? cfg.accentBlue : cfg.accentOrange;
      for (let r = 0; r < 4; r++) {
        const endStand = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.6 + r * 2.8, WD * 1.9), concreteMat);
        endStand.position.set(s * (L + 13 + r * 5.2), 1.2 + r * 1.5, 0);
        arenaGroup.add(endStand);
      }
      const endTrim = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, WD * 1.85), new THREE.MeshBasicMaterial({ color: col }));
      endTrim.position.set(s * (L + 10.6), 9.2, 0);
      arenaGroup.add(endTrim);
    }

    // 45-degree Beveled Corner Walls + Curved Corner Ramps
    const bevelW = CORNER * Math.SQRT2;
    const cornerPipeGeo = makeQuarterPipeGeo(bevelW);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cw = new THREE.Mesh(new THREE.PlaneGeometry(bevelW, CEIL), wallMat);
        cw.position.set(sx * (L - CORNER / 2), CEIL / 2, sz * (WD - CORNER / 2));
        cw.rotation.y = Math.atan2(-sx, -sz);
        arenaGroup.add(cw);

        const cRamp = new THREE.Mesh(cornerPipeGeo, rampMat);
        const outX = sx * Math.SQRT1_2, outZ = sz * Math.SQRT1_2;
        cRamp.position.set(
          sx * (L - CORNER / 2) - outX * RAMP_R,
          0,
          sz * (WD - CORNER / 2) - outZ * RAMP_R
        );
        cRamp.rotation.y = Math.atan2(-outZ, outX);
        arenaGroup.add(cRamp);

        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(bevelW, 0.5, 0.35),
          new THREE.MeshBasicMaterial({ color: sx < 0 ? cfg.accentBlue : cfg.accentOrange })
        );
        trim.position.set(sx * (L - CORNER / 2), 0.28, sz * (WD - CORNER / 2));
        trim.rotation.y = Math.atan2(-sx, -sz);
        arenaGroup.add(trim);
      }
    }

    // End Walls & Illuminated Rocket League Goals
    const netTex = makeHexWallTex('rgba(255,255,255,0.65)');
    const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false });
    for (const s of [-1, 1]) {
      const col = s < 0 ? cfg.accentBlue : cfg.accentOrange;
      const sideW = (WD - CORNER) - GW;
      const postMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.0, metalness: 0.65, roughness: 0.2 });

      for (const z of [-1, 1]) {
        if (sideW > 0.5) {
          const ew = new THREE.Mesh(new THREE.PlaneGeometry(sideW, CEIL), wallMat);
          ew.rotation.y = Math.PI / 2;
          ew.position.set(s * L, CEIL / 2, z * (GW + sideW / 2));
          arenaGroup.add(ew);
        }
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.05, GH, 1.05), postMat);
        post.position.set(s * L, GH / 2, z * GW);
        arenaGroup.add(post);
      }

      const topWall = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, CEIL - GH), wallMat);
      topWall.rotation.y = Math.PI / 2;
      topWall.position.set(s * L, GH + (CEIL - GH) / 2, 0);
      arenaGroup.add(topWall);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, GW * 2 + 1.05), postMat);
      bar.position.set(s * L, GH, 0);
      arenaGroup.add(bar);

      const gline = new THREE.Mesh(new THREE.PlaneGeometry(0.7, GW * 2), new THREE.MeshBasicMaterial({ color: col }));
      gline.rotation.x = -Math.PI / 2;
      gline.position.set(s * L, 0.05, 0);
      arenaGroup.add(gline);

      const gFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(GD, GW * 2),
        new THREE.MeshStandardMaterial({ color: s < 0 ? 0x071e3d : 0x3b1504, roughness: 0.35, metalness: 0.5 })
      );
      gFloor.rotation.x = -Math.PI / 2;
      gFloor.position.set(s * (L + GD / 2), 0.03, 0);
      arenaGroup.add(gFloor);

      const gWash = new THREE.Mesh(
        new THREE.PlaneGeometry(GD, GW * 1.96),
        new THREE.MeshBasicMaterial({
          color: col, transparent: true, opacity: 0.24,
          side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      gWash.rotation.x = -Math.PI / 2;
      gWash.position.set(s * (L + GD * 0.45), 0.06, 0);
      arenaGroup.add(gWash);

      const cage = new THREE.Mesh(new THREE.BoxGeometry(GD, GH, GW * 2), netMat);
      cage.position.set(s * (L + GD / 2), GH / 2, 0);
      arenaGroup.add(cage);
    }

    // Sweeping Steel Stadium Roof Arches (DFH / Champions Field Icon!)
    const archGeo = new THREE.TorusGeometry(WD * 1.18, 0.72, 10, 42, Math.PI);
    for (let x = -L + 8; x <= L - 8; x += 20) {
      const arch = new THREE.Mesh(archGeo, frameMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x, CEIL - 15, 0);
      arenaGroup.add(arch);
    }

    // Geodesic Overhead Dome Roof Mesh
    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(WD * 1.32, WD * 1.32, L * 2.05, 16, 1, true, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: cfg.domeColor, wireframe: true, transparent: true, opacity: 0.14 })
    );
    dome.rotation.z = Math.PI / 2;
    dome.position.y = CEIL - 6;
    arenaGroup.add(dome);

    // Neo Tokyo only: Sleek Holographic Neon Towers far beyond the stadium bowl!
    if (cfg.grid) {
      for (let i = 0; i < 20; i++) {
        const ang = (i / 20) * Math.PI * 2;
        const dist = 148 + (i % 3) * 18;
        const h = 45 + ((i * 29) % 70);
        const tw = new THREE.Mesh(
          new THREE.BoxGeometry(11, h, 11),
          new THREE.MeshStandardMaterial({ color: 0x0b0820, metalness: 0.7, roughness: 0.3 })
        );
        tw.position.set(Math.cos(ang) * dist, h / 2 - 4, Math.sin(ang) * dist);
        arenaGroup.add(tw);
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(11.3, 0.9, 11.3),
          new THREE.MeshBasicMaterial({ color: i % 2 ? 0x00e5ff : 0xf43f5e })
        );
        cap.position.set(Math.cos(ang) * dist, h - 4, Math.sin(ang) * dist);
        arenaGroup.add(cap);
      }
    }

    // Volumetric Diagonal Spotlight Beams
    for (const s of [-1, 1]) {
      const col = s < 0 ? cfg.accentBlue : cfg.accentOrange;
      for (const zSide of [-1, 1]) {
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(8.5, 60, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color: col, transparent: true, opacity: 0.055,
            side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
          })
        );
        beam.position.set(s * (L - 8), 24, zSide * 18);
        beam.rotation.z = s * 0.34;
        beam.rotation.x = zSide * -0.18;
        arenaGroup.add(beam);
      }
    }

    // Animated Instanced Stadium Crowd (both sidelines & endzones!)
    if (highQuality) {
      const count = 640;
      const cGeo = new THREE.SphereGeometry(0.55, 6, 6);
      const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      crowdMesh = new THREE.InstancedMesh(cGeo, cMat, count);
      const dummy = new THREE.Object3D();
      const palette = [0x00b4ff, 0xff7a00, 0xffd23f, 0xffffff, 0x38bdf8, 0xfb923c];
      const colorObj = new THREE.Color();
      for (let i = 0; i < count; i++) {
        let x, y, z;
        if (i < 480) {
          const side = i % 2 === 0 ? -1 : 1;
          const row = i % 5;
          x = (Math.random() - 0.5) * L * 1.9;
          y = 2.8 + row * 2.55;
          z = side * (WD + 6.4 + row * 4.9 + (Math.random() - 0.5) * 1.2);
        } else {
          const end = i % 2 === 0 ? -1 : 1;
          const row = i % 4;
          x = end * (L + 12.2 + row * 5.2 + (Math.random() - 0.5) * 1.2);
          y = 3.0 + row * 2.8;
          z = (Math.random() - 0.5) * WD * 1.7;
        }
        const phase = Math.random() * Math.PI * 2;
        crowdBase.push({ x, y, z, phase });
        dummy.position.set(x, y, z);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
        colorObj.setHex(palette[i % palette.length]);
        crowdMesh.setColorAt(i, colorObj);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
      if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
      arenaGroup.add(crowdMesh);
    }

    // Dynamic End-Zone Jumbotron Scoreboards
    for (const s of [-1, 1]) {
      const jc = document.createElement('canvas');
      jc.width = 512; jc.height = 160;
      const jx = jc.getContext('2d');
      const jt = new THREE.CanvasTexture(jc);
      jt.encoding = THREE.sRGBEncoding;
      jumbotronCtxs.push(jx);
      jumbotronTexs.push(jt);
      const bg = new THREE.Group();
      bg.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 10.6, 29), frameMat));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(26, 8.2), new THREE.MeshBasicMaterial({ map: jt }));
      scr.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      scr.position.x = s < 0 ? 1.25 : -1.25;
      bg.add(scr);
      bg.position.set(s * (L + 15), 22, 0);
      arenaGroup.add(bg);
    }

    // 34 Glowing Boost Pads (with soft additive golden halos!)
    const padBaseMat = new THREE.MeshStandardMaterial({ color: 0x162033, metalness: 0.88, roughness: 0.22 });
    const bigOrbGeo = new THREE.OctahedronGeometry(0.52, 1);
    const smallOrbGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 6);
    const padOrbMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    const haloGeo = new THREE.RingGeometry(0.68, 0.94, 18);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.72, side: THREE.DoubleSide });

    PADS.forEach(([x, z, add]) => {
      const big = add > 50;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(big ? 0.92 : 0.56, big ? 1.05 : 0.66, 0.12, 6),
        padBaseMat
      );
      base.position.set(x, 0.06, z);
      arenaGroup.add(base);

      let sprite = null;
      if (big) {
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(x, 0.13, z);
        arenaGroup.add(halo);
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xffb703, transparent: true, opacity: 0.72,
          depthWrite: false, blending: THREE.AdditiveBlending
        }));
        sprite.scale.set(2.4, 2.4, 1);
        sprite.position.set(x, 0.82, z);
        arenaGroup.add(sprite);
      }

      const orb = new THREE.Mesh(big ? bigOrbGeo : smallOrbGeo, padOrbMat);
      orb.position.set(x, big ? 0.82 : 0.14, z);
      arenaGroup.add(orb);
      padObjects.push({ orb, sprite, big });
    });

    scene.add(arenaGroup);
  }

  function initRenderer(canvas, arenaKey, highQuality) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, highQuality ? 2 : 1.25));
    renderer.shadowMap.enabled = !!highQuality;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Crisp native sRGB + ACESFilmicToneMapping (deep saturated Rocket League colors, zero washout!)
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileEquirectangularShader();

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.35, 680);

    function onResize() {
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', onResize);
    onResize();

    goalFlashLight = new THREE.PointLight(0x00d4ff, 0, 150);
    goalFlashLight.position.set(0, 8, 0);
    scene.add(goalFlashLight);

    // AAA Rocket League PBR Ball
    ballGroup = new THREE.Group();
    const ballTex = makeBallTextures();
    const ballCore = new THREE.Mesh(
      new THREE.SphereGeometry(R, 36, 28),
      new THREE.MeshPhysicalMaterial({
        map: ballTex,
        bumpMap: ballTex,
        bumpScale: 0.08,
        metalness: 0.86,
        roughness: 0.22,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12
      })
    );
    ballCore.castShadow = true;
    ballGroup.add(ballCore);

    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.12 });
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, 0.085, 12, 36), bandMat);
      if (i === 1) ring.rotation.y = Math.PI / 2;
      if (i === 2) ring.rotation.x = Math.PI / 2;
      ballGroup.add(ring);
    }

    const eyeGeo = new THREE.SphereGeometry(0.2, 12, 12);
    const eyeDirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    eyeDirs.forEach(([ex, ey, ez]) => {
      const eye = new THREE.Mesh(eyeGeo, new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
      eye.position.set(ex * (R - 0.04), ey * (R - 0.04), ez * (R - 0.04));
      ballGroup.add(eye);
      ballEyes.push(eye);
    });
    scene.add(ballGroup);

    if (TK.Cars && TK.Cars.createRibbon) {
      ballTrail = TK.Cars.createRibbon(scene, 26, 1.45, 0x00d4ff, 0.72);
    }

    ballRing = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.78, R * 0.96, 36),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    ballRing.rotation.x = -Math.PI / 2;
    ballRing.position.y = 0.05;
    scene.add(ballRing);

    ballOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(R * 1.14, R * 1.26, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    ballOuterRing.rotation.x = -Math.PI / 2;
    ballOuterRing.position.y = 0.05;
    scene.add(ballOuterRing);

    const lineGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 6);
    lineGeo.translate(0, 0.5, 0);
    ballHeightLine = new THREE.Mesh(
      lineGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    scene.add(ballHeightLine);

    shockwave = new THREE.Mesh(
      new THREE.RingGeometry(1, 3.6, 40),
      new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    shockwave.visible = false;
    scene.add(shockwave);

    shockDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    shockDome.visible = false;
    scene.add(shockDome);

    riftSphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0x9333ea, wireframe: true, transparent: true, opacity: 0.95 })
    );
    riftSphere.visible = false;
    scene.add(riftSphere);

    impactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.35, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    impactRing.visible = false;
    scene.add(impactRing);

    buildArena(arenaKey, highQuality);
    return { scene, renderer, camera };
  }

  function spawnParticles(x, y, z, count, colorHex, speed, life, scale = 1) {
    for (let i = 0; i < count; i++) {
      if (activeParticles.length >= MAX_PARTICLES) {
        const old = activeParticles.shift();
        old.m.visible = false;
        freeMeshes.push(old.m);
      }
      let m = freeMeshes.pop();
      const mat = getCachedMat(colorHex);
      if (!m) { m = new THREE.Mesh(partGeo, mat); scene.add(m); }
      else { m.material = mat; m.visible = true; }
      m.position.set(x, y, z);
      m.scale.setScalar(scale);
      const a = Math.random() * Math.PI * 2;
      const el = Math.random() * Math.PI - Math.PI / 2;
      const sp = speed * (0.4 + Math.random() * 0.9);
      activeParticles.push({
        m,
        vx: Math.cos(a) * Math.cos(el) * sp,
        vy: Math.abs(Math.sin(el)) * sp + 2,
        vz: Math.sin(a) * Math.cos(el) * sp,
        life, max: life, scale
      });
    }
  }

  function spawnImpactRing(x, y, z, nx, ny, nz, colorHex) {
    if (!impactRing) return;
    impactRing.position.set(x, y, z);
    impactRing.lookAt(x + nx, y + ny, z + nz);
    impactRing.material.color.setHex(colorHex || 0xffffff);
    impactRing.material.opacity = 0.95;
    impactRing.scale.setScalar(0.55);
    impactRing.visible = true;
    impactT = 0.26;
  }

  function triggerGoalExplosion(x, z, teamColor, style) {
    crowdJump = 3.0;
    goalFlashLight.position.set(x * 0.92, 6, z);
    goalFlashLight.color.setHex(style === 'gravity' ? 0xa855f7 : teamColor);
    flashIntensity = 12.0;
    goalFlashLight.intensity = flashIntensity;

    shockwave.position.set(x, 3.6, z);
    shockwave.lookAt(0, 3.6, 0);
    shockwave.material.color.setHex(teamColor);
    shockwave.material.opacity = 1;
    shockwave.scale.setScalar(1);
    shockwave.visible = true;

    shockDome.position.set(x, 3.6, z);
    shockDome.material.color.setHex(teamColor);
    shockDome.material.opacity = 0.6;
    shockDome.scale.setScalar(1);
    shockDome.visible = true;
    waveT = 1.0;

    if (style === 'confetti') {
      [0xffd23f, 0x00e5ff, 0xff2a55, 0x22c55e, 0xffffff].forEach(c => spawnParticles(x, 4, z, 20, c, 28, 1.4, 1.3));
    } else if (style === 'nova') {
      spawnParticles(x, 3.6, z, 72, teamColor, 36, 1.35, 1.45);
      spawnParticles(x, 3.6, z, 36, 0xffffff, 20, 1.0, 1.15);
    } else if (style === 'gravity') {
      riftSphere.position.set(x * 0.92, 4.2, z);
      riftSphere.scale.setScalar(0.6);
      riftSphere.visible = true;
      riftT = 1.25;
      spawnParticles(x, 4.0, z, 55, 0xa855f7, 28, 1.35, 1.35);
      spawnParticles(x, 4.0, z, 30, 0x00e5ff, 22, 1.15, 1.1);
    } else {
      spawnParticles(x, 3.6, z, 50, teamColor, 28, 1.25, 1.3);
      spawnParticles(x, 3.6, z, 26, 0xffd23f, 20, 0.95, 1.05);
    }
  }

  function updateEffects(dt, now, state) {
    if (ledBoardTex) ledBoardTex.offset.x = (ledBoardTex.offset.x + dt * 0.14) % 1;
    if (flashIntensity > 0) {
      flashIntensity = Math.max(0, flashIntensity - dt * 10);
      goalFlashLight.intensity = flashIntensity;
    }
    if (impactT > 0) {
      impactT = Math.max(0, impactT - dt);
      const p = 1 - impactT / 0.26;
      impactRing.scale.setScalar(0.55 + p * 3.8);
      impactRing.material.opacity = (1 - p) * 0.9;
      if (impactT <= 0) impactRing.visible = false;
    }
    if (waveT > 0) {
      waveT = Math.max(0, waveT - dt * 1.3);
      shockwave.scale.setScalar(1 + (1 - waveT) * 18);
      shockwave.material.opacity = waveT;
      shockDome.scale.setScalar(1 + (1 - waveT) * 11);
      shockDome.material.opacity = waveT * 0.5;
      if (waveT <= 0) { shockwave.visible = false; shockDome.visible = false; }
    }
    if (riftT > 0) {
      riftT = Math.max(0, riftT - dt);
      riftSphere.rotation.y += dt * 4.5;
      riftSphere.rotation.x += dt * 2.8;
      riftSphere.scale.setScalar(Math.max(0.2, riftT > 0.45 ? (1.25 - riftT) * 4.0 : riftT * 7.8));
      if (riftT <= 0) riftSphere.visible = false;
    }

    for (let i = activeParticles.length - 1; i >= 0; i--) {
      const pt = activeParticles[i];
      pt.life -= dt;
      if (pt.life <= 0) { pt.m.visible = false; freeMeshes.push(pt.m); activeParticles.splice(i, 1); continue; }
      pt.vy -= 20 * dt;
      pt.m.position.x += pt.vx * dt;
      pt.m.position.y += pt.vy * dt;
      pt.m.position.z += pt.vz * dt;
      pt.m.rotation.x += dt * 6;
      pt.m.rotation.y += dt * 5;
      pt.m.scale.setScalar(pt.scale * (pt.life / pt.max));
    }

    if (state && state.pads) {
      padObjects.forEach((po, n) => {
        const on = !(state.pads[n] > 0);
        po.orb.visible = on;
        if (po.sprite) po.sprite.visible = on;
        if (on && po.big) {
          po.orb.rotation.y = now * 2.6;
          const by = 0.82 + Math.sin(now * 3.8 + n) * 0.14;
          po.orb.position.y = by;
          if (po.sprite) po.sprite.position.y = by;
        }
      });
    }

    if (crowdMesh && crowdBase.length) {
      if (crowdJump > 0) crowdJump = Math.max(0, crowdJump - dt);
      const dummy = new THREE.Object3D();
      const amp = crowdJump > 0 ? 1.25 : 0.16;
      const freq = crowdJump > 0 ? 15 : 3.2;
      for (let i = 0; i < crowdBase.length; i++) {
        const cb = crowdBase[i];
        dummy.position.set(cb.x, cb.y + Math.abs(Math.sin(now * freq + cb.phase)) * amp, cb.z);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function updateBallVisual(ball, dt, lastTouchTeam) {
    ballGroup.position.set(ball.x, ball.y, ball.z);
    ballGroup.rotation.z -= (ball.vx * dt) / R;
    ballGroup.rotation.x += (ball.vz * dt) / R;

    const tint = ball.x < -8 ? 0x00e5ff : (ball.x > 8 ? 0xff9100 : 0xffffff);
    ballEyes.forEach(e => e.material.color.setHex(tint));

    const scale = Math.max(0.45, 1 - ball.y / 44);
    ballRing.position.set(ball.x, 0.06, ball.z);
    ballRing.scale.setScalar(scale);
    ballRing.material.color.setHex(tint);

    ballOuterRing.position.set(ball.x, 0.06, ball.z);
    ballOuterRing.scale.setScalar(scale * (1 + Math.sin(performance.now() * 0.008) * 0.08));
    ballOuterRing.material.color.setHex(tint);

    if (ball.y > R + 1.1) {
      ballHeightLine.visible = true;
      ballHeightLine.position.set(ball.x, 0.06, ball.z);
      ballHeightLine.scale.set(1, ball.y - R, 1);
      ballHeightLine.material.color.setHex(tint);
    } else {
      ballHeightLine.visible = false;
    }

    if (ballTrail) {
      const spd = Math.hypot(ball.vx, ball.vy, ball.vz);
      const active = spd > 12;
      const trailCol = spd > 28 ? 0xffe066 : (lastTouchTeam === 0 ? 0x00d4ff : (lastTouchTeam === 1 ? 0xff8800 : 0x93c5fd));
      ballTrail.setColorHex(trailCol);
      ballTrail.mat.opacity = TK.clamp((spd - 11) / 22, 0.22, 0.85);
      const dirLen = Math.hypot(ball.vx, ball.vz) || 1;
      const nx = -ball.vz / dirLen, nz = ball.vx / dirLen;
      ballTrail.push(ball.x, ball.y, ball.z, nx, 0.25, nz, active);
    }
  }

  function clearBallTrail() { if (ballTrail) ballTrail.clear(); }

  function updateJumbotrons(state) {
    if (!state || !jumbotronCtxs.length) return;
    const t = Math.max(0, Math.ceil(state.time || 0));
    const clk = state.practice ? 'FREE PLAY'
      : state.overtime ? `+${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
      : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const key = `${state.score[0]}-${state.score[1]}-${clk}-${state.goal}`;
    if (key === lastJumboKey) return;
    lastJumboKey = key;

    jumbotronCtxs.forEach((jx, i) => {
      jx.fillStyle = i === 0 ? '#071b3d' : '#3b1505';
      jx.fillRect(0, 0, 512, 160);
      jx.strokeStyle = i === 0 ? '#00b4ff' : '#ff7a00';
      jx.lineWidth = 8;
      jx.strokeRect(4, 4, 504, 152);
      if (state.goal) {
        jx.fillStyle = '#ffd23f';
        jx.font = '800 46px Rajdhani,sans-serif';
        jx.textAlign = 'center';
        jx.fillText(state.goal, 256, 96);
      } else {
        jx.fillStyle = '#00b4ff';
        jx.font = '800 72px Rajdhani,sans-serif';
        jx.textAlign = 'center';
        jx.fillText(String(state.score[0]), 108, 106);
        jx.fillStyle = '#ffffff';
        jx.font = '700 44px Rajdhani,sans-serif';
        jx.fillText(clk, 256, 98);
        jx.fillStyle = '#ff7a00';
        jx.font = '800 72px Rajdhani,sans-serif';
        jx.fillText(String(state.score[1]), 404, 106);
      }
      jumbotronTexs[i].needsUpdate = true;
    });
  }

  function renderScene() {
    renderer.render(scene, camera);
  }

  TK.Arena = {
    initRenderer,
    buildArena,
    renderScene,
    getArenaKey: () => currentArenaKey,
    getScene: () => scene,
    getCamera: () => camera,
    getRenderer: () => renderer,
    spawnParticles,
    spawnImpactRing,
    triggerGoalExplosion,
    updateEffects,
    updateBallVisual,
    clearBallTrail,
    updateJumbotrons,
    setQuality(high) {
      if (!renderer) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25));
      renderer.shadowMap.enabled = !!high;
      buildArena(currentArenaKey || 'champions', high);
    }
  };
})(window.TK);
