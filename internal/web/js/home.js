(() => {
  'use strict';

  const ui = window.MetanfoUI;
  let heroItems = [];
  let activeHeroIndex = 0;

  const els = {
    heroSkeleton: document.getElementById('hero-skeleton'),
    heroContent: document.getElementById('hero-content'),
    heroTrack: document.getElementById('hero-track'),
    heroSlideTemplate: document.getElementById('hero-slide-template'),
    heroSwitcher: document.getElementById('hero-switcher'),

    carouselsSkeleton: document.getElementById('carousels-skeleton'),
    carouselsContainer: document.getElementById('carousels-container'),
    exploreEmpty: document.getElementById('explore-empty'),
    exploreEmptyMsg: document.getElementById('explore-empty-msg'),
  };

  function renderHeroSlides(items) {
    if (!els.heroTrack || !els.heroSlideTemplate) return;
    els.heroTrack.innerHTML = '';

    items.forEach((item, idx) => {
      const m = item.media || {};
      const artworks = m.artworks || {};
      const backdrop = artworks.fanart || artworks.banner || artworks.poster || '';

      const frag = els.heroSlideTemplate.content.cloneNode(true);
      const slide = frag.firstElementChild;

      const backdropEl = slide.querySelector('[data-hero-backdrop]');
      if (backdrop) {
        backdropEl.src = backdrop;
        backdropEl.alt = m.title || '';
        if (idx === 0) backdropEl.setAttribute('fetchpriority', 'high');
        backdropEl.classList.remove('hidden');
      }

      slide.querySelector('[data-hero-provider]').textContent = item.provider || 'featured';
      const typeEl = slide.querySelector('[data-hero-type]');
      if (m.type) {
        typeEl.textContent = m.type;
        typeEl.classList.remove('hidden');
      }

      const titleEl = slide.querySelector('[data-hero-title]');
      titleEl.textContent = m.title || '';
      const clearLogoEl = slide.querySelector('[data-hero-clearlogo]');
      if (artworks.clear_logo) {
        clearLogoEl.src = artworks.clear_logo;
        clearLogoEl.alt = m.title || '';
        clearLogoEl.classList.remove('hidden');
        titleEl.classList.add('hidden');
      }

      const ratingEl = slide.querySelector('[data-hero-rating]');
      if (m.rating > 0) {
        ratingEl.textContent = `★ ${m.rating.toFixed(1)}`;
        ratingEl.classList.remove('hidden');
      }

      const yearEl = slide.querySelector('[data-hero-year]');
      if (m.year) {
        yearEl.textContent = String(m.year);
        yearEl.classList.remove('hidden');
      }

      const runtimeEl = slide.querySelector('[data-hero-runtime]');
      const runtime = ui.formatRuntime(m.runtime);
      if (runtime) {
        runtimeEl.textContent = `• ${runtime}`;
        runtimeEl.classList.remove('hidden');
      }

      const plotEl = slide.querySelector('[data-hero-plot]');
      if (m.plot) {
        plotEl.textContent = m.plot;
        plotEl.classList.remove('hidden');
      }

      const genresEl = slide.querySelector('[data-hero-genres]');
      const genres = Array.isArray(m.genres) ? m.genres.slice(0, 4) : [];
      if (genres.length) {
        genresEl.innerHTML = genres
          .map((g) => `<span class="rounded-full bg-white/[0.08] px-2.5 py-1">${ui.escapeHTML(g)}</span>`)
          .join('');
        genresEl.classList.remove('hidden');
        genresEl.classList.add('flex');
      }

      const inspectLink = slide.querySelector('[data-hero-inspect-link]');
      const downloadLink = slide.querySelector('[data-hero-download-link]');
      inspectLink.dataset.id = item.id || '';
      inspectLink.dataset.provider = item.provider || '';
      inspectLink.dataset.type = m.type || '';
      downloadLink.dataset.id = item.id || '';
      downloadLink.dataset.provider = item.provider || '';
      downloadLink.dataset.type = m.type || '';
      inspectLink.href = ui.buildTitleUrl(item.id, item.provider, m.type || '');
      downloadLink.href = ui.buildBundleUrl(item.id, item.provider, m.type || '');

      const copyBtn = slide.querySelector('[data-hero-copy-cli]');
      copyBtn.addEventListener('click', () => {
        ui.copyToClipboard(item.cli_command || '', 'CLI command copied!');
      });

      ui.attachImageFallbacks(slide);
      els.heroTrack.appendChild(slide);
    });

    activeHeroIndex = 0;
    renderHeroSwitcher();
  }

  function renderHeroSwitcher() {
    if (!els.heroSwitcher) return;
    if (heroItems.length <= 1) {
      els.heroSwitcher.classList.add('hidden');
      return;
    }

    els.heroSwitcher.classList.remove('hidden');
    els.heroSwitcher.innerHTML = '';
    heroItems.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.ariaLabel = `Show featured item ${idx + 1}: ${(item.media && item.media.title) || item.id}`;
      btn.className = idx === activeHeroIndex
        ? 'h-2 w-7 rounded-full bg-cyanbrand transition-all'
        : 'h-2 w-2 rounded-full bg-white/30 transition-all hover:bg-white/60';
      btn.addEventListener('click', () => {
        if (!els.heroTrack) return;
        els.heroTrack.scrollTo({ left: idx * els.heroTrack.clientWidth, behavior: 'smooth' });
      });
      els.heroSwitcher.appendChild(btn);
    });
  }

  function updateActiveHeroDot(idx) {
    if (idx === activeHeroIndex || !els.heroSwitcher) return;
    activeHeroIndex = idx;
    Array.from(els.heroSwitcher.children).forEach((btn, i) => {
      btn.className = i === activeHeroIndex
        ? 'h-2 w-7 rounded-full bg-cyanbrand transition-all'
        : 'h-2 w-2 rounded-full bg-white/30 transition-all hover:bg-white/60';
    });
  }

  function renderCarousels(categories) {
    els.carouselsContainer.innerHTML = '';

    categories.forEach((cat, idx) => {
      const isPortrait = cat.id === 'iranian_vod';
      const section = document.createElement('div');
      section.className = 'relative';

      const header = document.createElement('div');
      header.className = 'mb-4 flex items-center justify-between';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'flex items-center gap-2.5';

      const title = document.createElement('h2');
      title.className = 'text-lg font-bold tracking-tight text-slate-50 sm:text-xl';
      title.textContent = cat.title;
      titleWrap.appendChild(title);

      if (cat.id === 'trending') {
        const badge = document.createElement('span');
        badge.className = 'rounded-full border border-amberbrand/40 bg-amberbrand/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amberbrand';
        badge.textContent = 'Popular';
        titleWrap.appendChild(badge);
      }

      header.appendChild(titleWrap);

      const controls = document.createElement('div');
      controls.className = 'hidden items-center gap-1.5 sm:flex';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.ariaLabel = `Scroll ${cat.title} left`;
      prevBtn.className = 'glass-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:text-white';
      prevBtn.innerHTML = '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.ariaLabel = `Scroll ${cat.title} right`;
      nextBtn.className = 'glass-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:text-white';
      nextBtn.innerHTML = '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

      controls.appendChild(prevBtn);
      controls.appendChild(nextBtn);
      header.appendChild(controls);
      section.appendChild(header);

      const track = document.createElement('div');
      track.id = `carousel-track-${idx}`;
      track.className = 'carousel-track flex gap-4 overflow-x-auto pb-2 pt-1';

      cat.items.forEach((item) => {
        track.appendChild(ui.createFeaturedCard(item, isPortrait));
      });

      prevBtn.addEventListener('click', () => {
        track.scrollBy({ left: -Math.max(320, track.clientWidth * 0.75), behavior: 'smooth' });
      });
      nextBtn.addEventListener('click', () => {
        track.scrollBy({ left: Math.max(320, track.clientWidth * 0.75), behavior: 'smooth' });
      });

      section.appendChild(track);
      els.carouselsContainer.appendChild(section);
    });
  }

  async function loadFeatured() {
    try {
      const data = await ui.apiGet('/api/featured');
      const categories = (Array.isArray(data.categories) ? data.categories : [])
        .filter((c) => Array.isArray(c.items) && c.items.length > 0);

      els.heroSkeleton.classList.add('hidden');
      els.carouselsSkeleton.classList.add('hidden');

      if (!categories.length) {
        els.exploreEmptyMsg.textContent = 'Use the omnibar above to search or fetch any movie, TV show, or anime.';
        els.exploreEmpty.classList.remove('hidden');
        return;
      }

      const heroSource = categories.find((c) => c.id !== 'trending') || categories[0];
      heroItems = heroSource.items.slice(0, 5);
      els.heroContent.classList.remove('hidden');
      renderHeroSlides(heroItems);

      els.carouselsContainer.classList.remove('hidden');
      renderCarousels(categories);
    } catch (err) {
      els.heroSkeleton.classList.add('hidden');
      els.carouselsSkeleton.classList.add('hidden');
      els.exploreEmptyMsg.textContent = err.message || 'Unable to load featured titles right now.';
      els.exploreEmpty.classList.remove('hidden');
    }
  }

  function syncHeroLinksLanguage(lang) {
    if (!els.heroTrack) return;
    els.heroTrack.querySelectorAll('[data-hero-inspect-link]').forEach((a) => {
      a.href = ui.buildTitleUrl(a.dataset.id || '', a.dataset.provider || '', a.dataset.type || '', lang);
    });
    els.heroTrack.querySelectorAll('[data-hero-download-link]').forEach((a) => {
      a.href = ui.buildBundleUrl(a.dataset.id || '', a.dataset.provider || '', a.dataset.type || '', lang);
    });
  }

  function initHeroEvents() {
    const langSelect = document.getElementById('omnibar-lang');
    if (langSelect) {
      langSelect.addEventListener('change', () => {
        syncHeroLinksLanguage(langSelect.value);
      });
    }

    if (!els.heroTrack) return;
    let rafPending = false;
    els.heroTrack.addEventListener('scroll', () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        const width = els.heroTrack.clientWidth;
        if (width <= 0) return;
        const idx = Math.max(0, Math.min(heroItems.length - 1, Math.round(els.heroTrack.scrollLeft / width)));
        updateActiveHeroDot(idx);
      });
    }, { passive: true });
  }

  function init() {
    ui.initCommon();
    initHeroEvents();
    loadFeatured();
  }

  init();
})();
