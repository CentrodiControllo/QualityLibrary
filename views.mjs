const root = document.body;
const pages = new Map([...document.querySelectorAll('[data-page]')].map(page => [page.dataset.page,page]));
const search = document.getElementById('search');
const legacy = {
  '#home':'scrivania', '#catalog':'biblioteca', '#cards':'schede-rapide',
  '#collections':'raccolte', '#courses':'academy', '#academy':'academy', '#data-tools':'backup'
};
const names = { scrivania:'Scrivania', biblioteca:'Biblioteca', 'schede-rapide':'Schede rapide',
  raccolte:'Raccolte', academy:'Academy', backup:'Backup e cestino' };
const prompts = { scrivania:'Cerca un documento nella Biblioteca', biblioteca:'Cerca titoli, categorie e appunti',
  'schede-rapide':'Cerca nelle schede rapide', raccolte:'Cerca nelle raccolte', academy:'Cerca corsi e lezioni' };

function currentView() {
  const view = new URL(location.href).searchParams.get('vista');
  if (pages.has(view)) return view;
  return legacy[location.hash] || 'scrivania';
}

function render(view, keepSearch = false) {
  const previous = root.dataset.view;
  root.dataset.view = view;
  for (const [name,page] of pages) page.hidden = name !== view;
  document.title = view === 'scrivania' ? 'Quality Library' : names[view] + ' — Quality Library';
  for (const link of document.querySelectorAll('.sidebar nav a[data-route]')) {
    if (link.dataset.route === view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (prompts[view]) {
    search.placeholder = prompts[view];
    search.setAttribute('aria-label',prompts[view]);
  }
  if (view !== previous && !keepSearch && search.value) {
    search.value = '';
    search.dispatchEvent(new Event('input',{bubbles:true}));
  }
}

function navigate(view, keepSearch = false) {
  if (!pages.has(view)) return;
  const url = new URL(location.href);
  if (view === 'scrivania') url.searchParams.delete('vista');
  else url.searchParams.set('vista',view);
  url.hash = '';
  if (url.href !== location.href) history.pushState(null,'',url);
  render(view,keepSearch);
  window.scrollTo(0,0);
  const heading = pages.get(view).querySelector('h2') || document.querySelector('main > h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
  }
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[data-route]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey || link.target) return;
  event.preventDefault();
  navigate(link.dataset.route);
});

search.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || root.dataset.view !== 'scrivania' || !search.value.trim()) return;
  event.preventDefault();
  navigate('biblioteca',true);
  search.focus({preventScroll:true});
});

window.addEventListener('popstate', () => render(currentView()));
window.addEventListener('hashchange', () => render(currentView()));
render(currentView());
