(() => {
  'use strict';

  const ui = window.MetanfoUI;
  let heroItems = [];
  let activeHeroIndex = 0;

  const els = {
    heroSkeleton: document.getElementById('hero-skeleton'),
    heroContent: document.getElementById('hero-content'),
    heroBackdrop: document.getElementById('hero-backdrop'),
    heroProvider: document.getElementById('hero-provider'),
    heroType: document.getElementById('hero-type'),
    heroClearLogo: document.getElementById('hero-clearlogo'),
    heroTitle: document.getElementById('hero-title'),
    heroRating: document.getElementById('hero-rating'),
    heroYear: document.getElementById('hero-year'),
    heroRuntime: document.getElementById('hero-runtime'),
    heroPlot: document.getElementById('hero-plot'),
    heroGenres: document.getElementById('hero-genres'),
    heroInspectLink: document.getElementById('hero-inspect-link'),
    heroDownloadLink: document.getElementById('hero-download-link'),
    heroCopyCliBtn: document.getElementById('hero-copy-cli-btn'),
    heroSwitcher: document.getElementById('hero-switcher'),

    carouselsSkeleton: document.getElementById('carousels-skeleton'),
    carouselsContainer: document.getElementById('carousels-container'),
    exploreEmpty: document.getElementById('explore-empty'),
    exploreEmptyMsg: document.getElementById('explore-empty-msg'),
  };

  function renderHero(index) {
    const item = heroItems[index];
    if (!item) return;
    activeHeroIndex = index;

    const m = item.media || {};
    const artworks = m.artworks || {};
    const backdrop = artworks.fanart || artworks.banner || artworks.poster || '';

    if (backdrop) {
      els.heroBackdrop.src = backdrop;
      els.heroBackdrop.alt = m.title || '';
      els.heroBackdrop.classList.remove('hidden');
    } else {
      els.heroBackdrop.removeAttribute('src');
      els.heroBackdrop.classList.add('hidden');
    }

    els.heroProvider.textContent = item.provider || 'featured';
    if (m.type) {
      els.heroType.textContent = m.type;
      els.heroType.classList.remove('hidden');
    } else {
      els.heroType.classList.add('hidden');
    }

    els.heroTitle.textContent = m.title || '';
    if (artworks.clear_logo) {
      els.heroClearLogo.src = artworks.clear_logo;
      els.heroClearLogo.alt = m.title || '';
      els.heroClearLogo.classList.remove('hidden');
      els.heroTitle.classList.add('hidden');
    } else {
      els.heroClearLogo.removeAttribute('src');
      els.heroClearLogo.classList.add('hidden');
      els.heroTitle.classList.remove('hidden');
    }

    if (m.rating > 0) {
      els.heroRating.textContent = `★ ${m.rating.toFixed(1)}`;
      els.heroRating.classList.remove('hidden');
    } else {
      els.heroRating.classList.add('hidden');
    }

    if (m.year) {
      els.heroYear.textContent = String(m.year);
      els.heroYear.classList.remove('hidden');
    } else {
      els.heroYear.classList.add('hidden');
    }

    const runtime = ui.formatRuntime(m.runtime);
    if (runtime) {
      els.heroRuntime.textContent = `• ${runtime}`;
      els.heroRuntime.classList.remove('hidden');
    } else {
      els.heroRuntime.classList.add('hidden');
    }

    if (m.plot) {
      els.heroPlot.textContent = m.plot;
      els.heroPlot.classList.remove('hidden');
    } else {
      els.heroPlot.classList.add('hidden');
    }

    const genres = Array.isArray(m.genres) ? m.genres.slice(0, 4) : [];
    els.heroGenres.innerHTML = genres
      .map((g) => `<span class="rounded-full bg-white/[0.08] px-2.5 py-1">${ui.escapeHTML(g)}</span>`)
      .join('');
    els.heroGenres.classList.toggle('hidden', genres.length === 0);

    els.heroInspectLink.href = ui.buildTitleUrl(item.id, item.provider, m.type || '');
    els.heroDownloadLink.href = ui.buildBundleUrl(item.id, item.provider, m.type || '');
    els.heroCopyCliBtn.dataset.cli = item.cli_command || '';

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
      btn.addEventListener('click', () => renderHero(idx));
      els.heroSwitcher.appendChild(btn);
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
      renderHero(0);

      els.carouselsContainer.classList.remove('hidden');
      renderCarousels(categories);
    } catch (err) {
      els.heroSkeleton.classList.add('hidden');
      els.carouselsSkeleton.classList.add('hidden');
      els.exploreEmptyMsg.textContent = err.message || 'Unable to load featured titles right now.';
      els.exploreEmpty.classList.remove('hidden');
    }
  }

  function initHeroEvents() {
    if (els.heroCopyCliBtn) {
      els.heroCopyCliBtn.addEventListener('click', () => {
        ui.copyToClipboard(els.heroCopyCliBtn.dataset.cli || '', 'CLI command copied!');
      });
    }
    ui.attachImageFallbacks(els.heroContent);
  }

  function init() {
    ui.initCommon();
    initHeroEvents();
    loadFeatured();
  }

  init();
})();
