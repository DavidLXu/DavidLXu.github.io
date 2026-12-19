(() => {
  const $ = selector => document.querySelector(selector);
  const all = selector => document.querySelectorAll(selector);
  const root = document.documentElement;
  const localize = (en, zh) => root.lang === 'zh' ? zh : en;

  function select(buttons, active) {
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button === active)));
  }

  const languages = all('.language button');
  all('img[data-alt-zh]').forEach(img => { img.dataset.altEn = img.alt; });
  function setLanguage(lang) {
    root.lang = lang;
    document.title = localize('A World from First Principles · Lixin Xu', '从物理出发，造一个世界 · 许立昕');
    select(languages, $('.language [data-lang="' + lang + '"]'));
    all('img[data-alt-zh]').forEach(img => { img.alt = localize(img.dataset.altEn, img.dataset.altZh); });
    updateGrip();
  }
  languages.forEach(button => button.addEventListener('click', () => {
    const lang = button.dataset.lang;
    setLanguage(lang);
    try { localStorage.setItem('site_lang', lang); } catch {}
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
  }));

  const scales = all('.atlas button');
  scales.forEach(button => button.addEventListener('click', () => {
    select(scales, button);
    all('.reading article').forEach(article => {
      article.hidden = article.id !== button.getAttribute('aria-controls');
    });
  }));

  function updateCost() {
    const molecules = Number($('#mass').value) / 18.015 * 6.02214076e23;
    const updates = molecules * Number($('#duration').value) / 1e-15;
    const [mantissa, exponent] = updates.toExponential(2).split('e');
    $('#updates').innerHTML = mantissa + ' × 10<sup>' + Number(exponent) + '</sup>';
    const years = updates / 1e18 / (365.25 * 86400);
    all('.years').forEach(node => {
      node.textContent = years.toLocaleString('en-US', { maximumSignificantDigits: 3 });
    });
  }
  all('.selectors select').forEach(element => element.addEventListener('change', updateCost));
  updateCost();

  const sliders = all('.controls input');
  function updateGrip() {
    const force = Number($('#grip').value);
    const mass = Number($('#load').value);
    const mu = Number($('#friction').value);
    const required = mass / 1000 * 9.81 / 2;
    const capacity = force * mu;
    const radius = Math.cbrt(Math.max(0, 1 - required / capacity));
    $('#core').setAttribute('r', 114 * radius);
    $('#fraction').textContent = (100 * (1 - radius * radius)).toFixed(1) + '%';
    $('#force-value').textContent = force.toFixed(1) + ' N';
    $('#load-value').textContent = mass + ' g';
    $('#mu-value').textContent = mu.toFixed(2);
    sliders.forEach(input => {
      const fraction = (input.value - input.min) / (input.max - input.min);
      input.style.setProperty('--fill', fraction * 100 + '%');
    });
    const limit = (capacity * 2 / 9.81 * 1000).toFixed(1);
    $('.verdict').textContent = radius > 0
      ? localize('The centre holds. Gross slip begins at ' + limit + ' g.', '中心仍然粘着。总质量达到 ' + limit + ' g 时开始整体滑动。')
      : localize('At or past the grip limit of ' + limit + ' g. Increase the grip to hold the glass.', '已达到或超过 ' + limit + ' g 的夹持极限。试着加大夹持力。');
  }
  sliders.forEach(input => input.addEventListener('input', updateGrip));
  $('#reset').addEventListener('click', () => {
    sliders.forEach(input => { input.value = input.defaultValue; });
    updateGrip();
  });
  setLanguage(root.lang);

  // Each mode has a frequency in Hz, relative amplitude, and decay relative to tau.
  const modes = [[880, 0.38, 1], [1840, 0.28, 0.68], [2970, 0.2, 0.46], [4560, 0.14, 0.25]];
  const rate = 24000;
  const samples = new Float32Array(rate * 2);
  const presets = all('.modes button');
  const cursor = $('.wave i');
  let context, source;

  function stopSound() {
    if (source) source.stop();
    source = null;
    cursor.getAnimations().forEach(animation => animation.cancel());
    cursor.hidden = true;
  }

  function synthesize(button) {
    stopSound();
    select(presets, button);
    const tau = Number(button.dataset.decay);
    $('#tau').textContent = 'τ = ' + Math.round(tau * 1000) + ' ms';
    samples.fill(0);
    for (const [hz, weight, decay] of modes) {
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate;
        samples[i] += weight * Math.exp(-t / (tau * decay)) * Math.sin(2 * Math.PI * hz * t);
      }
    }
    // Plot the peaks of the same buffer that will be sent to the speakers.
    let trace = '';
    for (let x = 0; x < 500; x++) {
      let peak = 0;
      for (const value of samples.subarray(x * 48, (x + 1) * 48)) {
        peak = Math.max(peak, Math.abs(value));
      }
      trace += 'M' + x + ' ' + (50 - peak * 50).toFixed(2) + 'v' + (peak * 100).toFixed(2);
    }
    $('#trace').setAttribute('d', trace);
  }
  presets.forEach(button => button.addEventListener('click', () => synthesize(button)));
  synthesize($('.modes [aria-pressed="true"]'));

  $('#play').addEventListener('click', async () => {
    try {
      context ??= new AudioContext();
      await context.resume();
      stopSound();
      const buffer = context.createBuffer(1, samples.length, rate);
      buffer.copyToChannel(samples, 0);
      const gain = context.createGain();
      gain.gain.value = 0.36;
      gain.gain.setValueAtTime(0.36, context.currentTime + 1.95);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + 2);
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(gain).connect(context.destination);
      source.start();
      $('#audio-error').hidden = true;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cursor.hidden = false;
        cursor.animate([{ left: '0%' }, { left: '100%' }], 1000).onfinish = () => { cursor.hidden = true; };
      }
    } catch {
      $('#audio-error').hidden = false;
    }
  });
  window.addEventListener('pagehide', stopSound);
})();
