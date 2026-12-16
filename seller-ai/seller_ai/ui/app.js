import { createWorkspaceViews } from './workspace.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const apiBase = new URL('./api/', location.href.split('#')[0]);
const assets = new URL('./icons.svg', import.meta.url);
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'USD', maximumFractionDigits: 5 });
const number = new Intl.NumberFormat('en-IN');
const statuses = {
  draft: 'Draft', review: 'Needs review', approved: 'Approved', archived: 'Archived',
  passed: 'Passed', unreported: 'Unreported', pending: 'Pending', cancelling: 'Cancelling', queued: 'Queued', running: 'Running', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
  verified: 'Verified', ai_detected: 'AI detected', ai_suggested: 'AI suggested', needs_review: 'Needs review',
  missing: 'Missing', conflict: 'Conflicting information', not_applicable: 'Not applicable',
  critical: 'Critical', warning: 'Warning', active: 'Active', paused: 'Paused', open: 'Open', resolved: 'Resolved',
};
const sections = [
  ['Workspace', [
    ['dashboard', 'Overview', 'grid'], ['catalogue', 'Master catalogue', 'box'],
    ['add', 'Add product', 'plus'], ['import', 'Bulk import', 'upload'],
  ]],
  ['Marketplaces', [
    ['publish', 'Go Live', 'store'],
    ['templates', 'Templates & mapping', 'layers'], ['listing', 'Export centre', 'download'],
    ['exports', 'Export history', 'clock'], ['portal', 'Seller-panel uploads', 'store'],
    ['amazonBatch', 'Amazon batches', 'layers'],
  ]],
  ['Catalogue tools', [
    ['variants', 'Variant manager', 'tag'], ['library', 'Image library', 'image'],
    ['sources', 'Source documents', 'file'], ['content', 'AI content studio', 'spark'],
    ['memory', 'Mapping memory', 'check'],
  ]],
  ['Operations', [
    ['jobs', 'Processing jobs', 'clock'], ['usage', 'AI usage', 'activity'],
    ['trends', 'Trend intelligence', 'map'], ['reconcile', 'Price & stock', 'sliders'], ['orderStock', 'Orders & stock', 'box'],
    ['settings', 'Workspace & team', 'users'], ['billing', 'Plan & credits', 'card'],
  ]],
];
const pages = sections.flatMap(([, children]) => children);
let workspace;
let workspaceLogin = false;
let renderId = 0;
let toastTimer;
let polling;
let notificationPolling;
let dirtyStudio = false;
let nextLabel = 0;

function element(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', assets.href + '#' + name);
  svg.append(use);
  return svg;
}

function button(label, action, style = 'secondary', symbol) {
  return element('button', { type: 'button', class: 'button ' + style, onclick: action }, symbol && icon(symbol), label);
}

function link(label, to, style = 'text-link', symbol) {
  return element('a', { href: '#' + to, class: style }, symbol && icon(symbol), label);
}

function feedback(message, bad = false, options = {}) {
  clearTimeout(toastTimer);
  const busy = Boolean(options.busy);
  notice.replaceChildren();
  if (busy) notice.append(element('span', { class: 'notice-spinner', 'aria-hidden': 'true' }));
  notice.append(element('span', {}, message));
  notice.className = 'notice visible' + (bad ? ' error' : '') + (busy ? ' busy' : '');
  if (!busy) toastTimer = setTimeout(() => { notice.className = 'notice'; notice.replaceChildren(); }, 5500);
}

function clearFeedback() {
  clearTimeout(toastTimer);
  notice.className = 'notice';
  notice.replaceChildren();
}

async function api(path, { initial = false, ...options } = {}) {
  const headers = new Headers(options.headers);
  if (options.method && options.method !== 'GET') headers.set('X-Seller-AI', '1');
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    options.body = JSON.stringify(options.body);
  }
  const response = await fetch(new URL(path, apiBase), { ...options, headers });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !initial && path !== 'login') {
      workspace = null;
      dirtyStudio = false;
      render();
    }
    const detail = new Error(result.error || 'The request failed.');
    detail.data = result;
    throw detail;
  }
  return result;
}

function upload(path, data, progress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', new URL(path, apiBase));
    xhr.setRequestHeader('X-Seller-AI', '1');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress.value = event.loaded / event.total;
    };
    xhr.onerror = () => reject(new Error('Upload interrupted. Select Retry to send the same files.'));
    xhr.onload = () => {
      if (xhr.status === 401) {
        workspace = null;
        dirtyStudio = false;
        render();
      }
      let result;
      try { result = JSON.parse(xhr.responseText); }
      catch { reject(new Error('The upload server returned an unexpected response.')); return; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(result);
      else reject(new Error(result.error || 'Upload failed.'));
    };
    xhr.send(data);
  });
}

function labelFor(name) {
  if (['gtin', 'hsn', 'gst', 'mrp'].includes(name)) return name.toUpperCase();
  if (name === 'search_keywords') return 'Search keywords';
  if (name === 'pack_quantity') return 'Pack quantity';
  return name.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function setBusy(control, action) {
  return async (event) => {
    event?.preventDefault();
    control.disabled = true;
    try { await action(); }
    catch (error) { feedback(error.message, true); }
    finally { control.disabled = false; }
  };
}

function selectChevron() {
  return element('span', { class: 'control-chevron', 'aria-hidden': 'true' }, icon('chevron'));
}

function buildPremiumSelect(select, symbol) {
  select.classList.add('select-native');
  select.setAttribute('tabindex', '-1');
  select.setAttribute('aria-hidden', 'true');
  const valueLabel = element('span', { class: 'select-value' },
    select.selectedOptions[0]?.textContent || 'Select');
  const trigger = element('button', {
    type: 'button', class: 'select-trigger',
    'aria-haspopup': 'listbox', 'aria-expanded': 'false',
  }, valueLabel);
  const menu = element('div', { class: 'select-menu', role: 'listbox', hidden: true });
  const root = element('div', { class: 'control control-select select-premium' },
    symbol && icon(symbol), select, trigger, selectChevron());

  function sync() {
    valueLabel.textContent = select.selectedOptions[0]?.textContent || 'Select';
  }

  function close() {
    menu.hidden = true;
    menu.remove();
    trigger.setAttribute('aria-expanded', 'false');
    root.classList.remove('open');
  }

  function rebuild() {
    menu.replaceChildren(...[...select.options].map((opt) => {
      const item = element('button', {
        type: 'button',
        class: 'select-option' + (opt.selected ? ' is-selected' : '') + (opt.disabled ? ' is-disabled' : ''),
        role: 'option',
        'aria-selected': String(opt.selected),
        disabled: opt.disabled || undefined,
      }, opt.textContent);
      item.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (opt.disabled) return;
        select.value = opt.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
        close();
      };
      return item;
    }));
  }

  function placeMenu() {
    const rect = root.getBoundingClientRect();
    const width = Math.max(rect.width, 220);
    const left = Math.min(rect.left, window.innerWidth - width - 12);
    const spaceBelow = window.innerHeight - rect.bottom - 16;
    const maxHeight = Math.min(320, Math.max(160, spaceBelow));
    menu.style.width = width + 'px';
    menu.style.left = Math.max(12, left) + 'px';
    menu.style.maxHeight = maxHeight + 'px';
    if (spaceBelow < 180 && rect.top > spaceBelow) {
      menu.style.top = 'auto';
      menu.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = (rect.bottom + 8) + 'px';
    }
  }

  function open() {
    if (select.disabled) return;
    rebuild();
    document.body.append(menu);
    placeMenu();
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    root.classList.add('open');
    const selected = menu.querySelector('.is-selected');
    selected?.scrollIntoView({ block: 'nearest' });
  }

  trigger.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (menu.hidden) open();
    else close();
  };

  select.addEventListener('change', sync);
  const observer = new MutationObserver(() => { sync(); if (!menu.hidden) rebuild(); });
  observer.observe(select, { childList: true, subtree: true, attributes: true });

  document.addEventListener('pointerdown', (event) => {
    if (!root.contains(event.target) && !menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) close();
  });
  window.addEventListener('resize', () => { if (!menu.hidden) placeMenu(); });
  window.addEventListener('scroll', () => { if (!menu.hidden) placeMenu(); }, true);

  return root;
}

function controlShell(control, symbol) {
  if (control.tagName === 'SELECT') return buildPremiumSelect(control, symbol);
  return element('div', { class: 'control' }, symbol && icon(symbol), control);
}

function field(label, control, help, symbol) {
  const id = 'field-label-' + ++nextLabel;
  control.setAttribute('aria-labelledby', id);
  return element('div', { class: 'field' }, element('span', { id, class: 'field-label' }, label),
    controlShell(control, symbol), help && element('small', {}, help));
}

function selection(values, current, attrs = {}) {
  const node = element('select', attrs, values.map(([value, label]) => element('option', { value }, label)));
  node.value = current;
  return node;
}

function categoryTree() {
  const groups = new Map();
  for (const [key, entry] of Object.entries(workspace.categories)) {
    const label = entry.label || key;
    const parts = label.split(/\s*\/\s*/).map((part) => part.trim()).filter(Boolean);
    const main = parts[0] || label;
    const sub = parts.length > 1 ? parts.slice(1).join(' / ') : label;
    if (!groups.has(main)) groups.set(main, []);
    groups.get(main).push({ key, sub });
  }
  for (const items of groups.values()) items.sort((a, b) => a.sub.localeCompare(b.sub));
  return groups;
}

function categoryPicker(selectedKey = 'other') {
  const groups = categoryTree();
  const mains = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const locate = (key) => {
    for (const [main, items] of groups) {
      if (items.some((item) => item.key === key)) return main;
    }
    return mains.includes('Other / Unclassified') ? 'Other / Unclassified' : (mains[0] || '');
  };
  let onChange = null;
  const mainSelect = selection(mains.map((name) => [name, name]), locate(selectedKey));
  const subSelect = selection([[selectedKey || '', 'Choose']], selectedKey || '');
  const typeField = field('Product type', subSelect);

  function fillSub(main, preferKey) {
    const items = groups.get(main) || [];
    subSelect.replaceChildren(...items.map((item) => element('option', { value: item.key }, item.sub)));
    const chosen = items.find((item) => item.key === preferKey) || items[0];
    subSelect.value = chosen?.key || '';
    typeField.hidden = items.length <= 1;
    subSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }

  fillSub(mainSelect.value, selectedKey);

  const notify = () => {
    if (typeof onChange === 'function') onChange();
  };
  mainSelect.addEventListener('change', () => {
    fillSub(mainSelect.value, '');
    notify();
  });
  subSelect.addEventListener('change', notify);

  const root = element('div', { class: 'category-picker stacked' },
    field('Category group', mainSelect),
    typeField,
  );
  Object.defineProperty(root, 'value', {
    get: () => subSelect.value || (groups.get(mainSelect.value) || [])[0]?.key || 'other',
    set: (key) => {
      const main = locate(key);
      if (mainSelect.value !== main) {
        mainSelect.value = main;
        mainSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      fillSub(main, key);
    },
  });
  Object.defineProperty(root, 'onchange', {
    get: () => onChange,
    set: (fn) => { onChange = fn; },
  });
  root.focus = () => {
    const target = typeField.hidden ? mainSelect : subSelect;
    target.closest('.select-premium')?.querySelector('.select-trigger')?.focus() || target.focus();
  };
  return root;
}

function badge(status) {
  return element('span', { class: 'badge ' + status }, statuses[status] || status);
}

function title(text, subtitle, actions, symbol = 'spark') {
  return element('header', { class: 'page-head' },
    element('div', { class: 'page-head-copy' },
      element('span', { class: 'page-kicker' }, icon(symbol), 'Vidyora AI'),
      element('h1', {}, text),
      subtitle && element('p', {}, subtitle)),
    actions && element('div', { class: 'actions' }, actions));
}

function panel(heading, body, action, symbol) {
  return element('section', { class: 'panel' }, heading && element('div', { class: 'panel-heading' },
    element('h2', {}, symbol && icon(symbol), heading), action), body);
}

function placeholder(heading, copy, target, action, symbol = 'box') {
  return element('div', { class: 'empty empty-soft' },
    element('div', { class: 'tile-icon violet' }, icon(symbol)),
    element('h3', {}, heading), element('p', {}, copy),
    target && link(action, target, 'button secondary'));
}

function brand() {
  return element('a', { href: '#dashboard', class: 'brand', 'aria-label': 'Vidyora AI overview' },
    element('img', { class: 'brand-mark', src: new URL('./vidyora-mark.png', import.meta.url).href, alt: '' }),
    element('span', { class: 'brand-word' }, 'Vidyora ', element('span', {}, 'AI')));
}

function shell(active) {
  const navLink = ([key, label, symbol]) => element('a', {
    href: '#' + key, class: key === active ? 'current' : '', 'aria-current': key === active ? 'page' : undefined,
  }, icon(symbol), label);
  const primary = sections[0][1].filter(([key]) => key !== 'import').concat([sections[1][1][0]]);
  const secondary = sections.map(([label, children]) => [label, children.filter((item) => !primary.includes(item))]);
  const more = element('details', { class: 'more-navigation' },
    element('summary', {}, 'More tools'),
    secondary.map(([label, children]) => element('div', { class: 'nav-group' }, element('p', {}, label), children.map(navLink))),
    workspace.is_admin && element('div', { class: 'nav-group' }, element('p', {}, 'Administration'),
      navLink(['admin', 'Platform admin', 'shield'])));
  more.open = secondary.some(([, children]) => children.some(([key]) => key === active)) || active === 'admin';
  const side = element('aside', { class: 'sidebar' }, brand(),
    element('nav', { 'aria-label': 'Workspace' },
      element('div', { class: 'nav-group primary-navigation' }, primary.map(navLink)), more),
    element('div', { class: 'account' }, element('div', { class: 'avatar' }, workspace.workspace.name.slice(0, 1).toUpperCase()),
      element('div', { class: 'account-details' }, element('strong', {}, workspace.workspace.name),
        element('small', {}, workspace.workspace.email)),
      button('Sign out', async () => {
        try {
          await api('logout', { method: 'POST' });
          workspace = null;
          dirtyStudio = false;
          render();
        } catch (error) { feedback(error.message, true); }
      }, 'signout', 'logout')));
  const content = element('main', { id: 'content', class: 'main' });
  const notificationLink = link('Notifications', 'notifications', 'text-link', 'bell');
  const count = element('span', { class: 'badge queued', hidden: true });
  notificationLink.append(count);
  async function refreshCount() {
    try {
      if (document.visibilityState !== 'visible') return;
      const data = await api('notifications');
      count.hidden = !data.unread;
      count.textContent = data.unread || '';
    } catch { /* Notification refresh does not interrupt product work. */ }
  }
  refreshCount();
  notificationPolling = setInterval(refreshCount, 15000);
  const top = element('div', { class: 'topbar' },
    element('span', {}, icon('layers'), ' Workspace', element('b', {}, ' / '), active === 'studio' ? 'Mapping studio' : active === 'notifications' ? 'Notifications' : active === 'amazon' ? 'Amazon connection' : active === 'flipkart' ? 'Flipkart connection' : active === 'imageDelivery' ? 'Image delivery' : active === 'admin' ? 'Platform administration' : active === 'releaseChecks' ? 'Release readiness' : active === 'groups' ? 'Grouped image import' : active === 'taxonomy' ? 'Category manager' : active === 'bulkEdit' ? 'Bulk editing' : pages.find(([key]) => key === active)?.[1]),
    element('div', { class: 'actions' }, notificationLink,
      workspace.ai[0]?.provider === 'development' && element('span', { class: 'mode' }, icon('spark'), 'Development AI')));
  app.replaceChildren(element('div', { class: 'shell' }, side, element('div', { class: 'surface' }, top, content)));
  return content;
}

function storefrontOrigin() {
  return ['127.0.0.1', 'localhost'].includes(location.hostname)
    ? `${location.protocol}//${location.hostname}:3000`
    : location.origin;
}

function storefrontSsoUrl(next = '') {
  const base = storefrontOrigin() + '/api/vidyora-ai/sso';
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

function redirectToStorefrontLogin(next = '') {
  app.replaceChildren(element('main', { class: 'initial' }, 'Sign in on Vidyora to open Vidyora AI…'));
  location.replace(storefrontSsoUrl(next));
}

function login(token) {
  const standalone = workspaceLogin || (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && location.port !== '3000');
  if (!standalone && !token && location.hash !== '#sso-error') {
    const [route = '', parameter = ''] = location.hash.slice(1).split('/');
    const next = route && route !== 'dashboard' ? (parameter ? `${route}/${parameter}` : route) : '';
    redirectToStorefrontLogin(next);
    return;
  }
  const email = element('input', { type: 'email', required: true, autocomplete: 'username', maxlength: 254 });
  const password = element('input', { type: 'password', required: true, autocomplete: 'current-password', maxlength: 160 });
  const submit = element('button', { type: 'submit', class: 'button primary' }, icon('arrow'), 'Sign in');
  const form = element('form', { class: 'login-form', onsubmit: setBusy(submit, async () => {
    await api('login', { method: 'POST', body: { email: email.value, password: password.value } });
    workspace = await api('workspace');
    render();
  }) }, field('Email', email, null, 'users'), field('Password', password, null, 'shield'), submit);
  const sso = element('a', {
    class: 'button primary',
    href: storefrontSsoUrl(),
    style: 'width:100%;text-decoration:none',
  }, icon('shield'), 'Continue with Vidyora login');
  const divider = element('p', { class: 'muted', style: 'text-align:center;margin:0' }, 'Workspace invite / email access');
  const accountActions = element('div', { class: 'account-actions' });
  const loginCard = element('section', { class: 'login-card' },
    element('span', { class: 'page-kicker' }, icon('spark'), 'Seller workspace'),
    element('h1', {}, 'Sign in'),
    element('p', { class: 'muted' }, standalone ? 'Sign in with your Vidyora AI workspace account.' :
      'Vidyora AI opens after you sign in on vidyora.co.in.'),
    standalone ? form : [sso, divider, form], accountActions);
  if (location.hash === '#sso-error') {
    feedback(
      'Vidyora sign-in could not open AI. Use a workspace-linked email (or sign in below), then try Continue with Vidyora login again.',
      true,
    );
  }
  app.replaceChildren(element('main', { class: 'login-layout' },
    element('div', { class: 'login-intro' }, brand(), element('div', {},
      element('h1', {}, 'Upload once. Map once. Sell everywhere.'),
      element('p', {}, 'Build and review your master product catalogue.'))),
    element('div', { class: 'login-side' }, loginCard)));
  if (token) {
    loginCard.replaceChildren(element('p', { class: 'muted' }, 'Checking account link…'));
    moreViews.accountLinks(loginCard, token);
  } else {
    moreViews.accountOptions(accountActions).catch(() => {});
  }
}

function table(headings, rows, label) {
  return element('div', { class: 'table-scroll', tabindex: 0, 'aria-label': label },
    element('table', {},
      element('thead', {}, element('tr', {}, headings.map((head) => element('th', { scope: 'col' }, head)))),
      element('tbody', {}, rows.map((row) => element('tr', {}, row.map((cell) => element('td', {}, cell)))))));
}

function categoryName(key) {
  return workspace.categories[key]?.label || key;
}

function productLink(row) {
  return link(row.attrs.name?.value || row.sku, 'studio/' + row.id, 'product-link');
}

function date(value) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

async function dashboard(content) {
  const result = await api('dashboard');
  const totals = result.totals;
  const unfinished = result.unfinished;
  const metrics = [
    ['Catalogue products', Object.values(totals).reduce((sum, value) => sum + value, 0) - (totals.archived || 0), 'box', 'violet'],
    ['Needs review', totals.review || 0, 'clock', 'amber'],
    ['Approved products', totals.approved || 0, 'check', 'green'],
    ['Active AI jobs', result.active_jobs, 'bolt', 'blue'],
  ];
  content.replaceChildren(
    title('Workspace overview', 'Manage your catalogue and marketplace listings.', [
      link('Add products', 'add', 'button primary', 'plus'),
      result.active_import ? link('Resume catalogue import', 'import/' + result.active_import.id, 'button secondary', 'arrow') :
        unfinished && link('Resume product review', 'studio/' + unfinished.id, 'button secondary', 'arrow'),
    ]),
    element('div', { class: 'metrics' }, metrics.map(([label, value, symbol, tone]) =>
      element('article', { class: 'metric' }, element('div', { class: 'tile-icon ' + tone }, icon(symbol)),
        element('span', {}, label), element('strong', {}, number.format(value))))),
    element('div', { class: 'dashboard-grid' },
      panel('Recent products', result.recent.length ? table(['Product', 'Category', 'Status'], result.recent.map((row) =>
        [element('div', { class: 'product-name' }, productLink(row), element('small', {}, row.sku)),
          categoryName(row.category), badge(row.status)]), 'Recent catalogue products') :
        placeholder('Your catalogue is empty', 'Add a product or bring in a workbook you already use.', 'import', 'Import catalogue', 'box'),
      link('View catalogue', 'catalogue', 'text-link'), 'box'),
      panel('Catalogue workflow', element('div', { class: 'quick-actions' },
        [['upload', 'Import a catalogue', 'Excel and CSV product data', 'import'],
          ['image', 'Analyse product images', 'Create a draft and add product photos', 'add'],
          ['activity', 'Review AI usage', 'See provider attempts, tokens and costs', 'usage']].map(([symbol, label, sub, key]) =>
          element('a', { class: 'quick-action', href: '#' + key }, element('span', { class: 'tile-icon violet' }, icon(symbol)),
            element('span', {}, label, element('small', {}, sub)), icon('arrow')))), null, 'layers')));
}

async function catalogue(content) {
  const filter = element('form', { class: 'filter' });
  const search = element('input', { type: 'search', placeholder: 'Search product name or SKU', 'aria-label': 'Search catalogue', maxlength: 120 });
  const category = selection([['', 'All categories'], ...Object.entries(workspace.categories).map(([key, value]) => [key, value.label])], '',
    { 'aria-label': 'Category filter' });
  const status = selection([['', 'All active statuses'], ...['draft', 'review', 'approved', 'archived'].map((key) => [key, statuses[key]])], '',
    { 'aria-label': 'Status filter' });
  const sort = selection([['recent', 'Recently updated'], ['sku', 'SKU A–Z']], 'recent', { 'aria-label': 'Sort catalogue' });
  const categoryShell = controlShell(category, 'tag');
  const statusShell = controlShell(status, 'sliders');
  const sortShell = controlShell(sort, 'layers');
  const results = element('div', { 'aria-live': 'polite' });
  const selected = new Set();
  const run = button('Analyse selected', null, 'secondary', 'bolt');
  const removeSelected = button('Delete selected', null, 'secondary');
  run.disabled = true;
  removeSelected.disabled = true;
  function refreshBulk() {
    run.disabled = selected.size === 0;
    removeSelected.disabled = selected.size === 0;
  }
  run.onclick = setBusy(run, async () => {
    const response = await api('jobs', { method: 'POST', body: { product_ids: [...selected] } });
    feedback(`${response.jobs.length} of ${response.selected} selected products queued or already active.`);
    location.hash = 'jobs';
  });
  removeSelected.onclick = setBusy(removeSelected, async () => {
    if (!selected.size) return;
    if (!window.confirm(`Delete ${selected.size} selected product${selected.size === 1 ? '' : 's'}? This cannot be undone.`)) return;
    const result = await api('products/bulk-delete', { method: 'POST', body: { product_ids: [...selected] } });
    selected.clear();
    refreshBulk();
    const skipped = result.skipped?.length || 0;
    feedback(skipped
      ? `${result.deleted.length} deleted. ${skipped} skipped (archive approved products first).`
      : `${result.deleted.length} product${result.deleted.length === 1 ? '' : 's'} deleted.`);
    await load();
  });
  let latest = 0;
  let currentPage = 1;

  async function load(page = 1) {
    currentPage = page;
    const requestNumber = ++latest;
    try {
      const data = await api('products?' + new URLSearchParams({
        q: search.value, category: category.value, status: status.value, sort: sort.value, page,
      }));
      if (latest !== requestNumber) return;
      const pageNodes = data.products.map((row) => {
        const canSelect = row.status !== 'approved';
        const check = element('input', { type: 'checkbox', 'aria-label': 'Select ' + row.sku, disabled: !canSelect });
        check.checked = selected.has(row.id);
        check.onchange = () => {
          if (check.checked && selected.size >= 50) {
            check.checked = false;
            feedback('Select up to 50 products.', true);
            return;
          }
          if (check.checked) selected.add(row.id);
          else selected.delete(row.id);
          refreshBulk();
        };
        const remove = button('Delete', null, 'text-button danger');
        remove.disabled = row.status === 'approved';
        remove.onclick = setBusy(remove, async () => {
          if (row.status === 'approved') {
            feedback('Archive approved products before deleting them.', true);
            return;
          }
          if (!window.confirm(`Delete “${row.attrs.name?.value || row.sku}”? This cannot be undone.`)) return;
          await api('products/' + row.id, { method: 'DELETE' });
          selected.delete(row.id);
          refreshBulk();
          feedback('Product deleted.');
          await load(currentPage);
        });
        return [check, element('div', { class: 'product-name' }, productLink(row), element('small', {}, row.sku)),
          categoryName(row.category), badge(row.status), row.missing.length ? 'Verification needed' : '—',
          date(row.updated_at), remove];
      });
      const next = button('Next', () => load(page + 1));
      const previous = button('Previous', () => load(page - 1));
      next.disabled = page * data.page_size >= data.total;
      previous.disabled = page === 1;
      results.replaceChildren(data.products.length ? table(
        ['Select', 'Product', 'Category', 'Status', 'Required fields', 'Updated', ''],
        pageNodes, 'Master catalogue',
      ) : placeholder('No products found', 'Change the filters or add products to your catalogue.', 'add', 'Add product', 'search'),
      element('div', { class: 'pagination' }, element('span', {}, `${number.format(data.total)} products · Page ${page}`),
        element('div', { class: 'actions' }, previous, next)));
    } catch (error) { feedback(error.message, true); }
  }

  filter.append(element('div', { class: 'search' }, icon('search'), search), categoryShell, statusShell, sortShell,
    element('button', { type: 'submit', class: 'button secondary' }, 'Apply'));
  filter.onsubmit = (event) => { event.preventDefault(); load(); };
  for (const control of [category, status, sort]) control.onchange = () => load();
  content.replaceChildren(title('Master catalogue', 'Search, review and manage your canonical product records.', [
    link('Bulk edit', 'bulkEdit', 'button secondary'),
    element('a', { href: new URL('export', apiBase).href, class: 'button secondary' }, icon('download'), 'Export Excel'),
    link('Add product', 'add', 'button primary', 'plus'),
  ], 'box'), element('section', { class: 'panel' },
    element('div', { class: 'panel-heading' }, element('h2', {}, icon('box'), 'Catalogue records'),
      element('div', { class: 'actions' }, run, removeSelected)),
    element('div', { class: 'catalogue-tools' }, filter), results));
  await load();
}

function fileZone(id, accept, multiple, instructions, update, title = 'Choose files or drag them here') {
  const input = element('input', { type: 'file', id, accept, multiple });
  const status = element('small', { class: 'file-status' }, instructions);
  let files = [];
  function set(values) {
    files = values;
    status.textContent = files.length ? (files.length === 1 ? files[0].name : `${files.length} files selected`) : instructions;
    update?.(files);
  }
  // Whole box is the label so any click opens the file picker (used on studio, add product, import, etc.).
  const zone = element('label', {
    class: 'drop-zone',
    for: id,
    ondragover: (event) => {
      event.preventDefault();
      zone.classList.add('over');
    },
    ondragleave: () => zone.classList.remove('over'),
    ondrop: (event) => {
      event.preventDefault();
      zone.classList.remove('over');
      set([...event.dataTransfer.files].slice(0, multiple ? undefined : 1));
    },
  },
    element('div', { class: 'tile-icon violet' }, icon('upload')),
    element('span', { class: 'drop-zone-title' }, title),
    input,
    status,
  );
  input.onchange = () => set([...input.files]);
  return { zone, files: () => files, clear: () => { input.value = ''; set([]); } };
}

const imageTypes = 'image/jpeg,image/png,image/webp';

function photoDraftDrawer() {
  const heading = element('h2', { id: 'photo-draft-title' }, 'Add product with AI');
  const notes = element('textarea', { rows: 2, maxlength: 4000, placeholder: 'Optional. Add details the photos don’t show.' });
  const status = element('p', { class: 'photo-draft-status', role: 'status' });
  const findings = element('div', { class: 'stacked' });
  const progress = element('progress', { max: 1, value: 0, hidden: true });
  const apply = button('Apply to form', null, 'primary', 'check');
  const retry = button('Retry upload', null, 'secondary');
  apply.disabled = true;
  retry.hidden = true;
  let draft;
  let timer;
  let uploadInfo;
  let sending = false;
  let result;
  const limit = Math.min(workspace.file_limit, 5 * 1024 * 1024);
  const close = button('Close', () => dialog.close(), 'text-button');
  const manual = button('Enter manually', () => { dialog.close(); location.hash = 'add/manual'; }, 'secondary');

  const picker = fileZone('photo-draft-images', imageTypes, true,
    `Up to 5 photos · JPG, PNG or WebP · ${limit / (1024 * 1024)} MB each`,
    (files) => {
      if (!files.length || sending || draft) return;
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      uploadInfo = { key, files, notes: notes.value };
      start();
    }, 'Upload product photos');

  const dialog = element('dialog', { class: 'photo-draft-drawer', 'aria-labelledby': heading.id },
    element('div', { class: 'photo-draft-layout' },
      element('header', { class: 'photo-draft-header' },
        element('div', { class: 'photo-draft-heading' }, icon('bolt'), heading, close),
        element('p', {}, 'Upload photos, review the suggested name and product details, then apply them to your form.')),
      element('div', { class: 'photo-draft-main stacked' },
        picker.zone, element('details', { class: 'photo-draft-notes' }, element('summary', {}, 'Add extra details (optional)'),
          field('Extra details', notes, 'Only if photos miss brand, size, material or other facts. Not required for most products.')),
        progress, status, retry, findings),
      element('footer', { class: 'photo-draft-footer' }, manual, apply)));

  function showDraft(product, job) {
    result = product;
    picker.zone.hidden = true;
    progress.hidden = true;
    const categoryFields = Object.keys(workspace.categories[product.category]?.fields || {});
    const preferred = [
      'name', ...categoryFields, 'short_description', 'description', 'brand', 'metal', 'material',
      'quality', 'plating', 'colour', 'finish', 'stone_type', 'size', 'length', 'gender', 'style',
      'occasion', 'pattern', 'fit', 'package_contents', 'search_keywords', 'care_instructions', 'thickness',
      'hsn', 'gst', 'country_of_origin', 'weight',
    ];
    const specs = {
      ...(workspace.common || {}),
      ...(workspace.categories[product.category]?.fields || {}),
    };
    const editors = new Map();
    const questions = product.questions || [];
    const category = categoryPicker(product.category);
    const seen = new Set();
    const ordered = [];
    for (const key of preferred) {
      if (seen.has(key)) continue;
      if (product.attrs[key]?.value != null || key === 'name') {
        seen.add(key);
        ordered.push(key);
      }
    }
    for (const key of Object.keys(product.attrs)) {
      if (seen.has(key) || product.attrs[key]?.value == null) continue;
      seen.add(key);
      ordered.push(key);
    }
    const fields = ordered.map((key) => {
      const value = product.attrs[key]?.value ?? '';
      const spec = specs[key] || {};
      let input;
      if (spec.options) {
        const options = [['', 'Choose'], ...spec.options.map((item) => [item, item])];
        if (value && !spec.options.includes(String(value))) options.push([String(value), String(value) + ' (review)']);
        input = selection(options, value == null ? '' : String(value));
      } else if (key === 'description' || key === 'short_description' || key === 'care_instructions') {
        input = element('textarea', { rows: key === 'description' ? 4 : 2, maxlength: 4000 }, value == null ? '' : String(value));
      } else {
        input = element('input', {
          type: spec.type === 'number' || spec.type === 'integer' ? 'number' : 'text',
          step: spec.type === 'integer' ? '1' : 'any', min: spec.min, max: spec.max,
          value: value == null ? '' : String(value), maxlength: 4000,
        });
      }
      if (key === 'name') {
        input.placeholder = 'Add a product name';
        input.maxLength = 200;
      }
      const verify = element('input', { type: 'checkbox', 'aria-label': 'Confirm ' + labelFor(key) });
      input.addEventListener('input', () => { verify.checked = false; });
      editors.set(key, { input, verify });
      return element('div', { class: 'stacked' }, field(labelFor(key), input),
        element('label', { class: 'verify' }, verify, 'Confirm ' + labelFor(key).toLowerCase()));
    });
    for (const question of questions.slice(0, 5)) {
      if (editors.has(question.key) || !specs[question.key]) continue;
      const input = specs[question.key].options
        ? selection([['', 'Choose'], ...specs[question.key].options.map((item) => [item, item])], '')
        : element('input', { type: 'text', maxlength: 200, placeholder: 'Enter your answer' });
      const verify = element('input', { type: 'checkbox', 'aria-label': 'Confirm ' + labelFor(question.key) });
      editors.set(question.key, { input, verify });
      fields.push(element('div', { class: 'stacked' }, field(labelFor(question.key), input),
        element('label', { class: 'verify' }, verify, 'Confirm ' + labelFor(question.key).toLowerCase())));
    }
    result.editors = editors;
    result.categoryControl = category;
    const images = product.images.map((image) => element('img', {
      src: new URL(`products/${product.id}/images/${image.digest}`, apiBase).href, alt: image.filename,
    }));
    status.textContent = job.status === 'completed' ? (Object.values(product.attrs).some((record) => record.value != null && record.value !== '') ?
      'Suggestions are ready to review. Confirm details, then apply them to the form for marketplace export.' :
      'No confident product match. You can fill in the details in the form.') :
      job.message || 'Analysis did not finish. Your photos are saved in the draft.';
    const questionCards = (product.questions || []).slice(0, 5).map((item) => {
      const chips = (item.options || []).map((option) => button(option, () => {
        const editor = editors.get(item.key);
        if (!editor) return;
        if (editor.input.tagName === 'SELECT') {
          if (![...editor.input.options].some((entry) => entry.value === option)) {
            editor.input.append(new Option(option + ' (review)', option));
          }
          editor.input.value = option;
        } else editor.input.value = option;
        editor.verify.checked = true;
      }, 'chip'));
      return element('article', { class: 'ai-question' },
        element('strong', {}, labelFor(item.key)),
        element('p', { class: 'ai-question-prompt' }, item.prompt),
        item.key === 'size' && chips.length ? element('div', { class: 'size-chart' }, chips) :
          chips.length ? element('div', { class: 'suggestion-chips' }, chips) : null);
    });
    findings.replaceChildren(
      element('div', { class: 'photo-draft-thumbs' }, images),
      category,
      questionCards.length ? element('div', { class: 'ai-questions' },
        element('h3', {}, 'Quick checks'),
        element('p', { class: 'muted' }, 'Tap a suggestion where the photos left something unclear.'),
        ...questionCards) : null,
      element('div', { class: 'photo-draft-fields stacked' }, fields),
      element('p', { class: 'muted' }, 'Confirm factual details against your product or supplier documentation.'),
    );
    apply.disabled = false;
  }

  async function poll() {
    clearTimeout(timer);
    if (!draft || !dialog.open || !dialog.isConnected || result) return;
    try {
      const { job } = await api('jobs/' + draft.job_id);
      if (!dialog.open || !dialog.isConnected) return;
      if (['completed', 'failed', 'cancelled'].includes(job.status)) {
        const { product } = await api('products/' + job.product_id);
        if (dialog.open && dialog.isConnected) showDraft(product, job);
        return;
      }
      status.textContent = job.paused || job.queue_paused && job.status === 'queued' ? 'Analysis is paused. The photos are saved.' :
        job.status === 'running' ? 'Looking at your photos and drafting suggestions…' : 'Photos uploaded. Waiting for analysis…';
    } catch (error) {
      status.textContent = error.message;
    }
    timer = setTimeout(poll, 1000);
  }

  async function start() {
    if (!uploadInfo || sending || draft) return;
    if (uploadInfo.files.length > 5 || uploadInfo.files.some((file) => file.size > limit)) {
      status.textContent = `Choose up to five photos, each ${limit / (1024 * 1024)} MB or smaller.`;
      return;
    }
    sending = true;
    picker.zone.querySelector('input').disabled = true;
    notes.readOnly = true;
    retry.hidden = true;
    progress.hidden = false;
    progress.value = 0;
    status.textContent = 'Uploading product photos…';
    try {
      const request = new FormData();
      request.append('request_id', uploadInfo.key);
      request.append('notes', uploadInfo.notes);
      for (const photo of uploadInfo.files) request.append('files', photo);
      draft = await upload('products/photo-draft', request, progress);
      picker.zone.hidden = true;
      notes.readOnly = true;
      findings.replaceChildren(link('Open saved draft', 'studio/' + draft.product.id, 'text-link'));
      await poll();
    } catch (error) {
      status.textContent = error.message;
      picker.zone.querySelector('input').disabled = false;
      notes.readOnly = false;
      retry.hidden = false;
    } finally {
      progress.hidden = true;
      sending = false;
      if (draft) {
        manual.textContent = 'Close';
        manual.onclick = () => dialog.close();
      }
    }
  }

  retry.onclick = start;
  apply.onclick = setBusy(apply, async () => {
    if (!result) return;
    const fields = {};
    for (const [key, { input, verify }] of (result.editors || new Map())) {
      if (String(result.attrs[key]?.value ?? '') === input.value && !verify.checked) continue;
      fields[key] = { value: input.value, verify: verify.checked && Boolean(input.value.trim()) };
    }
    const category = result.categoryControl.value;
    const specs = { ...workspace.common, ...workspace.categories[category].fields };
    const allowed = Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(specs, key)));
    if (Object.keys(allowed).length || category !== result.category) {
      const updated = await api('products/' + result.id, { method: 'PATCH', body: {
        sku: result.sku, category, notes: result.notes, version: result.version, status: 'review', fields: allowed,
      } });
      result = updated.product;
    }
    dialog.close();
    location.hash = 'studio/' + result.id;
  });
  dialog.addEventListener('close', () => clearTimeout(timer));
  return { dialog, open: () => { if (!dialog.open) dialog.showModal(); poll(); } };
}

function add(content, mode) {
  const assistant = photoDraftDrawer();
  const sku = element('input', { required: true, maxlength: 80, placeholder: 'e.g. SHIRT-001', spellcheck: 'false' });
  const notes = element('textarea', { rows: 5, maxlength: 4000, placeholder: 'Add any details you know about the product' });
  const uploads = fileZone('new-images', imageTypes, true, 'Up to 5 JPEG, PNG or WebP images for this product.');
  const progress = element('progress', { max: 1, value: 0, hidden: true });
  const submit = element('button', { class: 'button primary', type: 'submit' }, 'Create draft', icon('arrow'));
  let created;
  const form = element('form', { class: 'panel', onsubmit: setBusy(submit, async () => {
    const files = uploads.files();
    if (files.length > 5) throw new Error('Choose up to five images.');
    if (!created) {
      created = (await api('products', { method: 'POST', body: { sku: sku.value, notes: notes.value } })).product;
      sku.disabled = true;
      notes.disabled = true;
    }
    if (files.length) {
      const data = new FormData();
      for (const file of files) data.append('files', file);
      progress.hidden = false;
      try { await upload(`products/${created.id}/images`, data, progress); }
      catch (error) {
        submit.textContent = 'Retry image upload';
        if (!form.querySelector('.draft-link')) form.append(link('Open saved draft', 'studio/' + created.id, 'draft-link text-link'));
        throw error;
      } finally { progress.hidden = true; }
    }
    feedback('Product draft created.');
    location.hash = 'studio/' + created.id;
  }) },
    element('div', { class: 'panel-heading' }, element('h2', {}, icon('plus'), 'Product details')),
    element('div', { class: 'padded stacked' },
      field('Seller SKU', sku, null, 'tag'), field('Seller notes', notes, null, 'file'), uploads.zone,
      progress, element('div', { class: 'actions' }, submit, link('Cancel', 'catalogue', 'button secondary'))));
  content.replaceChildren(title('Add products', 'Choose how to start your catalogue entry.', null, 'plus'),
    element('div', { class: 'intake-options' },
      button('Upload photos', assistant.open, 'primary', 'image'),
      link('Import Excel or CSV', 'import', 'button secondary', 'upload'),
      link('Enter manually', 'add/manual', 'button secondary', 'plus')),
    mode === 'manual' && element('div', { class: 'narrow' }, form), assistant.dialog);
  if (mode === 'photos') assistant.open();
}

async function studio(content, parameter) {
  const [id, context] = parameter.split('?');
  const query = new URLSearchParams(context);
  const requestedField = query.get('field');
  const market = query.get('market');
  const { product } = await api('products/' + id);
  let current = product;
  const notes = element('textarea', { rows: 4, maxlength: 4000 }, current.notes);
  const sku = element('input', { maxlength: 80, value: current.sku, required: true });
  const category = categoryPicker(current.category);
  const editor = element('div', { class: 'attribute-editor' });
  const gallery = element('div', { class: 'gallery' });
  const jobStatus = element('div', { class: 'job-status', 'aria-live': 'polite' });
  const summary = element('div', { class: 'review-summary' });
  const questionsPanel = element('div', { class: 'ai-questions', 'aria-live': 'polite' });
  const inputs = new Map();
  const changes = new Map();
  const remember = element('input', { type: 'checkbox' });

  function collect() {
    for (const [key, { input, verify, altered }] of inputs) {
      if (altered.value) changes.set(key, { value: input.value, verify: verify.checked });
    }
  }

  function focusField(key) {
    const target = key === 'category' ? category : inputs.get(key)?.input;
    if (!target) return;
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    target.focus();
  }

  function drawSummary(issues = current.approval_issues || {}) {
    const blocked = Object.entries(issues);
    const optional = Object.values(current.attrs).filter((item) =>
      item.value != null && item.status !== 'verified' && item.status !== 'conflict').length;
    const readiness = current.channel_readiness || {};
    const channelBadges = ['flipkart', 'meesho'].map((market) => {
      const entry = readiness[market];
      if (!entry) return null;
      const label = market === 'flipkart' ? 'Flipkart' : 'Meesho';
      return element('span', {
        class: 'go-live-ready-pill ' + (entry.ready ? 'is-ready' : 'is-blocked'),
        title: (entry.critical || []).map((issue) => issue.message).join(' · ') || entry.label,
      }, entry.ready ? label + '-ready' : label + ' · ' + entry.label);
    }).filter(Boolean);
    const channelBlockers = ['flipkart', 'meesho'].flatMap((market) =>
      (readiness[market]?.critical || []).map((issue) => ({ market, ...issue })));
    summary.replaceChildren(badge(current.status),
      channelBadges.length ? element('div', { class: 'channel-ready-row' }, ...channelBadges) : null,
      blocked.length ? element('div', { class: 'stacked', role: 'status' },
        element('strong', {}, 'Fix before approval'),
        element('ul', {}, blocked.map(([key, message]) => element('li', {},
          button(key === 'category' ? 'Product category' : labelFor(key), () => focusField(key), 'text-button'),
          ' · ' + message)))) : element('p', {}, 'Required catalogue fields are verified.'),
      !blocked.length && channelBlockers.length
        ? element('div', { class: 'stacked', role: 'status' },
          element('strong', {}, 'Approve se pehle marketplace blockers'),
          element('ul', {}, channelBlockers.slice(0, 8).map((issue) => element('li', {},
            button(labelFor(issue.target) || issue.column || 'Field', () => focusField(issue.target), 'text-button'),
            ' · ' + issue.message))))
        : null,
      optional ? element('p', { class: 'muted' }, optional + ' unverified suggestions stay out of marketplace files.') : null,
      !blocked.length && current.status !== 'approved'
        ? element('p', { class: 'muted' }, 'Approve ke baad Go Live → Prepare & open panel (Flipkart / Meesho).')
        : null);
  }

  function fieldFilled(key) {
    const slot = inputs.get(key);
    const live = slot ? String(slot.input.value || '').trim() : '';
    if (live) return true;
    const pending = changes.get(key);
    if (pending && String(pending.value || '').trim()) return true;
    const record = current.attrs?.[key];
    return Boolean(record && record.value != null && String(record.value).trim() !== '');
  }

  function applyQuestionAnswer(key, value) {
    const slot = inputs.get(key);
    if (!slot) return;
    dirtyStudio = true;
    slot.altered.value = true;
    slot.verify.checked = true;
    const next = key === 'gst' || key === 'net_quantity_count' ? String(value).replace(/[^\d.]/g, '') : value;
    if (slot.input.tagName === 'SELECT') {
      if (next && ![...slot.input.options].some((option) => option.value === next)) {
        slot.input.append(new Option(next + ' (review)', next));
      }
      slot.input.value = next;
    } else {
      slot.input.value = next;
    }
    slot.input.dispatchEvent(new Event('input', { bubbles: true }));
    slot.verify.checked = true;
    changes.set(key, { value: next, verify: true });
    current.questions = (current.questions || []).filter((item) => item.key !== key);
    drawQuestions();
    drawPricingSummary();
    const group = slot.input.closest('details');
    if (group) group.open = true;
    const target = slot.input.closest('.attribute-slot');
    target?.classList.add('listing-field-focus');
    target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function drawQuestions() {
    const items = (current.questions || []).filter((item) => !fieldFilled(item.key));
    current.questions = items;
    if (!items.length || current.status === 'approved' || current.status === 'archived') {
      questionsPanel.replaceChildren();
      return;
    }
    const cards = items.map((item) => {
      const custom = element('input', {
        type: 'text', maxlength: 200,
        placeholder: item.key === 'size' ? 'Or type a custom size' : 'Or type your answer',
      });
      const skip = button('Skip', () => {
        current.questions = (current.questions || []).filter((entry) => entry.key !== item.key);
        drawQuestions();
      }, 'text-button');
      const apply = button('Apply', null, 'secondary');
      apply.onclick = () => {
        const value = custom.value.trim();
        if (!value) { feedback('Choose or type a value first.', true); return; }
        applyQuestionAnswer(item.key, value);
        feedback(labelFor(item.key) + ' updated from your answer.');
      };
      const chips = (item.options || []).map((option) => button(option, () => {
        custom.value = option;
        applyQuestionAnswer(item.key, option);
        feedback(labelFor(item.key) + ' set to ' + option + '.');
      }, 'chip'));
      const body = [
        element('p', { class: 'ai-question-prompt' }, item.prompt),
      ];
      if (item.key === 'size' && chips.length) {
        body.push(element('p', { class: 'muted' }, 'Size chart'), element('div', { class: 'size-chart' }, chips));
      } else if (chips.length) {
        body.push(element('div', { class: 'suggestion-chips' }, chips));
      }
      body.push(element('div', { class: 'ai-question-actions' }, custom, apply, skip));
      return element('article', { class: 'ai-question', 'data-question-key': item.key },
        element('strong', {}, labelFor(item.key)), ...body);
    });
    questionsPanel.replaceChildren(
      element('h3', {}, 'AI needs a quick check'),
      element('p', { class: 'muted' }, 'Answer only what is still unclear. Filled fields drop out of this list automatically.'),
      ...cards,
    );
  }

  const PARTY_FIELDS = {
    importer: { kind: 'importer', name: 'importer', address: 'importer_address', pincode: 'importer_pincode' },
    manufacturer: { kind: 'manufacturer', name: 'manufacturer', address: 'manufacturer_address', pincode: 'manufacturer_pincode' },
    packer: { kind: 'packer', name: 'packer', address: 'packer_address', pincode: 'packer_pincode' },
    brand: { kind: 'brand', name: 'brand' },
  };
  const PARTY_NESTED = new Set(Object.values(PARTY_FIELDS).flatMap((entry) =>
    [entry.address, entry.pincode].filter(Boolean)));
  const partyCache = {};

  async function refreshParties(kind) {
    try {
      partyCache[kind] = (await api('parties?' + new URLSearchParams({ kind }))).parties || [];
    } catch {
      partyCache[kind] = [];
    }
    return partyCache[kind];
  }

  function partySummaryText(entry) {
    return [entry.name, entry.address, entry.pincode].filter(Boolean).join(' · ');
  }

  function partyInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '•';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function partyAvatar(name, tone = '') {
    return element('span', {
      class: 'party-avatar' + (tone ? ' ' + tone : ''),
      'aria-hidden': 'true',
    }, partyInitials(name));
  }

  function applyPartyChoice(config, entry) {
    const pairs = [[config.name, entry.name || '']];
    if (config.address) pairs.push([config.address, entry.address || '']);
    if (config.pincode) pairs.push([config.pincode, entry.pincode || '']);
    for (const [key, value] of pairs) {
      const slot = inputs.get(key);
      if (!slot) {
        changes.set(key, { value, verify: true });
        continue;
      }
      dirtyStudio = true;
      slot.altered.value = true;
      slot.input.value = value;
      slot.verify.checked = true;
      changes.set(key, { value, verify: true });
    }
    dirtyStudio = true;
    feedback(labelFor(config.name) + ' details applied.');
  }

  function partyPicker(config, initialName) {
    const title = labelFor(config.name);
    const hasAddress = Boolean(config.address);
    const kindIcon = config.kind === 'brand' ? 'tag' : 'users';
    const nameInput = element('input', {
      type: 'text', value: initialName, maxlength: 4000, autocomplete: 'off',
      placeholder: 'Search or type ' + title.toLowerCase() + ' name',
      class: 'party-name-input', 'aria-label': title,
    });
    const addressInput = hasAddress ? element('textarea', {
      rows: 2, maxlength: 800, placeholder: 'Full address',
      class: 'party-address-input',
      value: changes.get(config.address)?.value ?? current.attrs[config.address]?.value ?? '',
    }) : null;
    const pincodeInput = hasAddress ? element('input', {
      type: 'text', maxlength: 20, placeholder: 'PIN',
      class: 'party-pin-input',
      value: changes.get(config.pincode)?.value ?? current.attrs[config.pincode]?.value ?? '',
    }) : null;
    const summary = element('div', { class: 'party-summary', hidden: true });
    const menu = element('div', { class: 'party-menu', hidden: true, role: 'listbox' });
    const open = button('Directory', null, 'party-trigger secondary', kindIcon);
    open.setAttribute('aria-expanded', 'false');
    open.append(selectChevron());
    const wrap = element('div', { class: 'party-picker', 'data-kind': config.kind },
      element('div', { class: 'party-shell' },
        element('div', { class: 'party-shell-head' },
          element('span', { class: 'party-kind-badge' }, icon(kindIcon), title),
          element('span', { class: 'party-kind-hint' }, hasAddress ? 'Name, address & PIN' : 'Saved brand names')),
        element('div', { class: 'party-picker-row' }, nameInput, open),
        hasAddress ? element('div', { class: 'party-address-grid' },
          element('div', { class: 'party-field-block' },
            element('span', { class: 'party-mini-label' }, 'Address'), addressInput),
          element('div', { class: 'party-field-block party-pin-block' },
            element('span', { class: 'party-mini-label' }, 'PIN'), pincodeInput),
        ) : null,
        summary),
      menu);

    function refreshSummary() {
      const name = nameInput.value.trim();
      const address = addressInput?.value.trim() || '';
      const pincode = pincodeInput?.value.trim() || '';
      if (!name && !address && !pincode) {
        summary.hidden = true;
        summary.replaceChildren();
        wrap.classList.remove('has-party');
        return;
      }
      wrap.classList.add('has-party');
      summary.hidden = false;
      summary.replaceChildren(
        partyAvatar(name || title, 'selected'),
        element('div', { class: 'party-summary-copy' },
          element('strong', {}, name || 'Unnamed ' + title.toLowerCase()),
          (address || pincode)
            ? element('span', {}, [address, pincode].filter(Boolean).join(' · '))
            : element('span', { class: 'muted' }, 'Ready on this product')),
        element('span', { class: 'party-summary-pill' }, 'Applied'),
      );
    }

    function close() {
      open.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
      menu.replaceChildren();
      open.classList.remove('open');
      wrap.classList.remove('menu-open');
    }

    function markLocal(key, input) {
      const slot = inputs.get(key);
      dirtyStudio = true;
      if (slot) {
        slot.altered.value = true;
        slot.verify.checked = false;
      }
      changes.set(key, { value: input.value, verify: Boolean(slot?.verify.checked) });
      refreshSummary();
    }

    nameInput.oninput = () => markLocal(config.name, nameInput);
    if (addressInput) addressInput.oninput = () => markLocal(config.address, addressInput);
    if (pincodeInput) pincodeInput.oninput = () => markLocal(config.pincode, pincodeInput);

    function showCreate(seed = '') {
      const name = element('input', { maxlength: 200, placeholder: title + ' name', value: seed || nameInput.value.trim() });
      const address = hasAddress
        ? element('textarea', { rows: 2, maxlength: 800, placeholder: 'Full address', value: addressInput?.value.trim() || '' })
        : null;
      const pincode = hasAddress
        ? element('input', { maxlength: 20, placeholder: 'PIN code', value: pincodeInput?.value.trim() || '' })
        : null;
      const save = button('Save to directory', null, 'primary', 'check');
      save.onclick = setBusy(save, async () => {
        if (!name.value.trim()) throw new Error('Enter a ' + title.toLowerCase() + ' name.');
        const created = (await api('parties', {
          method: 'POST',
          body: {
            kind: config.kind,
            name: name.value.trim(),
            address: address?.value.trim() || '',
            pincode: pincode?.value.trim() || '',
          },
        })).party;
        await refreshParties(config.kind);
        applyPartyChoice(config, created);
        nameInput.value = created.name || '';
        if (addressInput) addressInput.value = created.address || '';
        if (pincodeInput) pincodeInput.value = created.pincode || '';
        refreshSummary();
        close();
      });
      menu.replaceChildren(
        element('div', { class: 'party-create' },
          element('div', { class: 'party-menu-head' },
            element('span', { class: 'party-kind-badge' }, icon('plus'), 'New ' + title.toLowerCase()),
            element('p', { class: 'muted' }, 'Save once, reuse on every product.')),
          element('div', { class: 'party-create-fields' }, name, address, pincode),
          element('div', { class: 'party-create-actions' },
            button('Back', () => openMenu(), 'text-button'), save)),
      );
      menu.hidden = false;
      open.classList.add('open');
      wrap.classList.add('menu-open');
      name.focus();
    }

    function partyOption(entry) {
      const pick = element('button', {
        type: 'button', class: 'party-option', role: 'option',
      }, partyAvatar(entry.name),
        element('span', { class: 'party-option-copy' },
          element('strong', {}, entry.name || 'Untitled'),
          entry.address || entry.pincode
            ? element('small', {}, [entry.address, entry.pincode].filter(Boolean).join(' · '))
            : element('small', { class: 'muted' }, 'Name only')),
        element('span', { class: 'party-option-use' }, 'Use', icon('arrow')));
      pick.onclick = () => {
        applyPartyChoice(config, entry);
        nameInput.value = entry.name || '';
        if (addressInput) addressInput.value = entry.address || '';
        if (pincodeInput) pincodeInput.value = entry.pincode || '';
        refreshSummary();
        close();
      };
      return pick;
    }

    async function openMenu() {
      open.setAttribute('aria-expanded', 'true');
      const rows = await refreshParties(config.kind);
      if (!wrap.isConnected || open.getAttribute('aria-expanded') !== 'true') return;
      const picks = rows.map(partyOption);
      const empty = element('div', { class: 'party-empty' },
        element('div', { class: 'tile-icon violet' }, icon(kindIcon)),
        element('strong', {}, 'No saved ' + title.toLowerCase() + ' yet'),
        element('p', { class: 'muted' }, 'Create one now — it will appear here for every product.'));
      menu.replaceChildren(
        element('div', { class: 'party-menu-head' },
          element('span', { class: 'party-kind-badge' }, icon(kindIcon), 'Saved ' + title.toLowerCase() + 's'),
          element('p', { class: 'muted' },
            picks.length
              ? picks.length + ' in your workspace directory'
              : 'Build your reusable compliance directory')),
        picks.length ? element('div', { class: 'party-option-list' }, ...picks) : empty,
        button(picks.length ? 'Create new ' + title.toLowerCase() : 'Create ' + title.toLowerCase(),
          () => showCreate(nameInput.value.trim()), 'party-create-cta secondary', 'plus'),
      );
      menu.hidden = false;
      open.classList.add('open');
      wrap.classList.add('menu-open');
    }

    open.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (open.getAttribute('aria-expanded') === 'true') close();
      else openMenu();
    };
    wrap.addEventListener('focusout', (event) => {
      if (!wrap.contains(event.relatedTarget)) close();
    });
    wrap.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || menu.hidden) return;
      event.stopPropagation();
      close();
      open.focus();
    });

    refreshSummary();
    return {
      wrap,
      input: nameInput,
      extras: hasAddress
        ? [[config.address, addressInput], [config.pincode, pincodeInput]]
        : [],
    };
  }

  const PRICING_KEYS = ['cost_price', 'mrp', 'selling_price'];
  const pricingSummary = element('div', { class: 'pricing-summary', 'aria-live': 'polite' });

  function money(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '—';
    return '₹' + number.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function priceNumber(key) {
    const live = Number(inputs.get(key)?.input.value);
    if (Number.isFinite(live) && live >= 0 && String(inputs.get(key)?.input.value || '').trim() !== '') return live;
    const pending = Number(changes.get(key)?.value);
    if (Number.isFinite(pending) && pending >= 0) return pending;
    const stored = Number(current.attrs?.[key]?.value);
    return Number.isFinite(stored) && stored >= 0 ? stored : NaN;
  }

  function nicePrice(value) {
    const number = Math.max(1, Number(value) || 0);
    if (number < 50) return Math.ceil(number);
    if (number < 200) return Math.ceil(number / 10) * 10 - 1;
    if (number < 1000) return Math.ceil(number / 50) * 50 - 1;
    return Math.ceil(number / 100) * 100 - 1;
  }

  function applyPriceSuggestion(key, value, { verify = false } = {}) {
    const slot = inputs.get(key);
    if (!slot) return;
    dirtyStudio = true;
    slot.altered.value = true;
    slot.input.value = String(value);
    slot.verify.checked = verify;
    changes.set(key, { value: String(value), verify });
    const badgeNode = slot.input.closest('.attribute-slot')?.querySelector('.badge');
    if (badgeNode) badgeNode.textContent = verify ? 'Verified' : 'Suggested';
  }

  function pricingSuggestions(cost, mrp, sell) {
    const tips = [];
    const hasCost = Number.isFinite(cost) && cost >= 0;
    const hasMrp = Number.isFinite(mrp) && mrp > 0;
    const hasSell = Number.isFinite(sell) && sell > 0;
    if (hasSell && !hasMrp) {
      tips.push({ key: 'mrp', value: nicePrice(sell * 1.35), label: `MRP ${money(nicePrice(sell * 1.35))}` });
      tips.push({ key: 'mrp', value: nicePrice(sell * 1.6), label: `MRP ${money(nicePrice(sell * 1.6))}` });
    }
    if (hasMrp && !hasSell) {
      const soft = nicePrice(mrp * 0.85);
      const mid = nicePrice(mrp * 0.7);
      tips.push({ key: 'selling_price', value: soft > 0 && soft < mrp ? soft : Math.max(1, mrp - 1), label: `Sell ${money(soft < mrp ? soft : mrp - 1)}` });
      if (mid > 0 && mid < mrp && mid !== soft) {
        tips.push({ key: 'selling_price', value: mid, label: `Sell ${money(mid)}` });
      }
    }
    if (hasSell && !hasCost) {
      tips.push({ key: 'cost_price', value: Math.max(1, Math.round(sell * 0.55)), label: `Cost ${money(Math.max(1, Math.round(sell * 0.55)))}` });
      tips.push({ key: 'cost_price', value: Math.max(1, Math.round(sell * 0.4)), label: `Cost ${money(Math.max(1, Math.round(sell * 0.4)))}` });
    }
    if (hasCost && !hasSell) {
      tips.push({ key: 'selling_price', value: nicePrice(cost * 1.8), label: `Sell ${money(nicePrice(cost * 1.8))}` });
    }
    if (hasCost && hasSell && !hasMrp) {
      tips.push({ key: 'mrp', value: nicePrice(Math.max(sell * 1.25, cost * 2)), label: `MRP ${money(nicePrice(Math.max(sell * 1.25, cost * 2)))}` });
    }
    // Deduplicate by key+value
    const seen = new Set();
    return tips.filter((tip) => {
      const token = tip.key + ':' + tip.value;
      if (seen.has(token)) return false;
      seen.add(token);
      return true;
    }).slice(0, 4);
  }

  function fillSiblingPrices(sourceKey) {
    const cost = priceNumber('cost_price');
    const mrp = priceNumber('mrp');
    const sell = priceNumber('selling_price');
    const tips = pricingSuggestions(cost, mrp, sell);
    // Auto-apply the first suggestion for each empty sibling once the seller types a price.
    const filled = new Set();
    for (const tip of tips) {
      if (tip.key === sourceKey || filled.has(tip.key)) continue;
      const currentValue = priceNumber(tip.key);
      if (Number.isFinite(currentValue) && currentValue > 0) continue;
      const slot = inputs.get(tip.key);
      if (!slot || String(slot.input.value || '').trim()) continue;
      applyPriceSuggestion(tip.key, tip.value, { verify: false });
      filled.add(tip.key);
    }
  }

  function drawPricingSummary() {
    const cost = priceNumber('cost_price');
    const mrp = priceNumber('mrp');
    const sell = priceNumber('selling_price');
    const hasMrp = Number.isFinite(mrp) && mrp > 0;
    const hasSell = Number.isFinite(sell) && sell >= 0 && String(inputs.get('selling_price')?.input.value
      || changes.get('selling_price')?.value
      || current.attrs?.selling_price?.value || '').trim() !== '';
    const hasCost = Number.isFinite(cost) && cost >= 0 && String(inputs.get('cost_price')?.input.value
      || changes.get('cost_price')?.value
      || current.attrs?.cost_price?.value || '').trim() !== '';
    const discount = hasMrp && hasSell ? Math.max(0, ((mrp - sell) / mrp) * 100) : null;
    const margin = hasCost && hasSell ? sell - cost : null;
    const tips = pricingSuggestions(
      hasCost ? cost : NaN,
      hasMrp ? mrp : NaN,
      hasSell ? sell : NaN,
    );
    const chips = [
      element('div', { class: 'pricing-chip' }, element('span', {}, 'Listed MRP'), element('strong', {}, hasMrp ? money(mrp) : '—')),
      element('div', { class: 'pricing-chip' }, element('span', {}, 'Selling at'), element('strong', {}, hasSell ? money(sell) : '—')),
      element('div', { class: 'pricing-chip' }, element('span', {}, 'Buyer discount'),
        element('strong', {}, discount == null ? '—' : `${discount.toFixed(0)}% off`)),
      element('div', { class: 'pricing-chip' }, element('span', {}, 'Your cost → margin'),
        element('strong', {}, hasCost
          ? `${money(cost)}${margin == null ? '' : ` → ${money(margin)}`}`
          : '—')),
    ];
    pricingSummary.replaceChildren(...chips);
    if (tips.length) {
      const actions = element('div', { class: 'pricing-suggestions' },
        element('span', { class: 'muted' }, 'Suggestions'),
        ...tips.map((tip) => button(tip.label, () => {
          applyPriceSuggestion(tip.key, tip.value, { verify: false });
          drawPricingSummary();
          feedback(labelFor(tip.key) + ' suggested at ' + money(tip.value) + ' — verify when ready.');
        }, 'secondary compact')));
      pricingSummary.append(actions);
    }
  }

  function studioNotesFromProduct(product) {
    const name = product.attrs?.name?.value;
    const kind = product.attrs?.jewellery_type?.value
      || product.attrs?.decor_type?.value
      || (workspace.categories[product.category]?.label || product.category || 'product');
    const count = (product.images || []).length;
    if (name) return `Photo-led draft for ${name}${count ? ` · ${count} image${count === 1 ? '' : 's'}` : ''}.`;
    return `Photo-led draft from ${count || 0} product image${count === 1 ? '' : 's'} (${kind}).`;
  }

  function descriptionDraftFromAttrs() {
    const short = String(
      changes.get('short_description')?.value
      ?? inputs.get('short_description')?.input.value
      ?? current.attrs?.short_description?.value
      ?? '',
    ).trim();
    const name = String(
      changes.get('name')?.value
      ?? inputs.get('name')?.input.value
      ?? current.attrs?.name?.value
      ?? '',
    ).trim();
    const base = short || name;
    if (!base) return '';
    const extras = [];
    for (const key of ['material', 'colour', 'style', 'package_contents', 'jewellery_type']) {
      const value = String(
        changes.get(key)?.value
        ?? inputs.get(key)?.input.value
        ?? current.attrs?.[key]?.value
        ?? '',
      ).trim();
      if (value) extras.push(`${labelFor(key)}: ${value}`);
    }
    return extras.length ? `${base}\n${extras.join('\n')}` : base;
  }

  function ensureDescriptionDraft(force = false) {
    const slot = inputs.get('description');
    if (!slot) return;
    const live = String(slot.input.value || '').trim();
    const fromDraft = Boolean(changes.get('description')?.fromDraft);
    // Keep seller-typed copy; only refresh blank fields or our own draft text.
    if (!force && live && !fromDraft) return;
    const draft = descriptionDraftFromAttrs();
    if (!draft || live === draft) return;
    dirtyStudio = true;
    slot.altered.value = true;
    slot.input.value = draft;
    slot.verify.checked = false;
    changes.set('description', { value: draft, verify: false, fromDraft: true });
    const badgeNode = slot.input.closest('.attribute-slot')?.querySelector('.badge');
    if (badgeNode) badgeNode.textContent = 'Suggested';
  }

  function drawFields() {
    inputs.clear();
    const specs = { ...workspace.common, ...workspace.categories[category.value].fields };
    const groups = {
      'Product attributes': [],
      'Pricing': [],
      'Commercial and compliance': [],
    };
    for (const [key, spec] of Object.entries(specs)) {
      if (PARTY_NESTED.has(key)) continue;
      const record = current.attrs[key];
      let initial = changes.get(key)?.value ?? record?.value ?? '';
      if (key === 'description' && !String(initial || '').trim()) {
        initial = descriptionDraftFromAttrs();
        if (initial) changes.set('description', { value: initial, verify: false, fromDraft: true });
      }
      // Manufacturer / packer / brand: autofill from workspace name when still blank.
      if (PARTY_FIELDS[key] && !String(initial || '').trim() && workspace.workspace?.name) {
        initial = workspace.workspace.name;
        changes.set(key, { value: initial, verify: true, fromDraft: true });
      }
      let input;
      let control = null;
      let partyExtras = [];
      if (PARTY_FIELDS[key]) {
        const picker = partyPicker(PARTY_FIELDS[key], initial);
        input = picker.input;
        control = picker.wrap;
        partyExtras = picker.extras;
      } else if (spec.options) {
        const options = [['', 'Choose'], ...spec.options.map((value) => [value, value])];
        if (initial && !spec.options.includes(initial)) options.push([initial, initial + ' (review)']);
        input = selection(options, initial);
      } else if (key === 'image_urls') {
        input = element('textarea', {
          rows: Math.max(3, String(initial).split('\n').filter(Boolean).length + 1),
          maxlength: 4000,
          class: 'image-urls-input',
          spellcheck: 'false',
        }, initial);
      } else if (key === 'description' || key === 'short_description' || key === 'care_instructions' || key === 'compliance') {
        input = element('textarea', { rows: key === 'description' || key === 'compliance' ? 4 : 2, maxlength: 4000 }, initial);
      } else {
        input = element('input', { type: spec.type === 'number' || spec.type === 'integer' ? 'number' : 'text',
          step: spec.type === 'integer' ? '1' : 'any', min: spec.min, max: spec.max, value: initial, maxlength: 4000 });
      }
      const altered = { value: changes.has(key) };
      const verify = element('input', { type: 'checkbox', 'aria-label': 'Verify ' + labelFor(key) });
      const uploadUrls = key === 'image_urls' && (record?.source === 'upload' || Boolean(initial));
      verify.checked = changes.get(key)?.verify ?? (record?.status === 'verified' || (key === 'image_urls' && uploadUrls && Boolean(initial)));
      if (!PARTY_FIELDS[key]) {
        input.oninput = () => {
          dirtyStudio = true;
          altered.value = true;
          verify.checked = false;
          if (PRICING_KEYS.includes(key)) {
            if (String(input.value || '').trim()) fillSiblingPrices(key);
            drawPricingSummary();
          }
          if (key === 'name' || key === 'short_description') ensureDescriptionDraft(false);
          if ((current.questions || []).some((item) => item.key === key) && String(input.value || '').trim()) {
            current.questions = (current.questions || []).filter((item) => item.key !== key);
            drawQuestions();
          }
        };
      }
      verify.onchange = () => { dirtyStudio = true; altered.value = true; };
      inputs.set(key, { input, verify, altered });
      for (const [extraKey, extraInput] of partyExtras) {
        const extraAltered = { value: changes.has(extraKey) };
        const extraVerify = element('input', { type: 'checkbox', 'aria-label': 'Verify ' + labelFor(extraKey) });
        extraVerify.checked = changes.get(extraKey)?.verify ?? current.attrs[extraKey]?.status === 'verified';
        extraVerify.hidden = true;
        inputs.set(extraKey, { input: extraInput, verify: extraVerify, altered: extraAltered });
      }
      const state = changes.get(key)?.fromDraft
        ? 'ai_suggested'
        : (record?.status || (String(initial || '').trim() && changes.has(key) ? 'ai_suggested' : 'missing'));
      const evidence = record?.evidence;
      let details;
      if (typeof evidence === 'string') details = evidence;
      else if (evidence?.confirmed_examples) details = `Suggested from ${evidence.confirmed_examples} verified workspace corrections for “${evidence.observed}”`;
      else if (evidence) details = `${evidence.file} · ${evidence.sheet} · row ${evidence.row} · ${evidence.column}`
        + (evidence.original_value ? ' · Original value ' + evidence.original_value : '');
      if (key === 'image_urls') {
        details = details || 'One HTTPS URL per line. Upload JPEG, PNG or WebP (max 5). Marketplace links serve a JPEG preview; originals stay in the gallery.';
      }
      if (key === 'hsn' || key === 'gst') {
        details = details || 'Auto-filled from India category defaults when possible — verify before approve.';
      }
      if (key === 'description' && changes.get(key)?.fromDraft) {
        details = 'Drafted from name / short description — edit and verify before approve.';
      }
      if (PRICING_KEYS.includes(key)) {
        details = details || 'Type one price and sibling MRP / selling / cost suggestions appear above.';
      }
      const heading = PARTY_FIELDS[key]
        ? null
        : labelFor(key) + (spec.unit ? ' (' + spec.unit + ')' : '') + (spec.required ? ' *' : '');
      let group = 'Product attributes';
      if (PRICING_KEYS.includes(key)) group = 'Pricing';
      else if (spec.manual && Object.hasOwn(workspace.common, key)) group = 'Commercial and compliance';
      const slotClass = 'attribute-slot'
        + (PARTY_FIELDS[key] ? ' party-slot' : '')
        + (key === 'image_urls' ? ' image-urls-slot' : '')
        + (PRICING_KEYS.includes(key) ? ' pricing-slot' : '');
      groups[group].push(element('div', { class: slotClass, 'data-field': key },
        heading ? field(heading, control || input) : control || input,
        element('div', { class: 'attribute-meta' }, badge(state), record?.confidence == null ? null :
          element('span', {}, Math.round(record.confidence * 100) + '%'),
        element('label', { class: 'verify' }, verify, state === 'conflict' && !record?.value ? 'Resolve' : 'Verify')),
        details && element('small', { class: 'evidence', title: details }, details)));
    }
    // Keep pricing fields in cost → MRP → selling order.
    groups.Pricing.sort((left, right) => PRICING_KEYS.indexOf(left.dataset.field) - PRICING_KEYS.indexOf(right.dataset.field));
    editor.replaceChildren(...Object.entries(groups).filter(([, fields]) => fields.length).map(([heading, fields]) => {
      const suggested = fields.filter((node) => node.querySelector('.badge')?.textContent?.match(/AI|suggested|detected/i)).length;
      const label = suggested ? `${heading} · ${suggested} suggested` : heading;
      const body = heading === 'Pricing'
        ? [pricingSummary, element('div', { class: 'field-grid pricing-grid' }, fields)]
        : [element('div', { class: 'field-grid' }, fields)];
      return element('details', { class: 'field-group' + (heading === 'Pricing' ? ' pricing-group' : ''), open: true },
        element('summary', {}, label), ...body);
    }));
    drawPricingSummary();
    drawSummary();
  }

  function drawGallery() {
    gallery.replaceChildren(...current.images.map((image) => {
      const url = new URL(`products/${id}/images/${image.digest}`, apiBase);
      const actions = element('div', { class: 'gallery-actions' },
        current.images[0] === image ? element('small', { class: 'muted' }, 'Primary image') :
          button('Set primary', async () => {
            if (dirtyStudio) { feedback('Save product edits before reordering images.', true); return; }
            try {
              await api(`products/${id}/primary-image`, { method: 'POST', body: { digest: image.digest } });
              current = (await api('products/' + id)).product;
              drawGallery();
              drawQuestions();
              feedback('Primary image updated.');
            } catch (error) { feedback(error.message, true); }
          }, 'text-button'),
        button('Remove', async () => {
          if (dirtyStudio) { feedback('Save product edits before removing images.', true); return; }
          if (!window.confirm('Remove this image from the product? Fields will refresh from the remaining photos.')) return;
          try {
            const result = await api(`products/${id}/images/${image.digest}`, { method: 'DELETE' });
            current = result.product;
            changes.clear();
            dirtyStudio = false;
            sku.value = current.sku;
            drawGallery();
            drawFields();
            drawSummary();
            drawQuestions();
            refreshActions();
            if (result.job_id) {
              watchAnalysis(result.job_id, 'Image removed. Updating fields from remaining photos…');
            } else if (!(current.images || []).length) {
              feedback('Image removed. Upload a photo to refill product fields.');
            } else {
              feedback('Image removed. Fields cleared for the remaining photos.');
            }
          } catch (error) { feedback(error.message, true); }
        }, 'text-button danger'),
      );
      return element('figure', {}, element('img', { src: url.href, alt: image.filename, loading: 'lazy' }),
        element('figcaption', {}, element('a', { href: url.href + '?original=1', title: 'Download original' }, image.filename),
          element('small', {}, `${image.width} × ${image.height}`), actions));
    }));
    if (!current.images.length) {
      gallery.append(element('p', { class: 'muted' },
        'No images attached. Upload JPEG, PNG or WebP (max 5). IMAGE URLS auto-fills public HTTPS JPEG links for marketplaces.'));
    } else {
      gallery.append(element('p', { class: 'muted' },
        'Stored originals: JPEG / PNG / WebP. Catalogue IMAGE URLS use public HTTPS JPEG previews.'));
    }
  }

  async function save(status) {
    collect();
    // Always persist party + image URL fields when present so directory picks and photo links stick.
    for (const key of [...Object.keys(PARTY_FIELDS), 'image_urls',
      'importer_address', 'importer_pincode', 'manufacturer_address', 'manufacturer_pincode',
      'packer_address', 'packer_pincode']) {
      const slot = inputs.get(key);
      if (!slot || !String(slot.input.value || '').trim()) continue;
      changes.set(key, {
        value: slot.input.value,
        verify: key === 'image_urls' ? true : Boolean(slot.verify.checked || changes.get(key)?.verify),
      });
    }
    const specs = { ...workspace.common, ...workspace.categories[category.value].fields };
    const fields = Object.fromEntries([...changes].filter(([key]) => Object.hasOwn(specs, key)));
    const data = await api('products/' + id, { method: 'PATCH', body: {
      version: current.version, sku: sku.value, notes: notes.value, category: category.value, status, fields, remember_corrections: remember.checked,
    } });
    current = data.product;
    changes.clear();
    dirtyStudio = false;
    drawFields();
    refreshActions();
    return current;
  }

  category.onchange = () => { collect(); dirtyStudio = true; drawFields(); };
  notes.oninput = sku.oninput = () => { dirtyStudio = true; };

  let analysisPoll;
  function watchAnalysis(jobId, pendingMessage = 'Analysing photos and updating fields…') {
    clearInterval(analysisPoll);
    jobStatus.replaceChildren(
      element('span', { class: 'inline-spinner', 'aria-hidden': 'true' }),
      badge('queued'),
      element('span', {}, pendingMessage),
      link('View processing jobs', 'jobs'),
    );
    feedback(pendingMessage, false, { busy: true });
    const startedVersion = current.version;
    analysisPoll = setInterval(async () => {
      try {
        if (jobId) {
          const { job } = await api('jobs/' + jobId);
          if (job.status === 'failed' || job.status === 'cancelled') {
            clearInterval(analysisPoll);
            jobStatus.replaceChildren(badge(job.status), element('span', {}, job.message || 'Analysis did not finish.'));
            feedback(job.message || 'Analysis did not finish.', true);
            return;
          }
          if (job.status === 'running') {
            jobStatus.replaceChildren(
              element('span', { class: 'inline-spinner', 'aria-hidden': 'true' }),
              badge('running'),
              element('span', {}, 'AI is reading your photos…'),
              link('View processing jobs', 'jobs'),
            );
            feedback('AI is reading your photos…', false, { busy: true });
          }
        }
        const refreshed = (await api('products/' + id)).product;
        const ready = refreshed.version !== startedVersion && (
          (refreshed.questions || []).length ||
          Object.values(refreshed.attrs || {}).some((row) => row.status?.startsWith('ai_'))
        );
        if (ready || (jobId && refreshed.version !== startedVersion)) {
          current = refreshed;
          changes.clear();
          dirtyStudio = false;
          sku.value = current.sku;
          drawFields();
          drawGallery();
          drawQuestions();
          drawSummary();
          refreshActions();
          if (ready || refreshed.version > startedVersion + 1) {
            clearInterval(analysisPoll);
            jobStatus.replaceChildren(badge('completed'), element('span', {}, 'Fields updated from your photos — review suggestions.'));
            feedback('Product fields updated from the current images.');
          }
        }
      } catch { /* keep polling */ }
    }, 2000);
    setTimeout(() => {
      clearInterval(analysisPoll);
      if (notice.classList.contains('busy')) clearFeedback();
    }, 120000);
  }

  const attachButton = button('Upload images', null, 'secondary', 'upload');
  const progress = element('progress', { max: 1, value: 0, hidden: true });
  const picker = fileZone('studio-images', imageTypes, true, 'JPEG, PNG or WebP. Up to five images in total.');
  attachButton.onclick = setBusy(attachButton, async () => {
    if (dirtyStudio) throw new Error('Save your product edits before uploading images.');
    if (!picker.files().length) throw new Error('Choose at least one image.');
    if (current.images.length + picker.files().length > 5) throw new Error('A product can contain up to five images.');
    const data = new FormData();
    picker.files().forEach((file) => data.append('files', file));
    progress.hidden = false;
    try {
      const result = await upload(`products/${id}/images`, data, progress);
      current = result.product;
      changes.clear();
      dirtyStudio = false;
      sku.value = current.sku;
      picker.clear();
      drawGallery();
      drawFields();
      drawSummary();
      drawQuestions();
      refreshActions();
      if (result.job_id) {
        watchAnalysis(result.job_id, 'Images saved. Updating Seller SKU and fields from these photos…');
      } else {
        feedback('Images saved. Tap Analyse with AI if fields did not refresh.');
      }
    } finally { progress.hidden = true; }
  });

  const analyse = button('Analyse with AI', null, 'primary', 'bolt');
  analyse.onclick = setBusy(analyse, async () => {
    if (dirtyStudio) await save(current.status === 'draft' ? 'draft' : 'review');
    const response = await api('jobs', { method: 'POST', body: { product_ids: [id] } });
    const jobId = response.jobs?.[0];
    watchAnalysis(jobId, 'Analysing current photos and refreshing product fields…');
  });
  const saveDraft = button('Save draft', null);
  saveDraft.onclick = setBusy(saveDraft, async () => { await save(current.status === 'archived' ? 'archived' : 'draft'); drawQuestions(); feedback('Draft saved.'); });
  const approve = button('Approve product', null, 'primary', 'check');
  approve.onclick = setBusy(approve, async () => {
    try { await save('approved'); }
    catch (error) {
      if (error.data?.fields) {
        drawSummary(error.data.fields);
        summary.scrollIntoView({ block: 'nearest' });
      }
      throw error;
    }
    drawQuestions();
    feedback('Product approved.');
  });
  const launch = link('Go Live · Flipkart / Meesho', 'publish/' + id + (market ? '?' + new URLSearchParams({ market }) : ''), 'button primary', 'store');
  const archive = button('Archive product', null, 'text-button');
  archive.onclick = setBusy(archive, async () => {
    await save(current.status === 'archived' ? 'draft' : 'archived');
    feedback(current.status === 'archived' ? 'Product archived.' : 'Product restored.');
  });
  const history = element('div');
  const viewHistory = button('View version history', null, 'text-button');
  viewHistory.onclick = setBusy(viewHistory, async () => {
    const data = await api(`products/${id}/history`);
    history.replaceChildren(...data.versions.map((version) => element('details', { class: 'history-entry' }, element('summary', {},
      `Version ${version.version} · ${statuses[version.status]} · ${date(version.updated_at)}`),
    element('dl', {}, Object.entries(version.attrs).map(([key, value]) =>
      [element('dt', {}, labelFor(key)), element('dd', {}, value.value ?? '—')])))));
  });

  function refreshActions() {
    analyse.disabled = current.status === 'approved' || current.status === 'archived';
    attachButton.disabled = current.status === 'archived';
    approve.disabled = current.status === 'archived';
    launch.hidden = current.status !== 'approved';
    archive.textContent = current.status === 'archived' ? 'Restore product' : 'Archive product';
  }

  const dumpNote = /user whatsapp photo dump import/i;
  if (!String(notes.value || '').trim() || dumpNote.test(notes.value)) {
    notes.value = studioNotesFromProduct(current);
    if (dumpNote.test(current.notes || '') || !String(current.notes || '').trim()) dirtyStudio = true;
  }

  const form = element('form', { onsubmit: (event) => { event.preventDefault(); saveDraft.click(); } },
    element('div', { class: 'padded stacked' },
      field('Seller SKU', sku, 'Your catalogue code for marketplaces and exports.'),
      category,
      field('Extra details', notes, 'Auto-filled from product photos / name. Add only facts the photos miss.')), editor);
  content.replaceChildren(title('Product mapping studio', current.attrs?.name?.value || current.sku,
    link('Back to catalogue', 'catalogue', 'button secondary'), 'layers'),
    element('div', { class: 'studio-grid' },
      panel('Product images', element('div', { class: 'padded stacked' }, gallery, picker.zone, progress, attachButton,
        link('Image URLs and sharing', 'imageDelivery/' + id)), null, 'image'),
      panel('Master product', form, null, 'box'),
      panel('Review and approve', element('div', { class: 'padded stacked' }, summary, questionsPanel,
        element('label', { class: 'verify' }, remember, 'Remember verified corrections in this workspace'),
        element('div', { class: 'stacked buttons-full' }, launch, analyse, saveDraft, approve, archive, viewHistory),
        element('div', { class: 'studio-links' },
          link('Source documents', 'sources/' + id), link('Variants', 'variants/' + id), link('AI content', 'content/' + id)),
        jobStatus, history), null, 'check')));
  drawFields();
  drawGallery();
  drawQuestions();
  refreshActions();
  if (requestedField === 'sku') sku.focus();
  else if (requestedField) focusField(requestedField);
}

async function imports(content, runId) {
  const uploads = fileZone('catalogue-file', '.csv,.tsv,.xlsx,.xls', false, 'XLSX, legacy XLS, CSV or TSV', () => {
    preview.replaceChildren();
  });
  const preview = element('div', { class: 'import-preview' });
  const report = element('div', { class: 'import-report', 'aria-live': 'polite' });
  const progress = element('progress', { max: 1, value: 0, hidden: true });
  let previewRevision = 0;

  async function send(path, data) {
    progress.hidden = false;
    progress.value = 0;
    try { return await upload(path, data, progress); }
    finally { progress.hidden = true; }
  }

  async function showRun(id) {
    const { run } = await api('import/runs/' + id);
    if (!report.isConnected) return;
    const counts = run.counts;
    const labels = { queued: 'Waiting for preview', parsing: 'Reading workbook', review: 'Review import preview',
      applying: 'Applying changes', completed: 'Import complete', failed: 'Workbook could not be read' };
    const update = element('input', { type: 'checkbox' });
    const apply = button('Apply reviewed import', null, 'primary', 'check');
    apply.onclick = setBusy(apply, async () => {
      await api('import/runs/' + id + '/apply', { method: 'POST', body: { update_existing: update.checked } });
      await showRun(id);
    });
    const discard = button('Discard preview', null, 'secondary');
    discard.onclick = setBusy(discard, async () => {
      await api('import/runs/' + id, { method: 'DELETE' });
      location.hash = 'import';
    });
    report.replaceChildren(
      element('h3', {}, labels[run.status]), element('p', {}, run.filename),
      run.message && element('p', { role: 'alert' }, run.message),
      element('p', {}, [counts.new && counts.new + ' new', counts.update && counts.update + ' updates available',
        counts.added && counts.added + ' products added', counts.updated && counts.updated + ' products updated',
        counts.rejected && counts.rejected + ' rejected', counts.skipped && counts.skipped + ' skipped'].filter(Boolean).join(' · ')),
      run.samples.length ? table(['Row', 'SKU', 'Outcome', 'Fields or reason'],
        run.samples.map((row) => [row.line, row.sku || '—', row.status, row.changes ?
          element('ul', {}, row.changes.map((change) => element('li', {}, labelFor(change.field) + ' · ' +
            String(change.before ?? 'Blank').slice(0, 100) + ' → ' + String(change.after ?? 'Blank').slice(0, 100)))) :
          row.message || '—']), 'Import preview') : null,
      run.status === 'review' && element('div', { class: 'stacked' },
        counts.update && element('label', { class: 'verify' }, update, 'Update matching SKUs with the reviewed file values'),
        element('div', { class: 'actions' }, apply, discard)),
      run.status === 'failed' && discard,
      (counts.rejected || counts.skipped) && element('a', { class: 'text-link',
        href: new URL('import/runs/' + id + '/errors', apiBase).href }, 'Download row errors'),
      run.status === 'completed' && link('Open catalogue', 'catalogue'));
    if (['queued', 'parsing', 'applying'].includes(run.status)) {
      setTimeout(() => { if (report.isConnected) showRun(id).catch((error) => feedback(error.message, true)); }, 1300);
    }
  }

  async function sample(sheet) {
    const current = ++previewRevision;
    const file = uploads.files()[0];
    if (!file) throw new Error('Choose a workbook first.');
    const data = new FormData();
    data.append('file', file);
    if (sheet) data.append('sheet', sheet);
    const result = await send('import/preview', data);
    if (current !== previewRevision || file !== uploads.files()[0]) return;
    const sheets = selection(result.sheets.filter((item) => item.state === 'visible').map((item) => [item.name, item.name]), result.sheet);
    sheets.onchange = async () => {
      try { await sample(sheets.value); }
      catch (error) { feedback(error.message, true); }
    };
    const headingRow = element('input', { type: 'number', min: 1, max: 100, value: result.header });
    const first = element('input', { type: 'number', min: 2, max: 101, value: result.first });
    const headers = () => result.preview[Number(headingRow.value) - 1] || [];
    const bindings = element('div', { class: 'stacked' });
    const mapping = new Map();
    const allKeys = [...new Set(['sku', 'category', ...Object.keys(workspace.common),
      ...Object.values(workspace.categories).flatMap((entry) => Object.keys(entry.fields))])];
    const drawBindings = () => {
      const options = [['', 'Detect from heading'], ['0', 'Skip column'],
        ...headers().map((heading, index) => [String(index + 1), (index + 1) + ' · ' + (heading || 'Blank heading')])];
      mapping.clear();
      bindings.replaceChildren(...allKeys.map((key) => {
        const choice = selection(options, '');
        mapping.set(key, choice);
        return field(key === 'sku' ? 'Seller SKU' : labelFor(key), choice);
      }));
    };
    headingRow.addEventListener('change', drawBindings);
    drawBindings();
    const commit = button('Prepare import preview', null, 'primary', 'download');
    commit.onclick = setBusy(commit, async () => {
      const form = new FormData();
      form.append('file', file);
      form.append('sheet', result.sheet);
      form.append('header', headingRow.value);
      form.append('first', first.value);
      form.append('columns', JSON.stringify(Object.fromEntries([...mapping]
        .filter(([, control]) => control.value !== '').map(([key, control]) => [key, Number(control.value)]))));
      const { run } = await send('import/runs', form);
      location.hash = 'import/' + run.id;
    });
    const max = Math.min(12, Math.max(0, ...result.preview.map((row) => row.length)));
    const rows = result.preview.map((row, i) => [String(i + 1), ...Array.from({ length: max }, (_, index) => row[index] || '—')]);
    preview.replaceChildren(element('div', { class: 'form-row' }, field('Sheet', sheets), field('Header row', headingRow),
      field('First product row', first)),
    table(['Row', ...Array.from({ length: max }, (_, index) => String(index + 1))], rows, 'Workbook preview'),
    element('details', {}, element('summary', {}, 'Review or override column mapping'), bindings),
    element('div', { class: 'actions' }, commit));
  }

  const inspect = button('Preview workbook', null, 'secondary', 'search');
  inspect.onclick = setBusy(inspect, () => sample());
  const bulk = fileZone('bulk-product-images', imageTypes, true, 'Up to 20 images. File names become SKUs.');
  const queueAfter = element('input', { type: 'checkbox' });
  const bulkButton = button('Create product drafts', null, 'primary', 'upload');
  const bulkProgress = element('progress', { max: 1, value: 0, hidden: true });
  const bulkReport = element('div', { class: 'import-report', 'aria-live': 'polite' });
  bulkButton.onclick = setBusy(bulkButton, async () => {
    if (!bulk.files().length) throw new Error('Choose product images first.');
    const form = new FormData();
    for (const file of bulk.files()) form.append('files', file);
    bulkProgress.hidden = false;
    bulkProgress.value = 0;
    try {
      const result = await upload('bulk-images', form, bulkProgress);
      showReport(bulkReport, result);
      if (queueAfter.checked && result.created.length) {
        await api('jobs', { method: 'POST', body: { product_ids: result.created } });
        feedback(`${result.created.length} products queued for analysis.`);
      }
    } finally { bulkProgress.hidden = true; }
  });
  const { runs } = await api('import/runs');
  content.replaceChildren(title('Bulk import', 'Bring in existing catalogue spreadsheets or create product drafts from images.',
    link('Import folders or ZIP', 'groups', 'button secondary', 'upload'), 'upload'),
    panel('Catalogue workbook', element('div', { class: 'padded stacked' },
      runId ? report : element('div', { class: 'stacked' }, uploads.zone,
        element('div', { class: 'actions' }, inspect), progress, preview)), null, 'upload'),
    runs.length ? panel('Recent imports', element('div', { class: 'padded stacked' },
      runs.map((run) => link(run.filename + ' · ' + run.status, 'import/' + run.id))), null, 'clock') : null,
    panel('Bulk product images', element('div', { class: 'padded stacked' },
      bulk.zone, element('label', { class: 'verify' }, queueAfter, 'Queue analysis for new drafts'),
      element('div', { class: 'actions' }, bulkButton), bulkProgress, bulkReport), null, 'image'));
  if (runId) await showRun(runId);
}

function showReport(target, result) {
  target.replaceChildren(element('strong', {}, `${result.created.length} products added · ${result.skipped.length} skipped`),
    result.skipped.length ? element('details', {}, element('summary', {}, 'View skipped entries'),
      element('ul', {}, result.skipped.map((item) => element('li', {}, `${item.file || 'Row ' + item.row} · ${item.reason}`)))) : null,
    link('Open catalogue', 'catalogue'));
}

async function jobs(content) {
  const loaded = await api('jobs');
  function task(label, fn) {
    const action = button(label, null, 'text-button');
    action.onclick = setBusy(action, async () => { await fn(); await jobs(content); });
    return action;
  }
  const rows = loaded.jobs.map((job) => {
    const cancel = (job.status === 'queued' || job.status === 'running') && !job.cancelling ?
      task('Cancel', () => api(`jobs/${job.id}/cancel`, { method: 'POST' })) : null;
    const pause = job.status === 'queued' ? task(job.paused ? 'Resume' : 'Pause',
      () => api(`jobs/${job.id}/pause`, { method: 'POST', body: { paused: !job.paused } })) : null;
    const retry = job.status === 'failed' ? task('Retry', () => api('jobs', { method: 'POST', body: {
      product_ids: [job.product_id],
    } })) : null;
    const state = job.cancelling && job.status === 'running' ? 'cancelling' : job.paused && job.status === 'queued' ? 'paused' : job.status;
    return [link(job.sku, 'studio/' + job.product_id), badge(state), job.message || '—', date(job.updated_at),
      element('div', { class: 'actions' }, pause, cancel, retry)];
  });
  const control = workspace.workspace.role === 'owner' ? task(loaded.queue_paused ? 'Resume workspace queue' : 'Pause workspace queue',
    () => api('jobs/queue', { method: 'POST', body: { paused: !loaded.queue_paused } })) : null;
  content.replaceChildren(title('Processing jobs', loaded.queue_paused ?
    'The workspace queue is paused. Active requests can finish.' : 'Track product analysis and open results for review.',
    [control, task('Refresh', async () => {})], 'bolt'),
  panel('Queue activity', rows.length ? table(['SKU', 'Status', 'Result', 'Updated', 'Action'], rows, 'Processing jobs') :
    placeholder('No analysis jobs yet', 'Queue analysis from a product draft or select products in the catalogue.', 'catalogue', 'Open catalogue', 'bolt'),
    null, 'bolt'));
}

async function notifications(content) {
  const { notifications: entries, unread } = await api('notifications');
  function mark(label, jobId) {
    const control = button(label, null, 'secondary');
    control.onclick = setBusy(control, async () => {
      await api('notifications/read', { method: 'POST', body: { job_id: jobId } });
      render();
    });
    return control;
  }
  const rows = entries.map((entry) => [
    link(entry.sku, 'studio/' + entry.product_id), badge(entry.status), entry.message, date(entry.created_at),
    entry.read_at ? 'Read' : mark('Mark read', entry.job_id),
  ]);
  content.replaceChildren(title('Notifications', `${unread} unread`, unread && mark('Mark all read', null), 'bell'),
    panel('Job alerts', rows.length ? table(['SKU', 'Result', 'Message', 'Time', 'Action'], rows, 'Job notifications') :
      placeholder('No job notifications', 'Results appear when a job completes, fails or is cancelled.', 'jobs', 'Open jobs', 'bell'),
      null, 'bell'));
}

async function memory(content) {
  const { rules } = await api('mapping-memory');
  const rows = rules.map((rule) => {
    const control = button(rule.disabled ? 'Enable' : 'Disable', null, 'secondary');
    control.onclick = setBusy(control, async () => {
      await api('mapping-memory', { method: 'POST', body: { ...rule, enabled: Boolean(rule.disabled) } });
      await memory(content);
    });
    const status = rule.disabled ? 'Disabled' : rule.alternatives !== 1 ? 'Conflicting corrections' :
      rule.confirmations < 2 ? 'Waiting for another example' : 'Suggesting';
    return [categoryName(rule.category), labelFor(rule.field), rule.observed,
      rule.alternatives === 1 ? rule.corrected : '—', rule.confirmations, status, control];
  });
  content.replaceChildren(title('Mapping memory', 'Verified corrections can suggest a value after two products confirm the same mapping.', null, 'layers'),
    panel('Saved corrections', rows.length ? table(['Category', 'Attribute', 'Observed', 'Suggested', 'Examples', 'Status', 'Action'], rows,
      'Workspace mapping corrections') : placeholder('No saved corrections', 'Enable mapping memory when verifying a corrected product attribute.',
        'catalogue', 'Open catalogue', 'layers'), null, 'layers'));
}

async function usage(content) {
  const data = await api('dashboard');
  const use = data.usage;
  const providerLabel = workspace.ai.map((item) => `${labelFor(item.provider)} · ${item.model}`).join(' → ');
  const summary = [
    ['Provider attempts', number.format(use.attempts), 'activity'], ['Input tokens', number.format(use.input_tokens), 'upload'],
    ['Output tokens', number.format(use.output_tokens), 'download'],
    ['Estimated cost', use.estimated_cost_usd == null ? '—' : money.format(use.estimated_cost_usd), 'bolt'],
  ];
  content.replaceChildren(title('AI usage', providerLabel, null, 'activity'),
    element('div', { class: 'metrics' }, summary.map(([label, value, symbol]) => element('article', { class: 'metric' },
      element('div', { class: 'tile-icon violet' }, icon(symbol)), element('span', {}, label), element('strong', {}, value)))),
    panel('Recent provider attempts', data.recent_usage.length ? table(
      ['Provider', 'Workflow', 'Outcome', 'Input', 'Output', 'Estimated cost', 'Time'],
      data.recent_usage.map((row) => [row.provider + ' · ' + row.model, labelFor(row.operation), badge(row.outcome),
        row.input_tokens ?? '—', row.output_tokens ?? '—',
        row.estimated_cost_usd == null ? '—' : money.format(row.estimated_cost_usd), date(row.created_at)]), 'AI provider usage') :
      placeholder('No usage recorded', 'Provider attempts appear after queued products are processed.', 'jobs', 'View jobs', 'activity'),
    use.priced_attempts < use.attempts ? element('small', { class: 'muted' }, `Priced attempts ${use.priced_attempts} / ${use.attempts}`) : null,
      'activity'));
}

async function render() {
  clearInterval(polling);
  clearInterval(notificationPolling);
  const id = ++renderId;
  app.setAttribute('aria-busy', 'false');
  const [route = 'dashboard', parameter] = location.hash.slice(1).split('/');
  if (!workspace || route === 'account') { login(route === 'account' ? parameter : null); return; }
  const routes = { dashboard, catalogue, studio, add, import: imports, jobs, usage, notifications, memory, ...moreViews };
  const key = Object.hasOwn(routes, route) ? route : 'dashboard';
  const content = shell(key);
  content.append(element('p', { class: 'initial' }, 'Loading…'));
  try {
    await routes[key](content, parameter);
    if (id === renderId && key === 'jobs') {
      polling = setInterval(() => {
        if (document.visibilityState === 'visible') jobs(content).catch(() => {});
      }, 5000);
    }
  } catch (error) {
    if (id === renderId) content.replaceChildren(placeholder('Unable to load this page', error.message, 'dashboard', 'Go to overview'));
  }
}

window.addEventListener('hashchange', () => { dirtyStudio = false; render(); });
window.addEventListener('beforeunload', (event) => {
  if (dirtyStudio) event.preventDefault();
});
document.addEventListener('click', (event) => {
  const navigation = event.target.closest('a[href^="#"]');
  if (dirtyStudio && navigation && navigation.hash !== location.hash &&
      !window.confirm('Leave without saving your product edits?')) event.preventDefault();
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && location.hash.startsWith('#studio/')) {
    const save = [...document.querySelectorAll('button')].find((control) => control.textContent === 'Save draft');
    if (save) { event.preventDefault(); save.click(); }
  }
});
const moreViews = createWorkspaceViews({
  api, apiBase, element, button, link, field, controlShell, title, panel, table, badge, selection, date, number,
  fileZone, setBusy, feedback, placeholder, showReport, labelFor, icon, workspace: () => workspace,
});
try {
  if (!location.hash.startsWith('#account/')) workspace = await api('workspace', { initial: true });
} catch { workspace = null; }
if (!workspace) {
  try { workspaceLogin = (await api('account/capabilities')).workspace_login === true; }
  catch { workspaceLogin = false; }
}
render();
