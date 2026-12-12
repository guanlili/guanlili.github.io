// lili Blog — core script (all pages).
// Theme toggle · language toggle · back-to-top · responsive tables/videos · lazy images.
// Article features (TOC/lightbox/code/mermaid/progress) and search load on demand.

// UI-string lookup from window.__I18N__ (injected by BaseLayout).
var T = function (key) { return window.__T ? window.__T(key) : key; };

// ===== Unified scroll handler (single rAF loop) =====
if (!window._scrollCallbacks) {
  window._scrollCallbacks = [];
  window._scrollTicking = false;
  window.addEventListener('scroll', function () {
    if (!window._scrollTicking) {
      window.requestAnimationFrame(function () {
        var scrollTop = window.pageYOffset;
        for (var i = 0; i < window._scrollCallbacks.length; i++) window._scrollCallbacks[i](scrollTop);
        window._scrollTicking = false;
      });
      window._scrollTicking = true;
    }
  });
}
function onScroll(fn) { window._scrollCallbacks.push(fn); }

// ===== Back to top =====
function initBackToTop() {
  var btn = document.getElementById('back-to-top');
  if (!btn) return;
  onScroll(function (scrollTop) {
    btn.classList.toggle('show', scrollTop > 400);
  });
  btn.addEventListener('click', function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'auto' });
  });
}

// ===== Light / dark theme toggle =====
// Re-apply the saved theme. View Transitions swap in the new page's <html>
// element, which has no data-theme, so the attribute must be restored on swap.
function applyStoredTheme() {
  var saved = localStorage.getItem('theme');
  var dark = saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var html = document.documentElement;
  if (dark) {
    html.setAttribute('data-theme', 'dark');
  } else {
    html.removeAttribute('data-theme');
  }
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#15130e' : '#f1ede3');
}

function initThemeToggle() {
  var btn = document.getElementById('theme-toggle-btn');
  var iconSvg = document.getElementById('theme-icon-svg');
  if (!btn || !iconSvg) return;

  function reflect(dark) {
    iconSvg.innerHTML = '<use href="#icon-' + (dark ? 'sun' : 'moon') + '"></use>';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? T('themeToLight') : T('themeToDark'));
  }
  reflect(document.documentElement.getAttribute('data-theme') === 'dark');

  // When no manual preference is saved, follow OS-level changes in real time.
  if (!window._themeListenerAdded) {
    window._themeListenerAdded = true;
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
      if (!localStorage.getItem('theme')) {
        applyStoredTheme();
        var currentBtn = document.getElementById('theme-toggle-btn');
        var currentIconSvg = document.getElementById('theme-icon-svg');
        if (currentBtn && currentIconSvg) {
          var dark = e.matches;
          currentIconSvg.innerHTML = '<use href="#icon-' + (dark ? 'sun' : 'moon') + '"></use>';
          currentBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
          currentBtn.setAttribute('aria-label', dark ? T('themeToLight') : T('themeToDark'));
        }
      }
    });
  }

  btn.addEventListener('click', function () {
    var html = document.documentElement;
    var dark = html.getAttribute('data-theme') !== 'dark';
    if (dark) {
      html.setAttribute('data-theme', 'dark');
      localStorage.setItem('theme', 'dark');
    } else {
      html.removeAttribute('data-theme');
      localStorage.setItem('theme', 'light');
    }
    reflect(dark);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#15130e' : '#f1ede3');
  });
}

// ===== UI language toggle (zh ⇄ en) =====
// <html data-lang="en"> shows .t-en spans (see base.less); default zh carries
// no attribute. Static text swaps via CSS; [data-tt-*] attribute pairs swap here.
function currentLang() {
  return document.documentElement.getAttribute('data-lang') === 'en' ? 'en' : 'zh';
}

function applyI18nAttrs() {
  var isEn = currentLang() === 'en';
  document.querySelectorAll('[data-tt]').forEach(function (el) {
    (el.getAttribute('data-tt') || '').split(',').forEach(function (attr) {
      attr = attr.trim();
      if (!attr) return;
      var pair = (el.getAttribute('data-tt-' + attr) || '').split('|');
      if (pair.length < 2) return;
      el.setAttribute(attr, isEn ? pair[1] : pair[0]);
    });
  });
  // Reflect the current language on the toggle (fresh DOM after view swaps).
  var langBtn = document.getElementById('lang-toggle-btn');
  if (langBtn) langBtn.setAttribute('aria-pressed', isEn ? 'true' : 'false');
}

function initLangToggle() {
  var btn = document.getElementById('lang-toggle-btn');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var next = currentLang() === 'en' ? 'zh' : 'en';
    var html = document.documentElement;
    if (next === 'en') {
      html.setAttribute('data-lang', 'en');
      html.setAttribute('lang', 'en');
    } else {
      html.removeAttribute('data-lang');
      html.setAttribute('lang', 'zh-CN');
    }
    try { localStorage.setItem('lang', next); } catch (e) {}
    applyI18nAttrs();
    document.dispatchEvent(new CustomEvent('lang-change', { detail: { lang: next } }));
  });
}

// Keep JS-managed strings in sync after a live toggle (theme aria + tools page).
if (!window._langChangeListenerAdded) {
  window._langChangeListenerAdded = true;
  document.addEventListener('lang-change', function () {
    var btn = document.getElementById('theme-toggle-btn');
    if (btn) {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.setAttribute('aria-label', dark ? T('themeToLight') : T('themeToDark'));
    }
    if (window.__liliRefreshToolsLang) window.__liliRefreshToolsLang();
  });
}

// ===== Mobile nav (hamburger dropdown) =====
// initNavToggle() re-binds the button of each new page. The Escape handler
// is bound to the document once (below) instead: site.js keeps running across
// client-side navigations and initPage() runs again after every one of them.
function setNavOpen(open) {
  var bar = document.querySelector('.topbar');
  var btn = document.getElementById('nav-toggle-btn');
  if (!bar || !btn) return;
  var icon = document.getElementById('nav-toggle-icon');
  bar.classList.toggle('nav-open', open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (icon) icon.innerHTML = '<use href="#icon-' + (open ? 'x' : 'menu') + '"></use>';
}

function initNavToggle() {
  var btn = document.getElementById('nav-toggle-btn');
  var bar = document.querySelector('.topbar');
  if (!btn || !bar) return;

  btn.addEventListener('click', function () {
    var open = !bar.classList.contains('nav-open');
    setNavOpen(open);
    if (open) bar.querySelector('#primary-nav a').focus({ preventScroll: true });
  });
  // Dismiss on link tap.
  bar.querySelectorAll('#primary-nav a').forEach(function (a) {
    a.addEventListener('click', function () { setNavOpen(false); });
  });
}

// Escape dismisses the open dropdown.
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || !document.querySelector('.topbar.nav-open')) return;
  setNavOpen(false);
  document.getElementById('nav-toggle-btn').focus();
});

document.addEventListener('click', function (e) {
  if (!e.target.closest('.topbar') && document.querySelector('.topbar.nav-open')) setNavOpen(false);
});

window.matchMedia('(min-width: 961px)').addEventListener('change', function (e) {
  if (e.matches) setNavOpen(false);
});

// ===== Image lightbox (global) =====
// Click a zoomable image to view it full-screen. Covers the article body,
// the About long-form, and the About QR banners (微信公众号 / 小红书).
// The overlay state and the document handlers live at script level rather
// than in a per-page init: site.js keeps running across client-side
// navigations, and binding them per page stacked one handler set (and one
// overlay) for every page visited.
var lightboxOverlay = null;

function openLightbox(src, alt) {
  if (lightboxOverlay) return;
  var overlay = document.createElement('div');
  overlay.className = 'img-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', T('lightboxLabel'));
  var img = document.createElement('img');
  img.src = src;
  img.alt = alt || '';
  overlay.appendChild(img);
  document.body.appendChild(overlay);
  overlay.offsetHeight;
  overlay.classList.add('open');
  document.body.classList.add('no-scroll');
  lightboxOverlay = overlay;
}

function closeLightbox() {
  if (!lightboxOverlay) return;
  var overlay = lightboxOverlay;
  lightboxOverlay = null;
  overlay.classList.remove('open');
  setTimeout(function () { overlay.remove(); }, 260);
  document.body.classList.remove('no-scroll');
}

document.addEventListener('click', function (e) {
  var img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  if (img.closest('.img-lightbox')) return;            // ignore the overlay itself
  if (!img.closest('.article-content, .long-form, .channel-hero')) return;
  if (img.getAttribute('fetchpriority')) return;        // skip the eager cover
  if (img.closest('a')) return;                         // skip linked images
  e.preventDefault();
  openLightbox(img.currentSrc || img.src, img.alt);
});

document.addEventListener('click', function (e) {
  if (lightboxOverlay && e.target === lightboxOverlay) closeLightbox();
});

// Escape closes the lightbox.
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && lightboxOverlay) closeLightbox();
});

// ===== Content enhancements (lightweight) =====
function initResponsiveTables() {
  document.querySelectorAll('.article-content table, .long-form table').forEach(function (table) {
    if (table.parentNode.classList.contains('table-responsive')) return;
    var wrapper = document.createElement('div');
    wrapper.className = 'table-responsive';
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', T('tableScrollHint'));
    wrapper.tabIndex = 0;
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
    table.classList.add('table');
  });
}

function initResponsiveVideos() {
  document.querySelectorAll('iframe[src*="youtube.com"], iframe[src*="bilibili.com"], iframe[src*="vimeo.com"]').forEach(function (iframe) {
    var wrapper = document.createElement('div');
    wrapper.className = 'embed-responsive embed-responsive-16by9';
    iframe.parentNode.insertBefore(wrapper, iframe);
    wrapper.appendChild(iframe);
    iframe.classList.add('embed-responsive-item');
  });
}

function initLazyImages() {
  document.querySelectorAll('.article-content img:not([loading]), .long-form img:not([loading])').forEach(function (img) {
    img.setAttribute('loading', 'lazy');
  });
}

// ===== Tools stack filters =====
function initToolsStack() {
  var root = document.querySelector('.tools-console');
  if (!root || root.dataset.toolsStackReady === 'true') return;
  var workspace = root.closest('[data-tools-workspace]');
  if (!workspace) return;
  root.dataset.toolsStackReady = 'true';
  root.hidden = false;

  var input = root.querySelector('#tools-search-input');
  var filters = Array.from(root.querySelectorAll('[data-filter]'));
  var viewButtons = root.querySelectorAll('[data-tools-view]');
  var savedButton = root.querySelector('[data-tools-saved]');
  var savedCount = root.querySelector('[data-saved-count]');
  var rows = Array.from(workspace.querySelectorAll('[data-tool-card]'));
  var sections = workspace.querySelectorAll('[data-stage-section]');
  var pinnedSection = workspace.querySelector('[data-pinned-section]');
  var launch = workspace.querySelector('[data-tools-launch]');
  var summary = workspace.querySelector('[data-tools-summary]');
  var reset = workspace.querySelector('[data-tools-reset]');
  var empty = workspace.querySelector('[data-tools-empty]');
  var stage = filters[0];
  var savedOnly = false;
  var clicksKey = 'lili-tools-clicks';
  var pinsKey = 'lili-tools-pinned';
  var viewKey = 'lili-tools-view';

  function readMap(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key));
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch (e) {}
    return {};
  }
  function persist(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  var clicks = readMap(clicksKey);
  var pins = readMap(pinsKey);

  function setView(mode) {
    workspace.dataset.view = mode;
    viewButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.toolsView === mode));
    });
  }
  var initialView = 'balanced';
  try {
    if (JSON.parse(localStorage.getItem(viewKey)) === 'compact') initialView = 'compact';
  } catch (e) {}
  setView(initialView);

  function syncStars() {
    var count = 0;
    rows.forEach(function (row) {
      var star = row.querySelector('[data-tool-star]');
      var saved = !!pins[row.dataset.toolKey];
      if (saved) count++;
      var text = T(saved ? 'unpinTool' : 'pinTool');
      // Unlike static translated titles, this label depends on the saved state.
      star.removeAttribute('data-tt');
      star.title = text;
      star.setAttribute('aria-label', text + ' · ' + row.querySelector('strong').textContent);
      star.setAttribute('aria-pressed', String(saved));
    });
    savedCount.textContent = String(count);
  }

  // Reuse the index entries. Only the nine visible shortcuts need a second DOM node.
  function updateLaunch() {
    var ranked = rows.slice().sort(function (a, b) {
      var x = a.dataset.toolKey, y = b.dataset.toolKey;
      return (pins[y] || 0) - (pins[x] || 0) ||
        (clicks[y] || 0) - (clicks[x] || 0) ||
        Number(b.dataset.defaultPinned === 'true') - Number(a.dataset.defaultPinned === 'true');
    });
    var fragment = document.createDocumentFragment();
    ranked.slice(0, 9).forEach(function (row) {
      var card = row.cloneNode(true);
      card.className = 'tool-card';
      card.hidden = false;
      card.removeAttribute('data-search');
      fragment.appendChild(card);
    });
    launch.replaceChildren(fragment);
  }

  // A global search result should match exactly, even for GitHub vs GitHub Actions.
  var initialTitle = new URL(window.location.href).searchParams.get('tool');
  var exactRow = initialTitle && rows.find(function (row) {
    return row.querySelector('strong').textContent === initialTitle;
  });
  if (initialTitle) input.value = initialTitle;
  function clearTarget() {
    exactRow = null;
    var url = new URL(window.location.href);
    if (!url.searchParams.has('tool')) return;
    url.searchParams.delete('tool');
    history.replaceState(history.state, '', url);
  }

  function applyFilter() {
    var terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var counts = new Map();
    var resultCount = 0;
    rows.forEach(function (row) {
      var match = exactRow ? row === exactRow : terms.every(function (term) {
        return row.dataset.search.includes(term);
      });
      if (savedOnly && !pins[row.dataset.toolKey]) match = false;
      var name = row.dataset.stage;
      if (match) {
        counts.set(name, (counts.get(name) || 0) + 1);
        counts.set('all', (counts.get('all') || 0) + 1);
      }
      row.hidden = !match || (stage !== filters[0] && stage.dataset.filter !== name);
      if (!row.hidden) resultCount++;
    });
    filters.forEach(function (button) {
      button.setAttribute('aria-pressed', String(stage === button));
      button.querySelector('.total').textContent = String(counts.get(button.dataset.filter) || 0);
    });
    sections.forEach(function (section) {
      section.hidden = !section.querySelector('[data-tool-card]:not([hidden])');
    });
    savedButton.setAttribute('aria-pressed', String(savedOnly));
    var filtered = savedOnly || terms.length > 0 || stage !== filters[0];
    pinnedSection.hidden = filtered;
    reset.hidden = !filtered;
    empty.hidden = resultCount > 0;
    var noPins = savedOnly && savedCount.textContent === '0';
    empty.querySelector('[data-no-favorites]').hidden = !noPins;
    empty.querySelector('[data-no-results]').hidden = noPins;
    var label = stage === filters[0] ? T('toolsSummaryAll') :
      stage.querySelector(currentLang() === 'en' ? '.t-en' : '.t-zh').textContent;
    summary.textContent = T('toolsSummary').replace('{n}', String(resultCount)).replace('{label}', label);
  }

  function returnToResults() {
    if (workspace.getBoundingClientRect().top < -root.offsetHeight) {
      root.scrollIntoView({ block: 'start' });
    }
  }
  input.addEventListener('input', function () {
    clearTarget();
    applyFilter();
    returnToResults();
  });
  filters.forEach(function (button) {
    button.addEventListener('click', function () {
      stage = button;
      applyFilter();
      returnToResults();
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
  savedButton.addEventListener('click', function () {
    savedOnly = !savedOnly;
    applyFilter();
    returnToResults();
  });
  reset.addEventListener('click', function () {
    clearTarget();
    stage = filters[0];
    savedOnly = false;
    input.value = '';
    applyFilter();
    stage.parentElement.scrollLeft = 0;
    input.focus();
    returnToResults();
  });
  viewButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      setView(button.dataset.toolsView);
      persist(viewKey, workspace.dataset.view);
    });
  });

  // Launch entries are replaced after ranking, so delegate their events.
  workspace.addEventListener('click', function (e) {
    var row = e.target.closest('[data-tool-card]');
    if (!row) return;
    var key = row.dataset.toolKey;
    if (e.target.closest('[data-tool-star]')) {
      var shortcut = launch.contains(row);
      if (pins[key]) delete pins[key];
      else pins[key] = Date.now();
      persist(pinsKey, pins);
      syncStars();
      updateLaunch();
      applyFilter();
      if (shortcut) {
        var next = launch.querySelector('[data-tool-key="' + key + '"] [data-tool-star]');
        (next || savedButton).focus({ preventScroll: true });
      } else if (row.hidden) {
        savedButton.focus();
      }
    } else if (e.target.closest('a')) {
      clicks[key] = Number(clicks[key] || 0) + 1;
      persist(clicksKey, clicks);
      // Do not detach the clicked link before its native navigation runs.
      if (!launch.contains(row)) updateLaunch();
    }
  });
  function refresh() {
    syncStars();
    updateLaunch();
    applyFilter();
  }
  refresh();
  if (exactRow) {
    requestAnimationFrame(function () {
      if (exactRow && exactRow.isConnected) exactRow.scrollIntoView({ block: 'center' });
    });
  }
  window.__liliRefreshToolsLang = refresh;
  document.addEventListener('astro:before-swap', function () {
    if (window.__liliRefreshToolsLang === refresh) delete window.__liliRefreshToolsLang;
  }, { once: true });
}

// ===== Search overlay — loads on first interaction =====
var searchLoaded = false;
var searchQueue = null;

function loadSearch() {
  if (document.querySelector('dialog[open], .img-lightbox.open')) return Promise.resolve();
  setNavOpen(false);
  // Already loaded → just reopen (the module exposes its open fn). Without this,
  // the overlay could only ever be opened once per page load.
  if (searchLoaded) {
    if (window.__liliOpenSearch) window.__liliOpenSearch();
    return Promise.resolve();
  }
  if (searchQueue) return searchQueue;
  var dialog = document.querySelector('.search-page');
  searchQueue = import('/js/site-search.js').then(function (mod) {
    if (!dialog || !dialog.isConnected) return;
    mod.initSearch();
    searchLoaded = true;
  }).catch(function () {
    if (dialog && dialog.isConnected) searchQueue = null;
  });
  return searchQueue;
}

// Search engines and shared links use /?q=keyword (the same URL advertised
// by the SearchAction JSON-LD). Open the overlay and hydrate that query.
function initSearchFromUrl() {
  var query = new URLSearchParams(window.location.search).get('q');
  if (query && query.trim()) loadSearch();
}

// The search button lives in Nav, which is replaced on every client-side
// navigation while this script keeps running, so its triggers are delegated
// to the document rather than bound to the button of the first page.
// Hovering only warms the module: initSearch() opens the overlay, so going
// through loadSearch() here popped up search on mouse-over.
document.addEventListener('mouseover', function (e) {
  var btn = e.target.closest ? e.target.closest('.search-icon') : null;
  if (btn && !btn.contains(e.relatedTarget)) import('/js/site-search.js').catch(function () {});
});

// Keyboard shortcuts: wired immediately (lightweight)
document.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    loadSearch();
  }
  if (e.key === '/') {
    var tag = document.activeElement ? document.activeElement.tagName : '';
    var editable = document.activeElement && document.activeElement.isContentEditable;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !editable) {
      e.preventDefault();
      loadSearch();
    }
  }
});

document.addEventListener('click', function (e) {
  var btn = e.target.closest ? e.target.closest('.search-icon') : null;
  if (!btn) return;
  e.preventDefault();
  loadSearch();
});

// ===== Init core (View Transitions compatible) =====
var _pageInited = false;
function initPage() {
  initToolsStack();
  initSearchFromUrl();
  applyI18nAttrs();
  if (_pageInited) return;
  _pageInited = true;
  initBackToTop();
  initThemeToggle();
  initLangToggle();
  initNavToggle();
  initResponsiveTables();
  initResponsiveVideos();
  initLazyImages();
}

// Carry the saved language onto the incoming document before it is displayed,
// so View Transitions never flash the wrong language.
document.addEventListener('astro:before-swap', function (e) {
  try {
    if (localStorage.getItem('lang') === 'en') {
      e.newDocument.documentElement.setAttribute('data-lang', 'en');
      e.newDocument.documentElement.setAttribute('lang', 'en');
    }
  } catch (err) {}
});

document.addEventListener('astro:after-swap', function () {
  applyStoredTheme();
  // The swap replaces <body>, taking any open lightbox with it.
  lightboxOverlay = null;
  _pageInited = false;
  window._scrollCallbacks = [];
  window._scrollTicking = false;
  searchLoaded = false;
  searchQueue = null;
});

document.addEventListener('astro:page-load', initPage);
document.addEventListener('DOMContentLoaded', initPage);
