const main = document.querySelector('main');
const root = document.body;
function render() {
  const academy = new URL(location.href).searchParams.get('vista') === 'academy';
  root.dataset.view = academy ? 'academy' : 'library';
  document.title = academy ? 'Academy — Quality Library' : 'Quality Library';
  for (const link of document.querySelectorAll('.sidebar nav a')) {
    const href = link.getAttribute('href');
    if (academy ? href === '?vista=academy' : href === (location.hash || '#home')) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
function mainHeading() {
  const heading = root.dataset.view === 'academy' ? document.querySelector('#courses h2') : main.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
}
document.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey || link.target) return;
  const href = link.getAttribute('href');
  const academy = href === '?vista=academy';
  const leavesAcademy = root.dataset.view === 'academy' && href?.startsWith('#') && link.closest('.sidebar');
  if (!academy && !leavesAcademy) return;
  event.preventDefault();
  const url = new URL(location.href);
  if (academy) url.searchParams.set('vista','academy');
  else url.searchParams.delete('vista');
  url.hash = academy ? '' : href;
  if (url.href !== location.href) history.pushState(null,'',url);
  render();
  if (academy || href === '#home') {
    window.scrollTo(0,0);
    mainHeading();
  } else document.getElementById(href.slice(1))?.scrollIntoView();
});
window.addEventListener('popstate', render);
window.addEventListener('hashchange', render);
render();
