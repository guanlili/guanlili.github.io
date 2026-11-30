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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    if (window.__liliRefreshSkillsLang) window.__liliRefreshSkillsLang();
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
    setNavOpen(!bar.classList.contains('nav-open'));
  });
  // Dismiss on link tap.
  bar.querySelectorAll('#primary-nav a').forEach(function (a) {
    a.addEventListener('click', function () { setNavOpen(false); });
  });
}

// Escape dismisses the open dropdown.
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') setNavOpen(false);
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
  root.dataset.toolsStackReady = 'true';

  var input = document.getElementById('tools-search-input');
  var filters = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  var viewButtons = Array.prototype.slice.call(document.querySelectorAll('[data-view]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-tool-card]'));
  var pinnedCards = Array.prototype.slice.call(document.querySelectorAll('[data-pinned-card]'));
  var stars = Array.prototype.slice.call(document.querySelectorAll('[data-tool-star]'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('[data-stage-section]'));
  var pinnedSection = document.querySelector('[data-pinned-section]');
  var workspace = document.querySelector('[data-tools-workspace]');
  var summary = document.querySelector('[data-tools-summary]');
  var empty = document.querySelector('[data-tools-empty]');
  var activeButton = document.querySelector('[data-filter].active');
  var currentStage = activeButton ? activeButton.getAttribute('data-filter') || 'all' : 'all';
  var pinnedLimit = 9;
  var storageKey = 'lili-tools-clicks';
  var pinsKey = 'lili-tools-pinned';

  document.documentElement.classList.add('tools-star-ready');

  function isVisibleTool(el) {
    return !el.hidden;
  }

  function readClicks() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '{}');
    } catch (e) {
      return {};
    }
  }

  function writeClicks(clicks) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(clicks));
    } catch (e) {}
  }

  function clickScore(card, clicks) {
    return Number(clicks[card.dataset.toolKey || ''] || 0);
  }

  function readPins() {
    try {
      return JSON.parse(localStorage.getItem(pinsKey) || '{}');
    } catch (e) {
      return {};
    }
  }

  function writePins(pins) {
    try {
      localStorage.setItem(pinsKey, JSON.stringify(pins));
    } catch (e) {}
  }

  function pinTime(card, pins) {
    return Number(pins[card.dataset.toolKey || ''] || 0);
  }

  function syncStarStates() {
    var pins = readPins();
    stars.forEach(function (star) {
      var card = star.closest('[data-tool-card]');
      var pinned = !!card && !!pins[card.dataset.toolKey];
      star.classList.toggle('is-pinned', pinned);
      star.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      star.setAttribute('title', pinned ? T('unpinTool') : T('pinTool'));
    });
  }

  function togglePin(card) {
    var key = card.dataset.toolKey;
    if (!key) return;
    var pins = readPins();
    if (pins[key]) delete pins[key];
    else pins[key] = Date.now();
    writePins(pins);
    syncStarStates();
    applyFilter();
  }

  function updatePinnedRanking() {
    var clicks = readClicks();
    var pins = readPins();
    var visiblePinned = pinnedCards.filter(isVisibleTool);
    visiblePinned.sort(function (a, b) {
      var pinDiff = pinTime(b, pins) - pinTime(a, pins);
      if (pinDiff) return pinDiff;
      var scoreDiff = clickScore(b, clicks) - clickScore(a, clicks);
      if (scoreDiff) return scoreDiff;
      var pinnedDiff = (b.dataset.defaultPinned === 'true' ? 1 : 0) - (a.dataset.defaultPinned === 'true' ? 1 : 0);
      if (pinnedDiff) return pinnedDiff;
      return Number(a.dataset.defaultRank || 0) - Number(b.dataset.defaultRank || 0);
    });

    pinnedCards.forEach(function (card) {
      card.style.order = '';
    });
    visiblePinned.forEach(function (card, index) {
      card.style.order = String(index);
      if (index >= pinnedLimit) card.hidden = true;
    });
  }

  function applyFilter() {
    var query = input ? input.value.trim().toLowerCase() : '';
    var visibleKeys = {};
    var visibleCount = 0;

    cards.forEach(function (card) {
      var stageMatch = currentStage === 'all' || card.dataset.stage === currentStage;
      var textMatch = !query || (card.dataset.search || '').indexOf(query) >= 0;
      var visible = stageMatch && textMatch;
      card.hidden = !visible;
      if (visible && card.dataset.toolKey) visibleKeys[card.dataset.toolKey] = true;
    });

    updatePinnedRanking();

    sections.forEach(function (section) {
      var visibleRows = Array.prototype.slice.call(section.querySelectorAll('[data-tool-card]')).filter(isVisibleTool).length;
      var stageMatch = currentStage === 'all' || section.dataset.stageSection === currentStage;
      section.hidden = !stageMatch || visibleRows === 0;
    });

    if (pinnedSection) {
      var visiblePinned = Array.prototype.slice.call(pinnedSection.querySelectorAll('[data-tool-card]')).filter(isVisibleTool).length;
      pinnedSection.hidden = visiblePinned === 0;
    }

    visibleCount = Object.keys(visibleKeys).length;
    if (summary) {
      var stageLabel = currentStage === 'all' ? T('toolsSummaryAll') : currentStage;
      summary.textContent = T('toolsSummary').replace('{n}', String(visibleCount)).replace('{label}', stageLabel);
    }
    if (empty) empty.hidden = visibleCount > 0;
  }

  filters.forEach(function (button) {
    button.addEventListener('click', function () {
      currentStage = button.dataset.filter || 'all';
      filters.forEach(function (item) { item.classList.toggle('active', item === button); });
      applyFilter();

      var target = button.getAttribute('data-stage-target');
      if (target && currentStage !== 'all') {
        var el = document.querySelector(target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  viewButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var view = button.dataset.view || 'balanced';
      viewButtons.forEach(function (item) { item.classList.toggle('active', item === button); });
      if (workspace) workspace.dataset.view = view;
    });
  });

  if (input) input.addEventListener('input', applyFilter);
  cards.forEach(function (card) {
    card.addEventListener('click', function () {
      var key = card.dataset.toolKey;
      if (!key) return;
      var clicks = readClicks();
      clicks[key] = Number(clicks[key] || 0) + 1;
      writeClicks(clicks);
    });
  });
  stars.forEach(function (star) {
    star.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var card = star.closest('[data-tool-card]');
      if (card) togglePin(card);
    });
    star.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      var card = star.closest('[data-tool-card]');
      if (card) togglePin(card);
    });
  });
  syncStarStates();
  applyFilter();

  // Refresh star titles + the summary line when the UI language toggles.
  window.__liliRefreshToolsLang = function () {
    syncStarStates();
    applyFilter();
  };
}

// ===== Search overlay — loads on first interaction =====
var searchLoaded = false;
var searchQueue = null;

function loadSearch() {
  // Already loaded → just reopen (the module exposes its open fn). Without this,
  // the overlay could only ever be opened once per page load.
  if (searchLoaded) {
    if (window.__liliOpenSearch) window.__liliOpenSearch();
    return Promise.resolve();
  }
  if (searchQueue) return searchQueue;
  searchQueue = import('/js/site-search.js').then(function (mod) {
    mod.initSearch();
    searchLoaded = true;
  }).catch(function () {});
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
