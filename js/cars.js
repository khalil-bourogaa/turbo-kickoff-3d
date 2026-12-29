window.TK = window.TK || {};

(function (TK) {
  let tireTreadTex = null;
  let carbonBumpTex = null;
  let shadowBlobTex = null;
  let glowSpriteTex = null;

  function getGlowSpriteTex() {
    if (glowSpriteTex) return glowSpriteTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.16)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    glowSpriteTex = new THREE.CanvasTexture(c);
    return glowSpriteTex;
  }

  function getTireTreadTex() {
    if (tireTreadTex) return tireTreadTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#121318';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#272a33';
    for (let y = 0; y < 128; y += 16) {
      g.fillRect(6, y + 2, 48, 7);
      g.fillRect(74, y + 10, 48, 7);
    }
    tireTreadTex = new THREE.CanvasTexture(c);
    tireTreadTex.wrapS = tireTreadTex.wrapT = THREE.RepeatWrapping;
    tireTreadTex.repeat.set(3, 1);
    return tireTreadTex;
  }

  function getCarbonBumpTex() {
    if (carbonBumpTex) return carbonBumpTex;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#555';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#bbb';
    for (let y = 0; y < 64; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 8); x < 64; x += 16) {
        g.fillRect(x, y, 7, 7);
      }
    }
    carbonBumpTex = new THREE.CanvasTexture(c);
    carbonBumpTex.wrapS = carbonBumpTex.wrapT = THREE.RepeatWrapping;
    carbonBumpTex.repeat.set(12, 12);
    return carbonBumpTex;
  }

  function getShadowBlobTex() {
    if (shadowBlobTex) return shadowBlobTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 12, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,0.82)');
    gr.addColorStop(0.58, 'rgba(0,0,0,0.42)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    shadowBlobTex = new THREE.CanvasTexture(c);
    return shadowBlobTex;
  }

  function makeLiveryTex(baseHex, accentHex, decal) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    const base = '#' + baseHex.toString(16).padStart(6, '0');
    const acc = '#' + accentHex.toString(16).padStart(6, '0');

    const bgGrad = g.createLinearGradient(0, 0, 512, 512);
    if (decal === 'vitality') {
      bgGrad.addColorStop(0, '#f1f5f9');
      bgGrad.addColorStop(1, '#cbd5e1');
    } else if (decal === 'carbon') {
      bgGrad.addColorStop(0, '#0a0f1c');
      bgGrad.addColorStop(1, '#172033');
    } else {
      bgGrad.addColorStop(0, base);
      bgGrad.addColorStop(1, '#091124');
    }
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, 512, 512);

    if (decal === 'vitality') {
      g.fillStyle = '#090d16';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(512, 0); g.lineTo(310, 235); g.lineTo(0, 155); g.closePath(); g.fill();
      g.fillStyle = '#facc15';
      g.beginPath(); g.moveTo(0, 152); g.lineTo(315, 228); g.lineTo(512, 56); g.lineTo(512, 92); g.lineTo(310, 266); g.lineTo(0, 190); g.closePath(); g.fill();
      g.fillStyle = base;
      g.beginPath(); g.moveTo(270, 512); g.lineTo(512, 235); g.lineTo(512, 512); g.closePath(); g.fill();
    } else if (decal === 'stripes') {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 184, 512, 46);
      g.fillRect(0, 268, 512, 46);
      g.fillStyle = acc;
      g.fillRect(0, 238, 512, 22);
    } else if (decal === 'carbon') {
      g.fillStyle = 'rgba(255,255,255,0.06)';
      for (let y = 0; y < 512; y += 16) {
        for (let x = (y % 32 === 0 ? 0 : 16); x < 512; x += 32) g.fillRect(x, y, 14, 14);
      }
      g.fillStyle = base;
      g.fillRect(0, 212, 512, 88);
      g.fillStyle = acc;
      g.fillRect(0, 200, 512, 12);
      g.fillRect(0, 300, 512, 12);
    } else if (decal === 'flames') {
      g.fillStyle = acc;
      for (let i = 0; i < 7; i++) {
        const y = i * 74;
        g.beginPath();
        g.moveTo(0, y);
        g.quadraticCurveTo(185 + (i % 2) * 90, y + 18, 370 + (i % 3) * 40, y + 37);
        g.quadraticCurveTo(180, y + 54, 0, y + 74);
        g.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.24, 0.24);
    tex.offset.set(0.5, 0.5);
    return tex;
  }

  function makeExtrudedProfile(points, depth, bevel = 0.14) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4
    });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }

  // Realistic Rounded-Shoulder Sport Tire + Concave 5/7-Spoke Alloy Rim + Apex LED Ring
  function buildDetailedWheel(radius, width, rimHex, wheelsStyle) {
    const grp = new THREE.Group();
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x16181f,
      map: getTireTreadTex(),
      bumpMap: getTireTreadTex(),
      bumpScale: 0.035,
      roughness: 0.78,
      metalness: 0.12
    });

    // Main tread cylinder + twin rounded sidewall tori so tires look genuinely sculpted, NOT flat discs!
    const coreGeo = new THREE.CylinderGeometry(radius, radius, width * 0.74, 24);
    coreGeo.rotateX(Math.PI / 2);
    const core = new THREE.Mesh(coreGeo, tireMat);
    core.castShadow = true;
    grp.add(core);

    const shGeo = new THREE.TorusGeometry(radius * 0.84, radius * 0.17, 10, 24);
    for (const s of [-1, 1]) {
      const sh = new THREE.Mesh(shGeo, tireMat);
      sh.position.z = s * (width * 0.34);
      grp.add(sh);
    }

    // Concave metallic rim dish
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.92, roughness: 0.18 });
    const barrelGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width * 0.88, 20);
    barrelGeo.rotateX(Math.PI / 2);
    grp.add(new THREE.Mesh(barrelGeo, barrelMat));

    const isApex = wheelsStyle === 'apex';
    const isAero = wheelsStyle === 'aero';
    const spokeMat = new THREE.MeshStandardMaterial({
      color: isAero ? 0xffd23f : (isApex ? rimHex : 0xe2e8f0),
      emissive: isApex ? rimHex : (isAero ? 0x664400 : 0x000000),
      emissiveIntensity: isApex ? 1.15 : (isAero ? 0.35 : 0),
      metalness: 0.94,
      roughness: 0.14
    });

    const spokeCount = isAero ? 7 : 5;
    for (let i = 0; i < spokeCount; i++) {
      const ang = (i / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.16, 0.085, width * 0.92), spokeMat);
      spoke.rotation.z = ang;
      grp.add(spoke);
    }

    const ringGeo = new THREE.TorusGeometry(radius * 0.63, 0.055, 8, 24);
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(ringGeo, spokeMat);
      ring.position.z = side * (width * 0.44);
      grp.add(ring);
    }

    const capGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 0.96, 12);
    capGeo.rotateX(Math.PI / 2);
    grp.add(new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.96, roughness: 0.1 })));

    return grp;
  }

  /* ---------- Continuous 3D Plasma Ribbon Trail (Vertex-Color Gradient!) ---------- */
  function createRibbon(scene, maxPts, width, colorHex, opacity = 0.85) {
    const positions = new Float32Array(maxPts * 2 * 3);
    const colors = new Float32Array(maxPts * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);

    const baseCol = new THREE.Color(colorHex);
    const pts = [];
    return {
      mesh, mat, baseCol, maxPts, width, pts,
      setColorHex(hex) { baseCol.setHex(hex); },
      push(x, y, z, nx, ny, nz, active) {
        if (!active) {
          if (pts.length > 0) pts.shift();
          if (pts.length < 2) { mesh.visible = false; return; }
        } else {
          pts.push({ x, y, z, nx, ny, nz });
          if (pts.length > maxPts) pts.shift();
          if (pts.length < 2) { mesh.visible = false; return; }
        }
        mesh.visible = true;
        const pos = geo.attributes.position.array;
        const col = geo.attributes.color.array;
        const n = pts.length;
        const br = baseCol.r, bg = baseCol.g, bb = baseCol.b;
        for (let i = 0; i < maxPts; i++) {
          const p = pts[Math.min(i, n - 1)];
          const t = i < n ? (i / Math.max(1, n - 1)) : 1;
          const hw = width * 0.5 * (0.12 + 0.88 * t);
          const idx = i * 6;
          pos[idx]     = p.x - p.nx * hw;
          pos[idx + 1] = p.y - p.ny * hw;
          pos[idx + 2] = p.z - p.nz * hw;
          pos[idx + 3] = p.x + p.nx * hw;
          pos[idx + 4] = p.y + p.ny * hw;
          pos[idx + 5] = p.z + p.nz * hw;

          const fade = t * t * t;
          const hot = Math.max(0, (t - 0.78) / 0.22) * 0.55;
          const r = (br * (1 - hot) + hot) * fade;
          const g = (bg * (1 - hot) + hot) * fade;
          const b = (bb * (1 - hot) + hot) * fade;
          col[idx]     = r; col[idx + 1] = g; col[idx + 2] = b;
          col[idx + 3] = r; col[idx + 4] = g; col[idx + 5] = b;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
      clear() { pts.length = 0; mesh.visible = false; },
      dispose() { if (mesh.parent) mesh.parent.remove(mesh); geo.dispose(); mat.dispose(); }
    };
  }

  function makeCarMesh(opts, scene) {
    const {
      team = 0,
      body = 'dart',
      decal = 'vitality',
      paintHex = null,
      wheelsStyle = 'apex',
      boostCol = '0xffae00'
    } = opts || {};

    const teamHex = team === 0 ? (paintHex || 0x00b4ff) : 0xff7a00;
    const accentHex = decal === 'vitality' ? 0xfacc15 : (team === 0 ? 0x38bdf8 : 0xffb703);

    const root = new THREE.Group();
    const g = new THREE.Group();
    const sc = TK.CAR_SCALE || 0.34;
    g.scale.setScalar(sc);
    g.position.y = -(TK.CAR_HALF ? TK.CAR_HALF.y : 0.26);
    root.add(g);

    const livTex = makeLiveryTex(teamHex, accentHex, decal);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: livTex,
      bumpMap: decal === 'carbon' ? getCarbonBumpTex() : null,
      bumpScale: 0.03,
      metalness: decal === 'carbon' ? 0.68 : 0.74,
      roughness: decal === 'carbon' ? 0.32 : 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.15
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0d1322, metalness: 0.75, roughness: 0.34 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.1 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex, emissive: accentHex, emissiveIntensity: 0.45, metalness: 0.75, roughness: 0.22
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x061529, metalness: 0.2, roughness: 0.05, clearcoat: 1.0, reflectivity: 1.0
    });

    const isDart = body === 'dart';
    const isMule = body === 'mule';
    const isViper = body === 'viper';

    let len = 4.35, wid = 2.1, wRadius = 0.66, wxFront = 1.44, wxRear = -1.36, wzOff = 1.36;

    if (isDart) {
      // === DART (OCTANE) — Contoured Multi-Section Buggy (Tapered Nose + Sculpted Haunches!) ===
      // Center fuselage (narrower tapered nose!)
      const noseProfile = [
        [0.45, 0.56], [0.5, 1.32], [1.45, 1.04], [2.22, 0.82], [2.25, 0.54]
      ];
      const nose = new THREE.Mesh(makeExtrudedProfile(noseProfile, 1.02, 0.16), bodyMat);
      nose.castShadow = true;
      g.add(nose);

      // Wider sculpted rear body tub
      const rearProfile = [
        [-2.05, 0.54], [-1.96, 1.36], [-1.15, 1.54], [-0.72, 1.92],
        [0.2, 1.88],   [0.85, 1.24],  [0.75, 0.54]
      ];
      const tub = new THREE.Mesh(makeExtrudedProfile(rearProfile, 1.56, 0.18), bodyMat);
      tub.castShadow = true;
      g.add(tub);

      // Tapered Glass Cockpit Canopy
      const cabProfile = [
        [-0.9, 1.48], [-0.66, 1.97], [0.18, 1.93], [0.82, 1.32]
      ];
      const canopy = new THREE.Mesh(makeExtrudedProfile(cabProfile, 1.26, 0.09), glassMat);
      g.add(canopy);

      // Angled Sidepods & Intake Scoops
      for (const z of [-0.94, 0.94]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.44, 0.42), darkMat);
        pod.position.set(-0.22, 0.8, z);
        pod.rotation.y = z > 0 ? -0.09 : 0.09;
        g.add(pod);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.46), accentMat);
        trim.position.set(-0.22, 0.96, z);
        trim.rotation.y = z > 0 ? -0.09 : 0.09;
        g.add(trim);
      }

      // Exposed Chrome Turbo V6 Rear Engine + Glowing Core
      const eng = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 1.05), chromeMat);
      eng.position.set(-1.54, 1.3, 0);
      g.add(eng);
      const engCore = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.68), new THREE.MeshBasicMaterial({ color: teamHex }));
      engCore.position.set(-1.52, 1.59, 0);
      g.add(engCore);

      // Exposed Front Suspension Wishbones + Nose Bumper
      for (const z of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 1.0), chromeMat);
        arm.position.set(1.42, 0.68, z * 0.88);
        g.add(arm);
      }
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.28), darkMat);
      bumper.position.set(2.26, 0.58, 0);
      g.add(bumper);

      // Iconic Octane High Twin-Strut Rear Wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.11, 2.52), bodyMat);
      wing.position.set(-2.06, 2.16, 0);
      wing.rotation.z = 0.2;
      wing.castShadow = true;
      g.add(wing);
      for (const z of [-1.26, 1.26]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.36, 0.08), accentMat);
        ep.position.set(-2.06, 2.12, z);
        g.add(ep);
      }
      for (const z of [-0.66, 0.66]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.88, 0.12), darkMat);
        st.position.set(-1.92, 1.72, z);
        st.rotation.z = 0.16;
        g.add(st);
      }
    } else if (isMule) {
      // === MULE (FENNEC) — Widebody Rally Hatchback ===
      wid = 2.25; wRadius = 0.64; wxFront = 1.38; wxRear = -1.36; wzOff = 1.28;
      const mainProfile = [
        [-2.02, 0.52], [-1.96, 1.5], [-1.5, 1.98], [0.22, 1.98],
        [0.92, 1.34],  [2.05, 1.08], [2.12, 0.52]
      ];
      const hull = new THREE.Mesh(makeExtrudedProfile(mainProfile, 1.94, 0.15), bodyMat);
      hull.castShadow = true;
      g.add(hull);
      const cabProfile = [
        [-1.44, 1.44], [-1.36, 1.96], [0.2, 1.96], [0.88, 1.38]
      ];
      g.add(new THREE.Mesh(makeExtrudedProfile(cabProfile, 1.78, 0.07), glassMat));
      for (const x of [-1.36, 1.38]) {
        for (const z of [-1.06, 1.06]) {
          const flare = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.44, 0.34), darkMat);
          flare.position.set(x, 0.96, z);
          g.add(flare);
        }
      }
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.6), darkMat);
      scoop.position.set(-0.35, 2.14, 0);
      g.add(scoop);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 2.22), accentMat);
      lip.position.set(-1.88, 2.04, 0);
      lip.rotation.z = 0.15;
      g.add(lip);
    } else if (isViper) {
      // === VIPER (DOMINUS) — Low-Slung Muscle Fastback ===
      len = 4.65; wid = 2.38; wRadius = 0.6; wxFront = 1.52; wxRear = -1.48; wzOff = 1.32;
      const mainProfile = [
        [-2.28, 0.46], [-2.22, 1.24], [-1.38, 1.54], [-0.25, 1.58],
        [0.52, 1.16],  [2.26, 0.94],  [2.38, 0.46]
      ];
      const hull = new THREE.Mesh(makeExtrudedProfile(mainProfile, 2.04, 0.14), bodyMat);
      hull.castShadow = true;
      g.add(hull);
      const cabProfile = [
        [-1.34, 1.2], [-1.1, 1.58], [-0.24, 1.6], [0.48, 1.18]
      ];
      g.add(new THREE.Mesh(makeExtrudedProfile(cabProfile, 1.76, 0.07), glassMat));
      for (const z of [-0.46, 0.46]) {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.2, 0.36), darkMat);
        intake.position.set(1.22, 1.18, z);
        g.add(intake);
      }
      const split = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 2.36), darkMat);
      split.position.set(2.34, 0.42, 0);
      g.add(split);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 2.55), accentMat);
      wing.position.set(-2.22, 1.66, 0);
      wing.rotation.z = 0.1;
      g.add(wing);
      for (const z of [-0.85, 0.85]) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.12), darkMat);
        st.position.set(-2.15, 1.42, z);
        g.add(st);
      }
    }

    // Twin Angled Chrome Exhausts + Rear Carbon Diffuser + Red LED Brake Bar
    const exGeo = new THREE.CylinderGeometry(0.21, 0.25, 0.62, 14);
    exGeo.rotateZ(Math.PI / 2);
    const exX = isViper ? -2.35 : -2.14;
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, wid * 0.86), darkMat);
    diffuser.position.set(exX + 0.18, 0.54, 0);
    g.add(diffuser);
    for (const z of [-0.52, 0.52]) {
      const pipe = new THREE.Mesh(exGeo, chromeMat);
      pipe.position.set(exX, 0.88, z);
      g.add(pipe);
      const noz = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      noz.rotation.y = -Math.PI / 2;
      noz.position.set(exX - 0.32, 0.88, z);
      g.add(noz);
    }
    const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, wid * 0.72), new THREE.MeshBasicMaterial({ color: 0xff1e42 }));
    brakeBar.position.set(exX + 0.08, 1.18, 0);
    g.add(brakeBar);

    // Headlights & Taillights
    const headX = isViper ? 2.42 : (isDart ? 2.26 : 2.18);
    const tailX = isViper ? -2.36 : -2.1;
    const headMat = new THREE.MeshBasicMaterial({ color: 0xe0f8ff });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e42 });
    for (const z of [-0.52, 0.52]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.38), headMat);
      hl.position.set(headX, 0.76, z);
      g.add(hl);
    }
    for (const z of [-0.68, 0.68]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.48), tailMat);
      tl.position.set(tailX, 0.98, z);
      g.add(tl);
    }

    // Contact Shadow + Subtle Team Underglow
    const shadowBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(len * 1.24, wid * 1.44),
      new THREE.MeshBasicMaterial({ map: getShadowBlobTex(), transparent: true, opacity: 0.82, depthWrite: false })
    );
    shadowBlob.rotation.x = -Math.PI / 2;
    shadowBlob.position.y = 0.04;
    g.add(shadowBlob);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(len * 0.88, wid * 0.94),
      new THREE.MeshBasicMaterial({
        color: teamHex, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.13;
    g.add(glow);

    // 4 Rounded-Shoulder Spoked Wheels
    const wheels = [];
    const frontWheels = [];
    const rimHex = wheelsStyle === 'aero' ? 0xffd23f : (wheelsStyle === 'alloy' ? 0xe2e8f0 : teamHex);
    for (const x of [wxRear, wxFront]) {
      for (const z of [-wzOff, wzOff]) {
        const pivot = new THREE.Group();
        pivot.position.set(x, wRadius, z);
        const w = buildDetailedWheel(wRadius, 0.58, rimHex, wheelsStyle);
        pivot.add(w);
        g.add(pivot);
        wheels.push(w);
        if (x > 0) frontWheels.push(pivot);
      }
    }

    // Crisp Dual Exhaust Jet Cones + Soft Additive Nozzle Halo (NO giant blocky white clouds!)
    const flames = [];
    const initFlameHex = boostCol === 'rainbow' ? 0xffae00 : parseInt(boostCol, 16) || 0xffae00;
    for (const z of [-0.52, 0.52]) {
      const fGrp = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 1.9, 12),
        new THREE.MeshBasicMaterial({
          color: initFlameHex, transparent: true, opacity: 0.82,
          depthWrite: false, blending: THREE.AdditiveBlending
        })
      );
      outer.rotation.z = Math.PI / 2;
      const inner = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 1.1, 10),
        new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.95 })
      );
      inner.rotation.z = Math.PI / 2;
      inner.position.x = 0.28;

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowSpriteTex(), color: initFlameHex, transparent: true, opacity: 0.72,
        depthWrite: false, blending: THREE.AdditiveBlending
      }));
      halo.scale.set(1.35, 1.35, 1);
      halo.position.x = 0.55;

      fGrp.add(outer);
      fGrp.add(inner);
      fGrp.add(halo);
      fGrp.position.set(exX - 1.1, 0.88, z);
      fGrp.visible = false;
      g.add(fGrp);
      flames.push({ grp: fGrp, outer, halo });
    }

    // Floating Team Indicator Diamond
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshBasicMaterial({ color: team === 0 ? 0x00d4ff : 0xff8800 })
    );
    marker.position.set(0, 1.18, 0);
    root.add(marker);

    // 3D Plasma Ribbon Trails
    const targetScene = scene || TK.Arena.getScene();
    const boostRibbon = targetScene ? createRibbon(targetScene, 24, 0.36, initFlameHex, 0.78) : null;
    const wheelTrailL = targetScene ? createRibbon(targetScene, 20, 0.09, team === 0 ? 0x00e5ff : 0xffb703, 0.78) : null;
    const wheelTrailR = targetScene ? createRibbon(targetScene, 20, 0.09, team === 0 ? 0x00e5ff : 0xffb703, 0.78) : null;

    root.userData = {
      wheels, frontWheels, flames, marker, shadowBlob,
      boostRibbon, wheelTrailL, wheelTrailR,
      exX: exX * sc, wzOff: wzOff * sc, sc,
      boostCol: boostCol || '0xffae00',
      configKey: `${team}|${body}|${decal}|${paintHex}|${wheelsStyle}|${boostCol}`
    };
    return root;
  }

  function disposeCarMesh(mesh) {
    if (!mesh) return;
    const ud = mesh.userData || {};
    if (ud.boostRibbon) ud.boostRibbon.dispose();
    if (ud.wheelTrailL) ud.wheelTrailL.dispose();
    if (ud.wheelTrailR) ud.wheelTrailR.dispose();
    mesh.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => {
          if (m.map && m.map !== tireTreadTex && m.map !== carbonBumpTex && m.map !== shadowBlobTex && m.map !== glowSpriteTex) {
            m.map.dispose();
          }
          m.dispose();
        });
      }
    });
    if (mesh.parent) mesh.parent.remove(mesh);
  }

  function getBoostHex(boostCol, now) {
    if (boostCol === 'rainbow') {
      const c = new THREE.Color();
      c.setHSL((now * 0.75) % 1, 1, 0.56);
      return c.getHex();
    }
    return parseInt(boostCol, 16) || 0xffae00;
  }

  const _fwd = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _right = new THREE.Vector3();

  function syncCarMesh(mesh, car, now, isLocalPlayer) {
    if (!mesh || !car) return;
    const ud = mesh.userData;
    const alive = !(car.demoTimer > 0);
    mesh.visible = alive;
    if (!alive) {
      if (ud.boostRibbon) ud.boostRibbon.clear();
      if (ud.wheelTrailL) ud.wheelTrailL.clear();
      if (ud.wheelTrailR) ud.wheelTrailR.clear();
      return;
    }

    mesh.position.set(car.x, car.y, car.z);
    if (car.qw !== undefined) {
      mesh.quaternion.set(car.qx, car.qy, car.qz, car.qw);
    } else {
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = -car.a;
    }

    _fwd.set(1, 0, 0).applyQuaternion(mesh.quaternion);
    _up.set(0, 1, 0).applyQuaternion(mesh.quaternion);
    _right.set(0, 0, 1).applyQuaternion(mesh.quaternion);

    if (ud.shadowBlob) {
      ud.shadowBlob.visible = !!car.grounded || car.y < 2.6;
      ud.shadowBlob.material.opacity = car.grounded ? 0.78 : TK.clamp(0.7 - car.y * 0.24, 0.08, 0.7);
    }

    ud.wheels.forEach(wh => { wh.rotation.z = -(car.spin || 0); });
    const steerAng = -(car.steer || 0) * 0.44;
    ud.frontWheels.forEach(fw => { fw.rotation.y = steerAng; });

    ud.marker.visible = !isLocalPlayer;
    if (!isLocalPlayer) {
      ud.marker.rotation.y = now * 3.2;
      ud.marker.position.y = 1.18 + Math.sin(now * 4) * 0.09;
    }

    const hex = getBoostHex(car.boostCol || ud.boostCol, now);
    ud.flames.forEach(fl => {
      fl.grp.visible = !!car.fire;
      if (car.fire) {
        fl.outer.material.color.setHex(hex);
        fl.halo.material.color.setHex(hex);
        const sLen = 0.85 + Math.random() * 0.65;
        fl.grp.scale.set(sLen, 0.92 + Math.random() * 0.2, 0.92 + Math.random() * 0.2);
      }
    });

    if (ud.boostRibbon) {
      ud.boostRibbon.setColorHex(hex);
      const bx = car.x - _fwd.x * 0.88 + _up.x * 0.05;
      const by = car.y - _fwd.y * 0.88 + _up.y * 0.05;
      const bz = car.z - _fwd.z * 0.88 + _up.z * 0.05;
      ud.boostRibbon.push(bx, by, bz, _right.x, _right.y, _right.z, !!car.fire);
    }

    const showSuper = !!car.super && !!car.grounded;
    if (ud.wheelTrailL && ud.wheelTrailR) {
      const tx = car.x - _fwd.x * 0.5 - _up.x * 0.2;
      const ty = car.y - _fwd.y * 0.5 - _up.y * 0.2;
      const tz = car.z - _fwd.z * 0.5 - _up.z * 0.2;
      ud.wheelTrailL.push(
        tx - _right.x * ud.wzOff, ty - _right.y * ud.wzOff, tz - _right.z * ud.wzOff,
        _right.x, _right.y, _right.z, showSuper
      );
      ud.wheelTrailR.push(
        tx + _right.x * ud.wzOff, ty + _right.y * ud.wzOff, tz + _right.z * ud.wzOff,
        _right.x, _right.y, _right.z, showSuper
      );
    }
  }

  function clearAllTrails(meshes) {
    meshes.forEach(m => {
      const ud = m?.userData;
      if (!ud) return;
      if (ud.boostRibbon) ud.boostRibbon.clear();
      if (ud.wheelTrailL) ud.wheelTrailL.clear();
      if (ud.wheelTrailR) ud.wheelTrailR.clear();
    });
  }

  TK.Cars = {
    makeCarMesh,
    disposeCarMesh,
    syncCarMesh,
    clearAllTrails,
    getBoostHex,
    getGlowSpriteTex,
    createRibbon
  };
})(window.TK);
