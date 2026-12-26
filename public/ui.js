// Page motion: blur page turns and the dock pill (ui1), word and card entrances (motion).
const root = document.documentElement;
root.classList.add('js');

const ORDER = ['/', '/chat', '/music', '/pictures', '/space', '/account', '/password'];
const tabOf = (url) => ORDER.indexOf(new URL(url).pathname);

// The old page leaves one way and the new one arrives from the other, by tab order.
window.addEventListener('pagereveal', (event) => {
  const from = window.navigation?.activation?.from?.url;
  if (!event.viewTransition || !from) return;
  root.dataset.dir = tabOf(location.href) < tabOf(from) ? 'prev' : 'next';
  event.viewTransition.finished.finally(() => delete root.dataset.dir);
});

// Links and pictures cannot be dragged away; typed text and messages still can.
document.addEventListener('dragstart', (event) => {
  const from = event.target.nodeType === 1 ? event.target : event.target.parentElement;
  if (!from?.closest('input, textarea, .msg')) event.preventDefault();
});
// A file dropped outside the upload box would open it and leave the page.
for (const type of ['dragover', 'drop']) {
  window.addEventListener(type, (event) => {
    if (event.dataTransfer?.types.includes('Files') && !event.target.closest?.('.drop, input[type="file"]')) event.preventDefault();
  });
}

// One row only: move the tabs to the bottom bar as soon as the top one has no room for them.
function fit() {
  const top = document.getElementById('top');
  if (!top) return;
  const crowded = () => top.scrollWidth > top.clientWidth
    || [...top.querySelectorAll('.brand, .place strong')].some((name) => name.scrollWidth > name.clientWidth);
  root.classList.remove('docked', 'tight');
  if (crowded()) root.classList.add('docked');
  if (crowded()) root.classList.add('tight');
  root.style.setProperty('--top', `${top.offsetHeight}px`);
}

function placeHighlight() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const tabs = [...nav.querySelectorAll('a')];
  // Tabs that start with # are panels on this page; the address says which is open.
  const inPage = tabs[0].getAttribute('href').startsWith('#');
  const mark = () => {
    const found = tabs.findIndex((a) => a.getAttribute('href') === location.hash);
    tabs.forEach((a, i) => a.toggleAttribute('aria-current', i === Math.max(0, found)));
    tabs[Math.max(0, found)].setAttribute('aria-current', 'page');
  };
  if (inPage) mark();
  let at = tabs.findIndex((a) => a.hasAttribute('aria-current'));
  nav.classList.toggle('none', at < 0);
  if (at < 0) return;
  const key = `tab ${location.pathname === '/password' ? '/account' : location.pathname}`;
  const pill = document.getElementById('pill');
  let moving = null;
  const box = (index) => ({ x: tabs[index].offsetLeft, width: tabs[index].offsetWidth });
  const set = (index) => {
    moving?.kill();
    if (window.gsap) window.gsap.set(pill, { ...box(index), scaleY: 1 });
    else Object.assign(pill.style, { translate: `${box(index).x}px`, width: `${box(index).width}px` });
  };
  // Stretch across to the new tab while squeezing flat, then settle into its size.
  const move = (index) => {
    const { gsap } = window;
    if (!gsap) return set(index);
    moving?.kill();
    const to = box(index);
    const x = gsap.getProperty(pill, 'x');
    const left = Math.min(x, to.x);
    const right = Math.max(x + pill.offsetWidth, to.x + to.width);
    moving = gsap.timeline()
      .to(pill, { x: left, width: right - left, scaleY: 0.72, duration: 0.24, ease: 'power2.in' })
      .to(pill, { ...to, scaleY: 1, duration: 0.6, ease: 'expo.out' });
    return moving;
  };
  set(Math.min(Number(sessionStorage.getItem(key) ?? at), tabs.length - 1));
  requestAnimationFrame(() => move(at));
  sessionStorage.setItem(key, at);
  // Sizes change with the window and when the font arrives.
  window.addEventListener('resize', () => set(at));
  document.fonts.ready.then(() => {
    fit();
    if (!moving?.isActive()) set(at);
  });
  if (inPage) {
    window.addEventListener('hashchange', () => {
      mark();
      at = tabs.findIndex((a) => a.hasAttribute('aria-current'));
      sessionStorage.setItem(key, at);
      move(at);
    });
  }
}

function entrances() {
  const { gsap, ScrollTrigger, Lenis } = window;
  // Without the libraries nothing may stay hidden.
  if (!gsap || !ScrollTrigger || !Lenis) return root.classList.remove('js');
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ duration: 1.1 });
  window.__lenis = lenis;
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  for (const heading of document.querySelectorAll('[data-split]')) {
    const words = heading.textContent.split(' ').map((text) => {
      const word = document.createElement('span');
      word.className = 'w';
      word.textContent = text;
      return word;
    });
    heading.replaceChildren(...words.flatMap((word, i) => (i ? [' ', word] : [word])));
    heading.classList.add('ready');
    gsap.fromTo(words, { opacity: 0, y: '0.35em', filter: 'blur(14px)' },
      { opacity: 1, y: 0, filter: 'blur(0px)', duration: 1.3, stagger: 0.08, ease: 'expo.out', clearProps: 'filter' });
  }
  ScrollTrigger.batch('.pre', {
    start: 'top 92%',
    once: true,
    onEnter: (cards) => gsap.fromTo(cards, { opacity: 0, y: 28, scale: 0.96, filter: 'blur(14px)' },
      { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 1.1, stagger: 0.07, ease: 'expo.out', clearProps: 'filter,scale' }),
  });
  // Lists fill in after load and change the page height.
  return new ResizeObserver(() => {
    lenis.resize();
    ScrollTrigger.refresh();
  }).observe(document.body);
}

document.addEventListener('DOMContentLoaded', () => {
  // Before the highlight is measured, and before its own resize listener.
  fit();
  window.addEventListener('resize', fit);
  document.fonts.ready.then(fit);
  placeHighlight();
  entrances();
});
