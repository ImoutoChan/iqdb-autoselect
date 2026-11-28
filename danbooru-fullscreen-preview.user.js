// ==UserScript==
// @name         Danbooru Fullscreen Preview
// @author       ImoutoChan
// @icon         https://raw.githubusercontent.com/danbooru/danbooru/refs/heads/master/public/favicon.svg
// @version      1.9.14
// @description  Left-click a thumbnail to browse posts and their related posts in a full-window viewer. Press F to add the current post to your favorites.
// @match        https://danbooru.donmai.us/*
// @run-at       document-end
// @grant        none
// @noframes
// @downloadURL  https://github.com/ImoutoChan/iqdb-autoselect/raw/master/danbooru-fullscreen-preview.user.js
// @updateURL    https://github.com/ImoutoChan/iqdb-autoselect/raw/master/danbooru-fullscreen-preview.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (!['/', '/posts', '/posts/'].includes(location.pathname)) return;

  const EDGE_WIDTH = 'clamp(26px, 4vw, 72px)';
  const HISTORY_KEY = 'danbooru-fullscreen-preview';
  const CARD = '#posts .post-preview[data-id]';
  const THUMBNAIL = 'img.post-preview-image, .post-preview-link img';
  const BLOCKED = '.blacklisted-active, .blacklisted-hidden, .blacklisted-blurred, [hidden]';

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      dialog {
        --edge: ${EDGE_WIDTH};
        position: fixed; inset: 0; box-sizing: border-box; margin: 0; border: 0;
        width: 100%; height: 100%; max-width: none; max-height: none; padding: 0;
        overflow: hidden; overscroll-behavior: contain; color-scheme: dark;
        background: radial-gradient(ellipse at center, #202128 0%, #0a0b0f 80%);
        color: #f2f2f5; font: 14px/1.4 "Segoe UI", system-ui, sans-serif;
      }
      dialog::backdrop { background: #0a0b0f; }
      [hidden] { display: none !important; }
      .stage { position: absolute; inset: 10px var(--edge) 62px; display: grid;
        place-items: center; grid-template: 100% / 100%; container-type: size; }
      .stage-media { position: relative; }
      .stage-media:not(:has(> img, > video)) { width: min(100cqw, 160px); height: min(100cqh, 160px);
        pointer-events: none; }
      .stage-media > :is(img, video) { display: block; object-fit: contain;
        width: min(100cqw, calc(100cqh * var(--aspect)));
        height: min(100cqh, calc(100cqw / var(--aspect))); }
      .stage-media > img:is(.imoutoExtHide, .imoutoExtRelativeHide):not(:hover) {
        opacity: 0.6; outline: 3px solid red; outline-offset: -3px; }
      .stage-media > img.imoutoExtRelativeHide:not(:hover) { outline-color: green; }
      .favorite-confirmation { position: absolute; inset: 0; display: grid; place-items: center;
        overflow: hidden; container-type: size; pointer-events: none; z-index: 1; }
      .favorite-confirmation > * { grid-area: 1 / 1; }
      .favorite-burst { position: relative; display: grid; place-items: center;
        width: min(clamp(78px, 10vw, 108px), 84cqmin); aspect-ratio: 1; animation: favorite-fade 820ms both; }
      .favorite-heart, .favorite-particle { font: 700 var(--heart-size, min(clamp(54px, 8vw, 80px), 72cqmin))/1 "Segoe UI Symbol", system-ui, sans-serif;
        color: #ffbbda; background: linear-gradient(150deg, #fffbfd 8%, #ffaad2 36%, var(--heart-color, #ff4087) 84%);
        background-clip: text; -webkit-text-fill-color: transparent;
        filter: drop-shadow(0 2px 5px #50122ddd) drop-shadow(0 0 13px #ff71a8e6); }
      .favorite-heart { position: relative; animation: favorite-pop 440ms cubic-bezier(.2,.8,.2,1) both; }
      .favorite-particle { animation: favorite-fly var(--flight-time) linear var(--flight-delay) both; }
      .favorite-burst::before { content: ''; position: absolute; inset: 10%;
        border: 1px solid #ffc2db; border-radius: 50%; box-shadow: 0 0 16px #ff8ab88c;
        animation: favorite-ring 680ms cubic-bezier(.16,1,.3,1) both; }
      .favorite-burst::after { content: ''; position: absolute; top: 50%; left: 50%; translate: -50% -50%;
        width: 4px; height: 4px; border-radius: 50%; color: #ffe1ee;
        box-shadow: -34px -27px 0 1px, 39px -22px 0 0, 29px 34px 0 0.5px, -42px 18px 0 -0.5px;
        animation: favorite-spark 640ms ease-out both; }
      @keyframes favorite-fade { 0%, 100% { opacity: 0; } 15%, 65% { opacity: 1; } }
      @keyframes favorite-pop { 0% { scale: .55; } 54% { scale: 1.12; } 100% { scale: 1; } }
      @keyframes favorite-ring { 0% { opacity: .8; scale: .55; } 100% { opacity: 0; scale: 1.5; } }
      @keyframes favorite-spark {
        0% { opacity: 0; scale: .45; } 22% { opacity: .95; } 100% { opacity: 0; scale: 1.35; } }
      @keyframes favorite-fly {
        0% { opacity: 0; translate: 0 0; rotate: 0deg; scale: .55; }
        14% { opacity: 1; translate: calc(var(--flight-x) * .12) calc(var(--flight-y) * .12); scale: .95; }
        82% { opacity: 1; scale: 1.08; }
        100% { opacity: 0; translate: var(--flight-x) var(--flight-y); rotate: var(--flight-turn); scale: .6; }
      }
      @keyframes favorite-hold { from, to { opacity: 1; } }
      @media (prefers-reduced-motion: reduce) {
        .favorite-burst { animation-name: favorite-hold; }
        .favorite-heart { animation: none; }
        .favorite-particle { visibility: hidden; }
        .favorite-burst::before, .favorite-burst::after { display: none; }
      }
      footer { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%);
        display: flex; align-items: center; gap: 12px; padding: 5px 7px 5px 16px;
        border: 1px solid #ffffff23; border-radius: 24px; background: #191a20; white-space: nowrap; }
      .count { color: #bfc0cb; font-variant-numeric: tabular-nums; }
      .key-hints { display: grid; gap: 1px; font-size: 11px; line-height: 1.2; color: #bfc0cb; }
      .key-hints kbd { font: inherit; color: #eeeef4; }
      a, button { color: inherit; font: inherit; }
      a { text-underline-offset: 3px; }
      button { border: 0; background: #ffffff12; border-radius: 18px; padding: 6px 12px; cursor: pointer; }
      button:disabled { cursor: default; }
      button.saved { color: #ffadc6; }
      a:focus-visible, button:focus-visible { outline: 2px solid #c4b5fd; }
      output { position: absolute; left: 50%; bottom: 64px; transform: translateX(-50%);
        background: #15161dec; border-radius: 12px; padding: 7px 14px; text-align: center; }
      output:empty, .feedback:not(:empty) + .loading { display: none; }
      dialog {
        --default-panel: clamp(265px, 26vw, 380px);
        --max-panel: 65vw;
        --panel: min(clamp(190px, var(--preferred-panel, var(--default-panel)), var(--max-panel)),
                     calc(100% - 2 * var(--edge) - 14px));
      }
      dialog.details-open .stage { left: calc(var(--edge) + var(--panel) + 14px); }
      .panel-grip { position: absolute; left: calc(var(--edge) + var(--panel)); top: 12px; bottom: 62px;
        width: 14px; display: grid; place-items: center; cursor: col-resize; touch-action: none; user-select: none; }
      .panel-grip::after { content: ''; width: 3px; height: 38px; border-radius: 4px; background: #ffffff48; }
      .panel-grip:hover::after, .panel-grip:active::after { background: #c4b5fd; }
      aside { position: absolute; left: var(--edge); top: 12px; bottom: 62px;
        width: var(--panel); box-sizing: border-box; overflow: auto; overscroll-behavior: contain;
        scrollbar-color: #565865 transparent; scrollbar-width: thin; border-radius: 14px; }
      aside section { padding: 14px; margin-bottom: 9px; border-radius: 14px;
        background: #17181e; border: 1px solid #ffffff19; }
      aside h3 { margin: 16px 0 7px; font-size: 13px; color: #e6e5ed; }
      aside h3:first-child { margin-top: 0; }
      aside dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 5px 10px; }
      aside dt, .tag-count { color: #a7a8b7; }
      aside dd { margin: 0; overflow-wrap: anywhere; }
      .id-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
      .id-row span { color: #a7a8b7; }
      .post-id { font-variant-numeric: tabular-nums; user-select: all; }
      .copy-id { margin-left: auto; font-size: 12px; padding: 4px 9px; }
      aside a { color: #abd5ff; text-decoration: none; }
      aside a:hover { text-decoration: underline; }
      .relations, .relations ul { display: grid; list-style: none; margin: 0; padding: 0; gap: 8px; }
      .relations { grid-template-columns: minmax(0, 1fr); }
      .relations ul { grid-template-columns: repeat(auto-fill, min(100%, clamp(104px, 9vw, 136px)));
        align-items: start; }
      .relations > li + li { border-top: 1px solid #ffffff19; padding-top: 8px; }
      .relations li { min-width: 0; }
      .relation-parent-id { color: #bfc0cb; font-size: 11px; }
      .relations a { --tint: #c7b2fc; position: relative; display: grid; align-content: start; padding: 5px; border-radius: 9px;
        background: #222129; border: 1px solid color-mix(in srgb, var(--tint) 48%, transparent);
        color: var(--tint); font-size: 12px; line-height: 1.35; text-align: center; }
      .relations .parent { --tint: #8ed9aa; } .relations .child { --tint: #ffc37c; }
      .relations a:hover { border-color: var(--tint); background: #303039; text-decoration: none; }
      .relations a[aria-current="true"] { border-color: #ffd365; box-shadow: 0 0 0 2px #ffd365;
        color: #ffe3a0; background: #383024; }
      .relations img { width: 100%; height: clamp(100px, 9vw, 148px); object-fit: contain;
        background: #101015; border-radius: 5px; margin-bottom: 5px; }
      .tile-heart { position: absolute; top: 7px; right: 7px; display: grid; place-items: center;
        width: 22px; height: 22px; border-radius: 50%; color: #ffabc6; background: #20151df2;
        font: bold 16px/1 "Segoe UI", sans-serif; pointer-events: none; }
      .tags { display: grid; gap: 2px; overflow-wrap: anywhere; }
      .tags .wiki { margin-right: 6px; color: #a8a9b7; }
      .tag-count { font-size: 11px; margin-left: 5px; }
      .artist a { color: #ff9da8; } .copyright a { color: #c1afff; }
      .character a { color: #8ed9aa; } .meta a { color: #efc984; }
      footer { max-width: calc(100% - 2 * var(--edge)); box-sizing: border-box; gap: 7px; }
      footer button { padding-inline: 9px; }
      @media (max-width: 720px) {
        dialog { --default-panel: 310px; --max-panel: 100vw; }
        dialog.details-open .stage { left: var(--edge); }
        footer { flex-wrap: wrap; justify-content: center; width: max-content; }
        .stage, aside, .panel-grip { bottom: 90px; }
      }
    </style>
    <dialog lang="en" aria-label="Danbooru post viewer">
      <div class="stage"><div class="stage-media">
        <div class="favorite-confirmation" aria-hidden="true"></div>
      </div></div>
      <aside id="post-panel" aria-label="Post details" hidden>
        <section hidden><h3>Related posts</h3><ul class="relations" aria-label="Related post tree"></ul></section>
        <section><h3>Details</h3>
          <div class="id-row"><span>ID</span><strong class="post-id"></strong>
            <button type="button" class="copy-id" title="Copy post ID">Copy</button></div>
          <div class="post-details"></div>
        </section>
      </aside>
      <div class="panel-grip" role="separator" aria-orientation="vertical" aria-label="Details panel width"
        aria-controls="post-panel" title="Drag to resize. Double-click to restore the default width." hidden></div>
      <footer><span class="key-hints"><span><kbd>← →</kbd> results</span><span><kbd>↑ ↓</kbd> tree</span></span>
        <span class="count"></span><a target="_blank" rel="noopener" title="Open post in a new tab"></a>
        <button class="origin" title="Return to the original search result" hidden></button>
        <button class="details" aria-controls="post-panel">Details</button>
        <button class="fav" title="Add to favorites (F)"></button></footer>
      <output class="feedback" role="status"></output>
      <output class="loading" role="status"></output>
    </dialog>`;
  document.body.append(host);
  const dialog = root.querySelector('dialog');
  const stage = root.querySelector('.stage');
  const stageMedia = root.querySelector('.stage-media');
  const status = root.querySelector('.loading');
  const feedback = root.querySelector('.feedback');
  const favoriteConfirmation = root.querySelector('.favorite-confirmation');
  let lastFavoriteScatter = -Infinity;
  const link = root.querySelector('footer a');
  const panel = root.querySelector('aside');
  const grip = root.querySelector('.panel-grip');
  const widthKey = 'danbooru-hover.panel-width';
  let drag = null;
  let suppressResizeClick = false;
  try {
    const width = Number(localStorage.getItem(widthKey));
    if (Number.isFinite(width) && width > 0) dialog.style.setProperty('--preferred-panel', width + 'px');
  } catch { /* The current tab can still resize with storage disabled. */ }

  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, offset: event.clientX - panel.getBoundingClientRect().right, moved: false };
  });
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const width = event.clientX - panel.getBoundingClientRect().left - drag.offset;
    dialog.style.setProperty('--preferred-panel', Math.round(width) + 'px');
    drag.moved = true;
  }, true);
  function finishResize() {
    if (!drag) return;
    const { id, moved } = drag;
    drag = null;
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    if (!moved) return;
    suppressResizeClick = true;
    const width = panel.offsetWidth;
    dialog.style.setProperty('--preferred-panel', width + 'px');
    try { localStorage.setItem(widthKey, String(width)); } catch { /* Keep the in-tab size. */ }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, event => { if (event.pointerId === drag?.id) finishResize(); }, true);
  }
  dialog.addEventListener('pointerdown', () => { suppressResizeClick = false; }, true);
  dialog.addEventListener('click', event => {
    if (!suppressResizeClick || !event.detail) return;
    suppressResizeClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  grip.addEventListener('dblclick', () => {
    dialog.style.removeProperty('--preferred-panel');
    try { localStorage.removeItem(widthKey); } catch { /* Keep the in-tab default. */ }
  });
  const tree = panel.querySelector('.relations');
  const postDetails = panel.querySelector('.post-details');
  const postId = panel.querySelector('.post-id');
  const copyId = panel.querySelector('.copy-id');
  const family = new Map();
  let drawnRoot, treeDirty = true, treeFrame = 0;
  const details = root.querySelector('.details');
  const origin = root.querySelector('.origin');
  const panelCache = new Map();
  let session;
  let closing = false;
  let preloadPlan;
  let activePreloads = 0;
  const pendingOriginals = new Set();
  let loadingOriginal = false;
  let showDetails = window.innerWidth > 720;
  let relatedId = null;
  const fav = root.querySelector('.fav');
  const cache = new Map();
  const saved = new Set();
  const saving = new Map();
  const favoriteRevisions = new Map();
  let repeatWhileSaving = false;
  let cards = [], index = -1, generation = 0;
  let lastWheel = -Infinity, wheelSum = 0, lastInput = -Infinity;

  function available(card) {
    return /^\d+$/.test(card.dataset.id) && !card.closest(BLOCKED) &&
      card.getClientRects().length > 0 && getComputedStyle(card).visibility === 'visible';
  }

  function thumbnailAt(target, x, y) {
    const card = target?.closest?.(CARD);
    if (!card || !available(card)) return null;
    const image = card.querySelector(THUMBNAIL);
    if (!image?.naturalWidth || !image.naturalHeight || !target.contains(image)) return null;
    const css = getComputedStyle(image);
    if (css.visibility !== 'visible') return null;
    const bounds = image.getBoundingClientRect();
    const left = bounds.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft);
    const top = bounds.top + parseFloat(css.borderTopWidth) + parseFloat(css.paddingTop);
    const width = bounds.right - left - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight);
    const height = bounds.bottom - top - parseFloat(css.borderBottomWidth) - parseFloat(css.paddingBottom);
    if (x < left || x >= left + width || y < top || y >= top + height) return null;
    if (!['contain', 'scale-down', 'none'].includes(css.objectFit)) return card;

    const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const scale = css.objectFit === 'none' ? 1 : css.objectFit === 'scale-down' ? Math.min(1, fit) : fit;
    const paintedWidth = image.naturalWidth * scale;
    const paintedHeight = image.naturalHeight * scale;
    const [px, py] = css.objectPosition.split(' ');
    const offset = (space, value) => value.endsWith('%') ? space * parseFloat(value) / 100 : parseFloat(value);
    const imageLeft = left + offset(width - paintedWidth, px);
    const imageTop = top + offset(height - paintedHeight, py);
    return x >= imageLeft && x < imageLeft + paintedWidth && y >= imageTop && y < imageTop + paintedHeight ? card : null;
  }

  document.addEventListener('click', event => {
    if (dialog.open || event.button !== 0 || event.detail === 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const card = thumbnailAt(event.target, event.clientX, event.clientY);
    if (!card) return;
    if (!open(card)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function open(card, postId = card.dataset.id) {
    cards = [...document.querySelectorAll(CARD)].filter(available);
    index = cards.indexOf(card);
    if (index < 0) return false;
    session = new AbortController();
    relatedId = postId === card.dataset.id ? null : postId;
    dialog.showModal();
    lastWheel = lastInput = -Infinity;
    wheelSum = 0;
    render();
    return true;
  }

  function currentId() { return relatedId ?? cards[index]?.dataset.id; }

  function copyImoutoClasses(image) {
    const card = relatedId ? cards.find(card => card.dataset.id === relatedId) : cards[index];
    const thumbnail = card?.querySelector(THUMBNAIL);
    const isImoutoClass = name => name.startsWith('imouto');
    image.classList.remove(...[...image.classList].filter(isImoutoClass));
    if (thumbnail) image.classList.add(...[...thumbnail.classList].filter(isImoutoClass));
  }

  function updateHistory(postId) {
    const resultId = cards[index].dataset.id;
    const preview = history.state?.[HISTORY_KEY];
    if (preview?.resultId === resultId && preview.postId === postId) return;
    const state = { ...history.state, [HISTORY_KEY]: { resultId, postId } };
    try {
      if (preview) history.replaceState(state, '', link.href);
      else history.pushState(state, '', link.href);
    } catch (error) {
      // History updates can be throttled during rapid navigation.
      if (error.name !== 'SecurityError') throw error;
    }
  }

  function restoreHistory() {
    const preview = history.state?.[HISTORY_KEY];
    if (preview && dialog.open && cards[index].dataset.id === preview.resultId && currentId() === preview.postId) return;
    close();
    if (!preview) return;
    const card = document.querySelector(CARD + '[data-id="' + CSS.escape(preview.resultId) + '"]');
    if (!card || !open(card, preview.postId)) location.reload();
  }

  async function writePostId(id, removal) {
    try {
      if (removal && typeof ClipboardItem === 'function') {
        // Start the write during the click and provide the ID only after removal succeeds.
        const text = removal.then(() => new Blob([id], { type: 'text/plain' }));
        text.catch(() => {});
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
      } else {
        if (removal) await removal;
        await navigator.clipboard.writeText(id);
      }
      return true;
    } catch {
      return false;
    }
  }

  copyId.addEventListener('click', async () => {
    const id = currentId();
    if (!id) return;
    const token = generation;
    const copied = await writePostId(id);
    if (token === generation) copyId.textContent = copied ? 'Copied' : 'Copy failed';
  });

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function webUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url : null;
    } catch { return null; }
  }

  function copyLink(source) {
    const url = webUrl(source.getAttribute('href'));
    const label = source.textContent.trim() || url?.hostname || '';
    if (!url) return document.createTextNode(label);
    const anchor = element('a', label);
    anchor.href = url.href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.title = source.getAttribute('title') || url.href;
    return anchor;
  }

  function addFacts(container, page) {
    const list = element('dl');
    for (const [field, label] of [['date', 'Date'], ['size', 'File'], ['source', 'Source']]) {
      const row = page.querySelector('#post-info-' + field);
      if (!row) continue;
      const value = element('dd');
      for (const part of row.childNodes) {
        if (part.nodeType === Node.TEXT_NODE) value.append(part.textContent.replace(/^\s*(Date|Size|Source):\s*/i, ''));
        else if (part.nodeType === Node.ELEMENT_NODE) {
          value.append(part.matches('a') ? copyLink(part) : part.textContent);
        }
      }
      const time = row.querySelector('time[datetime]');
      if (time) value.title = new Date(time.dateTime).toLocaleString('en');
      if (!value.textContent.trim()) value.textContent = '—';
      list.append(element('dt', label), value);
    }
    container.append(list);
  }

  function addTags(container, page) {
    for (const group of page.querySelectorAll('#tag-list ul')) {
      const category = [...group.classList].find(name => name.endsWith('-tag-list'))?.replace(/-tag-list$/, '');
      const list = element('div', '', 'tags ' + (category || ''));
      for (const tag of group.querySelectorAll('li[data-tag-name]')) {
        const search = tag.querySelector('.search-tag');
        if (!search) continue;
        const row = element('div');
        const wiki = tag.querySelector('.wiki-link');
        if (wiki) {
          const help = copyLink(wiki);
          if (help instanceof HTMLAnchorElement) help.className = 'wiki';
          row.append(help);
        }
        if (tag.querySelector('.nested-tag-icon')) row.append('↳ ');
        row.append(copyLink(search));
        const count = tag.querySelector('.post-count');
        if (count) {
          const badge = element('span', count.textContent.trim(), 'tag-count');
          badge.title = count.getAttribute('title') || '';
          row.append(badge);
        }
        list.append(row);
      }
      if (list.childElementCount) container.append(element('h3', group.previousElementSibling?.textContent.trim() || category), list);
    }
  }

  function blockedRelative(card) {
    if (card.closest(BLOCKED) || document.querySelector('#posts [data-id="' + card.dataset.id + '"]')?.closest(BLOCKED)) return true;
    const rules = document.querySelector('#blacklist-box')?.blacklist?.rules;
    if (!rules?.length) return false;
    const flags = (card.dataset.flags || '').split(/\s+/).filter(Boolean).map(flag => 'status:' + flag);
    const tags = new Set([...(card.dataset.tags || '').split(/\s+/), ...flags, 'rating:' + card.dataset.rating, 'uploaderid:' + card.dataset.uploaderId]);
    const post = { tags, score: Number(card.dataset.score) };
    return rules.some(rule => rule.enabled && rule.match(post));
  }

  function familyNode(id) {
    if (!family.has(id)) family.set(id, { id, parent: null, children: new Set(), thumb: '', visible: false });
    return family.get(id);
  }

  function familyRoot(node) {
    const path = new Set();
    while (node.parent && !path.has(node)) {
      path.add(node);
      node = node.parent;
    }
    // A malformed cycle still needs a consistent entry point for every member.
    if (path.has(node)) {
      let member = node.parent;
      for (let first = node; member !== first; member = member.parent) {
        if (Number(member.id) < Number(node.id)) node = member;
      }
    }
    return node;
  }

  function readRelations(page, id) {
    const self = familyNode(id);
    const relatives = new Set();
    let changed = !self.visible;
    self.visible = true;

    function connect(parent, child) {
      if (!parent || parent === child || child.parent === parent) return;
      child.parent?.children.delete(child);
      child.parent = parent;
      parent.children.add(child);
      changed = true;
    }

    const search = page.querySelector('.post-notice-child a[href*="parent"]');
    const parentId = webUrl(search?.getAttribute('href'))?.searchParams.get('tags')?.match(/^parent:(\d+)$/)?.[1];
    const parent = parentId ? familyNode(parentId) : null;
    connect(parent, self);
    for (const card of page.querySelectorAll('#has-parent-relationship-preview .post-preview, #has-children-relationship-preview .post-preview')) {
      const target = card.dataset.id;
      if (!/^\d+$/.test(target) || blockedRelative(card)) continue;
      const node = familyNode(target);
      const thumb = webUrl(card.querySelector('img')?.getAttribute('src'))?.href || '';
      if (!node.visible || (thumb && !node.thumb)) changed = true;
      node.visible = true;
      node.thumb ||= thumb;
      if (target !== id) relatives.add(target);
      if (card.closest('#has-children-relationship-preview')) connect(self, node);
      else connect(parent, node);
    }

    if (changed && dialog.open && familyRoot(self) === familyRoot(familyNode(currentId()))) {
      treeDirty = true;
      if (!treeFrame && showDetails) treeFrame = requestAnimationFrame(drawFamily);
    }
    return [...relatives];
  }

  function drawFamily() {
    cancelAnimationFrame(treeFrame);
    treeFrame = 0;
    if (!dialog.open) return;
    const selected = familyNode(currentId());
    const top = familyRoot(selected);
    if (treeDirty || drawnRoot !== top) {
      const focused = root.activeElement?.closest('.relations a')?.dataset.postId;
      const fragment = document.createDocumentFragment();
      const seen = new Set();
      const levels = [];
      const stack = [{ node: top, depth: 0 }];
      while (stack.length) {
        const { node, depth } = stack.pop();
        if (seen.has(node)) continue;
        seen.add(node);
        const children = [...node.children].filter(child => !seen.has(child)).sort((a, b) => Number(b.id) - Number(a.id));
        if (node.visible) {
          if (!levels[depth]) {
            const level = element('li');
            const row = element('ul');
            row.setAttribute('aria-label', 'Level ' + (depth + 1));
            level.append(row);
            fragment.append(level);
            levels[depth] = row;
          }
          const item = element('li');
          const tile = element('a');
          tile.dataset.postId = node.id;
          tile.href = '/posts/' + node.id;
          tile.target = '_blank';
          tile.rel = 'noopener';
          if (node.thumb) {
            const image = new Image();
            image.loading = 'lazy';
            image.alt = '';
            image.src = node.thumb;
            tile.append(image);
          }
          const heart = element('span', '♥', 'tile-heart');
          heart.setAttribute('role', 'img');
          heart.setAttribute('aria-label', 'Favorited');
          heart.hidden = !favoriteShown(node.id);
          tile.append(heart, element('strong'), element('span', '#' + node.id));
          if (node.parent?.visible) {
            tile.append(element('small', '↳ Parent #' + node.parent.id, 'relation-parent-id'));
          }
          item.append(tile);
          levels[depth].append(item);
        }
        const childDepth = node.visible ? depth + 1 : depth;
        for (const child of children) stack.push({ node: child, depth: childDepth });
      }
      tree.replaceChildren(fragment);
      tree.parentElement.hidden = tree.querySelectorAll('a[data-post-id]').length < 2;
      if (focused) tree.querySelector('[data-post-id="' + focused + '"]')?.focus({ preventScroll: true });
      drawnRoot = top;
      treeDirty = false;
    }
    for (const tile of tree.querySelectorAll('a')) {
      const node = family.get(tile.dataset.postId);
      const current = node === selected;
      const sibling = node.parent && node.parent === selected.parent;
      const parent = node === selected.parent || node === top;
      tile.className = parent ? 'parent' : sibling ? 'sibling' : 'child';
      const label = current ? 'Current' : node === selected.parent ? 'Parent' :
        node === top ? 'Root' : sibling ? 'Sibling' : 'Child';
      tile.querySelector('strong').textContent = label;
      tile.title = label + ' · #' + node.id + (node.parent?.visible ? ' · parent #' + node.parent.id : '');
      if (current) tile.setAttribute('aria-current', 'true');
      else tile.removeAttribute('aria-current');
    }
  }

  function requestPanel(id) {
    if (panelCache.has(id)) return panelCache.get(id);
    const { signal } = session;
    const revision = favoriteRevisions.get(id);
    const ready = (async () => {
      const response = await fetch('/posts/' + id, { signal, headers: { Accept: 'text/html' } });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      // A template keeps the fetched page inert, including scripts and media.
      const template = document.createElement('template');
      template.innerHTML = await response.text();
      signal.throwIfAborted();
      const page = template.content;
      if (!page.querySelector('#post-information, #tag-list')) throw new Error('Post page unavailable');
      const info = element('div');
      addFacts(info, page);
      addTags(info, page);
      const heart = page.querySelector('.fav-buttons-true, .fav-buttons-false');
      if (heart && revision === favoriteRevisions.get(id) && !saving.has(id)) {
        if (heart.classList.contains('fav-buttons-true')) saved.add(id);
        else saved.delete(id);
        updateFavorite(id);
      }
      return { content: info, relatives: readRelations(page, id) };
    })();
    panelCache.set(id, ready);
    ready.catch(() => { if (panelCache.get(id) === ready) panelCache.delete(id); });
    return ready;
  }

  async function updatePanel() {
    if (!showDetails) finishResize();
    grip.hidden = !showDetails;
    panel.hidden = !showDetails;
    dialog.classList.toggle('details-open', showDetails);
    details.setAttribute('aria-expanded', String(showDetails));
    if (!showDetails) return;
    const token = generation;
    const id = currentId();
    const selected = familyNode(id);
    if (!selected.thumb) {
      const preview = document.querySelector('#posts [data-id="' + id + '"] img');
      selected.thumb = preview?.currentSrc || preview?.src || '';
      if (selected.thumb) treeDirty = true;
    }
    if (!selected.visible) treeDirty = true;
    selected.visible = true;
    drawFamily();
    if (!panelCache.has(id)) postDetails.textContent = 'Loading details…';
    try {
      const { content, relatives } = await requestPanel(id);
      if (token !== generation || !showDetails) return;
      drawFamily();
      postDetails.replaceChildren(content);
      // A manual retry can reveal links the background request couldn't read.
      if (preloadPlan) enqueueRelatives(preloadPlan, relatives);
    } catch (error) {
      if (token !== generation || !showDetails) return;
      const retry = element('button', 'Retry');
      retry.addEventListener('click', updatePanel, { once: true });
      postDetails.replaceChildren(element('p', 'Could not load post details · ' + error.message), retry);
    }
  }

  function openRelative(id) {
    if (id === currentId()) return;
    relatedId = id === cards[index].dataset.id ? null : id;
    render();
  }

  function stepFamily(direction) {
    const id = currentId();
    if (treeDirty || drawnRoot !== familyRoot(familyNode(id))) drawFamily();
    const tiles = [...tree.querySelectorAll('a[data-post-id]')];
    const position = tiles.findIndex(tile => tile.dataset.postId === id);
    if (position < 0) return;
    const next = tiles[position + direction];
    if (!next) return;
    openRelative(next.dataset.postId);
    if (showDetails) {
      if (tree.contains(root.activeElement)) next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  details.addEventListener('click', () => { showDetails = !showDetails; updatePanel(); });
  panel.addEventListener('click', event => {
    const tile = event.target.closest('a[data-post-id]');
    if (!tile || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openRelative(tile.dataset.postId);
  });
  origin.addEventListener('click', () => { relatedId = null; render(); });

  dialog.addEventListener('click', event => {
    if (event.button !== 0 || (event.target !== dialog && event.target !== stage) || closing) return;
    if (history.state?.[HISTORY_KEY]) {
      closing = true;
      history.back();
    } else {
      close();
    }
  });
  stage.addEventListener('mousedown', event => {
    if (event.button === 1 && event.target.matches('img, video')) event.preventDefault();
  });
  stage.addEventListener('auxclick', event => {
    if (event.button !== 1 || !event.target.matches('img, video')) return;
    event.preventDefault();
    window.open('/posts/' + currentId(), '_blank', 'noopener');
  });

  function discard(id) {
    const entry = cache.get(id);
    pendingOriginals.delete(id);
    entry.pendingOriginal?.removeAttribute('src');
    entry.controller.abort();
    if (entry.node instanceof HTMLVideoElement) {
      entry.node.pause();
      entry.node.removeAttribute('src');
      entry.node.load();
    } else if (entry.node) {
      entry.node.removeAttribute('src');
    }
    cache.delete(id);
  }

  function close() {
    if (!dialog.open) return;
    finishResize();
    generation++;
    dialog.close();
    favoriteConfirmation.replaceChildren();
    closing = false;
    stageMedia.querySelector('img, video')?.remove();
    for (const id of cache.keys()) discard(id);
    cards = [];
    index = -1;
    relatedId = null;
    preloadPlan = null;
    session.abort();
    cancelAnimationFrame(treeFrame);
    treeFrame = 0;
    drawnRoot = null;
    treeDirty = true;
    family.clear();
    tree.replaceChildren();
    postDetails.replaceChildren();
    panel.scrollTop = 0;
    panelCache.clear();
  }

  function requestMedia(id) {
    if (cache.has(id)) return cache.get(id).ready;
    const entry = { controller: new AbortController(), node: null };
    const signal = entry.controller.signal;
    entry.ready = (async () => {
      const response = await fetch('/posts/' + id + '.json?only=id,file_ext,file_url,large_file_url', { signal });
      if (!response.ok) throw new Error('Could not load post · HTTP ' + response.status);
      const post = await response.json();
      signal.throwIfAborted();
      const video = ['webm', 'mp4', 'zip'].includes(post.file_ext);
      const url = post.file_ext === 'zip' ? post.large_file_url : (post.large_file_url || post.file_url);
      if (!url || post.file_ext === 'swf' || (post.file_ext === 'zip' && !/\.(webm|mp4)(\?|$)/i.test(url))) {
        throw new Error('This file cannot be previewed. Use the post link below to open it.');
      }
      const node = video ? document.createElement('video') : new Image();
      entry.node = node;
      if (video) {
        node.controls = node.loop = node.muted = node.playsInline = true;
        node.preload = 'metadata';
      } else {
        node.alt = 'Post #' + id;
      }
      await new Promise((resolve, reject) => {
        node.addEventListener(video ? 'loadedmetadata' : 'load', resolve, { once: true, signal });
        node.addEventListener('error', () => reject(new Error('Could not load the media file.')), { once: true, signal });
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        node.src = url;
      });
      const aspect = video ? node.videoWidth / node.videoHeight : node.naturalWidth / node.naturalHeight;
      node.style.setProperty('--aspect', Number.isFinite(aspect) && aspect > 0 ? aspect : 1);
      if (!video && post.file_url && new URL(post.file_url, location.href).href !== node.src) {
        entry.originalUrl = post.file_url;
        pendingOriginals.add(id);
      }
    })();
    cache.set(id, entry);
    entry.ready.catch(() => { if (cache.get(id) === entry) discard(id); });
    return entry.ready;
  }

  function favoriteShown(id) {
    return saving.get(id) ?? saved.has(id);
  }

  function updateFavorite(id = currentId()) {
    const isSaved = favoriteShown(id);
    const heart = tree.querySelector('[data-post-id="' + id + '"] .tile-heart');
    if (heart) heart.hidden = !isSaved;
    if (id !== currentId()) return;
    fav.classList.toggle('saved', isSaved);
    fav.setAttribute('aria-pressed', String(isSaved));
    fav.disabled = saving.has(id);
    fav.title = isSaved ? 'Remove from favorites' : 'Add to favorites (F)';
    fav.textContent = fav.disabled ? 'Saving…' : isSaved ? '♥ Favorited' : '♡ Favorite · F';
  }

  function showFavoriteConfirmation(repeated = false) {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const alreadyAnimating = favoriteConfirmation.childElementCount > 0;
    if (reducedMotion || !favoriteConfirmation.querySelector('.favorite-burst')) {
      const burst = element('span', '', 'favorite-burst');
      burst.append(element('span', '♥', 'favorite-heart'));
      burst.addEventListener('animationend', event => {
        if (event.target === burst && !event.pseudoElement) burst.remove();
      });
      if (reducedMotion) favoriteConfirmation.replaceChildren(burst);
      else favoriteConfirmation.prepend(burst);
    }
    if (!reducedMotion && (alreadyAnimating || repeated)) scatterFavoriteHearts();
  }

  function scatterFavoriteHearts() {
    const now = performance.now();
    if (now - lastFavoriteScatter < 72) return;
    lastFavoriteScatter = now;

    const width = favoriteConfirmation.clientWidth;
    const height = favoriteConfirmation.clientHeight;
    const size = Math.min(40, Math.min(width, height) * 0.22);
    const edgeMargin = size * 0.8;
    const spreadX = Math.min(240, width * 0.42, width / 2 - edgeMargin);
    const spreadY = Math.min(210, height * 0.42, height / 2 - edgeMargin);
    const phase = Math.random() * 2 * Math.PI;
    const colors = ['#ff2476', '#ff557f', '#ee40bb'];
    for (const [index, color] of colors.entries()) {
      const angle = phase + 2 * Math.PI * index / colors.length;
      const reach = 0.78 + Math.random() * 0.22;
      const heart = element('span', '♥', 'favorite-particle');
      heart.style.setProperty('--heart-color', color);
      heart.style.setProperty('--heart-size', Math.round(size * (0.68 + Math.random() * 0.32)) + 'px');
      heart.style.setProperty('--flight-x', Math.round(Math.cos(angle) * reach * spreadX) + 'px');
      heart.style.setProperty('--flight-y', Math.round(Math.sin(angle) * reach * spreadY) + 'px');
      heart.style.setProperty('--flight-turn', Math.round(Math.cos(angle) * 28) + 'deg');
      heart.style.setProperty('--flight-time', Math.round(900 + Math.random() * 200) + 'ms');
      heart.style.setProperty('--flight-delay', index * 24 + 'ms');
      heart.addEventListener('animationend', () => heart.remove(), { once: true });
      favoriteConfirmation.append(heart);
    }
  }

  // Walk links breadth-first. Shared promises let a click use work already in flight.
  function enqueueRelatives(plan, ids) {
    for (const id of ids) {
      if (plan.seen.has(id)) continue;
      plan.seen.add(id);
      plan.pending.add(id);
    }
    pumpPreloads();
  }

  async function preloadOriginal() {
    if (loadingOriginal || !pendingOriginals.size) return;
    const id = pendingOriginals.has(currentId()) ? currentId() : pendingOriginals.values().next().value;
    pendingOriginals.delete(id);
    const entry = cache.get(id);
    loadingOriginal = true;
    const image = new Image();
    entry.pendingOriginal = image;
    image.alt = entry.node.alt;
    image.fetchPriority = 'low';
    try {
      image.src = entry.originalUrl;
      await image.decode();
      if (cache.get(id) !== entry) return;
      image.style.setProperty('--aspect', image.naturalWidth / image.naturalHeight);
      if (entry.node.parentElement === stageMedia && currentId() === id) {
        copyImoutoClasses(image);
        entry.node.replaceWith(image);
      }
      entry.node = image;
    } catch {
      // A missing or undecodable original leaves the loaded sample available.
    } finally {
      entry.pendingOriginal = null;
      loadingOriginal = false;
      pumpPreloads();
    }
  }

  function pumpPreloads() {
    const plan = preloadPlan;
    if (!plan) return;
    while (activePreloads < 2 && plan.pending.size) {
      const id = plan.pending.values().next().value;
      plan.pending.delete(id);
      activePreloads++;
      const info = requestPanel(id).then(({ relatives }) => {
        if (plan === preloadPlan) enqueueRelatives(plan, relatives);
      });
      Promise.allSettled([info, requestMedia(id)]).then(() => {
        activePreloads--;
        pumpPreloads();
      });
    }
    if (!activePreloads && !plan.pending.size) {
      for (const id of cache.keys()) if (!plan.seen.has(id)) discard(id);
      for (const id of panelCache.keys()) if (!plan.seen.has(id)) panelCache.delete(id);
      preloadOriginal();
    }
  }

  async function render() {
    const token = ++generation;
    favoriteConfirmation.replaceChildren();
    const id = currentId();
    const nearby = cards.slice(Math.max(0, index - 1), index + 2).map(card => card.dataset.id);
    const previousMedia = stageMedia.querySelector('img, video');
    if (previousMedia instanceof HTMLVideoElement) previousMedia.pause();
    previousMedia?.remove();
    root.querySelector('.count').textContent = (index + 1) + ' / ' + cards.length;
    link.href = '/posts/' + id;
    updateHistory(id);
    link.textContent = '#' + id;
    postId.textContent = id;
    copyId.textContent = 'Copy';
    origin.hidden = !relatedId;
    origin.textContent = '↩ #' + cards[index].dataset.id;
    updatePanel();
    updateFavorite();
    feedback.textContent = '';
    status.textContent = 'Loading…';
    const ready = requestMedia(id);
    if (preloadPlan?.index !== index) preloadPlan = { index, seen: new Set(), pending: new Set() };
    enqueueRelatives(preloadPlan, [id, ...nearby]);
    try {
      await ready;
      if (token !== generation) return;
      const node = cache.get(id).node;
      if (node instanceof HTMLImageElement) copyImoutoClasses(node);
      stageMedia.append(node);
      status.textContent = '';
      if (node instanceof HTMLVideoElement) node.play().catch(() => {});
      if (pendingOriginals.has(id)) pumpPreloads();
    } catch (error) {
      if (token === generation) status.textContent = error.message;
    }
  }

  function step(direction) {
    const next = index + direction;
    if (next < 0 || next >= cards.length) return;
    panel.scrollTop = 0;
    index = next;
    relatedId = null;
    render();
  }

  async function requestFavorite(id, shouldSave) {
    const token = document.querySelector('meta[name="csrf-token"]')?.content;
    const response = await fetch(shouldSave ? '/favorites.json' : '/favorites/' + id + '.json', {
      method: shouldSave ? 'POST' : 'DELETE', credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(token ? { 'X-CSRF-Token': token } : {}) },
      body: shouldSave ? new URLSearchParams({ post_id: id }) : undefined
    });
    if ([401, 403].includes(response.status)) throw new Error('Check that you are signed in to Danbooru and that your account can edit favorites.');
    if (!response.ok) {
      const detail = await response.text();
      if (!shouldSave || response.status !== 422 || !/already favorited/i.test(detail)) {
        const action = shouldSave ? 'add this post to favorites' : 'remove this post from favorites';
        throw new Error('Could not ' + action + ' · HTTP ' + response.status);
      }
    } else if (response.status !== 204 && !response.headers.get('content-type')?.includes('json')) {
      throw new Error('Check that you are signed in to Danbooru and try again.');
    }
  }

  async function setFavorite(shouldSave) {
    const id = currentId();
    if (!id) return;
    if (saving.has(id)) {
      if (shouldSave && saving.get(id)) repeatWhileSaving = true;
      return;
    }
    if (shouldSave === saved.has(id)) {
      if (shouldSave) showFavoriteConfirmation();
      return;
    }
    const token = generation;
    repeatWhileSaving = false;
    saving.set(id, shouldSave);
    favoriteConfirmation.replaceChildren();
    feedback.textContent = '';
    updateFavorite();
    const request = requestFavorite(id, shouldSave);
    const copying = shouldSave ? null : writePostId(id, request);
    try {
      await request;
      favoriteRevisions.set(id, (favoriteRevisions.get(id) || 0) + 1);
      if (shouldSave) saved.add(id);
      else saved.delete(id);
    } catch (error) {
      if (id === currentId()) feedback.textContent = error.message;
      return;
    } finally {
      saving.delete(id);
      updateFavorite(id);
    }
    if (shouldSave) {
      if (token === generation) showFavoriteConfirmation(repeatWhileSaving);
      return;
    }
    const copied = await copying;
    if (token !== generation) return;
    copyId.textContent = copied ? 'Copied' : 'Copy failed';
    feedback.textContent = copied ? 'Post ID copied' : 'Could not copy post ID';
  }

  dialog.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.composedPath().includes(panel)) {
      panel.scrollBy(0, (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? panel.clientHeight : 1));
      return;
    }
    const now = performance.now();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (now - lastInput > 160 || Math.sign(delta) !== Math.sign(wheelSum)) wheelSum = 0;
    lastInput = now;
    if (now - lastWheel < 180) return;
    wheelSum += delta * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(wheelSum) < 18) return;
    step(Math.sign(wheelSum));
    lastWheel = now;
    wheelSum = 0;
  }, { passive: false });

  window.addEventListener('keydown', event => {
    if (!dialog.open || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && event.code !== 'KeyF') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.code === 'KeyF') { if (!event.repeat || favoriteShown(currentId())) setFavorite(true); }
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') stepFamily(event.key === 'ArrowUp' ? -1 : 1);
    else step(event.key === 'ArrowLeft' ? -1 : 1);
  }, true);
  dialog.addEventListener('cancel', event => event.preventDefault());
  fav.addEventListener('click', () => setFavorite(!saved.has(currentId())));
  window.addEventListener('popstate', restoreHistory);
  window.addEventListener('pageshow', event => { if (event.persisted) restoreHistory(); });
  window.addEventListener('pagehide', close);
})();
