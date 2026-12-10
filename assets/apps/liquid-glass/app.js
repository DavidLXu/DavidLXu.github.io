/* ==========================================================================
   Liquid Glass — Interactive Showcases, Spring Physics & Component Demos
   ========================================================================== */

(function () {
  'use strict';

  const { Stage, Spring, PRESETS } = window.LiquidGlassEngine;

  /* ---------- Helpers ---------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function makeDraggable(el, stageEl, surfaceEntry, opts = {}) {
    const xSpring = new Spring(opts.initX || 0, opts.stiffness || 210, opts.damping || 19);
    const ySpring = new Spring(opts.initY || 0, opts.stiffness || 210, opts.damping || 19);
    const scaleSpring = new Spring(1, 320, 22);
    const stretchXSpring = new Spring(1, 280, 18);
    const stretchYSpring = new Spring(1, 280, 18);

    let dragging = false;
    let pointerId = null;
    let startClientX = 0;
    let startClientY = 0;
    let startTx = 0;
    let startTy = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let vx = 0;
    let vy = 0;
    let lastTime = performance.now();

    function bounds() {
      const sr = stageEl.getBoundingClientRect();
      const w = el.offsetWidth || 120;
      const h = el.offsetHeight || 120;
      const maxX = Math.max(0, (sr.width - w) * 0.5 - 12);
      const maxY = Math.max(0, (sr.height - h) * 0.5 - 12);
      return { maxX, maxY };
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      dragging = true;
      pointerId = e.pointerId;
      startClientX = lastClientX = e.clientX;
      startClientY = lastClientY = e.clientY;
      startTx = xSpring.target;
      startTy = ySpring.target;
      vx = 0;
      vy = 0;
      scaleSpring.target = opts.grabScale || 1.07;
      el.classList.add('is-dragging');
      if (surfaceEntry) surfaceEntry.pressBoost = 1;
      if (opts.onGrab) opts.onGrab(true);
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      const dx = e.clientX - startClientX;
      const dy = e.clientY - startClientY;
      const stepX = e.clientX - lastClientX;
      const stepY = e.clientY - lastClientY;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      vx = vx * 0.65 + stepX * 0.35;
      vy = vy * 0.65 + stepY * 0.35;

      const { maxX, maxY } = bounds();
      xSpring.target = clamp(startTx + dx, -maxX, maxX);
      ySpring.target = clamp(startTy + dy, -maxY, maxY);

      // Liquid velocity-coupled elastic squish
      const sx = clamp(1 + Math.abs(vx) * 0.008 - Math.abs(vy) * 0.004, 0.90, 1.16);
      const sy = clamp(1 + Math.abs(vy) * 0.008 - Math.abs(vx) * 0.004, 0.90, 1.16);
      stretchXSpring.target = sx;
      stretchYSpring.target = sy;
    });

    function endDrag(e) {
      if (!dragging || (e && e.pointerId !== pointerId)) return;
      dragging = false;
      pointerId = null;
      scaleSpring.target = 1;
      stretchXSpring.target = 1;
      stretchYSpring.target = 1;
      el.classList.remove('is-dragging');
      if (surfaceEntry) surfaceEntry.pressBoost = 0;

      // Gentle inertia throw within stage bounds
      const { maxX, maxY } = bounds();
      xSpring.target = clamp(xSpring.target + vx * 5.5, -maxX, maxX);
      ySpring.target = clamp(ySpring.target + vy * 5.5, -maxY, maxY);
      xSpring.impulse(vx * 18);
      ySpring.impulse(vy * 18);
      if (opts.onGrab) opts.onGrab(false);
    }

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);

    // Double-click returns to resting spot with playful spring bounce
    el.addEventListener('dblclick', () => {
      xSpring.target = opts.initX || 0;
      ySpring.target = opts.initY || 0;
      scaleSpring.impulse(1.8);
    });

    // Keyboard arrow support
    el.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 44 : 18;
      const { maxX, maxY } = bounds();
      if (e.key === 'ArrowLeft') { e.preventDefault(); xSpring.target = clamp(xSpring.target - step, -maxX, maxX); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); xSpring.target = clamp(xSpring.target + step, -maxX, maxX); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); ySpring.target = clamp(ySpring.target - step, -maxY, maxY); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); ySpring.target = clamp(ySpring.target + step, -maxY, maxY); }
      else if (e.key === 'Home' || e.key === '0') { e.preventDefault(); xSpring.target = opts.initX || 0; ySpring.target = opts.initY || 0; }
    });

    function tick(now) {
      const dt = (now - lastTime) * 0.001;
      lastTime = now;

      if (!dragging) {
        stretchXSpring.target = 1;
        stretchYSpring.target = 1;
      }

      const x = xSpring.step(dt);
      const y = ySpring.step(dt);
      const sc = scaleSpring.step(dt);
      const sx = stretchXSpring.step(dt);
      const sy = stretchYSpring.step(dt);

      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(sc * sx).toFixed(4)}, ${(sc * sy).toFixed(4)})`;

      if (surfaceEntry) {
        // Elevate shadow softly when lifted
        const lift = Math.max(0, sc - 1) * 14;
        surfaceEntry.shadow[0] = (opts.baseShadowY ?? 14) + lift * 12;
        surfaceEntry.shadow[1] = (opts.baseShadowBlur ?? 24) + lift * 16;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    return {
      reset() {
        xSpring.target = opts.initX || 0;
        ySpring.target = opts.initY || 0;
      },
      moveTo(tx, ty) {
        xSpring.target = tx;
        ySpring.target = ty;
      },
    };
  }

  /* ---------- Overlay Painters (drawn directly into WebGL2 backdrop texture so glass refracts them!) ---------- */

  function paintHeroOverlay(ctx, w, h, timeSec, scene, dark) {
    const isEditorial = scene === 'editorial';
    const ink = isEditorial ? (dark ? 'rgba(244,247,255,0.92)' : 'rgba(18,22,30,0.90)') : 'rgba(255,255,255,0.92)';
    const subInk = isEditorial ? (dark ? 'rgba(200,210,235,0.42)' : 'rgba(18,22,30,0.34)') : 'rgba(255,255,255,0.45)';
    const gridInk = isEditorial ? (dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,22,30,0.08)') : 'rgba(255,255,255,0.11)';

    // Subtle precision optical coordinate grid
    const step = 48;
    ctx.strokeStyle = gridInk;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (w % step) * 0.5; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = (h % step) * 0.5; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Concentric optical reticle circles behind center
    const cx = w * 0.5;
    const cy = h * 0.44;
    ctx.strokeStyle = subInk;
    ctx.lineWidth = 1;
    for (const r of [90, 170, 260, 360]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vibrant spectral color calibration dots in corners for dramatic dispersion testing
    const dots = [
      { x: cx - 220, y: cy - 110, r: 22, c: '#ff4d6d' },
      { x: cx + 235, y: cy - 95,  r: 18, c: '#00e5ff' },
      { x: cx - 190, y: cy + 105, r: 16, c: '#ffd166' },
      { x: cx + 210, y: cy + 90,  r: 24, c: '#7b61ff' },
    ];
    for (const d of dots) {
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold display typography directly on backdrop so dragging glass lenses bends & splits letters!
    const titleSize = clamp(w * 0.115, 56, 136);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${titleSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif`;
    ctx.fillText('Liquid Glass', cx, cy - titleSize * 0.08);

    // Subtle Chinese + technical subtitle
    const subSize = clamp(w * 0.02, 14, 21);
    ctx.font = `500 ${subSize}px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.fillStyle = subInk;
    ctx.fillText('REAL-TIME OPTICAL REFRACTION · SUPERELLIPSE SDF · 7-TAP SPECTRAL DISPERSION', cx, cy + titleSize * 0.54);

    // Fine typographic specimen strips along top & bottom edges
    ctx.font = `600 12px ui-monospace, "SF Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('n₁ = 1.000 AIR  →  n₂ = 1.520 OPTICAL CROWN GLASS', 26, 30);
    ctx.textAlign = 'right';
    ctx.fillText('DRAG THE LENSES OVER TYPE & RINGS', w - 26, 30);
    return true;
  }

  function paintLabOverlay(ctx, w, h, _t, scene, dark) {
    const isLightPaper = scene === 'editorial' && !dark;
    const fg = isLightPaper ? '#14171f' : '#ffffff';
    const muted = isLightPaper ? 'rgba(20,23,31,0.38)' : 'rgba(255,255,255,0.42)';
    const grid = isLightPaper ? 'rgba(20,23,31,0.11)' : 'rgba(255,255,255,0.13)';

    // Precision millimeter grid
    const g = 32;
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0; y <= h; y += g) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    // Diagonal chromatic stripe band across middle-bottom
    const bars = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#af52de', '#ff2d55'];
    const barW = Math.min(28, w / 28);
    const startX = w * 0.5 - (bars.length * barW) * 0.5;
    for (let i = 0; i < bars.length; i++) {
      ctx.fillStyle = bars[i];
      ctx.fillRect(startX + i * barW, h - 54, barW - 3, 28);
    }

    // Concentric optical resolution chart on left half
    const lx = w * 0.30;
    const ly = h * 0.50;
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.5;
    for (let r = 24; r <= 144; r += 24) {
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(lx - 160, ly); ctx.lineTo(lx + 160, ly);
    ctx.moveTo(lx, ly - 160); ctx.lineTo(lx, ly + 160);
    ctx.stroke();

    // High-contrast typographic target on right half (shows bevel bending & RGB split vividly)
    const rx = w * 0.68;
    const ry = h * 0.46;
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${clamp(w * 0.085, 40, 82)}px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif`;
    ctx.fillText('Aa 折射', rx, ry - 26);

    ctx.font = `600 15px ui-monospace, "SF Mono", monospace`;
    ctx.fillStyle = muted;
    ctx.fillText('SNELL BEZEL · |x|ᵉ + |y|ᵉ = 1', rx, ry + 34);

    // Checkerboard micro-strip along top for crisp refraction benchmark
    const sq = 16;
    ctx.fillStyle = isLightPaper ? 'rgba(20,23,31,0.75)' : 'rgba(255,255,255,0.72)';
    for (let x = 24; x < w - 24; x += sq * 2) {
      ctx.fillRect(x, 20, sq, 10);
      ctx.fillRect(x + sq, 30, sq, 10);
    }
    return true;
  }

  /* ========================================================================
     STAGE 1: HERO STAGE
     ======================================================================== */
  function initHeroStage() {
    const stageEl = document.getElementById('hero-stage');
    if (!stageEl) return null;

    const fpsEl = document.getElementById('hero-fps');
    const stage = new Stage(stageEl, {
      scene: 'editorial',
      dark: false,
      overlayPainter: paintHeroOverlay,
      onFps: (fps) => { if (fpsEl) fpsEl.textContent = `${fps} FPS`; },
    });

    const lensEl = document.getElementById('hero-lens');
    const pillEl = document.getElementById('hero-pill');
    const barEl = document.getElementById('hero-toolbar');

    const barSurf = stage.register(barEl, {
      preset: 'clear',
      layer: 0,
      curve: 3.8,
      depth: 20,
      bend: 18,
      split: 0.42,
      soft: 1.5,
      tint: [1, 1, 1, 0.36],
      shadow: [14, 28, 0.22],
    });

    const lensSurf = stage.register(lensEl, {
      preset: 'crystal',
      layer: 1,
      radius: 999,
      curve: 2.0,
      depth: 42,
      bend: 38,
      split: 1.05,
      zoom: 1.28,
      soft: 0.0,
      iridescence: 0.65,
      light: [1.8, 0.86, 19],
      shadow: [18, 30, 0.30],
    });

    const pillSurf = stage.register(pillEl, {
      preset: 'clear',
      layer: 1,
      curve: 4.0,
      depth: 28,
      bend: 28,
      split: 0.85,
      zoom: 1.15,
      soft: 0.20,
      tint: [1, 1, 1, 0.14],
      iridescence: 0.50,
      light: [1.6, 0.82, 15],
      shadow: [14, 24, 0.26],
    });

    const heroLensDrag = makeDraggable(lensEl, stageEl, lensSurf, {
      initX: -128,
      initY: -20,
      grabScale: 1.09,
      baseShadowY: 16,
      baseShadowBlur: 28,
      onGrab: (grabbed) => {
        lensSurf.zoom = grabbed ? 1.36 : 1.28;
        lensSurf.split = grabbed ? 1.35 : 1.05;
      },
    });

    const heroPillDrag = makeDraggable(pillEl, stageEl, pillSurf, {
      initX: 186,
      initY: 38,
      grabScale: 1.07,
      baseShadowY: 14,
      baseShadowBlur: 24,
    });

    // Material mode switcher on Hero bar
    const modeBtns = stageEl.querySelectorAll('[data-hero-material]');
    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.heroMaterial;
        modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (mode === 'crystal') {
          Object.assign(lensSurf, { soft: 0.0, bend: 38, split: 1.05, zoom: 1.28, tint: [0.95, 0.98, 1, 0.04], iridescence: 0.65 });
          Object.assign(pillSurf, { soft: 0.12, bend: 28, split: 0.85, zoom: 1.15, tint: [1, 1, 1, 0.06], iridescence: 0.45 });
        } else if (mode === 'clear') {
          Object.assign(lensSurf, { soft: 0.4, bend: 26, split: 0.55, zoom: 1.16, tint: [1, 1, 1, 0.07], iridescence: 0.30 });
          Object.assign(pillSurf, { soft: 0.45, bend: 22, split: 0.48, zoom: 1.08, tint: [1, 1, 1, 0.08], iridescence: 0.25 });
        } else if (mode === 'frosted') {
          Object.assign(lensSurf, { soft: 2.6, bend: 18, split: 0.25, zoom: 1.06, tint: [1, 1, 1, 0.17], iridescence: 0.14 });
          Object.assign(pillSurf, { soft: 2.9, bend: 14, split: 0.20, zoom: 1.03, tint: [1, 1, 1, 0.18], iridescence: 0.12 });
        } else if (mode === 'tinted') {
          Object.assign(lensSurf, { soft: 0.9, bend: 30, split: 0.72, zoom: 1.18, tint: [0.18, 0.56, 1.0, 0.24], iridescence: 0.48 });
          Object.assign(pillSurf, { soft: 1.1, bend: 24, split: 0.58, zoom: 1.10, tint: [0.92, 0.24, 0.58, 0.24], iridescence: 0.42 });
        }
      });
    });

    // Scene swatches on Hero bar
    const sceneBtns = stageEl.querySelectorAll('[data-hero-scene]');
    function applyHeroSceneChrome(isLight) {
      stageEl.classList.toggle('is-light-scene', isLight);
      barSurf.tint = isLight ? [1, 1, 1, 0.36] : [0.08, 0.1, 0.16, 0.22];
      barSurf.shadow[2] = isLight ? 0.22 : 0.32;
    }

    sceneBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.heroScene;
        sceneBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        stage.setScene(sc);
        const isLight = sc === 'editorial';
        stage.setDark(!isLight);
        applyHeroSceneChrome(isLight);
      });
    });

    // Custom photo upload for Hero
    const uploadInput = document.getElementById('hero-upload');
    if (uploadInput) {
      uploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          stage.setCustomImage(img);
          sceneBtns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
          applyHeroSceneChrome(false);
          URL.revokeObjectURL(url);
        };
        img.src = url;
      });
    }

    // Reset button
    const resetBtn = document.getElementById('hero-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        heroLensDrag.reset();
        heroPillDrag.reset();
      });
    }

    // Suppress unused warning
    void barSurf;
    return stage;
  }

  /* ========================================================================
     STAGE 2: OPTICAL PHYSICS LAB
     ======================================================================== */
  function initOpticsLab() {
    const stageEl = document.getElementById('lab-stage');
    if (!stageEl) return null;

    const stage = new Stage(stageEl, {
      scene: 'editorial',
      dark: false,
      overlayPainter: paintLabOverlay,
    });

    const lensEl = document.getElementById('lab-lens');
    const cardEl = document.getElementById('lab-squircle');

    const lensSurf = stage.register(lensEl, {
      preset: 'crystal',
      layer: 1,
      radius: 999,
      curve: 2.0,
      depth: 36,
      bend: 34,
      split: 1.0,
      zoom: 1.28,
      soft: 0.0,
      iridescence: 0.48,
      light: [1.7, 0.80, 16],
      shadow: [16, 28, 0.28],
    });

    const cardSurf = stage.register(cardEl, {
      preset: 'clear',
      layer: 1,
      radius: 46,
      curve: 4.0,
      depth: 32,
      bend: 28,
      split: 0.85,
      zoom: 1.12,
      soft: 0.35,
      iridescence: 0.42,
      light: [1.6, 0.76, 15],
      shadow: [16, 28, 0.28],
    });

    makeDraggable(lensEl, stageEl, lensSurf, { initX: -155, initY: 0, grabScale: 1.08 });
    makeDraggable(cardEl, stageEl, cardSurf, { initX: 155, initY: 0, grabScale: 1.05 });

    const sliders = {
      depth: document.getElementById('opt-depth'),
      bend: document.getElementById('opt-bend'),
      split: document.getElementById('opt-split'),
      zoom: document.getElementById('opt-zoom'),
      soft: document.getElementById('opt-soft'),
      curve: document.getElementById('opt-curve'),
      rim: document.getElementById('opt-rim'),
      irid: document.getElementById('opt-irid'),
    };
    const outs = {
      depth: document.getElementById('out-depth'),
      bend: document.getElementById('out-bend'),
      split: document.getElementById('out-split'),
      zoom: document.getElementById('out-zoom'),
      soft: document.getElementById('out-soft'),
      curve: document.getElementById('out-curve'),
      rim: document.getElementById('out-rim'),
      irid: document.getElementById('out-irid'),
    };
    const curveFormula = document.getElementById('lab-curve-label');

    function syncFromSliders() {
      const depth = parseFloat(sliders.depth.value);
      const bend = parseFloat(sliders.bend.value);
      const split = parseFloat(sliders.split.value);
      const zoom = parseFloat(sliders.zoom.value);
      const soft = parseFloat(sliders.soft.value);
      const curve = parseFloat(sliders.curve.value);
      const rim = parseFloat(sliders.rim.value);
      const irid = parseFloat(sliders.irid.value);

      outs.depth.textContent = `${depth.toFixed(0)}px`;
      outs.bend.textContent = `${bend.toFixed(0)}px`;
      outs.split.textContent = split.toFixed(2);
      outs.zoom.textContent = `${zoom.toFixed(2)}×`;
      outs.soft.textContent = soft.toFixed(1);
      outs.curve.textContent = curve.toFixed(1);
      outs.rim.textContent = rim.toFixed(2);
      outs.irid.textContent = irid.toFixed(2);

      if (curveFormula) {
        const tag = curve <= 2.15 ? 'Circle (CSS round)' : curve >= 3.7 && curve <= 4.3 ? 'Apple Squircle' : `Superellipse`;
        curveFormula.textContent = `|x|^${curve.toFixed(1)} + |y|^${curve.toFixed(1)} = 1 · ${tag}`;
      }

      for (const s of [lensSurf, cardSurf]) {
        s.depth = depth;
        s.bend = bend;
        s.split = split;
        s.soft = soft;
        s.light[1] = rim;
        s.iridescence = irid;
      }
      lensSurf.zoom = zoom;
      cardSurf.zoom = 1 + (zoom - 1) * 0.55;
      cardSurf.curve = curve;
    }

    Object.values(sliders).forEach((el) => el && el.addEventListener('input', syncFromSliders));

    // Lab presets
    const LAB_PRESETS = {
      appleClear:    { depth: 24, bend: 24, split: 0.55, zoom: 1.12, soft: 0.3, curve: 4.0, rim: 0.72, irid: 0.30, tint: [1, 1, 1, 0.06] },
      thickCrystal:  { depth: 46, bend: 44, split: 1.25, zoom: 1.38, soft: 0.0, curve: 3.8, rim: 0.88, irid: 0.65, tint: [0.94, 0.98, 1, 0.04] },
      frostedVelvet: { depth: 26, bend: 16, split: 0.22, zoom: 1.04, soft: 3.1, curve: 4.0, rim: 0.58, irid: 0.12, tint: [1, 1, 1, 0.18] },
      prismJewel:    { depth: 44, bend: 42, split: 2.05, zoom: 1.32, soft: 0.0, curve: 5.2, rim: 0.92, irid: 0.95, tint: [0.9, 0.96, 1, 0.05] },
      waterDroplet:  { depth: 56, bend: 50, split: 0.85, zoom: 1.56, soft: 0.0, curve: 2.0, rim: 0.85, irid: 0.40, tint: [0.95, 0.99, 1, 0.02] },
      concaveLens:   { depth: 38, bend: -26, split: 0.90, zoom: 0.82, soft: 0.0, curve: 4.0, rim: 0.78, irid: 0.45, tint: [0.85, 0.94, 1, 0.06] },
    };

    const presetBtns = document.querySelectorAll('[data-lab-preset]');
    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = LAB_PRESETS[btn.dataset.labPreset];
        if (!p) return;
        presetBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        sliders.depth.value = p.depth;
        sliders.bend.value = p.bend;
        sliders.split.value = p.split;
        sliders.zoom.value = p.zoom;
        sliders.soft.value = p.soft;
        sliders.curve.value = p.curve;
        sliders.rim.value = p.rim;
        sliders.irid.value = p.irid;
        lensSurf.tint = [...p.tint];
        cardSurf.tint = [...p.tint];
        syncFromSliders();
      });
    });

    // Tint chips
    const TINTS = {
      clear:    [1, 1, 1, 0.05],
      ice:      [0.45, 0.82, 1.0, 0.20],
      amber:    [1.0, 0.68, 0.22, 0.22],
      rose:     [0.98, 0.30, 0.56, 0.22],
      emerald:  [0.16, 0.84, 0.62, 0.20],
      obsidian: [0.05, 0.07, 0.12, 0.38],
    };
    const tintBtns = document.querySelectorAll('[data-lab-tint]');
    tintBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = TINTS[btn.dataset.labTint];
        if (!t) return;
        tintBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        lensSurf.tint = [...t];
        cardSurf.tint = [...t];
      });
    });

    // Lab backdrop selector
    const bgBtns = document.querySelectorAll('[data-lab-scene]');
    bgBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.labScene;
        bgBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (sc === 'editorial-light') {
          stage.setScene('editorial');
          stage.setDark(false);
        } else if (sc === 'editorial-dark') {
          stage.setScene('editorial');
          stage.setDark(true);
        } else {
          stage.setScene(sc);
          stage.setDark(true);
        }
      });
    });

    syncFromSliders();
    return stage;
  }

  /* ========================================================================
     STAGE 3: INTERACTIVE LIQUID CONTROLS SUITE (Glisse Signature Gallery)
     ======================================================================== */
  function initControlsStage() {
    const stageEl = document.getElementById('controls-stage');
    if (!stageEl) return null;

    const stage = new Stage(stageEl, {
      scene: 'sonoma',
      dark: true,
    });

    // Scene switcher for controls showcase
    const ctrlSceneBtns = document.querySelectorAll('[data-ctrl-scene]');
    ctrlSceneBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.ctrlScene;
        ctrlSceneBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (sc === 'editorial') {
          stage.setScene('editorial');
          stage.setDark(false);
          stageEl.classList.add('is-light-scene');
        } else {
          stage.setScene(sc);
          stage.setDark(true);
          stageEl.classList.remove('is-light-scene');
        }
      });
    });

    // Register outer card containers FIRST in Layer 0 so child controls draw cleanly on top!
    stageEl.querySelectorAll('.lg-ctrl-card').forEach((card) => {
      stage.register(card, {
        preset: 'darkGlass',
        layer: 0,
        radius: 26,
        curve: 4.0,
        depth: 22,
        bend: 16,
        split: 0.30,
        soft: 2.35,
        tint: [0.06, 0.08, 0.14, 0.24],
        light: [1.4, 0.56, 13],
        shadow: [14, 28, 0.28],
      });
    });

    /* --- A. Refracting Tab Bar (press & drag lifts into crystal refracting lens!) --- */
    const tabBarEl = document.getElementById('lg-tab-bar');
    const tabLensEl = document.getElementById('lg-tab-lens');
    const tabBtns = Array.from(tabBarEl.querySelectorAll('.lg-tab-item'));
    const tabStatus = document.getElementById('lg-tab-status');

    stage.register(tabBarEl, {
      preset: 'frosted',
      layer: 0,
      radius: 999,
      curve: 3.6,
      depth: 18,
      bend: 16,
      split: 0.32,
      soft: 2.1,
      tint: [0.08, 0.1, 0.16, 0.28],
      shadow: [12, 24, 0.28],
    });

    const tabLensSurf = stage.register(tabLensEl, {
      preset: 'clear',
      layer: 1,
      radius: 999,
      curve: 3.6,
      depth: 16,
      bend: 16,
      split: 0.36,
      zoom: 1.05,
      soft: 0.9,
      tint: [1, 1, 1, 0.18],
      light: [1.5, 0.78, 12],
      iridescence: 0.32,
      shadow: [4, 12, 0.22],
    });

    let activeTabIdx = 0;
    const tabX = new Spring(0, 320, 26);
    const tabW = new Spring(90, 320, 26);
    const tabScale = new Spring(1, 340, 22);
    const tabStretch = new Spring(1, 280, 18);
    let tabDragging = false;
    let tabDragLastX = 0;
    let tabLastTime = performance.now();

    function getTabTargetRect(idx) {
      const btn = tabBtns[idx];
      return {
        x: btn.offsetLeft,
        w: btn.offsetWidth,
      };
    }

    function selectTab(idx, immediate = false) {
      activeTabIdx = clamp(idx, 0, tabBtns.length - 1);
      tabBtns.forEach((b, i) => b.setAttribute('aria-selected', String(i === activeTabIdx)));
      const { x, w } = getTabTargetRect(activeTabIdx);
      if (immediate) {
        tabX.snap(x);
        tabW.snap(w);
      } else {
        tabX.target = x;
        tabW.target = w;
      }
      if (tabStatus) tabStatus.textContent = tabBtns[activeTabIdx].dataset.tabLabel;
    }

    // Initialize after layout
    selectTab(0, true);
    requestAnimationFrame(() => selectTab(0, true));
    window.addEventListener('resize', () => selectTab(activeTabIdx, true));

    tabBarEl.addEventListener('pointerdown', (e) => {
      const barR = tabBarEl.getBoundingClientRect();
      const relX = e.clientX - barR.left;
      tabDragging = true;
      tabDragLastX = e.clientX;
      tabBarEl.setPointerCapture(e.pointerId);
      tabScale.target = 1.13;
      // Switch lens into pure transparent high-refraction crystal mode while dragging!
      Object.assign(tabLensSurf, {
        soft: 0.0,
        bend: 26,
        split: 0.95,
        zoom: 1.18,
        tint: [1, 1, 1, 0.05],
        iridescence: 0.65,
        light: [1.7, 0.9, 14],
        shadow: [10, 20, 0.30],
      });
      tabLensSurf.pressBoost = 1;

      const idx = clamp(Math.floor((relX / Math.max(barR.width, 1)) * tabBtns.length), 0, tabBtns.length - 1);
      selectTab(idx);
    });

    tabBarEl.addEventListener('pointermove', (e) => {
      if (!tabDragging) return;
      const barR = tabBarEl.getBoundingClientRect();
      const relX = e.clientX - barR.left;
      const dx = e.clientX - tabDragLastX;
      tabDragLastX = e.clientX;
      const lw = tabW.value;
      tabX.target = clamp(relX - lw * 0.5, 4, barR.width - lw - 4);
      tabStretch.target = clamp(1 + Math.abs(dx) * 0.014, 1, 1.20);

      const idx = clamp(Math.floor((relX / Math.max(barR.width, 1)) * tabBtns.length), 0, tabBtns.length - 1);
      if (idx !== activeTabIdx) {
        activeTabIdx = idx;
        tabBtns.forEach((b, i) => b.setAttribute('aria-selected', String(i === activeTabIdx)));
        if (tabStatus) tabStatus.textContent = tabBtns[activeTabIdx].dataset.tabLabel;
      }
    });

    function releaseTab() {
      if (!tabDragging) return;
      tabDragging = false;
      tabScale.target = 1.0;
      tabStretch.target = 1.0;
      tabLensSurf.pressBoost = 0;
      // Return to calm frosted liquid pill
      Object.assign(tabLensSurf, {
        soft: 1.1,
        bend: 14,
        split: 0.28,
        zoom: 1.04,
        tint: [1, 1, 1, 0.16],
        iridescence: 0.25,
        light: [1.5, 0.72, 12],
        shadow: [4, 12, 0.20],
      });
      selectTab(activeTabIdx);
    }
    tabBarEl.addEventListener('pointerup', releaseTab);
    tabBarEl.addEventListener('pointercancel', releaseTab);

    (function animateTabBar(now) {
      const dt = (now - tabLastTime) * 0.001;
      tabLastTime = now;
      if (!tabDragging) tabStretch.target = 1;
      const x = tabX.step(dt);
      const w = tabW.step(dt);
      const sc = tabScale.step(dt);
      const st = tabStretch.step(dt);
      tabLensEl.style.width = `${w.toFixed(1)}px`;
      tabLensEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(${(sc * st).toFixed(4)}, ${(sc / Math.sqrt(st)).toFixed(4)})`;
      requestAnimationFrame(animateTabBar);
    })(performance.now());

    /* --- B. Segmented Control --- */
    const segEl = document.getElementById('lg-segmented');
    const segPillEl = document.getElementById('lg-seg-pill');
    const segBtns = Array.from(segEl.querySelectorAll('button'));
    stage.register(segEl, {
      preset: 'frosted',
      layer: 0,
      radius: 999,
      soft: 2.0,
      tint: [0.06, 0.08, 0.14, 0.26],
      shadow: [8, 18, 0.22],
    });
    stage.register(segPillEl, {
      preset: 'clear',
      layer: 1,
      radius: 999,
      depth: 12,
      bend: 12,
      split: 0.30,
      soft: 0.75,
      tint: [1, 1, 1, 0.18],
      shadow: [4, 10, 0.18],
    });
    let segIdx = 0;
    function updateSeg(immediate = false) {
      const btn = segBtns[segIdx];
      if (immediate) segPillEl.style.transition = 'none';
      segPillEl.style.width = `${btn.offsetWidth}px`;
      segPillEl.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
      if (immediate) {
        void segPillEl.offsetWidth;
        segPillEl.style.transition = '';
      }
      segBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === segIdx)));
    }
    segBtns.forEach((btn, i) => btn.addEventListener('click', () => { segIdx = i; updateSeg(false); }));
    updateSeg(true);
    requestAnimationFrame(() => updateSeg(true));
    window.addEventListener('resize', () => updateSeg(true));

    /* --- C. Liquid Droplet Switches --- */
    stageEl.querySelectorAll('.lg-switch').forEach((sw) => {
      const thumb = sw.querySelector('.lg-switch-thumb');
      const trackSurf = stage.register(sw, {
        preset: 'clear',
        layer: 0,
        radius: 999,
        depth: 10,
        bend: 8,
        split: 0.15,
        soft: 1.4,
        tint: [0.12, 0.80, 0.50, 0.65],
        light: [1.3, 0.50, 8],
        shadow: [4, 10, 0.18],
      });

      function syncTrack() {
        const checked = sw.getAttribute('aria-checked') === 'true';
        trackSurf.tint = checked ? [0.10, 0.78, 0.48, 0.74] : [1, 1, 1, 0.18];
      }
      syncTrack();

      const thumbSurf = stage.register(thumb, {
        preset: 'clear',
        layer: 1,
        radius: 999,
        depth: 12,
        bend: 12,
        split: 0.25,
        zoom: 1.06,
        soft: 0.25,
        tint: [1, 1, 1, 0.88],
        light: [1.5, 0.82, 10],
        shadow: [4, 10, 0.26],
      });

      function setDropletMode(active) {
        if (active) {
          // Turn opaque white thumb into a pure transparent magnifying water droplet!
          Object.assign(thumbSurf, {
            soft: 0.0,
            bend: 22,
            split: 0.92,
            zoom: 1.28,
            tint: [1, 1, 1, 0.08],
            iridescence: 0.70,
            light: [1.6, 0.94, 12],
          });
          sw.classList.add('is-pressed');
        } else {
          Object.assign(thumbSurf, {
            soft: 0.25,
            bend: 12,
            split: 0.25,
            zoom: 1.06,
            tint: [1, 1, 1, 0.88],
            iridescence: 0.18,
            light: [1.5, 0.80, 10],
          });
          sw.classList.remove('is-pressed');
        }
      }

      sw.addEventListener('pointerdown', () => setDropletMode(true));
      sw.addEventListener('pointerup', () => setDropletMode(false));
      sw.addEventListener('pointerleave', () => setDropletMode(false));
      sw.addEventListener('click', () => {
        const next = sw.getAttribute('aria-checked') !== 'true';
        sw.setAttribute('aria-checked', String(next));
        syncTrack();
      });
    });

    /* --- D. Elastic Liquid Glass Sliders --- */
    stageEl.querySelectorAll('.lg-slider').forEach((slider) => {
      const track = slider.querySelector('.lg-slider-track');
      const fill = slider.querySelector('.lg-slider-fill');
      const thumb = slider.querySelector('.lg-slider-thumb');
      const out = document.getElementById(slider.dataset.output);
      let val = parseFloat(slider.dataset.value || '50');

      stage.register(track, {
        preset: 'clear',
        layer: 0,
        radius: 999,
        depth: 4,
        bend: 4,
        split: 0,
        soft: 1.2,
        tint: [1, 1, 1, 0.20],
        light: [1.0, 0.35, 4],
        shadow: [2, 6, 0.12],
      });
      stage.register(fill, {
        preset: 'clear',
        layer: 0,
        radius: 999,
        depth: 4,
        bend: 4,
        split: 0,
        soft: 0.4,
        tint: [0.22, 0.68, 1.0, 0.84],
        light: [1.0, 0.45, 4],
        shadow: [0, 0, 0],
      });

      const thumbSurf = stage.register(thumb, {
        preset: 'clear',
        layer: 1,
        radius: 999,
        depth: 14,
        bend: 14,
        split: 0.38,
        zoom: 1.08,
        soft: 0.30,
        tint: [1, 1, 1, 0.86],
        light: [1.5, 0.82, 10],
        shadow: [5, 12, 0.28],
      });

      function renderVal() {
        fill.style.width = `${val}%`;
        thumb.style.left = `${val}%`;
        if (out) out.textContent = `${Math.round(val)}%`;
      }
      renderVal();

      let dragging = false;
      function updateFromPointer(e) {
        const r = slider.getBoundingClientRect();
        val = clamp(((e.clientX - r.left) / Math.max(r.width, 1)) * 100, 0, 100);
        renderVal();
      }
      slider.addEventListener('pointerdown', (e) => {
        dragging = true;
        slider.setPointerCapture(e.pointerId);
        slider.classList.add('is-dragging');
        Object.assign(thumbSurf, {
          soft: 0.0,
          bend: 22,
          split: 0.92,
          zoom: 1.24,
          tint: [1, 1, 1, 0.06],
          iridescence: 0.60,
        });
        updateFromPointer(e);
      });
      slider.addEventListener('pointermove', (e) => {
        if (dragging) updateFromPointer(e);
      });
      function release() {
        if (!dragging) return;
        dragging = false;
        slider.classList.remove('is-dragging');
        Object.assign(thumbSurf, {
          soft: 0.35,
          bend: 12,
          split: 0.32,
          zoom: 1.05,
          tint: [1, 1, 1, 0.84],
          iridescence: 0.18,
        });
      }
      slider.addEventListener('pointerup', release);
      slider.addEventListener('pointercancel', release);
    });

    /* --- E. Glass Buttons & Floating Popover / Context Menu --- */
    stageEl.querySelectorAll('.lg-btn').forEach((btn) => {
      const variant = btn.dataset.variant || 'clear';
      let cfg = { preset: 'clear', layer: 0, radius: 999, depth: 18, bend: 19, split: 0.48, soft: 1.05, tint: [1, 1, 1, 0.16], light: [1.5, 0.74, 12], shadow: [8, 16, 0.24] };
      if (variant === 'accent') cfg.tint = [0.10, 0.52, 1.0, 0.42];
      else if (variant === 'destructive') cfg.tint = [0.95, 0.22, 0.28, 0.42];
      else if (variant === 'icon') { cfg.depth = 16; cfg.bend = 22; cfg.split = 0.58; cfg.soft = 0.75; }

      const surf = stage.register(btn, cfg);
      btn.addEventListener('pointerdown', () => { surf.pressBoost = 1.2; btn.classList.add('is-pressed'); });
      const up = () => { surf.pressBoost = 0; btn.classList.remove('is-pressed'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
    });

    // Interactive Popover & Context Menu (Layer 1 — refracts buttons & cards underneath!)
    const menuEl = document.getElementById('lg-context-menu');
    const menuTrigger = document.getElementById('lg-menu-trigger');
    const menuSurf = stage.register(menuEl, {
      preset: 'frosted',
      layer: 1,
      radius: 22,
      curve: 4.0,
      depth: 24,
      bend: 22,
      split: 0.52,
      zoom: 1.04,
      soft: 2.35,
      tint: [0.09, 0.11, 0.17, 0.36],
      light: [1.5, 0.68, 14],
      iridescence: 0.30,
      shadow: [18, 34, 0.42],
      opacity: 0,
    });
    menuSurf.hidden = true;

    let menuOpen = false;
    function openMenuAt(x, y) {
      const r = stageEl.getBoundingClientRect();
      const mw = 216;
      const mh = 228;
      const clampedX = clamp(x, 14, Math.max(14, r.width - mw - 14));
      const clampedY = clamp(y, 14, Math.max(14, r.height - mh - 14));
      menuEl.style.left = `${clampedX}px`;
      menuEl.style.top = `${clampedY}px`;
      menuEl.classList.add('is-open');
      menuSurf.hidden = false;
      menuSurf.opacity = 1;
      menuOpen = true;
    }

    function closeMenu() {
      if (!menuOpen) return;
      menuEl.classList.remove('is-open');
      menuSurf.opacity = 0;
      menuSurf.hidden = true;
      menuOpen = false;
    }

    if (menuTrigger) {
      menuTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menuOpen) { closeMenu(); return; }
        const sr = stageEl.getBoundingClientRect();
        const br = menuTrigger.getBoundingClientRect();
        openMenuAt(br.left - sr.left, br.bottom - sr.top + 10);
      });
    }

    stageEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const sr = stageEl.getBoundingClientRect();
      openMenuAt(e.clientX - sr.left, e.clientY - sr.top);
    });

    menuEl.querySelectorAll('button').forEach((item) => {
      item.addEventListener('click', () => {
        const toast = document.getElementById('lg-menu-toast');
        if (toast) {
          toast.textContent = `Executed: ${item.dataset.action}`;
          toast.classList.add('is-visible');
          clearTimeout(toast._t);
          toast._t = setTimeout(() => toast.classList.remove('is-visible'), 2000);
        }
        closeMenu();
      });
    });

    document.addEventListener('pointerdown', (e) => {
      if (menuOpen && !menuEl.contains(e.target) && e.target !== menuTrigger) {
        closeMenu();
      }
    });

    return stage;
  }

  /* ========================================================================
     STAGE 4: ACTIONS, INPUTS & SELECTION (Inspired by Liquid Glass UI)
     ======================================================================== */
  function initKitStage() {
    const stageEl = document.getElementById('kit-stage');
    if (!stageEl) return null;

    const stage = new Stage(stageEl, {
      scene: 'ventura',
      dark: true,
    });

    const cardSurfs = [];
    stageEl.querySelectorAll('.lg-ctrl-card').forEach((card) => {
      cardSurfs.push(stage.register(card, {
        preset: 'darkGlass',
        layer: 0,
        order: 0,
        radius: 26,
        curve: 4.0,
        depth: 22,
        bend: 16,
        split: 0.30,
        soft: 2.35,
        tint: [0.06, 0.08, 0.14, 0.24],
        light: [1.4, 0.56, 13],
        shadow: [14, 28, 0.28],
      }));
    });

    // Scene switcher
    const sceneBtns = document.querySelectorAll('[data-kit-scene]');
    sceneBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.kitScene;
        sceneBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        const isLight = sc === 'editorial';
        stage.setScene(sc);
        stage.setDark(!isLight);
        stageEl.classList.toggle('is-light-scene', isLight);
        cardSurfs.forEach((s) => {
          s.tint = isLight ? [1, 1, 1, 0.34] : [0.06, 0.08, 0.14, 0.24];
        });
      });
    });

    function setLetterSwap(el, text) {
      if (!el) return;
      el.innerHTML = '';
      Array.from(text).forEach((ch, idx) => {
        const span = document.createElement('span');
        span.className = 'lg-letter';
        span.style.setProperty('--c', idx);
        span.textContent = ch === ' ' ? '\u00A0' : ch;
        el.appendChild(span);
      });
    }

    /* --- 1. Action Button (Merge Droplet + Async States + Letter Swap) --- */
    const actionCluster = document.getElementById('lg-action-cluster');
    const actionBtn = document.getElementById('lg-action-btn');
    const actionDroplet = document.getElementById('lg-action-droplet');
    const actionLabel = document.getElementById('lg-action-label');
    const actionIcon = document.getElementById('lg-action-icon');
    const actionHint = document.getElementById('lg-action-hint');
    const actionFailToggle = document.getElementById('lg-action-fail-toggle');
    const actionReset = document.getElementById('lg-action-reset');

    const actionMainSurf = stage.register(actionBtn, {
      preset: 'clear',
      layer: 1,
      order: 2,
      radius: 999,
      depth: 18,
      bend: 20,
      split: 0.48,
      soft: 0.85,
      tint: [0.06, 0.48, 1.0, 0.54],
      light: [1.6, 0.80, 14],
      iridescence: 0.36,
      shadow: [10, 20, 0.28],
    });
    const actionDropSurf = stage.register(actionDroplet, {
      preset: 'clear',
      layer: 1,
      order: 1,
      radius: 999,
      depth: 16,
      bend: 22,
      split: 0.62,
      zoom: 1.12,
      soft: 0.45,
      tint: [0.06, 0.48, 1.0, 0.50],
      light: [1.6, 0.84, 12],
      iridescence: 0.48,
      shadow: [10, 18, 0.26],
    });

    let actionState = 'idle';
    let actionFailMode = false;
    let actionTimer = null;

    if (actionFailToggle) {
      actionFailToggle.addEventListener('click', () => {
        actionFailMode = !actionFailMode;
        actionFailToggle.setAttribute('aria-pressed', String(actionFailMode));
      });
    }

    function resetActionButton() {
      clearTimeout(actionTimer);
      actionState = 'idle';
      actionCluster.dataset.state = 'idle';
      actionIcon.innerHTML = '';
      setLetterSwap(actionLabel, 'Publish Release');
      actionMainSurf.tint = [0.06, 0.48, 1.0, 0.54];
      actionMainSurf.pressBoost = 0;
      actionDropSurf.hidden = false;
      actionDropSurf.opacity = 1;
      if (actionHint) actionHint.textContent = '点击触发水滴融合';
    }

    function triggerActionButton() {
      if (actionState === 'loading' || actionState === 'done') return;
      actionState = 'loading';
      actionCluster.dataset.state = 'loading';
      actionDropSurf.opacity = 0;
      actionMainSurf.tint = [0.06, 0.48, 1.0, 0.58];
      actionMainSurf.pressBoost = 0.9;
      actionIcon.innerHTML = '<span class="spinner-ring" aria-hidden="true"></span>';
      setLetterSwap(actionLabel, 'Publishing…');
      if (actionHint) actionHint.textContent = '水滴融进主胶囊，等待异步提交…';

      actionTimer = setTimeout(() => {
        if (actionFailMode) {
          actionState = 'error';
          actionCluster.dataset.state = 'idle';
          actionDropSurf.opacity = 1;
          actionMainSurf.tint = [0.92, 0.20, 0.28, 0.58];
          actionMainSurf.pressBoost = 0;
          actionIcon.innerHTML = '';
          setLetterSwap(actionLabel, 'Retry Publish');
          actionCluster.classList.remove('is-shaking');
          void actionCluster.offsetWidth;
          actionCluster.classList.add('is-shaking');
          if (actionHint) actionHint.textContent = '提交失败 · 按钮抖动并保持可重试';
        } else {
          actionState = 'done';
          actionCluster.dataset.state = 'done';
          actionMainSurf.tint = [0.08, 0.74, 0.48, 0.56];
          actionMainSurf.pressBoost = 1.45;
          setTimeout(() => { actionMainSurf.pressBoost = 0; }, 380);
          actionIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="lg-draw-check" d="M5 12.5 10 17.5 19 7.5"/></svg>';
          setLetterSwap(actionLabel, 'Published');
          if (actionHint) actionHint.textContent = '已融合定格为完成态 · 伴随光学波纹';
          // Send a subtle blue optical wave across the stage from the button!
          const sr = stageEl.getBoundingClientRect();
          const br = actionBtn.getBoundingClientRect();
          stage.triggerSweep({
            x: br.left - sr.left + br.width * 0.5,
            y: br.top - sr.top + br.height * 0.5,
            color: [0.16, 0.62, 1.0],
            duration: 820,
          });
        }
      }, 1050);
    }

    actionBtn.addEventListener('click', triggerActionButton);
    actionDroplet.addEventListener('click', triggerActionButton);
    if (actionReset) actionReset.addEventListener('click', resetActionButton);

    /* --- 2. Slide to Confirm (Crystal Lens Thumb + Flick Velocity) --- */
    const slideTrack = document.getElementById('lg-slide-confirm');
    const slideThumb = document.getElementById('lg-slide-thumb');
    const slideFill = document.getElementById('lg-slide-fill');
    const slideLabel = document.getElementById('lg-slide-label');
    const slideReset = document.getElementById('lg-slide-reset');

    stage.register(slideTrack, {
      preset: 'frosted',
      layer: 0,
      order: 2,
      radius: 999,
      depth: 16,
      bend: 14,
      split: 0.28,
      soft: 2.0,
      tint: [0.06, 0.08, 0.14, 0.30],
      light: [1.3, 0.55, 11],
      shadow: [8, 18, 0.24],
    });
    const slideThumbSurf = stage.register(slideThumb, {
      preset: 'clear',
      layer: 1,
      order: 4,
      radius: 999,
      depth: 16,
      bend: 14,
      split: 0.32,
      zoom: 1.06,
      soft: 0.25,
      tint: [1, 1, 1, 0.88],
      light: [1.6, 0.84, 12],
      iridescence: 0.24,
      shadow: [5, 14, 0.28],
    });

    const slideX = new Spring(0, 320, 26);
    let slideDragging = false;
    let slideConfirmed = false;
    let slideStartX = 0;
    let slideStartVal = 0;
    let slideLastX = 0;
    let slideLastTime = performance.now();
    let slideVelocityPxMs = 0;

    function getSlideMaxX() {
      const tw = slideTrack.clientWidth || 260;
      const thumbW = slideDragging ? 68 : 56;
      return Math.max(20, tw - thumbW - 10);
    }

    function setSlideCrystal(active) {
      if (active) {
        Object.assign(slideThumbSurf, {
          soft: 0.0,
          bend: 24,
          split: 0.96,
          zoom: 1.24,
          tint: [1, 1, 1, 0.08],
          iridescence: 0.72,
          light: [1.7, 0.94, 14],
        });
      } else if (slideConfirmed) {
        Object.assign(slideThumbSurf, {
          soft: 0.35,
          bend: 18,
          split: 0.42,
          zoom: 1.08,
          tint: [0.10, 0.78, 0.50, 0.74],
          iridescence: 0.35,
          light: [1.6, 0.88, 12],
        });
      } else {
        Object.assign(slideThumbSurf, {
          soft: 0.25,
          bend: 14,
          split: 0.32,
          zoom: 1.06,
          tint: [1, 1, 1, 0.88],
          iridescence: 0.24,
          light: [1.6, 0.84, 12],
        });
      }
    }

    function confirmSlide() {
      if (slideConfirmed) return;
      slideConfirmed = true;
      slideDragging = false;
      slideTrack.classList.remove('is-dragging');
      slideTrack.classList.add('is-confirmed');
      slideX.target = getSlideMaxX();
      slideLabel.textContent = 'Confirmed · 已通过滑动确认';
      slideTrack.setAttribute('aria-valuenow', '100');
      setSlideCrystal(false);
      slideThumbSurf.pressBoost = 1.4;
      setTimeout(() => { slideThumbSurf.pressBoost = 0; }, 320);
    }

    function resetSlide() {
      slideConfirmed = false;
      slideDragging = false;
      slideTrack.classList.remove('is-dragging', 'is-confirmed');
      slideX.target = 0;
      slideLabel.textContent = 'Slide to confirm · 滑动或轻甩确认';
      slideTrack.setAttribute('aria-valuenow', '0');
      setSlideCrystal(false);
    }

    slideTrack.addEventListener('pointerdown', (e) => {
      if (slideConfirmed) return;
      slideDragging = true;
      slideTrack.setPointerCapture(e.pointerId);
      slideTrack.classList.add('is-dragging');
      slideStartX = slideLastX = e.clientX;
      slideStartVal = slideX.value;
      slideVelocityPxMs = 0;
      slideLastTime = performance.now();
      setSlideCrystal(true);
    });

    slideTrack.addEventListener('pointermove', (e) => {
      if (!slideDragging || slideConfirmed) return;
      const now = performance.now();
      const dtMs = Math.max(1, now - slideLastTime);
      slideVelocityPxMs = slideVelocityPxMs * 0.5 + ((e.clientX - slideLastX) / dtMs) * 0.5;
      slideLastX = e.clientX;
      slideLastTime = now;

      const maxX = getSlideMaxX();
      const next = clamp(slideStartVal + (e.clientX - slideStartX), 0, maxX);
      slideX.target = next;
      const pct = Math.round((next / maxX) * 100);
      slideTrack.setAttribute('aria-valuenow', String(pct));
      if (next >= maxX * 0.93) {
        confirmSlide();
      }
    });

    function releaseSlide() {
      if (!slideDragging || slideConfirmed) return;
      const maxX = getSlideMaxX();
      if (slideX.target >= maxX * 0.82 || (slideX.target >= maxX * 0.48 && slideVelocityPxMs >= 0.55)) {
        confirmSlide();
      } else {
        slideDragging = false;
        slideTrack.classList.remove('is-dragging');
        slideX.target = 0;
        slideTrack.setAttribute('aria-valuenow', '0');
        setSlideCrystal(false);
      }
    }
    slideTrack.addEventListener('pointerup', releaseSlide);
    slideTrack.addEventListener('pointercancel', releaseSlide);
    slideTrack.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (slideConfirmed) resetSlide();
        else confirmSlide();
      }
    });
    if (slideReset) slideReset.addEventListener('click', resetSlide);

    let slideAnimLast = performance.now();
    (function tickSlide(now) {
      const dt = (now - slideAnimLast) * 0.001;
      slideAnimLast = now;
      const maxX = getSlideMaxX();
      if (slideConfirmed) slideX.target = maxX;
      const x = clamp(slideX.step(dt), 0, maxX);
      slideThumb.style.transform = `translate3d(${x.toFixed(2)}px, -50%, 0)`;
      slideFill.style.width = `${(x + (slideDragging ? 68 : 56)).toFixed(1)}px`;
      if (!slideConfirmed) {
        slideLabel.style.opacity = String(clamp(1 - (x / maxX) * 1.15, 0.15, 1));
      } else {
        slideLabel.style.opacity = '1';
      }
      requestAnimationFrame(tickSlide);
    })(performance.now());

    /* --- 3. Button Group (Shared Lens + Hover Reveal) --- */
    const btnGroup = document.getElementById('lg-btn-group');
    const groupStatus = document.getElementById('lg-group-status');
    const groupItems = Array.from(btnGroup.querySelectorAll('.lg-group-item'));
    const groupSurf = stage.register(btnGroup, {
      preset: 'clear',
      layer: 1,
      order: 2,
      radius: 999,
      depth: 18,
      bend: 20,
      split: 0.48,
      zoom: 1.06,
      soft: 0.85,
      tint: [1, 1, 1, 0.15],
      light: [1.5, 0.78, 13],
      iridescence: 0.36,
      shadow: [10, 20, 0.24],
    });
    groupItems.forEach((item, idx) => {
      item.addEventListener('click', () => {
        groupItems.forEach((b) => b.setAttribute('aria-pressed', String(b === item)));
        groupSurf.pressBoost = 1.1;
        setTimeout(() => { groupSurf.pressBoost = 0; }, 190);
        if (groupStatus) groupStatus.textContent = `Selected: ${item.dataset.groupAction} · 共享透镜`;
      });
      item.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          groupItems[(idx + 1) % groupItems.length].focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          groupItems[(idx - 1 + groupItems.length) % groupItems.length].focus();
        }
      });
    });

    /* --- 4. Clear-Cap Glass Checkboxes --- */
    stageEl.querySelectorAll('.lg-checkbox').forEach((cb) => {
      const cap = cb.querySelector('.lg-checkbox-cap');
      const capSurf = stage.register(cap, {
        preset: 'clear',
        layer: 1,
        order: 3,
        radius: 9,
        curve: 3.6,
        depth: 10,
        bend: 14,
        split: 0.52,
        zoom: 1.15,
        soft: 0.0,
        tint: [1, 1, 1, 0.06],
        light: [1.5, 0.86, 8],
        iridescence: 0.48,
        shadow: [3, 8, 0.22],
      });
      const press = () => {
        cb.classList.add('is-pressed');
        capSurf.zoom = 1.32;
        capSurf.bend = 22;
        capSurf.pressBoost = 1.0;
      };
      const release = () => {
        cb.classList.remove('is-pressed');
        capSurf.zoom = 1.15;
        capSurf.bend = 14;
        capSurf.pressBoost = 0;
      };
      cb.addEventListener('pointerdown', press);
      cb.addEventListener('pointerup', release);
      cb.addEventListener('pointerleave', release);
      cb.addEventListener('click', () => {
        const next = cb.getAttribute('aria-checked') !== 'true';
        cb.setAttribute('aria-checked', String(next));
      });
    });

    /* --- 5. Marquee Lens Badges --- */
    const BADGE_TINTS = {
      clear:   [1, 1, 1, 0.14],
      blue:    [0.10, 0.52, 1.0, 0.36],
      emerald: [0.10, 0.78, 0.52, 0.34],
      rose:    [0.96, 0.26, 0.48, 0.36],
    };
    stageEl.querySelectorAll('.lg-badge').forEach((badge) => {
      const tint = BADGE_TINTS[badge.dataset.badgeTint] || BADGE_TINTS.clear;
      stage.register(badge, {
        preset: 'clear',
        layer: 1,
        order: 2,
        radius: 999,
        depth: 12,
        bend: 16,
        split: 0.58,
        zoom: 1.10,
        soft: 0.25,
        tint,
        light: [1.4, 0.76, 8],
        iridescence: 0.42,
        shadow: [4, 10, 0.20],
      });
    });

    /* --- 6. Glass Input (Pinching Clear Droplet & Validation Shake) --- */
    const inputRow = document.getElementById('lg-input-row');
    const inputShell = document.getElementById('lg-input-shell');
    const emailInput = document.getElementById('lg-email-input');
    const inputClear = document.getElementById('lg-input-clear');
    const inputSubmit = document.getElementById('lg-input-submit');
    const inputFeedback = document.getElementById('lg-input-feedback');

    const inputShellSurf = stage.register(inputShell, {
      preset: 'frosted',
      layer: 0,
      order: 2,
      radius: 999,
      depth: 16,
      bend: 14,
      split: 0.26,
      soft: 2.2,
      tint: [0.06, 0.08, 0.14, 0.28],
      light: [1.3, 0.58, 10],
      shadow: [8, 16, 0.22],
    });
    const clearDropSurf = stage.register(inputClear, {
      preset: 'clear',
      layer: 1,
      order: 3,
      radius: 999,
      depth: 12,
      bend: 18,
      split: 0.52,
      zoom: 1.14,
      soft: 0.35,
      tint: [1, 1, 1, 0.18],
      light: [1.5, 0.82, 10],
      shadow: [5, 12, 0.22],
    });

    function syncInputDroplet() {
      const hasVal = emailInput.value.length > 0;
      inputRow.dataset.hasValue = String(hasVal);
      clearDropSurf.opacity = hasVal ? 1 : 0;
    }
    syncInputDroplet();

    emailInput.addEventListener('input', () => {
      syncInputDroplet();
      inputFeedback.classList.remove('is-shown', 'is-error', 'is-ok');
      inputShellSurf.tint = [0.06, 0.08, 0.14, 0.28];
    });

    inputClear.addEventListener('click', () => {
      emailInput.value = '';
      syncInputDroplet();
      inputFeedback.classList.remove('is-shown', 'is-error', 'is-ok');
      inputShellSurf.tint = [0.06, 0.08, 0.14, 0.28];
      emailInput.focus();
    });

    function validateInput() {
      const val = emailInput.value.trim();
      const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
      inputFeedback.classList.remove('is-error', 'is-ok');
      if (!ok) {
        inputRow.classList.remove('is-shaking');
        void inputRow.offsetWidth;
        inputRow.classList.add('is-shaking');
        inputShellSurf.tint = [0.95, 0.22, 0.32, 0.28];
        inputFeedback.textContent = '格式校验失败 · 请输入如 optics@liquid.glass 的有效邮箱';
        inputFeedback.classList.add('is-shown', 'is-error');
      } else {
        inputShellSurf.tint = [0.10, 0.78, 0.50, 0.24];
        inputFeedback.textContent = `✓ Verified · ${val}`;
        inputFeedback.classList.add('is-shown', 'is-ok');
      }
    }
    inputSubmit.addEventListener('click', validateInput);
    emailInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') validateInput(); });

    /* --- 7. Multi-Layer Glass Search (Budding Droplets -> Growing Results) --- */
    const searchWrap = document.getElementById('lg-search-wrap');
    const searchShell = document.getElementById('lg-search-shell');
    const searchInput = document.getElementById('lg-search-input');
    const searchClear = document.getElementById('lg-search-clear');
    const searchResults = document.getElementById('lg-search-results');
    const budBtns = Array.from(stageEl.querySelectorAll('.lg-bud-pill'));

    stage.register(searchShell, {
      preset: 'frosted',
      layer: 0,
      order: 2,
      radius: 22,
      curve: 4.0,
      depth: 18,
      bend: 15,
      split: 0.30,
      soft: 2.3,
      tint: [0.06, 0.08, 0.14, 0.28],
      light: [1.4, 0.62, 12],
      shadow: [10, 20, 0.24],
    });
    const budSurfs = budBtns.map((b) => stage.register(b, {
      preset: 'clear',
      layer: 1,
      order: 2,
      radius: 999,
      depth: 12,
      bend: 16,
      split: 0.42,
      soft: 0.65,
      tint: [1, 1, 1, 0.14],
      light: [1.4, 0.72, 9],
      shadow: [4, 10, 0.20],
    }));

    const SEARCH_CATALOG = [
      { title: 'Action Button', layer: 'Control', note: 'Droplet merge & async swap' },
      { title: 'Slide to Confirm', layer: 'Control', note: 'Crystal thumb & flick confirm' },
      { title: 'Date Reel', layer: 'Control', note: 'Momentum drum wheel picker' },
      { title: 'Accordion', layer: 'Control', note: 'Pill to card glass morph' },
      { title: 'Toast Stack', layer: 'Control', note: 'Stacked pile & swipe dismiss' },
      { title: 'Superellipse SDF', layer: 'Shader', note: '|x|ᵉ + |y|ᵉ = 1 bevel normal' },
      { title: '7-Tap Dispersion', layer: 'Shader', note: 'Anti-banding spectral RGB split' },
      { title: 'Optical Sweep Wave', layer: 'Shader', note: 'Chromatic wave scene transition' },
      { title: 'Harmonic Spring', layer: 'Spring', note: 'Underdamped tactile overshoot' },
      { title: 'Velocity Squish', layer: 'Spring', note: 'Elastic stretch on drag' },
    ];

    let activeSearchIdx = 0;
    function renderSearch() {
      const q = searchInput.value.trim().toLowerCase();
      const expanded = q.length > 0;
      searchWrap.dataset.expanded = String(expanded);
      searchClear.hidden = !expanded;
      budSurfs.forEach((s) => { s.opacity = expanded ? 0 : 1; });

      if (!expanded) {
        searchResults.innerHTML = '';
        return;
      }
      const hits = SEARCH_CATALOG.filter((item) =>
        item.title.toLowerCase().includes(q) ||
        item.layer.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q)
      ).slice(0, 4);

      activeSearchIdx = 0;
      if (hits.length === 0) {
        searchResults.innerHTML = '<div class="lg-search-hit"><span>No matching optics found</span><small>0 hits</small></div>';
        return;
      }
      searchResults.innerHTML = hits.map((h, i) => `
        <button type="button" class="lg-search-hit ${i === 0 ? 'is-active' : ''}" data-hit-title="${h.title}">
          <span><strong>${h.title}</strong> · ${h.note}</span>
          <small>${h.layer}</small>
        </button>
      `).join('');
      searchResults.querySelectorAll('.lg-search-hit').forEach((btn) => {
        btn.addEventListener('click', () => {
          searchInput.value = btn.dataset.hitTitle;
          renderSearch();
        });
      });
    }

    searchInput.addEventListener('input', renderSearch);
    searchInput.addEventListener('keydown', (e) => {
      const items = Array.from(searchResults.querySelectorAll('button.lg-search-hit'));
      if (e.key === 'Escape') {
        searchInput.value = '';
        renderSearch();
      } else if (e.key === 'ArrowDown' && items.length) {
        e.preventDefault();
        activeSearchIdx = (activeSearchIdx + 1) % items.length;
        items.forEach((b, i) => b.classList.toggle('is-active', i === activeSearchIdx));
      } else if (e.key === 'ArrowUp' && items.length) {
        e.preventDefault();
        activeSearchIdx = (activeSearchIdx - 1 + items.length) % items.length;
        items.forEach((b, i) => b.classList.toggle('is-active', i === activeSearchIdx));
      } else if (e.key === 'Enter' && items[activeSearchIdx]) {
        e.preventDefault();
        items[activeSearchIdx].click();
      }
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      renderSearch();
      searchInput.focus();
    });
    budBtns.forEach((b) => {
      b.addEventListener('click', () => {
        searchInput.value = b.dataset.layerQuery;
        renderSearch();
        searchInput.focus();
      });
    });

    /* --- 8. Kit Buttons (Verify & Popover Trigger) --- */
    stageEl.querySelectorAll('.lg-kit-btn').forEach((btn) => {
      const variant = btn.dataset.variant || 'clear';
      const surf = stage.register(btn, {
        preset: 'clear',
        layer: 1,
        order: 2,
        radius: 999,
        depth: 16,
        bend: 18,
        split: 0.45,
        soft: 0.95,
        tint: variant === 'accent' ? [0.10, 0.52, 1.0, 0.46] : [1, 1, 1, 0.16],
        light: [1.5, 0.74, 12],
        shadow: [8, 16, 0.24],
      });
      btn.addEventListener('pointerdown', () => { surf.pressBoost = 1.2; btn.classList.add('is-pressed'); });
      const up = () => { surf.pressBoost = 0; btn.classList.remove('is-pressed'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
    });

    /* --- 9. Liquid Select (Stretching Neck + Layer-1 List) --- */
    const selectTrigger = document.getElementById('lg-select-trigger');
    const selectVal = document.getElementById('lg-select-val');
    const selectDot = document.getElementById('lg-select-dot');
    const selectNeck = document.getElementById('lg-select-neck');
    const selectList = document.getElementById('lg-select-list');
    const selectOptions = Array.from(selectList.querySelectorAll('[role="option"]'));

    const selectTrigSurf = stage.register(selectTrigger, {
      preset: 'frosted',
      layer: 0,
      order: 2,
      radius: 18,
      curve: 3.8,
      depth: 18,
      bend: 16,
      split: 0.36,
      soft: 1.8,
      tint: [0.22, 0.74, 0.97, 0.16],
      light: [1.4, 0.66, 12],
      shadow: [8, 18, 0.22],
    });
    const selectNeckSurf = stage.register(selectNeck, {
      preset: 'clear',
      layer: 1,
      order: 9,
      radius: 999,
      depth: 8,
      bend: 14,
      split: 0.4,
      soft: 1.4,
      tint: [0.09, 0.11, 0.18, 0.38],
      shadow: [4, 10, 0.18],
      opacity: 0,
    });
    selectNeckSurf.hidden = true;

    const selectListSurf = stage.register(selectList, {
      preset: 'frosted',
      layer: 1,
      order: 10,
      radius: 22,
      curve: 4.0,
      depth: 24,
      bend: 22,
      split: 0.56,
      zoom: 1.04,
      soft: 2.2,
      tint: [0.09, 0.11, 0.18, 0.42],
      light: [1.6, 0.74, 14],
      iridescence: 0.36,
      shadow: [18, 36, 0.44],
      opacity: 0,
    });
    selectListSurf.hidden = true;

    let selectOpen = false;
    function openSelect() {
      closePopover();
      const sr = stageEl.getBoundingClientRect();
      const tr = selectTrigger.getBoundingClientRect();
      const listW = Math.max(260, Math.min(320, tr.width));
      const left = clamp(tr.left - sr.left, 14, Math.max(14, sr.width - listW - 14));
      const listH = 264;
      const openAbove = (tr.bottom - sr.top + listH + 18) > sr.height;
      const top = openAbove
        ? Math.max(14, tr.top - sr.top - listH - 8)
        : Math.min(sr.height - listH - 14, tr.bottom - sr.top + 8);

      selectList.style.width = `${listW}px`;
      selectList.style.left = `${left}px`;
      selectList.style.top = `${top}px`;
      selectList.style.transformOrigin = openAbove ? 'bottom center' : 'top center';

      // Position stretching liquid neck bridge
      selectNeck.style.left = `${left + listW * 0.5 - 28}px`;
      selectNeck.style.top = `${openAbove ? tr.top - sr.top - 11 : tr.bottom - sr.top - 3}px`;

      selectTrigger.setAttribute('aria-expanded', 'true');
      selectNeck.classList.add('is-open');
      selectList.classList.add('is-open');
      selectNeckSurf.hidden = false;
      selectNeckSurf.opacity = 1;
      selectListSurf.hidden = false;
      selectListSurf.opacity = 1;
      selectOpen = true;
    }

    function closeSelect() {
      if (!selectOpen) return;
      selectTrigger.setAttribute('aria-expanded', 'false');
      selectNeck.classList.remove('is-open');
      selectList.classList.remove('is-open');
      selectNeckSurf.opacity = 0;
      selectNeckSurf.hidden = true;
      selectListSurf.opacity = 0;
      selectListSurf.hidden = true;
      selectOpen = false;
    }

    selectTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (selectOpen) closeSelect();
      else openSelect();
    });

    selectOptions.forEach((opt) => {
      opt.addEventListener('click', () => {
        selectOptions.forEach((o) => o.setAttribute('aria-selected', String(o === opt)));
        selectVal.textContent = opt.dataset.value;
        selectDot.style.background = opt.dataset.color;
        if (opt.dataset.tint) {
          selectTrigSurf.tint = opt.dataset.tint.split(',').map(Number);
        }
        selectTrigSurf.pressBoost = 1.1;
        setTimeout(() => { selectTrigSurf.pressBoost = 0; }, 220);
        closeSelect();
      });
    });

    /* --- 10. Unfolding Popover (In-Place Morph) --- */
    const popTrigger = document.getElementById('lg-popover-trigger');
    const popCard = document.getElementById('lg-popover-card');
    const popClose = document.getElementById('lg-popover-close');
    const popReadout = document.getElementById('lg-selection-readout');

    const popCardSurf = stage.register(popCard, {
      preset: 'frosted',
      layer: 1,
      order: 12,
      radius: 24,
      curve: 4.0,
      depth: 26,
      bend: 24,
      split: 0.60,
      zoom: 1.05,
      soft: 2.15,
      tint: [0.10, 0.14, 0.24, 0.42],
      light: [1.6, 0.78, 15],
      iridescence: 0.42,
      shadow: [20, 38, 0.46],
      opacity: 0,
    });
    popCardSurf.hidden = true;

    let popOpen = false;
    let currentTempo = 'Default';
    let currentPopTint = 'Sky';

    function updateReadout() {
      if (popReadout) popReadout.textContent = `Tempo: ${currentTempo} · Accent: ${currentPopTint}`;
    }

    function openPopover() {
      closeSelect();
      const sr = stageEl.getBoundingClientRect();
      const tr = popTrigger.getBoundingClientRect();
      const pw = 286;
      const ph = 186;
      const left = clamp(tr.left - sr.left, 14, Math.max(14, sr.width - pw - 14));
      const top = clamp(tr.top - sr.top - ph + tr.height, 14, Math.max(14, sr.height - ph - 14));
      popCard.style.left = `${left}px`;
      popCard.style.top = `${top}px`;
      popTrigger.setAttribute('aria-expanded', 'true');
      popCard.classList.add('is-open');
      popCardSurf.hidden = false;
      popCardSurf.opacity = 1;
      popOpen = true;
    }

    function closePopover() {
      if (!popOpen) return;
      popTrigger.setAttribute('aria-expanded', 'false');
      popCard.classList.remove('is-open');
      popCardSurf.opacity = 0;
      popCardSurf.hidden = true;
      popOpen = false;
    }

    popTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (popOpen) closePopover();
      else openPopover();
    });
    if (popClose) popClose.addEventListener('click', closePopover);

    popCard.querySelectorAll('[data-tempo-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tempoSet;
        stageEl.dataset.tempo = t;
        currentTempo = t === 'quick' ? 'Quick' : 'Default';
        popCard.querySelectorAll('[data-tempo-set]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        updateReadout();
      });
    });

    popCard.querySelectorAll('[data-pop-tint]').forEach((dot) => {
      dot.addEventListener('click', () => {
        currentPopTint = dot.dataset.popTint;
        popCardSurf.tint = dot.dataset.rgba.split(',').map(Number);
        popCard.querySelectorAll('[data-pop-tint]').forEach((d) => d.setAttribute('aria-pressed', String(d === dot)));
        updateReadout();
      });
    });

    document.addEventListener('pointerdown', (e) => {
      if (selectOpen && !selectList.contains(e.target) && !selectTrigger.contains(e.target)) closeSelect();
      if (popOpen && !popCard.contains(e.target) && !popTrigger.contains(e.target)) closePopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSelect();
        closePopover();
      }
    });

    return stage;
  }

  /* ========================================================================
     STAGE 5: DATE REEL, ACCORDION, TOAST STACK, DIALOG & OPTICAL SWEEP
     ======================================================================== */
  function initMotionStage() {
    const stageEl = document.getElementById('motion-stage');
    if (!stageEl) return null;

    const stage = new Stage(stageEl, {
      scene: 'aurora',
      dark: true,
    });

    const cardSurfs = [];
    stageEl.querySelectorAll('.lg-ctrl-card').forEach((card) => {
      cardSurfs.push(stage.register(card, {
        preset: 'darkGlass',
        layer: 0,
        order: 0,
        radius: 26,
        curve: 4.0,
        depth: 22,
        bend: 16,
        split: 0.30,
        soft: 2.35,
        tint: [0.06, 0.08, 0.14, 0.24],
        light: [1.4, 0.56, 13],
        shadow: [14, 28, 0.28],
      }));
    });

    const motionSceneBtns = document.querySelectorAll('[data-motion-scene]');
    function applyMotionSceneUI(sc) {
      motionSceneBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.motionScene === sc)));
      const isLight = sc === 'editorial';
      stage.setDark(!isLight);
      stageEl.classList.toggle('is-light-scene', isLight);
      cardSurfs.forEach((s) => {
        s.tint = isLight ? [1, 1, 1, 0.34] : [0.06, 0.08, 0.14, 0.24];
      });
    }

    motionSceneBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.motionScene;
        stage.setScene(sc);
        applyMotionSceneUI(sc);
      });
    });

    /* --- 1. Date Reel (Momentum Drum Wheels + Central Clear Lens Bar) --- */
    const reelLensEl = document.getElementById('lg-reel-lens');
    const reelValueEl = document.getElementById('lg-reel-value');
    const reelLensSurf = stage.register(reelLensEl, {
      preset: 'clear',
      layer: 1,
      order: 4,
      radius: 14,
      curve: 3.6,
      depth: 16,
      bend: 18,
      split: 0.65,
      zoom: 1.13,
      soft: 0.0,
      tint: [1, 1, 1, 0.07],
      light: [1.6, 0.86, 12],
      iridescence: 0.45,
      shadow: [4, 12, 0.22],
    });

    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
    const TIMES = [];
    for (let h = 8; h <= 22; h++) {
      TIMES.push(`${String(h).padStart(2, '0')}:00`);
      if (h < 22) TIMES.push(`${String(h).padStart(2, '0')}:30`);
    }
    const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    function createDrumWheel(colEl, items, initialIdx, onChange) {
      const ITEM_H = 36;
      const track = document.createElement('div');
      track.className = 'lg-reel-track';
      const nodes = items.map((label) => {
        const div = document.createElement('div');
        div.className = 'lg-reel-item';
        div.textContent = label;
        track.appendChild(div);
        return div;
      });
      colEl.appendChild(track);

      let index = initialIdx;
      let pos = initialIdx * ITEM_H;
      let target = pos;
      let vel = 0;
      let dragging = false;
      let startY = 0;
      let startPos = 0;
      let lastY = 0;
      let lastT = performance.now();
      const maxPos = (items.length - 1) * ITEM_H;

      function syncSelection(idx) {
        const clamped = clamp(idx, 0, items.length - 1);
        if (clamped !== index) {
          index = clamped;
          onChange(index);
        }
        nodes.forEach((n, i) => n.classList.toggle('is-selected', i === index));
        colEl.setAttribute('aria-valuetext', items[index]);
      }
      syncSelection(initialIdx);

      colEl.addEventListener('pointerdown', (e) => {
        dragging = true;
        colEl.setPointerCapture(e.pointerId);
        startY = lastY = e.clientY;
        startPos = pos;
        vel = 0;
        lastT = performance.now();
        reelLensSurf.pressBoost = 0.85;
      });

      colEl.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const now = performance.now();
        const dt = Math.max(1, now - lastT);
        const dy = e.clientY - lastY;
        vel = vel * 0.45 + (-dy / dt) * 16 * 0.55;
        lastY = e.clientY;
        lastT = now;

        const raw = startPos - (e.clientY - startY);
        // Rubber-band overstretch past ends
        if (raw < 0) pos = raw * 0.34;
        else if (raw > maxPos) pos = maxPos + (raw - maxPos) * 0.34;
        else pos = raw;
        target = pos;
        syncSelection(Math.round(clamp(pos, 0, maxPos) / ITEM_H));
      });

      function endDrag() {
        if (!dragging) return;
        dragging = false;
        reelLensSurf.pressBoost = 0;
        const projected = clamp(pos + vel * 6.5, 0, maxPos);
        const snapIdx = Math.round(projected / ITEM_H);
        target = snapIdx * ITEM_H;
        syncSelection(snapIdx);
      }
      colEl.addEventListener('pointerup', endDrag);
      colEl.addEventListener('pointercancel', endDrag);

      colEl.addEventListener('wheel', (e) => {
        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        const nextIdx = clamp(index + dir, 0, items.length - 1);
        target = nextIdx * ITEM_H;
        syncSelection(nextIdx);
      }, { passive: false });

      colEl.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const nextIdx = clamp(index + (e.key === 'ArrowDown' ? 1 : -1), 0, items.length - 1);
          target = nextIdx * ITEM_H;
          syncSelection(nextIdx);
        }
      });

      function step() {
        if (!dragging) {
          const force = (target - pos) * 0.16;
          vel = (vel + force) * 0.72;
          pos += vel;
          if (Math.abs(target - pos) < 0.08 && Math.abs(vel) < 0.08) {
            pos = target;
            vel = 0;
          }
        }
        track.style.transform = `translate3d(0, ${(-pos - ITEM_H * 0.5).toFixed(2)}px, 0)`;
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);

      return {
        getIndex: () => index,
        setIndex(nextIdx) {
          const c = clamp(nextIdx, 0, items.length - 1);
          target = c * ITEM_H;
          syncSelection(c);
        },
      };
    }

    let wMonth, wDay, wTime;
    function updateReelHeader() {
      if (!wMonth || !wDay || !wTime) return;
      const m = wMonth.getIndex();
      const d = wDay.getIndex() + 1;
      const t = TIMES[wTime.getIndex()];
      const wk = WEEKDAYS[new Date(2026, m, Math.min(d, 28)).getDay()];
      if (reelValueEl) reelValueEl.textContent = `${wk}, ${MONTHS[m]} ${String(d).padStart(2, '0')} · ${t}`;
    }

    wMonth = createDrumWheel(document.getElementById('lg-reel-month'), MONTHS, 11, updateReelHeader);
    wDay = createDrumWheel(document.getElementById('lg-reel-day'), DAYS, 13, updateReelHeader);
    wTime = createDrumWheel(document.getElementById('lg-reel-time'), TIMES, 2, updateReelHeader);
    updateReelHeader();

    stageEl.querySelectorAll('.lg-reel-preset').forEach((btn) => {
      const isPurple = btn.dataset.presetTint === 'purple';
      const surf = stage.register(btn, {
        preset: 'clear',
        layer: 1,
        order: 2,
        radius: 999,
        depth: 14,
        bend: 16,
        split: 0.44,
        soft: 0.7,
        tint: isPurple ? [0.56, 0.34, 0.98, 0.46] : [1, 1, 1, 0.14],
        light: [1.5, 0.74, 10],
        shadow: [5, 12, 0.22],
      });
      btn.addEventListener('click', () => {
        const key = btn.dataset.reelPreset;
        surf.pressBoost = 1.0;
        setTimeout(() => { surf.pressBoost = 0; }, 180);
        if (key === 'mon') { wMonth.setIndex(11); wDay.setIndex(13); wTime.setIndex(2); }
        else if (key === 'fri') { wMonth.setIndex(11); wDay.setIndex(17); wTime.setIndex(24); }
        else { wMonth.setIndex(11); wDay.setIndex(19); wTime.setIndex(13); }
      });
    });

    /* --- 2. Morphing Glass Accordion (Pills <-> Tiles + Up/Down Stepping) --- */
    const accEl = document.getElementById('lg-accordion');
    const accItems = Array.from(accEl.querySelectorAll('.lg-acc-item'));
    const accVariantBtn = document.getElementById('lg-acc-variant');
    const accPrevBtn = document.getElementById('lg-acc-prev');
    const accNextBtn = document.getElementById('lg-acc-next');

    const accSurfs = accItems.map((item) => stage.register(item, {
      preset: 'clear',
      layer: 1,
      order: 2,
      curve: 3.8,
      depth: 18,
      bend: 18,
      split: 0.42,
      soft: 1.35,
      tint: [1, 1, 1, 0.12],
      light: [1.5, 0.72, 12],
      iridescence: 0.32,
      shadow: [8, 18, 0.22],
    }));

    let openAccIdx = 0;
    function setAccOpen(idx) {
      openAccIdx = clamp(idx, 0, accItems.length - 1);
      accItems.forEach((item, i) => {
        const open = i === openAccIdx;
        item.classList.toggle('is-open', open);
        item.querySelector('.lg-acc-trigger').setAttribute('aria-expanded', String(open));
        accSurfs[i].tint = open ? [1, 1, 1, 0.18] : [1, 1, 1, 0.11];
        accSurfs[i].soft = open ? 1.85 : 1.05;
      });
    }
    setAccOpen(0);

    accItems.forEach((item, i) => {
      item.querySelector('.lg-acc-trigger').addEventListener('click', () => setAccOpen(i));
    });
    if (accPrevBtn) accPrevBtn.addEventListener('click', () => setAccOpen((openAccIdx - 1 + accItems.length) % accItems.length));
    if (accNextBtn) accNextBtn.addEventListener('click', () => setAccOpen((openAccIdx + 1) % accItems.length));
    if (accVariantBtn) {
      accVariantBtn.addEventListener('click', () => {
        const next = accEl.dataset.variant === 'pills' ? 'tiles' : 'pills';
        accEl.dataset.variant = next;
        accVariantBtn.textContent = next === 'pills' ? 'Mode: Pills' : 'Mode: Tiles';
      });
    }

    /* --- 3. Stacked Glass Toasts (Pile -> Expand -> Swipe Dismiss) --- */
    const toastDock = document.getElementById('lg-toast-dock');
    const toastHeader = document.getElementById('lg-toast-header');
    const toastCount = document.getElementById('lg-toast-count');
    const toastStack = document.getElementById('lg-toast-stack');
    const toastCollapseBtn = document.getElementById('lg-toast-collapse');
    const toastClearBtn = document.getElementById('lg-toast-clear');

    [toastCollapseBtn, toastClearBtn].forEach((b) => {
      if (!b) return;
      stage.register(b, {
        preset: 'clear',
        layer: 1,
        order: 21,
        radius: 999,
        depth: 10,
        bend: 12,
        split: 0.32,
        soft: 1.2,
        tint: [0.08, 0.10, 0.16, 0.42],
        light: [1.4, 0.72, 8],
        shadow: [4, 10, 0.24],
      });
    });

    const activeToasts = []; // newest first
    let toastExpanded = false;

    function pulseStageLean() {
      stageEl.classList.add('is-leaning');
      clearTimeout(stageEl._leanT);
      stageEl._leanT = setTimeout(() => stageEl.classList.remove('is-leaning'), 190);
    }

    function layoutToasts() {
      const count = activeToasts.length;
      if (count <= 1 && toastExpanded) toastExpanded = false;
      toastDock.dataset.expanded = String(toastExpanded);
      toastHeader.hidden = !toastExpanded || count === 0;
      if (toastCount) toastCount.textContent = `${count} Notification${count > 1 ? 's' : ''}`;

      if (!toastExpanded) {
        toastStack.style.height = count ? `${72 + Math.min(count - 1, 2) * 12}px` : '0px';
      } else {
        toastStack.style.height = 'auto';
      }

      activeToasts.forEach((t, idx) => {
        if (toastExpanded) {
          t.el.style.transform = 'translate3d(0, 0, 0) scale(1)';
          t.el.style.opacity = '1';
          t.el.style.zIndex = String(100 - idx);
          t.surf.opacity = 1;
          t.surf.hidden = false;
          t.surf.order = 20 + (count - idx);
        } else {
          const depth = Math.min(idx, 3);
          const visible = idx < 3;
          const ty = -depth * 11;
          const sc = 1 - depth * 0.055;
          t.el.style.transform = `translate3d(0, ${ty}px, 0) scale(${sc.toFixed(3)})`;
          t.el.style.opacity = visible ? String(1 - depth * 0.22) : '0';
          t.el.style.zIndex = String(100 - idx);
          t.surf.hidden = !visible;
          t.surf.opacity = visible ? (1 - depth * 0.18) : 0;
          t.surf.order = 20 + (3 - depth);
        }
      });
    }

    function removeToast(rec) {
      const idx = activeToasts.indexOf(rec);
      if (idx === -1) return;
      activeToasts.splice(idx, 1);
      stage.unregister(rec.el);
      rec.el.remove();
      layoutToasts();
    }

    function pushToast(kind) {
      pulseStageLean();
      const presets = {
        success: { badge: '✓', title: 'Shader compiled', sub: 'WebGL2 optical pipeline ready at 120Hz', tint: [0.06, 0.20, 0.16, 0.44] },
        promise: { badge: '◌', title: 'Uploading LUT texture…', sub: 'Generating 9-tap Gaussian mipmap chain', tint: [0.07, 0.14, 0.24, 0.46] },
        message: { badge: '✉', title: 'Bilal · Liquid Glass UI', sub: '“Every surface refracts what lives behind it.”', tint: [0.10, 0.11, 0.20, 0.46] },
        warning: { badge: '!', title: 'High chromatic dispersion', sub: 'Split > 2.0× enabled on prism edges', tint: [0.24, 0.08, 0.12, 0.48] },
      };
      const p = presets[kind] || presets.success;

      const el = document.createElement('div');
      el.className = 'lg-surface lg-toast';
      el.dataset.kind = kind;
      el.innerHTML = `
        <span class="lg-toast-badge">${p.badge}</span>
        <div class="lg-toast-copy">
          <strong>${p.title}</strong>
          <small>${p.sub}</small>
        </div>
        <button type="button" class="lg-toast-x" aria-label="Dismiss notification">×</button>
      `;
      toastStack.prepend(el);

      const surf = stage.register(el, {
        preset: 'frosted',
        layer: 1,
        order: 24,
        radius: 20,
        curve: 4.0,
        depth: 20,
        bend: 18,
        split: 0.48,
        soft: 2.1,
        tint: [...p.tint],
        light: [1.5, 0.72, 13],
        iridescence: 0.34,
        shadow: [14, 28, 0.38],
      });

      const rec = { el, surf };
      activeToasts.unshift(rec);
      if (activeToasts.length > 5) removeToast(activeToasts[activeToasts.length - 1]);

      // Start slightly lower then spring into stack
      el.style.transform = 'translate3d(0, 26px, 0) scale(0.92)';
      el.style.opacity = '0';
      requestAnimationFrame(() => layoutToasts());

      // Async Promise toast morphs into success after 1.4s
      if (kind === 'promise') {
        const badgeEl = el.querySelector('.lg-toast-badge');
        badgeEl.innerHTML = '<span class="spinner-ring" style="width:13px;height:13px;" aria-hidden="true"></span>';
        setTimeout(() => {
          if (!activeToasts.includes(rec)) return;
          el.dataset.kind = 'success';
          badgeEl.textContent = '✓';
          el.querySelector('strong').textContent = 'LUT uploaded · 4.2ms';
          el.querySelector('small').textContent = 'Mipmap chain synced to GPU framebuffer';
          surf.tint = [0.06, 0.22, 0.16, 0.46];
          surf.pressBoost = 1.0;
          setTimeout(() => { surf.pressBoost = 0; }, 240);
        }, 1450);
      }

      // Close button
      el.querySelector('.lg-toast-x').addEventListener('click', (e) => {
        e.stopPropagation();
        removeToast(rec);
      });

      // Swipe right to dismiss OR click collapsed pile to expand
      let swiping = false;
      let sx = 0;
      let dx = 0;
      let moved = false;
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.lg-toast-x')) return;
        swiping = true;
        moved = false;
        sx = e.clientX;
        dx = 0;
        el.setPointerCapture(e.pointerId);
        el.classList.add('is-swiping');
      });
      el.addEventListener('pointermove', (e) => {
        if (!swiping) return;
        dx = Math.max(0, e.clientX - sx);
        if (dx > 5) moved = true;
        if (moved) {
          el.style.transform = `translate3d(${dx}px, 0, 0)`;
          const fade = clamp(1 - dx / 180, 0.15, 1);
          el.style.opacity = String(fade);
          surf.opacity = fade;
        }
      });
      function finishSwipe() {
        if (!swiping) return;
        swiping = false;
        el.classList.remove('is-swiping');
        if (dx > 76) {
          el.style.transition = 'transform 0.22s ease-out, opacity 0.2s ease-out';
          el.style.transform = 'translate3d(340px, 0, 0)';
          el.style.opacity = '0';
          surf.opacity = 0;
          setTimeout(() => removeToast(rec), 210);
        } else if (!moved && !toastExpanded && activeToasts.length > 1) {
          toastExpanded = true;
          layoutToasts();
        } else {
          layoutToasts();
        }
      }
      el.addEventListener('pointerup', finishSwipe);
      el.addEventListener('pointercancel', finishSwipe);
    }

    if (toastCollapseBtn) {
      toastCollapseBtn.addEventListener('click', () => {
        toastExpanded = false;
        layoutToasts();
      });
    }
    if (toastClearBtn) {
      toastClearBtn.addEventListener('click', () => {
        while (activeToasts.length) removeToast(activeToasts[0]);
      });
    }

    /* --- 4. Motion Stage Buttons (Toast triggers, Dialog & Optical Sweep) --- */
    stageEl.querySelectorAll('.lg-motion-btn').forEach((btn) => {
      const variant = btn.dataset.variant || 'clear';
      let tint = [1, 1, 1, 0.15];
      if (variant === 'accent') tint = [0.10, 0.52, 1.0, 0.44];
      else if (variant === 'destructive') tint = [0.95, 0.22, 0.28, 0.44];

      const surf = stage.register(btn, {
        preset: 'clear',
        layer: 1,
        order: 2,
        radius: 999,
        depth: 16,
        bend: 18,
        split: 0.46,
        soft: 0.9,
        tint,
        light: [1.5, 0.74, 12],
        shadow: [8, 16, 0.24],
      });
      btn.addEventListener('pointerdown', () => { surf.pressBoost = 1.2; btn.classList.add('is-pressed'); });
      const up = () => { surf.pressBoost = 0; btn.classList.remove('is-pressed'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);

      if (btn.dataset.toastKind) {
        btn.addEventListener('click', () => pushToast(btn.dataset.toastKind));
      }
    });

    /* --- 5. Optical Sweep Wave Buttons --- */
    const SWEEP_PRESETS = {
      blue:    { nextScene: 'prism',   color: [0.18, 0.62, 1.0] },
      emerald: { nextScene: 'aurora',  color: [0.12, 0.92, 0.66] },
      amber:   { nextScene: 'ventura', color: [1.0, 0.54, 0.20] },
    };

    function fireSweepFromEl(el, presetKey) {
      const p = SWEEP_PRESETS[presetKey] || SWEEP_PRESETS.blue;
      const sr = stageEl.getBoundingClientRect();
      const br = el.getBoundingClientRect();
      pulseStageLean();
      applyMotionSceneUI(p.nextScene);
      stage.triggerSweep({
        x: br.left - sr.left + br.width * 0.5,
        y: br.top - sr.top + br.height * 0.5,
        color: p.color,
        nextScene: p.nextScene,
        duration: 980,
      });
    }

    stageEl.querySelectorAll('[data-sweep-preset]').forEach((btn) => {
      btn.addEventListener('click', () => fireSweepFromEl(btn, btn.dataset.sweepPreset));
    });

    /* --- 6. Centered Frosted Glass Dialog --- */
    const dialogEl = document.getElementById('lg-dialog');
    const dialogBackdrop = document.getElementById('lg-dialog-backdrop');
    const dialogOpenBtn = document.getElementById('lg-dialog-open');
    const dialogCancelBtn = document.getElementById('lg-dialog-cancel');
    const dialogConfirmBtn = document.getElementById('lg-dialog-confirm');

    const dialogSurf = stage.register(dialogEl, {
      preset: 'frosted',
      layer: 1,
      order: 30,
      radius: 30,
      curve: 4.0,
      depth: 32,
      bend: 28,
      split: 0.72,
      zoom: 1.06,
      soft: 2.35,
      tint: [0.08, 0.10, 0.18, 0.40],
      light: [1.6, 0.80, 16],
      iridescence: 0.45,
      shadow: [24, 46, 0.52],
      opacity: 0,
    });
    dialogSurf.hidden = true;

    let dialogOpen = false;
    function setDialog(open) {
      dialogOpen = open;
      dialogEl.classList.toggle('is-open', open);
      dialogBackdrop.classList.toggle('is-open', open);
      dialogSurf.hidden = !open;
      dialogSurf.opacity = open ? 1 : 0;
      if (open && dialogConfirmBtn) dialogConfirmBtn.focus();
    }

    if (dialogOpenBtn) dialogOpenBtn.addEventListener('click', () => setDialog(true));
    if (dialogCancelBtn) dialogCancelBtn.addEventListener('click', () => setDialog(false));
    if (dialogBackdrop) dialogBackdrop.addEventListener('click', () => setDialog(false));
    if (dialogConfirmBtn) {
      dialogConfirmBtn.addEventListener('click', () => {
        setDialog(false);
        fireSweepFromEl(dialogOpenBtn || stageEl, 'blue');
        pushToast('success');
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dialogOpen) setDialog(false);
    });

    return stage;
  }

  /* ========================================================================
     STAGE 4: SPATIAL MEDIA & CONTROL CENTER (Live Audio Spectrum + Modal Sheet)
     ======================================================================== */
  function initSpatialStage() {
    const stageEl = document.getElementById('spatial-stage');
    if (!stageEl) return null;

    let isPlaying = true;
    let trackIdx = 0;
    let progress = 0.36;

    const TRACKS = [
      { title: 'Glasshouse Reverie', artist: 'Solstice Ensemble', dur: '4:12', colors: ['#38bdf8', '#818cf8', '#f472b6'] },
      { title: 'Chromatic Horizon', artist: 'K. Takahashi', dur: '3:48', colors: ['#34d399', '#22d3ee', '#a78bfa'] },
      { title: 'Ventura Nocturne', artist: 'Pacific Optics', dur: '5:04', colors: ['#fb923c', '#f43f5e', '#facc15'] },
    ];

    function paintSpatialOverlay(ctx, w, h, t) {
      // Paint glowing animated frequency waves directly behind the spatial player so the glass refracts them!
      const tr = TRACKS[trackIdx];
      const barCount = 34;
      const areaX = w * 0.44;
      const areaW = w * 0.52;
      const baseY = h * 0.42;
      const bw = areaW / barCount;

      for (let i = 0; i < barCount; i++) {
        const u = i / (barCount - 1);
        const envelope = Math.sin(u * Math.PI);
        const wave = isPlaying
          ? (0.35 + 0.65 * Math.abs(Math.sin(t * 2.6 + i * 0.42) * Math.cos(t * 1.4 - i * 0.23)))
          : 0.16;
        const bh = (28 + 145 * wave) * (0.35 + 0.65 * envelope);
        const grad = ctx.createLinearGradient(0, baseY - bh * 0.6, 0, baseY + bh * 0.6);
        grad.addColorStop(0, tr.colors[0]);
        grad.addColorStop(0.5, tr.colors[1]);
        grad.addColorStop(1, tr.colors[2]);
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.82;
        const x = areaX + i * bw + bw * 0.18;
        ctx.beginPath();
        ctx.roundRect(x, baseY - bh * 0.5, Math.max(4, bw * 0.58), bh, 6);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return true;
    }

    const stage = new Stage(stageEl, {
      scene: 'prism',
      dark: true,
      animated: true,
      overlayPainter: paintSpatialOverlay,
    });

    // Register spatial OS glass surfaces
    stageEl.querySelectorAll('.sp-glass-panel').forEach((el) => {
      stage.register(el, {
        preset: 'darkGlass',
        layer: 0,
        radius: 28,
        curve: 4.0,
        depth: 26,
        bend: 22,
        split: 0.45,
        soft: 1.95,
        tint: [0.07, 0.09, 0.16, 0.26],
        light: [1.5, 0.65, 14],
        iridescence: 0.32,
        shadow: [16, 30, 0.34],
      });
    });

    stageEl.querySelectorAll('.sp-tile').forEach((tile) => {
      const surf = stage.register(tile, {
        preset: 'clear',
        layer: 0,
        radius: 22,
        curve: 4.0,
        depth: 20,
        bend: 18,
        split: 0.38,
        soft: 1.75,
        tint: [0.10, 0.14, 0.22, 0.28],
        light: [1.4, 0.62, 12],
        shadow: [10, 20, 0.26],
      });

      function syncTileTint() {
        const active = tile.getAttribute('aria-pressed') === 'true';
        const tintKey = tile.dataset.activeTint;
        if (active && tintKey === 'blue') surf.tint = [0.12, 0.54, 1.0, 0.38];
        else if (active && tintKey === 'purple') surf.tint = [0.58, 0.34, 1.0, 0.38];
        else if (active && tintKey === 'amber') surf.tint = [1.0, 0.58, 0.14, 0.38];
        else if (active) surf.tint = [0.16, 0.82, 0.60, 0.34];
        else surf.tint = [0.08, 0.10, 0.16, 0.28];
      }
      syncTileTint();

      tile.addEventListener('click', () => {
        const next = tile.getAttribute('aria-pressed') !== 'true';
        tile.setAttribute('aria-pressed', String(next));
        syncTileTint();
      });
    });

    // Vertical Control Center Glass Capsules (Brightness & Volume)
    stageEl.querySelectorAll('.sp-capsule').forEach((cap) => {
      const fill = cap.querySelector('.sp-capsule-fill');
      const pctEl = cap.querySelector('.sp-capsule-pct');
      let v = parseFloat(cap.dataset.value || '72');
      stage.register(cap, {
        preset: 'clear',
        layer: 0,
        radius: 24,
        curve: 4.0,
        depth: 20,
        bend: 20,
        split: 0.44,
        soft: 1.5,
        tint: [0.06, 0.08, 0.14, 0.26],
        light: [1.5, 0.66, 12],
        shadow: [12, 22, 0.28],
      });

      function renderCap() {
        fill.style.height = `${v}%`;
        if (pctEl) pctEl.textContent = `${Math.round(v)}%`;
      }
      renderCap();

      let dragging = false;
      function setFromY(e) {
        const r = cap.getBoundingClientRect();
        v = clamp((1 - (e.clientY - r.top) / Math.max(r.height, 1)) * 100, 6, 100);
        renderCap();
      }
      cap.addEventListener('pointerdown', (e) => {
        dragging = true;
        cap.setPointerCapture(e.pointerId);
        setFromY(e);
      });
      cap.addEventListener('pointermove', (e) => { if (dragging) setFromY(e); });
      cap.addEventListener('pointerup', () => { dragging = false; });
      cap.addEventListener('pointercancel', () => { dragging = false; });
    });

    // Music Player controls
    const titleEl = document.getElementById('sp-track-title');
    const artistEl = document.getElementById('sp-track-artist');
    const playBtn = document.getElementById('sp-play');
    const prevBtn = document.getElementById('sp-prev');
    const nextBtn = document.getElementById('sp-next');
    const progBar = document.getElementById('sp-progress');
    const progFill = document.getElementById('sp-progress-fill');

    function syncTrack() {
      const tr = TRACKS[trackIdx];
      if (titleEl) titleEl.textContent = tr.title;
      if (artistEl) artistEl.textContent = tr.artist;
      stageEl.querySelectorAll('.sp-note-item').forEach((item, i) => {
        item.classList.toggle('is-active', i === trackIdx);
      });
    }
    syncTrack();

    stageEl.querySelectorAll('.sp-note-item').forEach((item, i) => {
      item.addEventListener('click', () => {
        trackIdx = i % TRACKS.length;
        progress = 0.08;
        isPlaying = true;
        if (playBtn) playBtn.setAttribute('aria-pressed', 'true');
        syncTrack();
      });
    });

    if (playBtn) {
      playBtn.addEventListener('click', () => {
        isPlaying = !isPlaying;
        playBtn.setAttribute('aria-pressed', String(isPlaying));
      });
    }
    if (prevBtn) prevBtn.addEventListener('click', () => { trackIdx = (trackIdx - 1 + TRACKS.length) % TRACKS.length; progress = 0.1; syncTrack(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { trackIdx = (trackIdx + 1) % TRACKS.length; progress = 0.1; syncTrack(); });

    if (progBar && progFill) {
      progBar.addEventListener('pointerdown', (e) => {
        const r = progBar.getBoundingClientRect();
        progress = clamp((e.clientX - r.left) / Math.max(r.width, 1), 0, 1);
        progFill.style.width = `${progress * 100}%`;
      });
      setInterval(() => {
        if (isPlaying) {
          progress = (progress + 0.004) % 1;
          progFill.style.width = `${progress * 100}%`;
        }
      }, 150);
    }

    // Layer 1 Modal Sheet Drawer over the Spatial OS stage!
    const sheetEl = document.getElementById('sp-sheet');
    const sheetBackdrop = document.getElementById('sp-sheet-backdrop');
    const openSheetBtn = document.getElementById('sp-open-sheet');
    const closeSheetBtn = document.getElementById('sp-close-sheet');

    const sheetSurf = stage.register(sheetEl, {
      preset: 'clear',
      layer: 1,
      radius: 30,
      curve: 4.0,
      depth: 32,
      bend: 28,
      split: 0.72,
      zoom: 1.06,
      soft: 2.1,
      tint: [0.08, 0.10, 0.18, 0.34],
      light: [1.6, 0.78, 16],
      iridescence: 0.42,
      shadow: [22, 42, 0.48],
      opacity: 0,
    });
    sheetSurf.hidden = true;

    function toggleSheet(open) {
      sheetEl.classList.toggle('is-open', open);
      sheetBackdrop.classList.toggle('is-open', open);
      sheetSurf.hidden = !open;
      sheetSurf.opacity = open ? 1 : 0;
    }

    if (openSheetBtn) openSheetBtn.addEventListener('click', () => toggleSheet(true));
    if (closeSheetBtn) closeSheetBtn.addEventListener('click', () => toggleSheet(false));
    if (sheetBackdrop) sheetBackdrop.addEventListener('click', () => toggleSheet(false));

    return stage;
  }

  /* ========================================================================
     STAGE 5: MAGNETIC LIQUID GLASS DOCK & MORPHING DYNAMIC ISLAND
     ======================================================================== */
  function initDockStage() {
    const stageEl = document.getElementById('dock-stage');
    if (!stageEl) return null;

    const stage = new Stage(stageEl, {
      scene: 'aurora',
      dark: true,
      animated: true,
    });

    /* --- Morphing Dynamic Island --- */
    const islandEl = document.getElementById('lg-island');
    const islandSurf = stage.register(islandEl, {
      preset: 'darkGlass',
      layer: 1,
      radius: 40,
      curve: 3.8,
      depth: 22,
      bend: 22,
      split: 0.62,
      zoom: 1.08,
      soft: 1.45,
      tint: [0.04, 0.05, 0.09, 0.56],
      light: [1.6, 0.78, 14],
      iridescence: 0.45,
      shadow: [16, 30, 0.44],
    });

    const islandModes = document.querySelectorAll('[data-island-mode]');
    const islandViews = islandEl.querySelectorAll('[data-island-view]');
    islandModes.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.islandMode;
        islandModes.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        islandEl.dataset.mode = mode;
        islandViews.forEach((v) => { v.hidden = v.dataset.islandView !== mode; });
        islandSurf.pressBoost = 0.85;
        setTimeout(() => { islandSurf.pressBoost = 0; }, 240);
      });
    });

    /* --- Magnetic Liquid Glass Dock --- */
    const dockEl = document.getElementById('lg-dock');
    const dockItems = Array.from(dockEl.querySelectorAll('.lg-dock-item'));
    const dockSurf = stage.register(dockEl, {
      preset: 'clear',
      layer: 0,
      radius: 28,
      curve: 4.0,
      depth: 24,
      bend: 24,
      split: 0.68,
      zoom: 1.06,
      soft: 1.4,
      tint: [1, 1, 1, 0.12],
      light: [1.6, 0.76, 15],
      iridescence: 0.42,
      shadow: [16, 34, 0.38],
    });

    const itemScales = dockItems.map(() => new Spring(1, 340, 24));
    const itemLifts = dockItems.map(() => new Spring(0, 340, 24));
    let mouseX = null;
    let lastTime = performance.now();

    dockEl.addEventListener('pointermove', (e) => {
      mouseX = e.clientX;
    });
    dockEl.addEventListener('pointerleave', () => {
      mouseX = null;
    });

    dockItems.forEach((item, idx) => {
      item.addEventListener('click', () => {
        itemLifts[idx].impulse(-260);
        item.classList.add('has-dot');
        dockSurf.pressBoost = 0.7;
        setTimeout(() => { dockSurf.pressBoost = 0; }, 180);
      });
    });

    (function tickDock(now) {
      const dt = (now - lastTime) * 0.001;
      lastTime = now;

      dockItems.forEach((item, i) => {
        let targetScale = 1;
        let targetLift = 0;
        if (mouseX !== null) {
          const r = item.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const dist = Math.abs(mouseX - cx);
          const radius = 145;
          if (dist < radius) {
            const influence = 0.5 * (1 + Math.cos((dist / radius) * Math.PI));
            targetScale = 1 + influence * 0.56;
            targetLift = -influence * 18;
          }
        }
        itemScales[i].target = targetScale;
        itemLifts[i].target = targetLift;
        const sc = itemScales[i].step(dt);
        const ly = itemLifts[i].step(dt);
        item.style.width = `${(52 * sc).toFixed(1)}px`;
        item.style.height = `${(52 * sc).toFixed(1)}px`;
        item.style.transform = `translate3d(0, ${ly.toFixed(2)}px, 0)`;
      });
      requestAnimationFrame(tickDock);
    })(performance.now());

    return stage;
  }

  /* ========================================================================
     STAGE 6: ANATOMY OF LIQUID GLASS (Live Layer Pipeline & CSS Comparison)
     ======================================================================== */
  function initAnatomyStage() {
    const stageEl = document.getElementById('anatomy-stage');
    if (!stageEl) return null;

    function paintAnatomyOverlay(ctx, w, h, t) {
      // Flowing diagonal geometric bands & crisp typography behind both cards
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 36) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 24; y < h; y += 36) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      // Drifting high-contrast orbs so comparison stays alive
      const orbs = [
        { x: w * 0.25 + Math.sin(t * 0.8) * 44, y: cy + Math.cos(t * 0.7) * 32, r: 46, c: '#ff477e' },
        { x: w * 0.75 + Math.sin(t * 0.8) * 44, y: cy + Math.cos(t * 0.7) * 32, r: 46, c: '#ff477e' },
        { x: w * 0.25 - Math.cos(t * 0.6) * 52, y: cy - Math.sin(t * 0.9) * 38, r: 34, c: '#00f5d4' },
        { x: w * 0.75 - Math.cos(t * 0.6) * 52, y: cy - Math.sin(t * 0.9) * 38, r: 34, c: '#00f5d4' },
      ];
      for (const o of orbs) {
        ctx.fillStyle = o.c;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${clamp(w * 0.055, 28, 54)}px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif`;
      ctx.fillText('OPTICS', w * 0.25, cy);
      ctx.fillText('OPTICS', w * 0.75, cy);
      ctx.restore();
      return true;
    }

    const stage = new Stage(stageEl, {
      scene: 'ventura',
      dark: true,
      animated: true,
      overlayPainter: paintAnatomyOverlay,
    });

    const realCard = document.getElementById('anatomy-real');
    const realSurf = stage.register(realCard, {
      preset: 'crystal',
      layer: 1,
      radius: 36,
      curve: 4.0,
      depth: 36,
      bend: 34,
      split: 1.15,
      zoom: 1.16,
      soft: 0.85,
      tint: [1, 1, 1, 0.08],
      light: [1.7, 0.84, 16],
      iridescence: 0.62,
      shadow: [16, 28, 0.34],
      flags: [1, 1, 1, 1],
    });

    // Layer toggles
    const toggleMap = [
      { id: 'an-frost', idx: 0 },
      { id: 'an-refract', idx: 1 },
      { id: 'an-dispersion', idx: 2 },
      { id: 'an-rim', idx: 3 },
    ];
    toggleMap.forEach(({ id, idx }) => {
      const cb = document.getElementById(id);
      if (!cb) return;
      cb.addEventListener('change', () => {
        realSurf.flags[idx] = cb.checked ? 1 : 0;
      });
    });

    return stage;
  }

  /* ========================================================================
     PAGE CHROME: THEME TOGGLE & SMOOTH INIT
     ======================================================================== */
  function initThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = next;
      btn.setAttribute('aria-pressed', String(next === 'light'));
    });
  }

  function boot() {
    initThemeToggle();
    initHeroStage();
    initOpticsLab();
    initControlsStage();
    initKitStage();
    initMotionStage();
    initSpatialStage();
    initDockStage();
    initAnatomyStage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
