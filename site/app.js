const captions = {
  library: 'Every bookmark in one dense list, with your tags, X folders and the people you save from most.',
  search: 'Press ⌘K and type. Tags, people and posts answer as you go.',
  bulk: 'Select a range of posts and tag all of them at once.',
};

if (!/Mac|iPhone|iPad/.test(navigator.platform)) {
  captions.search = captions.search.replace('⌘K', 'Ctrl+K');
  for (const key of document.querySelectorAll('kbd')) if (key.textContent === '⌘') key.textContent = 'Ctrl';
}

const tabs = [...document.querySelectorAll('.stage-tabs [role="tab"]')];
const shots = [...document.querySelectorAll('.stage-frame img')];
const panel = document.getElementById('stage');
const caption = document.getElementById('stage-caption');

function show(view, focus) {
  for (const tab of tabs) {
    const active = tab.dataset.view === view;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    if (active) {
      panel.setAttribute('aria-labelledby', tab.id);
      if (focus) tab.focus();
    }
  }
  for (const shot of shots) {
    if (shot.dataset.view === view) {
      shot.loading = 'eager';
      shot.setAttribute('data-active', '');
    } else {
      shot.removeAttribute('data-active');
    }
  }
  caption.textContent = captions[view];
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => show(tab.dataset.view));
  tab.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    show(tabs[(index + step + tabs.length) % tabs.length].dataset.view, true);
  });
});
