const root = document.documentElement;
const dialog = document.getElementById('appearance-dialog');
const form = document.getElementById('appearance-form');
const opener = document.getElementById('appearance-open');
const storageKey = 'quality-library-appearance-v1';
const labels = [...document.querySelectorAll('[data-nav-label]')];
const panels = [...document.querySelectorAll('[data-home-panel]')];
const defaults = {
  color: '#9f3655', theme: 'system', glass: 50, font: 16, radius: 23, waves: true,
  panels: Object.fromEntries(panels.map(panel => [panel.dataset.homePanel, true])),
  labels: Object.fromEntries(labels.map(label => [label.dataset.navLabel, label.textContent]))
};
const source = getComputedStyle(root).getPropertyValue('--wave-image').trim();
const vector = source.match(/^url\("data:image\/svg\+xml,([^"]+)"\)$/)?.[1];
const waveWeights = [.025,.28,.76,.96,.60,.10,.025];
const rgb = hex => [1,3,5].map(index => parseInt(hex.slice(index,index+2),16));
const hex = values => '#' + values.map(value => Math.round(value).toString(16).padStart(2,'0')).join('');

function bounded(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

function sanitize(value) {
  const clean = value && typeof value === 'object' ? value : {};
  return {
    color: /^#[0-9a-f]{6}$/i.test(clean.color ?? '') ? clean.color.toLowerCase() : defaults.color,
    theme: ['system','light','dark'].includes(clean.theme) ? clean.theme : defaults.theme,
    glass: bounded(clean.glass,0,100,defaults.glass),
    font: bounded(clean.font,14,20,defaults.font),
    radius: bounded(clean.radius,12,32,defaults.radius),
    waves: clean.waves !== false,
    panels: Object.fromEntries(Object.keys(defaults.panels).map(key => [key,clean.panels?.[key] !== false])),
    labels: Object.fromEntries(Object.entries(defaults.labels).map(([key,label]) =>
      [key, typeof clean.labels?.[key] === 'string' ? clean.labels[key].trim().slice(0,30) || label : label]))
  };
}

function load() {
  try { return sanitize(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return sanitize(defaults); }
}
let saved = load();

function readableAccent(color) {
  let channels = rgb(color);
  const luminance = values => values.reduce((total, channel, index) => {
    const n = channel / 255;
    return total + [0.2126,0.7152,0.0722][index] * (n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  },0);
  while (luminance(channels.map(channel => channel * .98 + 255 * .02)) > .18) {
    channels = channels.map(channel => channel * .92);
  }
  return hex(channels);
}

function recolorWaves(color) {
  if (!vector || color === defaults.color) {
    root.style.removeProperty('--wave-image');
    return;
  }
  let index = 0;
  const channels = rgb(color);
  const svg = decodeURIComponent(vector).replace(/#[0-9a-f]{6}/gi, match => {
    const weight = waveWeights[index++];
    return weight === undefined ? match : hex(channels.map(channel => 255 + (channel - 255) * weight));
  });
  root.style.setProperty('--wave-image', 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
}

function apply(settings) {
  root.style.setProperty('--app-color', settings.color);
  root.style.setProperty('--accessible-app', readableAccent(settings.color));
  root.style.setProperty('--transparency', settings.glass / 100);
  root.style.setProperty('--font-size', settings.font + 'px');
  root.style.setProperty('--glass-radius', settings.radius + 'px');
  if (settings.theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = settings.theme;
  root.dataset.waves = settings.waves ? 'on' : 'off';
  recolorWaves(settings.color);
  document.querySelector('meta[name="theme-color"]').content = readableAccent(settings.color);
  for (const panel of panels) panel.hidden = !settings.panels[panel.dataset.homePanel];
  for (const label of labels) label.textContent = settings.labels[label.dataset.navLabel];
}

function fill(settings) {
  for (const key of ['color','theme','glass','font','radius']) form.elements.namedItem(key).value = settings[key];
  form.elements.namedItem('waves').checked = settings.waves;
  for (const [key, visible] of Object.entries(settings.panels)) form.elements.namedItem(key).checked = visible;
  for (const [key, label] of Object.entries(settings.labels)) form.elements.namedItem('label-' + key).value = label;
  updateOutputs(settings);
}

function read() {
  const fields = new FormData(form);
  return sanitize({
    color: fields.get('color'), theme: fields.get('theme'), glass: Number(fields.get('glass')),
    font: Number(fields.get('font')), radius: Number(fields.get('radius')), waves: fields.has('waves'),
    panels: Object.fromEntries(Object.keys(defaults.panels).map(key => [key,fields.has(key)])),
    labels: Object.fromEntries(Object.keys(defaults.labels).map(key => [key,fields.get('label-' + key)]))
  });
}

function updateOutputs(settings) {
  document.getElementById('appearance-glass-value').value = settings.glass + '%';
  document.getElementById('appearance-font-value').value = settings.font + ' px';
  document.getElementById('appearance-radius-value').value = settings.radius + ' px';
}

const status = document.getElementById('appearance-status');
opener.addEventListener('click', () => {
  status.textContent = '';
  fill(saved);
  dialog.showModal();
});
form.addEventListener('input', () => {
  const pending = read();
  apply(pending);
  updateOutputs(pending);
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const pending = read();
  try { localStorage.setItem(storageKey, JSON.stringify(pending)); }
  catch {
    status.textContent = 'Il browser non consente di salvare le preferenze.';
    return;
  }
  saved = pending;
  dialog.close();
});
document.getElementById('appearance-reset').addEventListener('click', () => {
  fill(defaults);
  apply(defaults);
  status.textContent = 'Valori iniziali in anteprima. Salva per confermare.';
});
document.getElementById('appearance-cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => apply(saved));
function activeLink() {
  const hash = location.hash || '#home';
  for (const label of labels) {
    const link = label.closest('a');
    if (link.getAttribute('href') === hash) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', activeLink);
apply(saved);
activeLink();
