(() => {
  'use strict';

  const assetBase = new URL('.', document.currentScript.src);
  const $ = id => document.getElementById(id);
  const categories = {
    all: ['全部', 'All'], hardware: ['科技硬件', 'Tech'], dev: ['开发与 AI', 'Dev & AI'],
    productivity: ['效率工具', 'Productivity'], lifestyle: ['生活消费', 'Lifestyle'],
    media: ['影音内容', 'Media'], travel: ['出行', 'Travel'],
    health: ['健康运动', 'Fitness'], finance: ['金融支付', 'Finance']
  };
  const modes = { all: ['全部', 'All'], light: ['浅色', 'Light'], dark: ['深色', 'Dark'] };
  const order = { pick: ['精选', 'Featured'], az: ['名称 A–Z', 'Name A–Z'] };
  const hues = {
    red: ['红色', 'Red', '#e9413c'], orange: ['橙色', 'Orange', '#fb8a2d'],
    yellow: ['黄色', 'Yellow', '#ffcf25'], green: ['绿色', 'Green', '#31b975'],
    blue: ['蓝色', 'Blue', '#3687f8'], purple: ['紫色', 'Purple', '#9c5cf2'],
    pink: ['粉色', 'Pink', '#fa78af'], neutral: ['中性色', 'Neutral', '#8c8c8c']
  };
  const featured = [
    'linear', 'claude', 'apple', 'nike', 'figma', 'muji', 'spotify', 'stripe',
    'patagonia', 'notion', 'leica', 'airbnb', 'vercel', 'braun', 'arc', 'vogue',
    'github', 'ikea', 'netflix', 'tesla', 'supabase', 'polaroid', 'nothing', 'a24',
    'porsche', 'perplexity', 'instagram', 'mistral', 'xiaohongshu', 'wise', 'sony', 'duolingo',
    'starbucks', 'new-yorker', 'bilibili', 'the-north-face', 'playstation', 'wechat', 'cursor', 'strava'
  ];
  const defaults = { category: 'all', mode: 'all', hue: '', sort: 'pick', saved: false };
  const options = { ...defaults };
  const batch = 36;
  let limit = batch;
  let brands = [], filtered = [], marks = {}, keywords = {}, current = null, markdown = '';
  const specGroups = new Map();
  const dialog = $('detail');
  const field = $('query');
  const gallery = $('gallery');
  const toast = $('toast');
  let toastTimer;

  function stored(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function persist(key, value) {
    try { localStorage.setItem(key, value); }
    catch { notify(t('浏览器仅能在本页保留设置', 'Changes only apply to this tab')); }
  }

  let language = stored('site_lang');
  if (!['zh', 'en'].includes(language)) language = navigator.language.startsWith('zh') ? 'zh' : 'en';
  const t = (zh, en) => language === 'zh' ? zh : en;
  const saved = new Set();
  try {
    const items = JSON.parse(stored('design.saved'));
    if (Array.isArray(items)) items.forEach(slug => saved.add(slug));
  } catch { /* Ignore invalid local bookmarks. */ }

  const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const icon = name => `<svg class="ico" aria-hidden="true"><use href="#${name}"/></svg>`;
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s._&-]/g, '');
  const url = path => new URL(path, assetBase);
  async function readJSON(path) {
    const response = await fetch(url(path));
    if (!response.ok) throw new Error(path);
    return response.json();
  }

  // Group the accent by hue. Very pale and low-chroma accents are neutral.
  function hue(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(s => parseInt(s, 16));
    const top = Math.max(r, g, b);
    const delta = top - Math.min(r, g, b);
    if (delta < 24) return 'neutral';
    const h = ((top === r ? (g-b)/delta : top === g ? (b-r)/delta + 2 : (r-g)/delta + 4) * 60 + 360) % 360;
    if (h < 15 || h >= 345) return 'red';
    if (h < 42) return 'orange';
    if (h < 68) return 'yellow';
    if (h < 175) return 'green';
    if (h < 248) return 'blue';
    return h < 303 ? 'purple' : 'pink';
  }

  function notify(message) {
    (dialog.open ? dialog : document.body).append(toast);
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 1850);
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;top:0;opacity:0';
      const before = document.activeElement;
      (dialog.open ? dialog : document.body).append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* Unsupported */ }
      area.remove();
      before.focus({ preventScroll: true });
      if (!ok) {
        notify(t('复制失败，请手动选择文本', 'Copy unavailable. Select the text manually.'));
        return;
      }
    }
    notify(t('已复制 ', 'Copied ') + label);
  }

  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }

  function choices(container, key, values) {
    $(container).innerHTML = Object.entries(values).map(([id, names]) => {
      const text = t(...names);
      const count = container === 'categories' && id === 'all' ? `<small>${brands.length}</small>` : '';
      const dot = key === 'hue' ? `style="--color:${names[2]}" title="${text}"` : '';
      return `<button data-key="${key}" data-value="${id}" aria-label="${text}" ${dot}>${key === 'hue' ? '' : text}${count}</button>`;
    }).join('');
  }

  function translate() {
    document.documentElement.lang = t('zh-CN', 'en');
    document.querySelectorAll('[data-zh]').forEach(el => { el.textContent = el.dataset[language]; });
    field.placeholder = t('搜索品牌、风格或色值…', 'Search brands, styles or colors…');
    field.setAttribute('aria-label', field.placeholder);
    $('categories').setAttribute('aria-label', t('品牌分类', 'Categories'));
    label($('language'), t('切换到英文', 'Switch to Chinese'));
    label($('grid'), t('网格视图', 'Grid view'));
    label($('list'), t('列表视图', 'List view'));
    label($('filters'), t('筛选与排序', 'Filters and sorting'));
    label($('close'), t('关闭', 'Close'));
    label($('prev'), t('上一个品牌', 'Previous brand'));
    label($('next'), t('下一个品牌', 'Next brand'));
    label($('sections'), t('跳至章节', 'Jump to section'));
    choices('categories', 'category', categories);
    choices('modes', 'mode', modes);
    choices('hues', 'hue', hues);
    choices('order', 'sort', order);
  }

  // Original covers pair the reference palette with a symbol or typographic specimen.
  // Paths in marks.json are from Simple Icons 16.41.0 (CC0). Trademarks belong to their owners.
  const wordmarks = new Set(['claude', 'linear', 'spotify', 'vercel', 'supabase', 'airbnb', 'perplexity', 'cursor']);
  const typeNames = { muji: 'MUJI 無印良品', stripe: 'stripe', patagonia: 'patagonia', vogue: 'VOGUE', braun: 'BRAUN' };
  function poster(brand) {
    const { slug, name, colors, accent, mode } = brand;
    const mark = marks[slug] ? `<svg viewBox="0 0 24 24" class="mark"><path d="${marks[slug]}"/></svg>` : '';
    const title = typeNames[slug] || name;
    const size = Math.min(17, 138 / (title.length + 1));
    const type = !mark || wordmarks.has(slug) ? `<span style="--size:${size}cqw">${esc(title)}</span>` : '';
    return `<span class="poster ${mode}" data-brand="${slug}" aria-hidden="true"
      style="--paper:${colors[0]};--accent:${accent}">
      <span class="art"></span><span class="signature">${mark}${type}</span>
    </span>`;
  }

  function swatches(brand, showText = false) {
    return `<div class="palette">${brand.colors.map(color => {
      const description = t('复制 ', 'Copy ') + color;
      return `<button style="--color:${color}" data-color="${color}" title="${description}" aria-label="${description}">${showText ? color : ''}</button>`;
    }).join('')}</div>`;
  }

  function pin(brand) {
    const on = saved.has(brand.slug);
    const title = t(on ? '取消收藏 ' : '收藏 ', on ? 'Unsave ' : 'Save ') + esc(brand.name);
    return `<button class="pin" data-save="${brand.slug}" aria-label="${title}" title="${title}" aria-pressed="${on}">${icon('pin')}</button>`;
  }

  function card(brand) {
    return `<article>
      <a class="open" href="#${brand.slug}">
        ${poster(brand)}
        <span class="caption"><strong>${esc(brand.name)}</strong><span>${t(...categories[brand.category])}</span></span>
      </a>
      ${pin(brand)}${swatches(brand)}
    </article>`;
  }

  function updateMore() {
    $('more').hidden = filtered.length <= limit;
    $('more').textContent = t('加载更多', 'Show more') + ` · ${Math.min(limit, filtered.length)} / ${filtered.length}`;
  }

  function render(resetLimit = true) {
    if (resetLimit) limit = batch;
    const terms = field.value.trim().split(/\s+/).map(normalize).filter(Boolean);
    const { category, mode, hue, sort } = options;
    filtered = brands.filter(b =>
      (category === 'all' || category === b.category) && (mode === 'all' || mode === b.mode) &&
      (!hue || b.hue === hue) && (!options.saved || saved.has(b.slug)) && terms.every(term => b.search.includes(term))
    );
    if (sort === 'az') filtered.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const n = filtered.length;
    document.querySelectorAll('[data-key]').forEach(el => {
      el.setAttribute('aria-pressed', options[el.dataset.key] === el.dataset.value);
    });
    $('total-saved').textContent = saved.size;
    $('saved').setAttribute('aria-pressed', options.saved);
    $('filters').classList.toggle('active', !!hue || mode !== 'all' || sort !== 'pick');
    const tags = [];
    if (options.saved) tags.push(t('我的收藏', 'Saved'));
    if (mode !== 'all') tags.push(t(...modes[mode]));
    if (hue) tags.push(t(...hues[hue]));
    $('results').hidden = !tags.length && !terms.length && category === 'all';
    $('count').textContent = [...tags, t(`${n} 个品牌`, `${n} ${n === 1 ? 'brand' : 'brands'}`)].join('  ·  ');
    $('notice').textContent = n ? '' : options.saved && !saved.size
      ? t('还没有收藏。点击品牌上的书签即可保存到这个浏览器。', 'Use a bookmark to save a brand in this browser.')
      : t('没有匹配的品牌，试试其他关键词或清空筛选。', 'No matches. Try another search or clear the filters.');
    gallery.innerHTML = filtered.slice(0, limit).map(card).join('');
    updateMore();
  }

  function refreshSaved() {
    if (!options.saved || filtered.every(b => saved.has(b.slug))) return;
    const links = [...gallery.querySelectorAll('a')];
    const i = links.findIndex(link => link.parentElement.contains(document.activeElement));
    render(false);
    const next = gallery.children[Math.min(Math.max(0, i), gallery.children.length - 1)];
    (next ? next.querySelector('a') : $('saved')).focus({ preventScroll: true });
  }

  function toggleSave(slug) {
    if (saved.has(slug)) saved.delete(slug);
    else saved.add(slug);
    persist('design.saved', JSON.stringify([...saved]));
    $('total-saved').textContent = saved.size;
    const brand = brands.find(b => b.slug === slug);
    document.querySelectorAll(`[data-save="${slug}"]`).forEach(el => {
      const focused = el === document.activeElement;
      const parent = el.parentElement;
      el.outerHTML = pin(brand);
      if (focused) parent.querySelector('.pin').focus({ preventScroll: true });
    });
    // Keep the open viewer's navigation stable until it closes.
    if (!dialog.open) refreshSaved();
  }

  function showSpec(text) {
    const pieces = text.split(/(^#{1,6} .+$|#[0-9a-f]{6,8}\b)/gim);
    const fragment = document.createDocumentFragment();
    const sections = $('sections');
    sections.replaceChildren(new Option(t('回到开头', 'Top of file'), '0'));
    pieces.forEach((part, i) => {
      if (i % 2 === 0) { fragment.append(part); return; }
      const el = document.createElement('b');
      if (!part.includes(' ')) el.style.setProperty('--chip', part);
      if (part.startsWith('## ')) {
        el.className = 'section';
        sections.add(new Option(part.slice(3), String(sections.length)));
      }
      el.textContent = part;
      fragment.append(el);
    });
    $('spec').replaceChildren(fragment);
    sections.disabled = false;
  }

  $('sections').onchange = () => {
    const index = Number($('sections').value);
    const heading = $('spec').querySelectorAll('.section')[index - 1];
    if (!heading) $('spec').scrollTop = 0;
    (heading || $('spec')).scrollIntoView({ block: 'start' });
    $('sections').selectedIndex = -1;
  };

  async function openBrand(brand) {
    const { slug, category, name, mode } = brand;
    current = brand;
    const index = filtered.indexOf(brand);
    $('position').textContent = `${index + 1} / ${filtered.length}`;
    $('prev').disabled = $('next').disabled = filtered.length <= 1;
    const preview = `https://stringers.io/${t('', 'en/')}brands/?s=${slug}`;
    const source = `https://github.com/komako-workshop/stringers/blob/main/design-md/${slug}/DESIGN.md`;
    $('brand').innerHTML = `
      ${poster(brand)}
      <div class="brand-title"><h2 id="brand-title">${esc(name)}</h2>${pin(brand)}</div>
      <p>${t(...categories[category])} · ${t(...modes[mode])}</p>
      ${swatches(brand, true)}
      <div class="links">
        <a href="${preview}" target="_blank" rel="noopener">${t('在 Stringers 查看示例', 'Preview on Stringers')}${icon('out')}</a>
        <a href="${source}" target="_blank" rel="noopener">GitHub${icon('out')}</a>
      </div>`;
    markdown = '';
    $('sections').disabled = $('copy-spec').disabled = $('download').disabled = true;
    $('spec').textContent = t('加载中…', 'Loading…');
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.dialog-body').scrollTop = $('spec').scrollTop = 0;
    document.title = name + ' · Design Index';
    try {
      if (!specGroups.has(category)) specGroups.set(category, readJSON(`specs/${category}.json`));
      const group = await specGroups.get(category);
      if (brand !== current) return;
      if (!group[slug]) throw new Error(slug);
      markdown = group[slug];
      showSpec(markdown);
      $('copy-spec').disabled = $('download').disabled = false;
    } catch {
      specGroups.delete(category);
      if (brand === current) $('spec').textContent = t('载入失败。请重试或在 GitHub 阅读原文。', 'Could not load. Try again or read the original on GitHub.');
    }
  }

  function route() {
    const brand = brands.find(b => b.slug === location.hash.slice(1));
    if (!brand) { dialog.close(); return; }
    if (!filtered.includes(brand)) reset();
    openBrand(brand);
  }

  function step(change) {
    if (!current || filtered.length <= 1) return;
    const brand = filtered[(filtered.indexOf(current) + change + filtered.length) % filtered.length];
    history.replaceState(history.state, '', '#' + brand.slug);
    openBrand(brand);
  }

  function reset() {
    Object.assign(options, defaults);
    field.value = '';
    render();
    $('categories').scrollLeft = 0;
  }

  function filters(open) {
    $('options').hidden = !open;
    $('filters').setAttribute('aria-expanded', open);
  }

  $('language').onclick = () => {
    language = t('en', 'zh');
    persist('site_lang', language);
    translate();
    render(false);
  };
  field.oninput = () => render();
  $('saved').onclick = () => { options.saved = !options.saved; render(); };
  $('reset').onclick = reset;
  $('reset-options').onclick = () => {
    Object.assign(options, { hue: '', mode: 'all', sort: 'pick' });
    render();
  };
  $('filters').onclick = () => filters($('options').hidden);
  $('more').onclick = () => {
    const before = limit;
    limit += batch;
    gallery.insertAdjacentHTML('beforeend', filtered.slice(before, limit).map(card).join(''));
    updateMore();
    gallery.children[before].querySelector('a').focus({ preventScroll: true });
  };
  for (const view of ['grid', 'list']) {
    $(view).onclick = () => {
      gallery.classList.toggle('list', view === 'list');
      $('list').setAttribute('aria-pressed', view === 'list');
      $('grid').setAttribute('aria-pressed', view === 'grid');
    };
  }

  gallery.onclick = event => {
    const link = event.target.closest('.open');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState({ design: true }, '', link.hash);
    route();
  };

  document.addEventListener('click', event => {
    if (!event.target.closest('#options, #filters')) filters(false);
    const button = event.target.closest('button');
    if (!button) return;
    const { key, value, save, color } = button.dataset;
    if (key) {
      options[key] = key === 'hue' && options.hue === value ? '' : value;
      render();
    }
    if (save) toggleSave(save);
    if (color) copy(color, color);
  });

  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('close').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.onclose = () => {
    current = null;
    document.title = 'Design Index · Lixin Xu';
    if (location.hash) {
      if (history.state?.design) history.back();
      else history.replaceState(null, '', location.pathname + location.search);
    }
    refreshSaved();
  };
  $('copy-spec').onclick = () => copy(markdown, 'DESIGN.md');
  $('download').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
    link.download = 'DESIGN.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.target === $('sections')) return;
    if (dialog.open) {
      if (event.key === 'ArrowRight') step(1);
      if (event.key === 'ArrowLeft') step(-1);
    } else if (event.key === 'Escape' && !$('options').hidden) {
      filters(false);
      $('filters').focus();
    } else if (event.key === '/' && event.target !== field) {
      event.preventDefault();
      field.focus();
    }
  });

  async function init() {
    translate();
    $('notice').textContent = t('正在加载品牌…', 'Loading brands…');
    try {
      [brands, marks, keywords] = await Promise.all([
        readJSON('catalog.json'), readJSON('marks.json').catch(() => ({})), readJSON('keywords.json').catch(() => ({}))
      ]);
      const rank = new Map(featured.map((slug, i) => [slug, i]));
      for (const brand of brands) {
        brand.hue = hue(brand.accent);
        brand.search = normalize([brand.name, brand.slug, keywords[brand.slug], ...categories[brand.category],
          ...modes[brand.mode], ...hues[brand.hue].slice(0, 2), ...brand.colors].join('|'));
      }
      brands.sort((a, b) => (rank.get(a.slug) ?? Infinity) - (rank.get(b.slug) ?? Infinity) || a.name.localeCompare(b.name, 'en'));
      translate();
      render();
      window.addEventListener('hashchange', route);
      route();
    } catch {
      $('notice').textContent = t('未能加载品牌，请刷新页面重试。', 'Unable to load brands. Please reload to try again.');
    }
    gallery.setAttribute('aria-busy', 'false');
  }
  init();
})();
