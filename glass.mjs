const svgNS = 'http://www.w3.org/2000/svg';
const svg = document.createElementNS(svgNS,'svg');
svg.classList.add('glass-defs');
svg.setAttribute('width','0');
svg.setAttribute('height','0');
svg.setAttribute('aria-hidden','true');
svg.setAttribute('focusable','false');

function edgeMap(width, height, radius) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.ceil(width / 3));
  canvas.height = Math.max(1,Math.ceil(height / 3));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const edge = ctx.createImageData(canvas.width,canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const px = (x + .5) * width / canvas.width - width / 2;
      const py = (y + .5) * height / canvas.height - height / 2;
      const dx = Math.abs(px) - width / 2 + radius;
      const dy = Math.abs(py) - height / 2 + radius;
      const diagonal = dx > 0 && dy > 0 ? Math.hypot(dx,dy) : 0;
      const distance = Math.hypot(Math.max(dx,0),Math.max(dy,0)) +
        Math.min(Math.max(dx,dy),0) - radius;
      const strength = Math.max(0,1 - Math.abs(distance + 6) / 18) ** 2;
      const nx = diagonal ? dx / diagonal : Number(dx >= dy);
      const ny = diagonal ? dy / diagonal : Number(dy > dx);
      const index = (y * canvas.width + x) * 4;
      edge.data[index] = 128 - Math.sign(px) * nx * strength * 113;
      edge.data[index + 1] = 128 - Math.sign(py) * ny * strength * 113;
      edge.data[index + 3] = 255;
    }
  }
  ctx.putImageData(edge,0,0);
  return canvas.toDataURL();
}

function makeFilter(name, strength) {
  const filter = document.createElementNS(svgNS,'filter');
  const map = document.createElementNS(svgNS,'feImage');
  const distortion = document.createElementNS(svgNS,'feDisplacementMap');
  function attributes(element, values) {
    for (const [key,value] of Object.entries(values)) element.setAttribute(key,value);
  }
  attributes(filter,{id:'ql-' + name + '-refraction',x:'0%',y:'0%',width:'100%',height:'100%',
    'color-interpolation-filters':'sRGB'});
  attributes(map,{x:'0%',y:'0%',preserveAspectRatio:'none',result:'edgeNorm'});
  attributes(distortion,{in:'SourceGraphic',in2:'edgeNorm',scale:strength,xChannelSelector:'R',yChannelSelector:'G'});
  filter.append(map,distortion);
  svg.append(filter);
  return map;
}

function activateRefraction() {
  if (!/\b(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent) ||
      !CSS.supports('backdrop-filter','url("#ql-toolbar-refraction")') || !window.ResizeObserver) return;
  const surfaces = new Map([
    ['.toolbar',['toolbar',22]],['.brand',['brand',22]],['.session',['session',22]],
    ['[data-home-panel="resume"]',['reading',26]],['[data-home-panel="notes"]',['notes',26]],
    ['[data-home-panel="recent"]',['recent',26]],['.academy',['academy',26]]
  ].flatMap(([selector,[name,strength]]) => {
    const target = document.querySelector(selector);
    return target ? [[target,{name,map:makeFilter(name,strength)}]] : [];
  }));
  document.body.append(svg);
  function paint(target) {
    const {width,height} = target.getBoundingClientRect();
    if (!width || !height) return;
    const radius = Math.min(parseFloat(getComputedStyle(target).borderTopLeftRadius) || 23,width/2,height/2);
    const surface = surfaces.get(target);
    const size = [width,height,radius].map(v=>Math.round(v)).join('/');
    if (surface.size === size) return;
    const pixels = edgeMap(width,height,radius);
    if (!pixels) return;
    surface.map.setAttribute('width',width);
    surface.map.setAttribute('height',height);
    surface.map.setAttribute('href',pixels);
    target.style.setProperty('--refraction','url("#ql-' + surface.name + '-refraction")');
    target.dataset.refraction = surface.name;
    surface.size = size;
  }
  const observer = new ResizeObserver(entries => {
    for (const {target} of entries) paint(target);
  });
  for (const target of surfaces.keys()) observer.observe(target);
  let frame;
  new MutationObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { for (const target of surfaces.keys()) paint(target); });
  }).observe(document.documentElement,{attributes:true,attributeFilter:['style','data-theme']});
}
activateRefraction();
