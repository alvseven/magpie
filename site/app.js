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

const tablist = document.querySelector('.stage-tabs');

function movePill() {
  const active = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true');
  if (!active) return;
  tablist.style.setProperty('--pill-x', `${active.offsetLeft}px`);
  tablist.style.setProperty('--pill-w', `${active.offsetWidth}px`);
  tablist.classList.add('has-pill');
}

movePill();
window.addEventListener('resize', movePill);
document.fonts?.ready.then(movePill);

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
  movePill();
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

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const groups = [
    '.section-head',
    '.feature-copy',
    '.feature .shot',
    '.more div',
    '.privacy h2',
    '.privacy-lede',
    '.facts li',
    '.steps li',
    '.table-scroll',
    '.faq',
    '.closing .wrap',
  ];
  const observer = new IntersectionObserver(
    (entries) => {
      const seen = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
      if (!seen.length) return;
      const passed = [...document.querySelectorAll('[data-reveal=""]')].filter((element) => element.getBoundingClientRect().bottom < 0);
      for (const element of [...seen, ...passed]) {
        element.dataset.reveal = 'in';
        observer.unobserve(element);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
  );
  for (const element of document.querySelectorAll(groups.join(','))) {
    if (element.getBoundingClientRect().top < innerHeight) continue;
    const siblings = element.matches('.more div, .facts li, .steps li') ? [...element.parentElement.children] : [];
    const column = element.matches('.more div') ? siblings.indexOf(element) % 2 : siblings.indexOf(element);
    if (column > 0) element.style.setProperty('--reveal-delay', `${column * 80}ms`);
    element.dataset.reveal = '';
    observer.observe(element);
  }
  document.documentElement.classList.add('reveal-ready');
}
