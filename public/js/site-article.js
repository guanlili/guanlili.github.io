// lili Blog — article features module.
// Loaded only on article pages. Contains TOC, lightbox, code blocks, progress bar, mermaid.
// Reuses the global scroll handler from site.js if available.

// UI-string lookup from window.__I18N__ (injected by BaseLayout).
var T = function (key) { return window.__T ? window.__T(key) : key; };

// ===== Scroll handler (reuse global or create) =====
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

// ===== TOC: scroll highlight · h3 collapse · mobile sheet =====
// Observes the headings of the current article; disconnected on swap below.
var tocObserver = null;

// Opens/closes the mobile sheet, looking its elements up per call so it
// keeps working across client-side navigations (the sheet is re-created).
function setSheetOpen(open) {
  var sheet = document.querySelector('.toc-sheet');
  var fab = document.querySelector('.toc-fab');
  var backdrop = document.querySelector('.toc-sheet-backdrop');
  if (!sheet || !fab) return;
  sheet.classList.toggle('toc-sheet-open', open);
  sheet.setAttribute('aria-hidden', open ? 'false' : 'true');
  if (open) sheet.removeAttribute('inert');
  else sheet.setAttribute('inert', '');
  fab.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (backdrop) backdrop.classList.toggle('open', open);
}

// Escape closes the sheet. Bound once at script level: site-article.js keeps
// running across client-side navigations and initTOC() runs again after each.
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && document.querySelector('.toc-sheet.toc-sheet-open')) setSheetOpen(false);
});

function initTOC() {
  var desktopNav = document.querySelector('.article-body > .toc');
  var sheet = document.querySelector('.toc-sheet');
  var fab = document.querySelector('.toc-fab');
  if (!desktopNav && !sheet) return;

  var desktopItems = desktopNav ? desktopNav.querySelectorAll('li') : [];
  var sheetItems = sheet ? sheet.querySelectorAll('li') : [];

  // ── Scroll highlight (IntersectionObserver) ──────────────────
  var headings = document.querySelectorAll('.article-content h2, .article-content h3');
  if (headings.length) {
    var currentSlug = null;

    function setActive(slug) {
      if (slug === currentSlug) return;
      currentSlug = slug;
      desktopItems.forEach(function (li) {
        var a = li.querySelector('a');
        li.classList.toggle('toc-active', a && a.getAttribute('href') === '#' + slug);
      });
      sheetItems.forEach(function (li) {
        var a = li.querySelector('a');
        li.classList.toggle('toc-active', a && a.getAttribute('href') === '#' + slug);
      });
    }

    tocObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          setActive(entry.target.id);
        }
      });
    }, {
      rootMargin: '-80px 0px -66% 0px',
      threshold: 0
    });
    headings.forEach(function (h) { if (h.id) tocObserver.observe(h); });
  }

  // ── H3 collapse for long TOCs (desktop) ─────────────────────
  if (desktopNav && desktopItems.length > 10) {
    var h2Items = [];
    desktopItems.forEach(function (li) {
      if (li.getAttribute('data-depth') === '2') {
        h2Items.push({ el: li, children: [] });
      } else if (h2Items.length) {
        h2Items[h2Items.length - 1].children.push(li);
      }
    });

    h2Items.forEach(function (group) {
      if (group.children.length <= 1) return;
      var link = group.el.querySelector('a');
      if (!link) return;

      group.children.forEach(function (c) { c.style.display = 'none'; });
      group.el.classList.add('toc-collapsed');

      var toggle = document.createElement('span');
      toggle.className = 'toc-toggle';
      toggle.textContent = '+';
      toggle.setAttribute('role', 'button');
      toggle.setAttribute('aria-label', T('expandSubheads'));
      link.parentNode.insertBefore(toggle, link.nextSibling);

      toggle.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var collapsed = group.el.classList.contains('toc-collapsed');
        group.children.forEach(function (c) { c.style.display = collapsed ? '' : 'none'; });
        group.el.classList.toggle('toc-collapsed', !collapsed);
        group.el.classList.toggle('toc-expanded', collapsed);
        toggle.textContent = collapsed ? '−' : '+';
      });
    });
  }

  // ── Mobile: FAB → bottom sheet ───────────────────────────────
  if (fab && sheet) {
    var backdrop = document.createElement('div');
    backdrop.className = 'toc-sheet-backdrop';
    sheet.parentNode.insertBefore(backdrop, sheet);

    setSheetOpen(false);
    fab.addEventListener('click', function () { setSheetOpen(true); });
    backdrop.addEventListener('click', function () { setSheetOpen(false); });
    sheet.querySelector('.toc-sheet-close').addEventListener('click', function () { setSheetOpen(false); });

    sheet.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { setSheetOpen(false); });
    });
  }
}

// ===== Image lightbox (zero-dependency) =====
// Image lightbox now lives globally in site.js (openLightbox) so it also
// covers non-article pages (e.g. the About QR banners).

// ===== Code blocks: copy button + language label =====
function initCodeBlocks() {
  document.querySelectorAll('.article-content pre.astro-code').forEach(function (pre) {
    var code = pre.querySelector('code');
    if (!code) return;

    var lang = pre.getAttribute('data-language') || '';
    if (lang && lang !== 'plaintext' && lang !== 'text') {
      var label = document.createElement('span');
      label.className = 'code-lang';
      label.textContent = lang;
      pre.appendChild(label);
    }

    var btn = document.createElement('button');
    btn.className = 'code-copy';
    btn.setAttribute('aria-label', T('copyCode'));
    btn.setAttribute('title', T('copy'));
    btn.textContent = T('copy');
    pre.appendChild(btn);

    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(code.textContent).then(function () {
        btn.textContent = T('copied');
        btn.classList.add('code-copy-done');
        setTimeout(function () {
          btn.textContent = T('copy');
          btn.classList.remove('code-copy-done');
        }, 1500);
      });
    });
  });
}

// ===== Reading progress bar =====
// Elements of the current article, refreshed by initProgressBar(). The scroll
// callback is re-registered per page via onScroll(), but the resize listener
// is bound once at script level: site-article.js keeps running across
// client-side navigations and a per-page listener piled up with each one.
var readingProgress = null;

function updateProgress() {
  if (!readingProgress) return;
  var rect = readingProgress.content.getBoundingClientRect();
  var scrollable = Math.max(1, rect.height - window.innerHeight);
  var pct = Math.min(Math.max(-rect.top / scrollable, 0), 1);
  var percent = Math.round(pct * 100);
  readingProgress.gutter.style.setProperty('--article-progress', percent + '%');
  if (readingProgress.label) readingProgress.label.textContent = percent + '%';
}

function initProgressBar() {
  var gutter = document.querySelector('.article-body .gutter');
  var content = document.querySelector('.article-content');
  if (!gutter || !content) return;

  readingProgress = { gutter: gutter, content: content, label: gutter.querySelector('.progress-label') };
  updateProgress();
  onScroll(updateProgress);
}

window.addEventListener('resize', updateProgress);

// ===== Image captions — use Markdown alt text as a quiet caption =====
function initImageCaptions() {
  var content = document.querySelector('.article-content');
  if (!content) return;
  content.querySelectorAll('img').forEach(function (img) {
    if (img.dataset.captionReady === 'true') return;
    img.dataset.captionReady = 'true';

    var alt = (img.getAttribute('alt') || '').trim();
    if (!alt || img.closest('a')) return;
    var next = img.nextElementSibling;
    if (next && next.classList && next.classList.contains('image-caption')) return;

    var caption = document.createElement('small');
    caption.className = 'image-caption';
    caption.textContent = alt;
    img.insertAdjacentElement('afterend', caption);
    // The visible caption now carries the description; drop the img alt so
    // screen readers don't announce the same text twice (axe image-redundant-alt).
    img.alt = '';
  });
}

// ===== Hide duplicated Markdown title at the start of migrated posts =====
function initDuplicateTitle() {
  var content = document.querySelector('.article-content');
  var title = document.querySelector('.article-head h1');
  if (!content || !title) return;

  var firstHeading = content.querySelector('h1:first-child, h2:first-child');
  if (!firstHeading || firstHeading.dataset.duplicateTitleChecked === 'true') return;
  firstHeading.dataset.duplicateTitleChecked = 'true';

  function normalize(text) {
    return (text || '').replace(/[#\s，,。.!！?？:："'“”‘’「」]/g, '').toLowerCase();
  }

  if (normalize(firstHeading.textContent) === normalize(title.textContent)) {
    firstHeading.classList.add('is-duplicate-title');
  }
}

// ===== Mermaid diagrams (loaded from CDN only when needed) =====
function initMermaid() {
  var codes = document.querySelectorAll('pre > code.language-mermaid');
  if (!codes.length) return;
  import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs')
    .then(function (mod) {
      var mermaid = mod.default;
      var themeNow = function () {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'neutral';
      };
      mermaid.initialize({ startOnLoad: false, theme: themeNow(), securityLevel: 'loose' });
      var nodes = [];
      codes.forEach(function (code) {
        var div = document.createElement('div');
        div.className = 'mermaid';
        div.dataset.source = code.textContent;
        code.parentElement.replaceWith(div);
        nodes.push(div);
      });
      mermaid.run({ nodes: nodes }).catch(function () {});
      // Re-render diagrams when the light/dark theme toggles.
      if (!window._mermaidThemeWatcher) {
        window._mermaidThemeWatcher = true;
        new MutationObserver(function () {
          var live = document.querySelectorAll('.mermaid[data-source]');
          if (!live.length) return;
          mermaid.initialize({ startOnLoad: false, theme: themeNow(), securityLevel: 'loose' });
          live.forEach(function (div) {
            div.removeAttribute('data-processed');
            div.textContent = div.dataset.source;
          });
          mermaid.run({ nodes: live }).catch(function () {});
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    })
    .catch(function () {});
}

// ===== Heading anchors — hover-reveal a link that copies a deep URL =====
function initHeadingAnchors() {
  var content = document.querySelector('.article-content');
  if (!content) return;
  content.querySelectorAll('h2[id], h3[id]').forEach(function (h) {
    if (h.querySelector('.heading-anchor')) return;
    var a = document.createElement('a');
    a.className = 'heading-anchor';
    a.href = '#' + h.id;
    a.textContent = '#';
    a.setAttribute('aria-label', T('copySectionLink'));
    a.addEventListener('click', function () {
      if (!navigator.clipboard) return;
      var url = location.origin + location.pathname + '#' + h.id;
      navigator.clipboard.writeText(url).then(function () {
        a.classList.add('copied');
        setTimeout(function () { a.classList.remove('copied'); }, 1200);
      }).catch(function () {});
    });
    h.appendChild(a);
  });
}

// ===== Content links — open external links safely in a new tab =====
function initContentLinks() {
  var content = document.querySelector('.article-content');
  if (!content) return;
  content.querySelectorAll('a[href]').forEach(function (a) {
    var href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;       // skip in-page / relative
    if (a.hostname === location.hostname) return;   // skip same-site
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    a.classList.add('external-link');
  });
}

// ===== Keep JS-created strings in sync after a live language toggle =====
document.addEventListener('lang-change', function () {
  document.querySelectorAll('.code-copy').forEach(function (btn) {
    if (btn.classList.contains('code-copy-done')) return;
    btn.textContent = T('copy');
    btn.setAttribute('aria-label', T('copyCode'));
    btn.setAttribute('title', T('copy'));
  });
  document.querySelectorAll('.toc-toggle').forEach(function (el) {
    el.setAttribute('aria-label', T('expandSubheads'));
  });
  document.querySelectorAll('.heading-anchor').forEach(function (a) {
    a.setAttribute('aria-label', T('copySectionLink'));
  });
});

// ===== Init all article features (View Transitions compatible) =====
var _articleInited = false;
function initArticlePage() {
  if (_articleInited) return;
  _articleInited = true;
  initTOC();
  initCodeBlocks();
  initProgressBar();
  initDuplicateTitle();
  initHeadingAnchors();
  initContentLinks();
  initImageCaptions();
  initMermaid();
}

// The swap replaced the page: stop observing the old headings and let go of
// the old progress elements.
document.addEventListener('astro:after-swap', function () {
  _articleInited = false;
  if (tocObserver) {
    tocObserver.disconnect();
    tocObserver = null;
  }
  readingProgress = null;
});

document.addEventListener('astro:page-load', initArticlePage);
document.addEventListener('DOMContentLoaded', initArticlePage);
