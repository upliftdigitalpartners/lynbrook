/* Evergreen 3D house viewer (three.js r128 + GLTFLoader + Sky). Model of 110 Evergreen Ave built in Blender
   (house.glb, embedded in house-model.js) with UVs in meters; this file paints real-scale textures for it
   (brick, navy shingles, asphalt roof, lawn, concrete, asphalt, vinyl) on canvases, lights it with a physical
   sky + sun, image-based reflections, soft shadows and ACES tone mapping.
   window.mountHouse3D(el, { status: {Floor1:'paid', Floor2:'late', Basement:'due'}, onSelect(name) })
     -> { setMode('day'|'night'|'snow'), select(name), setStatus(s), reset(), dispose(), renderer } */
(function () {
  const PARTS = ['Floor2', 'Floor1', 'Basement', 'Roof', 'Stoop'];
  const STATUS = { paid: 0x2E8A6A, due: 0xD99A2B, late: 0xC2552B, none: 0xD9DED8 };
  function b64ToBuf(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
  function partOf(o) { while (o) { const p = PARTS.find((k) => o.name && o.name.indexOf(k) === 0); if (p) return p; o = o.parent; } return null; }

  // ---------- procedural textures (seeded, seamless) ----------
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
  function grain(ctx, n, r, amt, dark) { // fine speckle noise
    const img = ctx.getImageData(0, 0, n, n), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = (r() - 0.5) * amt; d[i] += k; d[i + 1] += k; d[i + 2] += k * (dark ? 0.8 : 1); }
    ctx.putImageData(img, 0, 0);
  }
  function blotches(ctx, n, r, count, colors, rmin, rmax, alpha) {
    for (let i = 0; i < count; i++) {
      const x = r() * n, y = r() * n, rad = rmin + r() * (rmax - rmin);
      ctx.fillStyle = colors[(r() * colors.length) | 0]; ctx.globalAlpha = alpha * (0.4 + r() * 0.6);
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { ctx.beginPath(); ctx.arc(x + ox, y + oy, rad, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
  const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  const MAKERS = {
    Brick(n) { // 1 m tile: 13 courses, 5 bricks per course, running bond
      const [c, x] = canvas(n), [hc, h] = canvas(n), r = rng(7);
      x.fillStyle = '#B9AFA2'; x.fillRect(0, 0, n, n); h.fillStyle = '#000'; h.fillRect(0, 0, n, n);
      const rows = 13, cols = 5, rh = n / rows, cw = n / cols, m = n * 0.009;
      for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
        const off = (j % 2) * cw / 2, bx = i * cw + off + m / 2, by = j * rh + m / 2;
        const l = 26 + r() * 12, hue = 6 + r() * 10, sat = 42 + r() * 18;
        x.fillStyle = hsl(hue, sat, l); x.fillRect(bx, by, cw - m, rh - m);
        if (r() < 0.25) { x.fillStyle = hsl(hue, sat, l - 7); x.globalAlpha = 0.6; x.fillRect(bx, by + (rh - m) * 0.5, cw - m, (rh - m) * 0.5); x.globalAlpha = 1; }
        h.fillStyle = '#fff'; h.fillRect(bx + 1, by + 1, cw - m - 2, rh - m - 2);
      }
      grain(x, n, r, 26); return [c, hc];
    },
    Shingle_Navy(n) { // painted cedar shakes, 5 courses per m, random widths, staggered
      const [c, x] = canvas(n), [hc, h] = canvas(n), r = rng(11);
      const rows = 5, rh = n / rows;
      for (let j = 0; j < rows; j++) {
        let px = r() * n * 0.2;
        while (px < n * 1.25) {
          const w = n * (0.07 + r() * 0.16), l = 21 + r() * 7;
          for (const ox of [-n, 0]) {
            x.fillStyle = hsl(218, 30 + r() * 8, l); x.fillRect(px + ox, j * rh, w - 2, rh);
            for (let g = 0; g < 7; g++) { x.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`; x.fillRect(px + ox + r() * w, j * rh, 1, rh); }
            const gh = h.createLinearGradient(0, j * rh, 0, (j + 1) * rh); gh.addColorStop(0, '#333'); gh.addColorStop(1, '#fff');
            h.fillStyle = gh; h.fillRect(px + ox, j * rh, w - 2, rh);
            h.fillStyle = '#000'; h.fillRect(px + ox + w - 2, j * rh, 2, rh);
          }
          px += w;
        }
        x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, (j + 1) * rh - n * 0.012, n, n * 0.012); // shadow line under each course
      }
      grain(x, n, r, 14); return [c, hc];
    },
    Roof(n) { // 3-tab asphalt shingles, 7 courses per m, brown granules
      const [c, x] = canvas(n), [hc, h] = canvas(n), r = rng(23);
      const rows = 7, rh = n / rows, tab = n / 3;
      for (let j = 0; j < rows; j++) {
        const off = (j % 2) * tab / 2, base = 22 + r() * 4;
        for (let i = -1; i <= 3; i++) {
          const l = base + (r() - 0.5) * 5;
          x.fillStyle = hsl(16 + r() * 8, 22 + r() * 6, l); x.fillRect(i * tab + off, j * rh, tab - 2, rh);
          const gh = h.createLinearGradient(0, j * rh, 0, (j + 1) * rh); gh.addColorStop(0, '#444'); gh.addColorStop(1, '#fff');
          h.fillStyle = gh; h.fillRect(i * tab + off, j * rh, tab - 2, rh);
          x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(i * tab + off + tab - 2, j * rh + rh * 0.45, 2, rh * 0.55);
        }
        x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(0, (j + 1) * rh - 2, n, 2);
      }
      grain(x, n, r, 40); return [c, hc];
    },
    Foundation(n) { const [c, x] = canvas(n), r = rng(3); x.fillStyle = '#9C978E'; x.fillRect(0, 0, n, n); blotches(x, n, r, 60, ['#8E8980', '#A7A299', '#857F76'], 10, 40, 0.35); grain(x, n, r, 30); return [c, c]; },
    Concrete(n) { const [c, x] = canvas(n), r = rng(5); x.fillStyle = '#A9A59D'; x.fillRect(0, 0, n, n); blotches(x, n, r, 50, ['#9D998F', '#B3AFA7'], 8, 30, 0.3); grain(x, n, r, 26); return [c, c]; },
    Walk(n) { // 1.5 m slabs with joints
      const [c, x] = canvas(n), r = rng(9); x.fillStyle = '#B7B3AB'; x.fillRect(0, 0, n, n);
      blotches(x, n, r, 60, ['#ABA79F', '#C2BEB6', '#A49F96'], 6, 30, 0.3); grain(x, n, r, 24);
      x.fillStyle = 'rgba(60,55,50,0.55)'; x.fillRect(0, 0, n, 3); x.fillRect(0, 0, 3, n);
      const [hc, h] = canvas(n); h.fillStyle = '#fff'; h.fillRect(0, 0, n, n); h.fillStyle = '#000'; h.fillRect(0, 0, n, 4); h.fillRect(0, 0, 4, n);
      return [c, hc];
    },
    Asphalt(n) { const [c, x] = canvas(n), r = rng(13); x.fillStyle = '#3F3F41'; x.fillRect(0, 0, n, n); blotches(x, n, r, 40, ['#363638', '#4A4A4C', '#2F2F31'], 20, 70, 0.4); grain(x, n, r, 46); return [c, c]; },
    Lawn(n) { // dry late-summer lawn: green-tan blotches + blade strokes
      const [c, x] = canvas(n), r = rng(17); x.fillStyle = '#8F8B4E'; x.fillRect(0, 0, n, n);
      blotches(x, n, r, 90, ['#A39A5A', '#7E8A45', '#B0A066', '#6F7D3C', '#988E52'], 20, 90, 0.35);
      for (let i = 0; i < 26000; i++) {
        const px = r() * n, py = r() * n, len = 3 + r() * 7, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
        x.strokeStyle = r() < 0.5 ? hsl(60 + r() * 30, 25 + r() * 25, 26 + r() * 22) : hsl(44 + r() * 14, 30 + r() * 20, 40 + r() * 16);
        x.globalAlpha = 0.55; x.lineWidth = 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
      }
      x.globalAlpha = 1; return [c, c];
    },
    Hedge(n) { // leafy clusters
      const [c, x] = canvas(n), r = rng(19); x.fillStyle = '#2E4A24'; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 5000; i++) { const px = r() * n, py = r() * n; x.fillStyle = hsl(85 + r() * 30, 30 + r() * 25, 16 + r() * 22); x.beginPath(); x.ellipse(px, py, 2 + r() * 4, 1.5 + r() * 3, r() * 3, 0, 7); x.fill(); }
      return [c, c];
    },
    Leaves(n) { const t = MAKERS.Hedge(n); return t; },
    Bark(n) { const [c, x] = canvas(n), r = rng(29); x.fillStyle = '#4B3B2E'; x.fillRect(0, 0, n, n); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.25})`; x.fillRect(r() * n, 0, 1 + r() * 3, n); } grain(x, n, r, 30); return [c, c]; },
    Vinyl(n) { // white lap siding, 5 boards per m
      const [c, x] = canvas(n), [hc, h] = canvas(n), r = rng(31), rows = 5, rh = n / rows;
      for (let j = 0; j < rows; j++) {
        const g = x.createLinearGradient(0, j * rh, 0, (j + 1) * rh); g.addColorStop(0, '#D8D9D6'); g.addColorStop(0.12, '#F1F1EE'); g.addColorStop(1, '#F6F6F3');
        x.fillStyle = g; x.fillRect(0, j * rh, n, rh);
        const gh = h.createLinearGradient(0, j * rh, 0, (j + 1) * rh); gh.addColorStop(0, '#000'); gh.addColorStop(1, '#fff'); h.fillStyle = gh; h.fillRect(0, j * rh, n, rh);
      }
      grain(x, n, r, 6); return [c, hc];
    },
    Roof_Gray(n) { const t = MAKERS.Roof(n); const x = t[0].getContext('2d'); x.globalCompositeOperation = 'saturation'; x.fillStyle = '#888'; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'source-over'; return t; },
    Door(n) { // stained wood door: oval glass above two raised panels
      const [c, x] = canvas(n), [hc, h] = canvas(n), r = rng(37);
      x.fillStyle = '#8A5526'; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '60,30,10' : '170,110,60'},${0.08 + r() * 0.12})`; x.fillRect(r() * n, 0, 1 + r() * 2, n); }
      h.fillStyle = '#888'; h.fillRect(0, 0, n, n);
      const panel = (px, py, pw, ph) => { x.strokeStyle = 'rgba(40,20,5,0.55)'; x.lineWidth = n * 0.012; x.strokeRect(px, py, pw, ph); x.strokeStyle = 'rgba(220,160,100,0.35)'; x.lineWidth = n * 0.006; x.strokeRect(px + n * 0.012, py + n * 0.012, pw - n * 0.024, ph - n * 0.024); h.fillStyle = '#fff'; h.fillRect(px + 4, py + 4, pw - 8, ph - 8); };
      panel(n * 0.14, n * 0.62, n * 0.32, n * 0.3); panel(n * 0.54, n * 0.62, n * 0.32, n * 0.3);
      x.fillStyle = '#D7A55B'; x.beginPath(); x.ellipse(n * 0.5, n * 0.3, n * 0.25, n * 0.2, 0, 0, 7); x.fill();
      const g = x.createRadialGradient(n * 0.45, n * 0.26, 4, n * 0.5, n * 0.3, n * 0.22); g.addColorStop(0, '#9FB1BC'); g.addColorStop(1, '#27323A');
      x.fillStyle = g; x.beginPath(); x.ellipse(n * 0.5, n * 0.3, n * 0.22, n * 0.17, 0, 0, 7); x.fill();
      x.strokeStyle = 'rgba(230,200,140,0.5)'; x.lineWidth = 2; for (let k = -3; k <= 3; k++) { x.beginPath(); x.moveTo(n * 0.5 + k * n * 0.05, n * 0.14); x.lineTo(n * 0.5 - k * n * 0.03, n * 0.46); x.stroke(); }
      return [c, hc];
    },
    Shutter(n) { // tan louvered shutter
      const [c, x] = canvas(n), [hc, h] = canvas(n); x.fillStyle = '#C9B17F'; x.fillRect(0, 0, n, n); h.fillStyle = '#fff'; h.fillRect(0, 0, n, n);
      const fr = n * 0.12;
      for (let y = fr; y < n - fr; y += n * 0.045) { const g = x.createLinearGradient(0, y, 0, y + n * 0.045); g.addColorStop(0, '#E0CB9A'); g.addColorStop(1, '#9C8558'); x.fillStyle = g; x.fillRect(fr, y, n - 2 * fr, n * 0.045); h.fillStyle = '#000'; h.fillRect(fr, y + n * 0.04, n - 2 * fr, 3); }
      x.fillStyle = '#8F7A50'; x.fillRect(fr, n * 0.49, n - 2 * fr, n * 0.02);
      return [c, hc];
    },
    Glass(n) { // what you see through the window: blinds pulled part-way, dim room below
      const [c, x] = canvas(n), r = rng(41);
      const g = x.createLinearGradient(0, 0, 0, n); g.addColorStop(0, '#3A4148'); g.addColorStop(1, '#1D2226'); x.fillStyle = g; x.fillRect(0, 0, n, n);
      const drop = n * (0.35 + r() * 0.1);
      for (let y = 0; y < drop; y += n * 0.035) { x.fillStyle = '#E6E1D6'; x.fillRect(0, y, n, n * 0.026); x.fillStyle = '#B9B3A6'; x.fillRect(0, y + n * 0.026, n, n * 0.009); }
      x.fillStyle = 'rgba(240,230,205,0.25)'; x.fillRect(0, drop, n * 0.18, n - drop); x.fillRect(n * 0.82, drop, n * 0.18, n - drop); // curtains
      return [c, c];
    },
    Snow(n) { const [c, x] = canvas(n), r = rng(43); x.fillStyle = '#F2F5F8'; x.fillRect(0, 0, n, n); blotches(x, n, r, 50, ['#E4EAF0', '#FFFFFF', '#DCE3EA'], 10, 50, 0.4); grain(x, n, r, 10); return [c, c]; },
  };
  // tile size in meters for each material (world-mapped UVs are in meters)
  const TILE = { Brick: 1, Shingle_Navy: 1, Roof: 1, Roof_Gray: 1, Foundation: 2, Concrete: 1.2, Walk: 1.5, Asphalt: 3, Lawn: 4, Hedge: 0.8, Leaves: 1.2, Bark: 1, Vinyl: 1, Snow: 3 };
  const SIZE = { Lawn: 1024, Brick: 1024, Shingle_Navy: 1024, Roof: 512, Roof_Gray: 512 };
  const BUMP = { Brick: 0.012, Shingle_Navy: 0.014, Roof: 0.012, Roof_Gray: 0.012, Walk: 0.01, Vinyl: 0.01, Door: 0.01, Shutter: 0.01, Foundation: 0.004, Concrete: 0.004, Asphalt: 0.006, Lawn: 0.01, Hedge: 0.03, Leaves: 0.03, Bark: 0.02 };

  window.mountHouse3D = function (el, opts) {
    opts = opts || {};
    const THREE = window.THREE;
    const C = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const texCache = {};
    function tex(name) {
      if (texCache[name]) return texCache[name];
      const [map, bump] = MAKERS[name](SIZE[name] || 512);
      const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (srgb) t.encoding = THREE.sRGBEncoding; if (TILE[name]) t.repeat.set(1 / TILE[name], 1 / TILE[name]); return t; };
      return (texCache[name] = { map: mk(map, true), bump: bump === map ? null : mk(bump, false), lumBump: mk(map, false) });
    }

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
    const target = new THREE.Vector3(0.8, 3.0, 2.2);
    const HOME = { yaw: 0.42, pitch: 0.2, dist: 34 };
    let yaw = HOME.yaw, pitch = HOME.pitch, dist = HOME.dist, userTouched = false;

    // sky + sun
    const sky = new THREE.Sky(); sky.scale.setScalar(300); scene.add(sky);
    const su = sky.material.uniforms;
    const sunDir = new THREE.Vector3();
    const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x6b6a4a, 0.35); scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 80 });
    scene.add(sun); scene.add(sun.target); sun.target.position.set(0, 0, 2);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const skyScene = new THREE.Scene(); const skyForEnv = new THREE.Sky(); skyForEnv.scale.setScalar(100); skyScene.add(skyForEnv);
    let envRT = null;
    function setSky(elev, azim, turb, ray, mie) {
      const phi = THREE.MathUtils.degToRad(90 - elev), theta = THREE.MathUtils.degToRad(azim);
      sunDir.setFromSphericalCoords(1, phi, theta);
      [su, skyForEnv.material.uniforms].forEach((u) => { u.sunPosition.value.copy(sunDir); u.turbidity.value = turb; u.rayleigh.value = ray; u.mieCoefficient.value = mie; u.mieDirectionalG.value = 0.8; });
      sun.position.copy(sunDir).multiplyScalar(40).add(sun.target.position);
      if (envRT) envRT.dispose();
      envRT = pmrem.fromScene(skyScene); scene.environment = envRT.texture;
    }

    // ground beyond the lot, fading into haze
    const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 64), new THREE.MeshStandardMaterial({ roughness: 1 }));
    { const uv = ground.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 240, uv.getY(i) * 240); }
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
    scene.fog = new THREE.Fog(0xdfe8ee, 45, 140);

    // soft contact shadow under the house (ambient occlusion stand-in)
    (function () {
      const [c, x] = canvas(256); const g = x.createRadialGradient(128, 128, 40, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 13.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.095, 0); m.renderOrder = 1; scene.add(m);
    })();

    let selected = null, mode = 'day';
    let house = null; const tint = {}; const glass = []; const lamps = []; const pins = {}; const snowable = []; const nbr = [];
    const loader = new THREE.GLTFLoader();
    loader.parse(b64ToBuf(window.EVERGREEN_HOUSE_GLB), '', (g) => {
      house = g.scene;
      house.traverse((o) => {
        if (!o.isMesh) return;
        const top = (() => { let q = o; while (q.parent && q.parent !== house) q = q.parent; return q; })();
        o.castShadow = true; o.receiveShadow = true;
        const old = o.material; const mn = old.name.split('.')[0];
        const m = old.clone(); o.material = m; m.name = mn;
        m.envMapIntensity = 0.7;
        if (MAKERS[mn]) {
          const t = tex(mn); m.map = t.map; m.color.setRGB(1, 1, 1);
          if (BUMP[mn]) { m.bumpMap = t.bump || t.lumBump; m.bumpScale = BUMP[mn]; }
        }
        if (mn === 'Glass') { m.roughness = 0.06; m.metalness = 0.05; m.envMapIntensity = 0.55; glass.push(m); }
        if (mn === 'Trim' || mn === 'Fascia') m.envMapIntensity = 0.5;
        if (mn === 'Lamp') lamps.push(m);
        if (/^(Roof|Lawn|Roof_Gray)$/.test(mn)) snowable.push(m);
        m.userData.base = { map: m.map, color: m.color.clone() };
        if (/^Nbr/.test(top.name)) nbr.push({ obj: top, m });
        const p = partOf(o);
        if (p) (tint[p] = tint[p] || []).push(m);
      });
      // status markers beside each unit's floor (right front corner, over the driveway)
      [['Floor2', 5.1], ['Floor1', 2.4], ['Basement', 0.75]].forEach(([p, y]) => {
        const gr = new THREE.Group(); gr.name = p + '_Pin';
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), new THREE.MeshStandardMaterial({ roughness: 0.35 }));
        ball.name = p + '_PinBall';
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 10, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
        ring.name = p + '_PinRing';
        gr.add(ball, ring); gr.position.set(4.95, y, 5.35); house.add(gr); pins[p] = { g: gr, ball, y };
      });
      scene.add(house); setMode(mode); resize();
    }, (e) => { el.innerHTML = '<p style="padding:16px;font:14px sans-serif">Couldn’t load the 3D house.</p>'; console.error(e); });

    function applyStatus() {
      Object.keys(pins).forEach((p) => {
        const st = (opts.status || {})[p] || 'none', m = pins[p].ball.material;
        m.color.copy(C(STATUS[st])); m.emissive.copy(C(STATUS[st])); m.emissiveIntensity = mode === 'night' ? 0.9 : 0.3;
      });
      Object.keys(tint).forEach((p) => tint[p].forEach((m) => {
        if (mode === 'night' && (m.name === 'Glass' || m.name === 'Lamp')) return;
        m.emissive.copy(p === selected ? C(0xFFF2C8) : new THREE.Color(0)); m.emissiveIntensity = p === selected ? 0.18 : 0;
      }));
    }
    // snow particles
    const N = 1600, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 36; pos[i * 3 + 1] = Math.random() * 20; pos[i * 3 + 2] = (Math.random() - 0.5) * 36; }
    const flakes = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 0.08, transparent: true, opacity: 0.85 }));
    flakes.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); flakes.visible = false; scene.add(flakes);
    // stars
    const SP = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().setFromSphericalCoords(250, Math.random() * 1.35, Math.random() * Math.PI * 2); SP.set([v.x, v.y, v.z], i * 3); }
    const stars = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, fog: false }));
    stars.geometry.setAttribute('position', new THREE.BufferAttribute(SP, 3)); stars.visible = false; scene.add(stars);
    const porchLight = new THREE.PointLight(0xffc874, 0, 7, 2); porchLight.position.set(0.2, 2.7, 5.4); scene.add(porchLight);
    const sideLight = new THREE.PointLight(0xffc874, 0, 6, 2); sideLight.position.set(4.6, 2.7, -2.5); scene.add(sideLight);

    function setMode(m) {
      mode = m;
      const night = m === 'night', snow = m === 'snow';
      if (night) setSky(-4, 200, 2, 0.4, 0.002); else if (snow) setSky(14, 210, 18, 0.6, 0.02); else setSky(38, 215, 5, 1.4, 0.004);
      renderer.toneMappingExposure = night ? 0.55 : snow ? 0.75 : 0.8;
      sun.intensity = night ? 0.25 : snow ? 0.9 : 2.6; sun.color.setHex(night ? 0x8ea4ff : 0xfff1dc);
      if (night) { sun.position.set(-14, 26, 18); }
      hemi.intensity = night ? 0.18 : snow ? 0.7 : 0.35; hemi.color.setHex(night ? 0x5a6aa0 : 0xcfe2ff);
      scene.fog.color.setHex(night ? 0x0d1420 : snow ? 0xdde3ea : 0xdfe8ee);
      ground.material.map = (snow ? tex('Snow') : tex('Lawn')).map; ground.material.color.setRGB(1, 1, 1); ground.material.needsUpdate = true;
      if (!snow) { ground.material.color.copy(C(night ? 0x5c6650 : 0xA8A07A)); }
      snowable.forEach((mt) => {
        if (snow) { mt.map = tex('Snow').map; mt.color.setRGB(mt.name === 'Hedge' || mt.name === 'Leaves' ? 0.85 : 1, 1, 1); }
        else { mt.map = mt.userData.base.map; mt.color.copy(mt.userData.base.color); }
        mt.needsUpdate = true;
      });
      glass.forEach((g) => { g.emissive.copy(night ? C(0xFFB65C) : new THREE.Color(0)); g.emissiveMap = night ? g.map : null; g.emissiveIntensity = night ? 1.1 : 0; g.needsUpdate = true; });
      lamps.forEach((g) => { g.emissive.copy(night ? C(0xFFD27A) : new THREE.Color(0)); g.emissiveIntensity = night ? 2 : 0; });
      porchLight.intensity = sideLight.intensity = night ? 2.2 : 0;
      flakes.visible = snow; stars.visible = night;
      sky.visible = !night; scene.background = night ? C(0x0B1424) : null;
      applyStatus();
    }

    // drag to orbit, tap to pick, wheel/pinch to zoom
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down = null; const touches = new Map(); let pinch0 = 0, dist0 = dist;
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, e); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); dist0 = dist; down = null; return; } down = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false }; dom.setPointerCapture(e.pointerId); dom.style.cursor = 'grabbing'; });
    dom.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
      if (touches.size === 2 && pinch0) { const [a, b] = [...touches.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); dist = Math.max(14, Math.min(48, dist0 * pinch0 / d)); userTouched = true; return; }
      if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) { down.moved = true; userTouched = true; }
      yaw = down.yaw - dx * 0.008; pitch = Math.max(0.04, Math.min(1.1, down.pitch + dy * 0.006));
    });
    const up = (e) => {
      touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0;
      dom.style.cursor = 'grab';
      if (down && !down.moved && house && e.type === 'pointerup') {
        const r = dom.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, cam);
        const hits = ray.intersectObject(house, true).filter((h) => !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.5));
        const p = hits[0] ? partOf(hits[0].object) : null;
        selected = p; applyStatus(); if (opts.onSelect) opts.onSelect(p);
      }
      down = null;
    };
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', (e) => { e.preventDefault(); dist = Math.max(14, Math.min(48, dist + e.deltaY * 0.02)); }, { passive: false });

    function resize() { const w = el.clientWidth || 300, h = el.clientHeight || 300; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(el); resize();
    let raf = 0, t0 = performance.now(), visible = true;
    const io = window.IntersectionObserver ? new IntersectionObserver((en) => { visible = en[0].isIntersecting; }) : null; if (io) io.observe(el);
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
      if (!userTouched && !reduce) yaw += dt * 0.08;
      cam.position.set(target.x + dist * Math.cos(pitch) * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(pitch) * Math.cos(yaw));
      cam.lookAt(target);
      // neighbors fade out when they stand between the camera and the house
      nbr.forEach(({ obj, m }) => {
        const side = obj.name === 'NbrL' ? -1 : 1, blocking = Math.max(0, Math.min(1, (side * cam.position.x - 9) / 8));
        m.opacity = blocking > 0.25 ? 0 : 1; m.transparent = false; obj.visible = blocking <= 0.25;
      });
      if (selected && tint[selected]) { const k = 0.12 + 0.08 * Math.sin(t / 280); tint[selected].forEach((m) => { if (!(mode === 'night' && (m.name === 'Glass' || m.name === 'Lamp'))) m.emissiveIntensity = k; }); }
      Object.keys(pins).forEach((p, i) => { const q = pins[p]; q.g.position.y = q.y + (reduce ? 0 : 0.07 * Math.sin(t / 500 + i)); q.g.rotation.y = Math.atan2(cam.position.x - 4.95, cam.position.z - 5.35); });
      if (flakes.visible) { const a = flakes.geometry.attributes.position; for (let i = 0; i < N; i++) { a.array[i * 3 + 1] -= dt * (1 + (i % 5) * 0.18); a.array[i * 3] += Math.sin(t / 900 + i) * dt * 0.2; if (a.array[i * 3 + 1] < 0) a.array[i * 3 + 1] = 20; } a.needsUpdate = true; }
      renderer.render(scene, cam);
    }
    raf = requestAnimationFrame(frame);
    setMode('day');
    return {
      wake() { visible = true; resize(); },
      setMode, view(y, p, d) { yaw = y; pitch = p; dist = d; userTouched = true; }, select(p) { selected = p; applyStatus(); },
      setStatus(s) { opts.status = s; applyStatus(); },
      reset() { yaw = HOME.yaw; pitch = HOME.pitch; dist = HOME.dist; userTouched = false; selected = null; applyStatus(); },
      dispose() { cancelAnimationFrame(raf); if (ro) ro.disconnect(); if (io) io.disconnect(); if (envRT) envRT.dispose(); pmrem.dispose(); renderer.dispose(); el.innerHTML = ''; },
      renderer
    };
  };
})();

/* Photo mode: the house as path-traced pictures (Blender Cycles), one per camera angle all the way around,
   scrubbed by dragging. One folder of pictures per look (season or weather). The same model is loaded invisibly
   with the same camera, only to find which floor a tap lands on and to place the status dots (drawn on a
   transparent canvas over the picture, hidden behind the house where they should be).
   window.mountHousePhotos(el, { base: './house3d/frames', yaws: [...], views: [{hide: [...]}, ...], start: 2,
     w: 716, h: 680, mode: 'summer', status, onSelect })
   -> { setMode(look), select, setStatus, wake, dispose }
   looks: summer, spring, fall, winter, rain, night (folders of the same names; views[i].hide lists the
   neighbors or trees the camera hid in picture i because they stood in front of the house) */
(function () {
  const PARTS = ['Floor2', 'Floor1', 'Basement', 'Roof', 'Stoop'];
  const STATUS = { paid: 0x2E8A6A, due: 0xD99A2B, late: 0xC2552B, none: 0xD9DED8 };
  const LOOKS = ['summer', 'spring', 'fall', 'winter', 'rain', 'night'];
  function partOf(o) { while (o) { const p = PARTS.find((k) => o.name && o.name.indexOf(k) === 0); if (p) return p; o = o.parent; } return null; }
  function b64ToBuf(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }

  window.mountHousePhotos = function (el, opts) {
    const W = opts.w || 716, H = opts.h || 680, yaws = opts.yaws, n = yaws.length, views = opts.views || [];
    const TGT = [0.8, 3.0, 2.2], PITCH = 0.16, DIST = 30;
    const wrap = (i) => ((i % n) + n) % n;
    let idx = wrap(opts.start || 0), mode = LOOKS.indexOf(opts.mode) >= 0 ? opts.mode : 'summer', selected = null;
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);touch-action:pan-y;cursor:grab';
    const img = document.createElement('img'); img.alt = 'Your house'; img.draggable = false;
    img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;user-select:none;-webkit-user-select:none;pointer-events:none';
    box.appendChild(img); el.appendChild(box);
    const cache = {};
    const src = (m, i) => opts.base + '/' + m + '/' + String(i).padStart(2, '0') + '.webp';
    // load the pictures next to the current angle first, then the rest of the way around
    function preload(m) {
      const c = (cache[m] = cache[m] || []);
      const order = [0]; for (let k = 1; k <= n / 2; k++) order.push(k, -k);
      order.forEach((k) => { const i = wrap(idx + k); if (!c[i]) { const im = new Image(); im.decoding = 'async'; im.src = src(m, i); c[i] = im; } });
    }
    function show() { img.src = src(mode, idx); }
    preload(mode); show();

    // invisible model for picking + status dots
    const THREE = window.THREE; let renderer = null, scene, cam, house = null; const pins = {}; const tint = {}; const named = {};
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputEncoding = THREE.sRGBEncoding; renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      box.appendChild(renderer.domElement);
      scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, W / H, 0.5, 300);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x777766, 0.9)); const d = new THREE.DirectionalLight(0xffffff, 0.8); d.position.set(10, 20, 15); scene.add(d);
      new THREE.GLTFLoader().parse(b64ToBuf(window.EVERGREEN_HOUSE_GLB), '', (g) => {
        house = g.scene;
        const hidden = new THREE.MeshBasicMaterial({ colorWrite: false });
        house.traverse((o) => { if (/^(Nbr[LR]|Yard_Tree\d)$/.test(o.name)) named[o.name] = o; if (!o.isMesh) return; o.material = hidden; const p = partOf(o); if (p) (tint[p] = tint[p] || []).push(o); });
        [['Floor2', 5.1], ['Floor1', 2.4], ['Basement', 0.75]].forEach(([p, y]) => {
          const gr = new THREE.Group(); gr.name = p + '_Pin';
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), new THREE.MeshStandardMaterial({ roughness: 0.35 }));
          ball.name = p + '_PinBall'; ball.renderOrder = 2;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 10, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
          ring.name = p + '_PinRing'; ring.renderOrder = 2;
          gr.add(ball, ring); gr.position.set(4.95, y, 5.35); house.add(gr); pins[p] = { g: gr, ball };
        });
        scene.add(house); applyStatus(); draw();
      }, () => {});
    } catch (_) { renderer = null; }

    const glow = (THREE && renderer) ? new THREE.MeshBasicMaterial({ color: 0xFFE7A8, transparent: true, opacity: 0.28, depthWrite: false }) : null;
    function applyStatus() {
      Object.keys(pins).forEach((p) => { const st = (opts.status || {})[p] || 'none', m = pins[p].ball.material; m.color.setHex(STATUS[st]).convertSRGBToLinear(); m.emissive.copy(m.color); m.emissiveIntensity = mode === 'night' ? 0.8 : 0.25; });
      if (!glow) return;
      Object.keys(tint).forEach((p) => tint[p].forEach((o) => { o.material = p === selected ? glow : (o.userData.hid || (o.userData.hid = new THREE.MeshBasicMaterial({ colorWrite: false }))); o.renderOrder = p === selected ? 1 : 0; }));
    }
    function pose() {
      const y = yaws[idx];
      cam.position.set(TGT[0] + DIST * Math.cos(PITCH) * Math.sin(y), TGT[1] + DIST * Math.sin(PITCH), TGT[2] + DIST * Math.cos(PITCH) * Math.cos(y));
      cam.lookAt(TGT[0], TGT[1], TGT[2]); cam.updateMatrixWorld();
      // whatever the picture left out (a neighbor or tree in the way) must not block taps either
      const hide = (views[idx] && views[idx].hide) || [];
      Object.keys(named).forEach((k) => { named[k].visible = hide.indexOf(k) < 0; });
    }
    function draw() {
      if (!renderer || !house) return;
      pose();
      // dots sit on the house corner nearest the camera, so they show from every side
      const cx = cam.position.x >= 0 ? 4.95 : -4.95, cz = cam.position.z >= 0 ? 5.35 : -5.35;
      Object.values(pins).forEach((q) => { q.g.position.x = cx; q.g.position.z = cz; q.g.rotation.y = Math.atan2(cam.position.x - cx, cam.position.z - cz); });
      renderer.render(scene, cam);
    }
    function fit() {
      const cw = el.clientWidth || 300, ch = el.clientHeight || 300, s = Math.max(cw / W, ch / H);
      const bw = Math.round(W * s), bh = Math.round(H * s);
      box.style.width = bw + 'px'; box.style.height = bh + 'px';
      if (renderer) { renderer.setSize(bw, bh, false); draw(); }
    }
    const ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) ro.observe(el); fit();
    function go(i) { i = wrap(i); if (i === idx) return; idx = i; show(); draw(); }

    // drag to turn (frame scrub, all the way around), tap to pick
    let down = null;
    box.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, i: idx, moved: false }; box.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing'; });
    box.addEventListener('pointermove', (e) => {
      if (!down) return; const dx = e.clientX - down.x;
      if (Math.abs(dx) + Math.abs(e.clientY - down.y) > 6) down.moved = true;
      go(down.i - Math.round(dx / 26));
    });
    const up = (e) => {
      box.style.cursor = 'grab';
      if (down && !down.moved && e.type === 'pointerup' && renderer && house) {
        const r = box.getBoundingClientRect(); const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        pose(); const ray = new THREE.Raycaster(); ray.setFromCamera(v, cam);
        const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
        const hit = ray.intersectObject(house, true).find((h) => shown(h.object)); const p = hit ? partOf(hit.object) : null;
        selected = p; applyStatus(); draw(); if (opts.onSelect) opts.onSelect(p);
      }
      down = null;
    };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    // keyboard: left/right arrows turn the house when it has focus
    box.tabIndex = 0; box.setAttribute('role', 'img'); box.setAttribute('aria-label', 'Your house. Use left and right arrows to turn it all the way around.');
    box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(idx + (e.key === 'ArrowRight' ? -1 : 1)); } });

    return {
      setMode(m) {
        if (LOOKS.indexOf(m) < 0 || m === mode) return;
        mode = m; preload(m); const im = cache[m][idx]; const done = () => { show(); applyStatus(); draw(); };
        if (im.complete) done(); else { im.onload = done; im.onerror = done; }
      },
      turn(k) { go(idx + k); },
      select(p) { selected = p; applyStatus(); draw(); },
      setStatus(s) { opts.status = s; applyStatus(); draw(); },
      wake() { fit(); },
      dispose() { if (ro) ro.disconnect(); if (renderer) renderer.dispose(); el.innerHTML = ''; }
    };
  };
})();
