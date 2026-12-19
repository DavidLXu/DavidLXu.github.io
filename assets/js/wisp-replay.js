/* Recompute the controller from the saved sensor readings at each video frame. */
(() => {
  const figures = [...document.querySelectorAll('.wisp-replay')];
  if (!figures.length) return;
  const load = async name => {
    const response = await fetch(figures[0].dataset.spin + name + '.json');
    if (!response.ok) throw new Error(name + ' ' + response.status);
    return response.json();
  };

  const clip = x => Math.max(-1, Math.min(1, x));
  const fixed = x => Math.abs(x) < .00005 ? '0.0000' : x.toFixed(4).replace('-', '−');
  const signed = x => (x >= .00005 ? '+' : '') + fixed(x);
  const y = value => 31 - 27 * value;

  // Group columns by input type, irrespective of the video's spatial arrangement.
  function weightMap(figure, W) {
    const zh = figure.lang === 'zh';
    const groups = zh ? ['关节角', '指尖力', '记忆'] : ['Angles', 'Force', 'State'];
    const labels = zh ? ['食指', '中指', '无名指', '拇指', '记忆'] : ['Index', 'Middle', 'Ring', 'Thumb', 'State'];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 600 376');
    svg.setAttribute('aria-hidden', 'true');
    const add = (tag, attrs, text) => {
      const item = document.createElementNS(svg.namespaceURI, tag);
      for (const key in attrs) item.setAttribute(key, attrs[key]);
      if (text != null) item.textContent = text;
      svg.append(item);
    };
    const col = j => 104 + j * 19 + (j >= 16 ? 29 : 0) + (j >= 20 ? 37 : 0);
    const row = i => 72 + i * 16 + Math.floor(i / 4) * 5;
    const title = (x, y, text, anchor = 'middle') =>
      add('text', { x, y, fill: 'currentColor', 'text-anchor': anchor, 'font-size': 19 }, text);
    title(82, 44, zh ? '权重数' : 'Weights', 'end');
    [[0, 16], [16, 20], [20, 22]].forEach(([start, end], group) => {
      const mid = (col(start) + col(end - 1)) / 2;
      const count = W.flatMap(weights => weights.slice(start, end)).filter(Boolean).length;
      title(mid, 19, groups[group]);
      title(mid, 44, zh ? count + ' 个' : String(count));
    });
    labels.forEach((label, group) => {
      const i = group * 4;
      const middle = (row(i) + row(Math.min(i + 3, 17))) / 2;
      title(82, middle + 6, label, 'end');
      add('path', { d: 'M91 ' + (row(i) - 10) + 'H586', stroke: 'currentColor', opacity: .14 });
    });
    W.forEach((weights, i) => weights.forEach((w, j) => {
      const x = col(j), y = row(i);
      if (!w) {
        add('circle', { cx: x, cy: y, r: 1.8, fill: 'currentColor', opacity: .19 });
        return;
      }
      add('circle', { cx: x, cy: y, r: 7, fill: w > 0 ? '#bb5d19' : '#0874ad' });
      add('path', { d: 'M' + (x - 3.8) + ' ' + y + 'h7.6' + (w > 0 ? 'm-3.8 -3.8v7.6' : ''), stroke: 'white', 'stroke-width': 1.7 });
    }));
    figure.prepend(svg);
    figure.hidden = false;
  }

  function replay({ W, b }, { samples, hz }) {
    document.querySelectorAll('.wisp-matrix').forEach(figure => weightMap(figure, W));
    const rows = W.map(row => row.map((w, j) => ({ w, j })).filter(term => term.w !== 0));
    let memory = [0, 0];
    const frames = samples.map(sensors => {
      const x = sensors.concat(memory);
      const raw = rows.map((row, i) => row.reduce((sum, { w, j }) => sum + w * x[j], 0) + b[i]);
      const a = raw.map(clip);
      memory = memory.map((v, i) => clip(v + a[i + 16] / 8));
      return { x, raw, a };
    });

    function init(figure) {
      const zh = figure.lang === 'zh';
      const find = selector => figure.querySelector(selector);
      const video = find('video');
      const select = find('select');
      const slider = find('input');
      const cursor = find('line');
      const dot = find('circle');
      const values = Object.fromEntries([...figure.querySelectorAll('[data-value]')].map(el => [el.dataset.value, el]));
      const terms = [...figure.querySelectorAll('[data-term]')];
      const steps = [...figure.querySelectorAll('[data-step]')];
      const presets = [...figure.querySelectorAll('[data-frame]')];
      const last = frames.length - 1;
      const bound = i => Math.max(0, Math.min(last, i));
      const at = t => bound(Math.floor(t * hz + .0001));
      let frame = 0;
      let output = 1;

      function draw(k) {
        frame = k;
        const { x, a, raw } = frames[k];
        const command = a[output];
        slider.value = k;
        values.time.textContent = (k / hz).toFixed(2) + ' s';
        slider.setAttribute('aria-valuetext', values.time.textContent);
        steps[0].disabled = k === 0;
        steps[1].disabled = k === last;
        presets.forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.frame) === k));
        cursor.setAttribute('x1', k);
        cursor.setAttribute('x2', k);
        dot.setAttribute('cx', k);
        dot.setAttribute('cy', y(command));
        values.action.textContent = signed(command);
        values.action.dataset.sign = Math.sign(command);
        values.delta.textContent = output < 16
          ? (zh ? '目标角变化 ' : 'Target Δ ') + signed(command / 24 * 180 / Math.PI) + '°'
          : (zh ? '记忆变化 ' : 'Memory Δ ') + signed(command / 8);
        rows[output].forEach(({ w, j }, n) => {
          const cells = terms[n].cells;
          cells[1].textContent = fixed(x[j]);
          cells[3].textContent = fixed(w * x[j]);
          cells[3].dataset.sign = Math.sign(Number((w * x[j]).toFixed(4)));
        });
        values.raw.textContent = fixed(raw[output]);
      }

      function choose(i) {
        select.selectedIndex = output = i;
        terms.forEach((tr, n) => {
          const term = rows[i][n];
          tr.hidden = !term;
          if (!term) return;
          const { w, j } = term;
          tr.cells[0].textContent = j < 16 ? (zh ? '角度 rad' : 'Angle rad') :
            j < 20 ? (zh ? '指尖力 N' : 'Force N') : (zh ? '记忆 ' : 'State ') + (j - 19);
          tr.cells[2].textContent = fixed(w);
          tr.cells[2].dataset.sign = Math.sign(w);
        });
        values.bias.textContent = fixed(b[i]);
        find('polyline').setAttribute('points', frames.map(({ a }, k) => k + ',' + y(a[i])).join(' '));
        draw(frame);
      }

      function seek(k) {
        video.pause();
        draw(bound(k));
        if (!video.readyState) video.preload = 'auto';
        video.currentTime = frame / hz;
      }

      slider.max = last;
      slider.addEventListener('input', () => seek(slider.valueAsNumber));
      steps.forEach(btn => btn.addEventListener('click', () => seek(frame + Number(btn.dataset.step))));
      presets.forEach(btn => btn.addEventListener('click', () => seek(Number(btn.dataset.frame))));
      select.addEventListener('change', () => choose(select.selectedIndex));
      video.addEventListener('seeked', () => draw(at(video.currentTime)));
      video.addEventListener('ended', () => draw(last));
      if (video.requestVideoFrameCallback) {
        const tick = (_, metadata) => {
          if (!video.seeking) draw(at(metadata.mediaTime));
          video.requestVideoFrameCallback(tick);
        };
        video.requestVideoFrameCallback(tick);
      } else {
        const tick = () => {
          if (video.paused) return;
          if (at(video.currentTime) !== frame) draw(at(video.currentTime));
          requestAnimationFrame(tick);
        };
        video.addEventListener('play', tick);
      }
      frame = at(video.currentTime);
      choose(output);
      find('.wr-inspector').hidden = false;
      return { figure, video, select, choose, seek, position: () => frame };
    }

    const views = figures.map(init);
    const visible = () => views.find(view => view.figure.lang === document.documentElement.lang);
    let current = visible() || views[0];
    new MutationObserver(() => {
      const next = visible();
      if (!next || current === next) return;
      const playing = !current.video.paused;
      current.video.pause();
      next.choose(current.select.selectedIndex);
      if (next.position() !== current.position()) next.seek(current.position());
      current = next;
      if (playing) current.video.play().catch(() => {});
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  Promise.all([load('network'), load('inputs')]).then(data => replay(...data))
    .catch(error => console.warn('WISP replay unavailable', error));
})();
