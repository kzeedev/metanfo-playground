(() => {
  'use strict';

  const state = {
    providers: [],
    featured: null,
    currentView: 'explore',
    lastListHash: '#/',
    activeDetail: null,
    activeInspectorTab: 'nfo',
    requestSeq: 0,
  };

  const els = {
    navExplore: document.getElementById('nav-explore'),
    navProviders: document.getElementById('nav-providers'),
    navProvidersMobile: document.getElementById('nav-providers-mobile'),
    providersDialog: document.getElementById('providers-dialog'),
    providersDialogClose: document.getElementById('providers-dialog-close'),
    providersDialogList: document.getElementById('providers-dialog-list'),

    omnibarForm: document.getElementById('omnibar-form'),
    omnibarInput: document.getElementById('omnibar-input'),
    omnibarProvider: document.getElementById('omnibar-provider'),
    omnibarType: document.getElementById('omnibar-type'),
    omnibarSubmitLabel: document.getElementById('omnibar-submit-label'),
    omnibarModeBadge: document.getElementById('omnibar-mode-badge'),

    exploreView: document.getElementById('explore-view'),
    heroContainer: document.getElementById('hero-container'),
    carouselsContainer: document.getElementById('carousels-container'),

    searchView: document.getElementById('search-view'),
    searchHeading: document.getElementById('search-heading'),
    searchSubheading: document.getElementById('search-subheading'),
    searchBackBtn: document.getElementById('search-back-btn'),
    searchResultsGrid: document.getElementById('search-results-grid'),

    detailView: document.getElementById('detail-view'),
    detailContent: document.getElementById('detail-content'),

    toastContainer: document.getElementById('toast-container'),
  };

  function escapeHTML(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isDirectFetchInput(raw) {
    const val = (raw || '').trim();
    if (!val) return false;
    if (/^https?:\/\//i.test(val)) return true;
    if (/^tt\d{5,}$/i.test(val)) return true;
    if (/^(tmdb|imdb|anilist|filimo|namava|filmnet|sheyda|telewebion|tamashakhoneh):/i.test(val)) return true;
    return false;
  }

  function formatRuntime(minutes) {
    if (!minutes || minutes <= 0) return '';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  function formatVotes(votes) {
    if (!votes || votes <= 0) return '';
    if (votes >= 1000000) return `${(votes / 1000000).toFixed(1)}M`;
    if (votes >= 1000) return `${(votes / 1000).toFixed(1)}K`;
    return String(votes);
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function buildNFOUrl(id, provider, mediaType) {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    return `/api/nfo?${params.toString()}`;
  }

  function buildItemHash(id, provider, mediaType) {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    return `#/item?${params.toString()}`;
  }

  function buildSearchHash(q, provider, mediaType) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    return `#/search?${params.toString()}`;
  }

  function showToast(message, variant = 'info') {
    const colors = {
      info: 'border-cyanbrand/40 bg-surface text-slate-100',
      success: 'border-emerald-500/40 bg-surface text-emerald-200',
      warning: 'border-amberbrand/50 bg-surface text-amber-200',
      error: 'border-rose-500/50 bg-surface text-rose-200',
    };
    const toast = document.createElement('div');
    toast.className = `toast-item pointer-events-auto flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl ${colors[variant] || colors.info}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      window.setTimeout(() => toast.remove(), 220);
    }, 3000);
  }

  async function copyToClipboard(text, label = 'Copied to clipboard!') {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(label, 'success');
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        showToast(label, 'success');
      } catch {
        showToast('Failed to copy to clipboard', 'error');
      }
      area.remove();
    }
  }

  async function apiGet(path) {
    const resp = await fetch(path, {
      headers: { Accept: 'application/json' },
    });
    if (resp.status === 429) {
      showToast('Rate limit reached. Please wait a moment and try again.', 'warning');
      throw new Error('Rate limit exceeded (429)');
    }
    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    if (!resp.ok) {
      const msg = data && data.error ? data.error : `Request failed (${resp.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function placeholderArtworkHTML(title, compact = false) {
    return `
      <div class="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-surface to-navy p-4 text-center">
        <svg class="${compact ? 'h-7 w-7' : 'h-10 w-10'} text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <rect width="18" height="18" x="3" y="3" rx="2"/>
          <path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>
        </svg>
        <span dir="auto" class="mt-2 line-clamp-2 text-xs font-medium text-slate-400">${escapeHTML(title || 'No artwork')}</span>
      </div>
    `;
  }

  function attachImageFallbacks(root) {
    root.querySelectorAll('img[data-fallback]').forEach((img) => {
      img.addEventListener('error', () => {
        const mode = img.getAttribute('data-fallback');
        const label = img.getAttribute('data-fallback-label') || img.alt || '';
        if (mode === 'hide') {
          img.classList.add('hidden');
          const next = img.nextElementSibling;
          if (next && next.hasAttribute('data-logo-fallback')) {
            next.classList.remove('hidden');
          }
          return;
        }
        if (mode === 'avatar') {
          const parent = img.parentElement;
          if (parent) {
            parent.innerHTML = `<span class="text-sm font-semibold text-cyanbrand">${escapeHTML(getInitials(label))}</span>`;
          }
          return;
        }
        const parent = img.parentElement;
        if (parent) {
          img.remove();
          parent.insertAdjacentHTML('afterbegin', placeholderArtworkHTML(label, mode === 'compact'));
        }
      }, { once: true });
    });
  }

  function setVisibleView(view) {
    state.currentView = view;
    els.exploreView.classList.toggle('hidden', view !== 'explore');
    els.searchView.classList.toggle('hidden', view !== 'search');
    els.detailView.classList.toggle('hidden', view !== 'detail');

    els.navExplore.classList.toggle('bg-white/10', view === 'explore');
    els.navExplore.classList.toggle('text-white', view === 'explore');
  }

  function updateOmnibarMode() {
    const direct = isDirectFetchInput(els.omnibarInput.value);
    els.omnibarSubmitLabel.textContent = direct ? 'Fetch' : 'Search';
    els.omnibarModeBadge.textContent = direct ? 'Direct fetch mode' : 'Search mode';
    els.omnibarModeBadge.className = direct
      ? 'rounded-full bg-cyanbrand/15 px-2 py-0.5 text-[11px] font-medium text-cyanbrand'
      : 'rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-400';

    Array.from(els.omnibarProvider.options).forEach((opt) => {
      if (!opt.value) return;
      const supportsSearch = opt.dataset.supportsSearch !== 'false';
      const supportsFetch = opt.dataset.supportsFetch !== 'false';
      opt.disabled = direct ? !supportsFetch : !supportsSearch;
      if (opt.disabled && opt.selected) {
        els.omnibarProvider.value = '';
      }
    });
  }

  async function loadProviders() {
    try {
      const data = await apiGet('/api/providers');
      state.providers = Array.isArray(data.providers) ? data.providers : [];
      renderProviderOptions();
      renderProvidersDialog();
    } catch (err) {
      showToast(`Could not load providers: ${err.message}`, 'error');
    }
  }

  function renderProviderOptions() {
    const current = els.omnibarProvider.value;
    els.omnibarProvider.innerHTML = '<option value="">Auto</option>';
    state.providers.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.name;
      const canSearch = Boolean(p.supports_search);
      const canFetch = p.supports_fetch !== false;
      opt.dataset.supportsSearch = String(canSearch);
      opt.dataset.supportsFetch = String(canFetch);
      if (canSearch && canFetch) {
        opt.textContent = p.name;
      } else if (canFetch) {
        opt.textContent = `${p.name} (fetch only)`;
      } else if (canSearch) {
        opt.textContent = `${p.name} (search only)`;
      } else {
        opt.textContent = p.name;
      }
      els.omnibarProvider.appendChild(opt);
    });
    if (current) {
      els.omnibarProvider.value = current;
    }
    updateOmnibarMode();
  }

  function renderProvidersDialog() {
    if (!state.providers.length) {
      els.providersDialogList.innerHTML = '<p class="text-sm text-slate-400">No providers registered.</p>';
      return;
    }
    els.providersDialogList.innerHTML = state.providers
      .map((p) => {
        const canSearch = Boolean(p.supports_search);
        const canFetch = p.supports_fetch !== false;
        let badge = '';
        if (canSearch && canFetch) {
          badge = '<span class="rounded-full border border-cyanbrand/30 bg-cyanbrand/10 px-2.5 py-0.5 text-[11px] font-medium text-cyanbrand">Search + Fetch</span>';
        } else if (canFetch) {
          badge = '<span class="rounded-full border border-amberbrand/30 bg-amberbrand/10 px-2.5 py-0.5 text-[11px] font-medium text-amberbrand">Fetch Only</span>';
        } else {
          badge = '<span class="rounded-full border border-amberbrand/30 bg-amberbrand/10 px-2.5 py-0.5 text-[11px] font-medium text-amberbrand">Search Only</span>';
        }
        return `
          <div class="flex items-center justify-between rounded-xl border border-white/[0.07] bg-navy/70 px-4 py-3">
            <span class="font-mono-code text-sm font-medium text-slate-100">${escapeHTML(p.name)}</span>
            ${badge}
          </div>
        `;
      })
      .join('');
  }

  function renderExploreSkeleton() {
    els.heroContainer.innerHTML = `
      <div class="relative h-[440px] w-full overflow-hidden bg-surface sm:h-[520px]">
        <div class="skeleton h-full w-full opacity-50"></div>
        <div class="hero-gradient-bottom absolute inset-0"></div>
        <div class="absolute inset-x-0 bottom-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div class="max-w-xl space-y-4">
            <div class="skeleton h-6 w-24 rounded-full"></div>
            <div class="skeleton h-12 w-72 rounded-lg"></div>
            <div class="skeleton h-4 w-56 rounded"></div>
            <div class="skeleton h-14 w-full rounded"></div>
            <div class="flex gap-3 pt-2">
              <div class="skeleton h-11 w-36 rounded-full"></div>
              <div class="skeleton h-11 w-36 rounded-full"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    els.carouselsContainer.innerHTML = [1, 2, 3]
      .map(
        (idx) => `
        <div>
          <div class="skeleton mb-4 h-7 w-40 rounded"></div>
          <div class="flex gap-4 overflow-hidden">
            ${[1, 2, 3, 4]
              .map(
                () => `
                <div class="skeleton shrink-0 rounded-xl ${idx === 3 ? 'aspect-[2/3] w-44' : 'aspect-video w-72 sm:w-80'}"></div>
              `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');
  }

  async function loadExplore() {
    setVisibleView('explore');
    state.lastListHash = '#/';

    if (state.featured) {
      renderExplore(state.featured);
      return;
    }

    renderExploreSkeleton();
    try {
      const data = await apiGet('/api/featured');
      const categories = Array.isArray(data.categories) ? data.categories : [];
      state.featured = categories;
      if (state.currentView === 'explore') {
        renderExplore(categories);
      }
    } catch (err) {
      els.heroContainer.innerHTML = '';
      els.carouselsContainer.innerHTML = `
        <div class="rounded-2xl border border-white/10 bg-surface p-10 text-center">
          <p class="text-base font-semibold text-slate-200">Unable to load featured titles</p>
          <p class="mt-1 text-sm text-slate-400">${escapeHTML(err.message)}</p>
          <p class="mt-4 text-xs text-slate-500">You can still search or paste any URL / IMDb ID in the omnibar above.</p>
        </div>
      `;
    }
  }

  function renderExplore(categories) {
    const nonEmpty = categories.filter((c) => Array.isArray(c.items) && c.items.length > 0);
    if (!nonEmpty.length) {
      els.heroContainer.innerHTML = '';
      els.carouselsContainer.innerHTML = `
        <div class="rounded-2xl border border-white/10 bg-surface p-10 text-center">
          <p class="text-base font-semibold text-slate-200">No featured titles available right now</p>
          <p class="mt-1 text-sm text-slate-400">Use the omnibar above to search or fetch any movie, TV show, or anime.</p>
        </div>
      `;
      return;
    }

    const heroItem = nonEmpty[0].items[0];
    renderHero(heroItem);

    els.carouselsContainer.innerHTML = nonEmpty
      .map((cat, idx) => renderCarousel(cat, idx))
      .join('');

    attachImageFallbacks(els.heroContainer);
    attachImageFallbacks(els.carouselsContainer);
    bindExploreInteractions();
  }

  function renderHero(item) {
    const m = item.media || {};
    const artworks = m.artworks || {};
    const backdrop = artworks.fanart || artworks.banner || artworks.poster || '';
    const runtime = formatRuntime(m.runtime);
    const nfoHref = buildNFOUrl(item.id, item.provider, m.type);
    const genres = Array.isArray(m.genres) ? m.genres.slice(0, 4) : [];

    els.heroContainer.innerHTML = `
      <div class="relative min-h-[450px] w-full overflow-hidden bg-surface sm:min-h-[540px]">
        ${
          backdrop
            ? `<img src="${escapeHTML(backdrop)}" alt="${escapeHTML(m.title)}" fetchpriority="high" data-fallback="hide" class="absolute inset-0 h-full w-full object-cover object-center">`
            : ''
        }
        <div class="hero-gradient-left absolute inset-0"></div>
        <div class="hero-gradient-bottom absolute inset-0"></div>

        <div class="relative mx-auto flex min-h-[450px] max-w-7xl items-end px-4 pb-12 pt-20 sm:min-h-[540px] sm:px-6 lg:px-8">
          <div class="max-w-2xl">
            <div class="mb-3 flex flex-wrap items-center gap-2">
              <span class="rounded-full border border-cyanbrand/35 bg-cyanbrand/15 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-cyanbrand">
                ${escapeHTML(item.provider || 'featured')}
              </span>
              ${
                m.type
                  ? `<span class="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wider text-slate-200">${escapeHTML(m.type)}</span>`
                  : ''
              }
            </div>

            ${
              artworks.clear_logo
                ? `<img src="${escapeHTML(artworks.clear_logo)}" alt="${escapeHTML(m.title)}" data-fallback="hide" class="mb-4 max-h-24 w-auto object-contain drop-shadow-2xl">
                   <h1 dir="auto" data-logo-fallback class="hidden text-3xl font-extrabold tracking-tight text-white drop-shadow sm:text-5xl">${escapeHTML(m.title)}</h1>`
                : `<h1 dir="auto" class="text-3xl font-extrabold tracking-tight text-white drop-shadow sm:text-5xl">${escapeHTML(m.title)}</h1>`
            }

            <div class="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-300">
              ${
                m.rating > 0
                  ? `<span class="inline-flex items-center gap-1 rounded-md bg-amberbrand/20 px-2 py-0.5 font-semibold text-amberbrand">★ ${m.rating.toFixed(1)}</span>`
                  : ''
              }
              ${m.year ? `<span>${escapeHTML(m.year)}</span>` : ''}
              ${runtime ? `<span>&bull; ${escapeHTML(runtime)}</span>` : ''}
            </div>

            ${
              m.plot
                ? `<p dir="auto" class="mt-4 line-clamp-3 max-w-xl text-sm leading-relaxed text-slate-200/90 sm:text-base">${escapeHTML(m.plot)}</p>`
                : ''
            }

            ${
              genres.length
                ? `<div class="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                    ${genres.map((g) => `<span class="rounded-full bg-white/[0.08] px-2.5 py-1">${escapeHTML(g)}</span>`).join('')}
                  </div>`
                : ''
            }

            <div class="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                id="hero-inspect-btn"
                data-id="${escapeHTML(item.id)}"
                data-provider="${escapeHTML(item.provider)}"
                data-type="${escapeHTML(m.type || '')}"
                class="inline-flex items-center gap-2 rounded-full bg-cyanbrand px-6 py-2.5 text-sm font-semibold text-navy shadow-lg shadow-cyanbrand/25 transition hover:bg-cyanhover active:scale-[0.98]"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>
                </svg>
                Inspect NFO
              </button>

              <a
                href="${escapeHTML(nfoHref)}"
                download
                class="glass-icon-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-slate-100"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
                </svg>
                Download .nfo
              </a>

              <button
                type="button"
                id="hero-copy-cli-btn"
                data-cli="${escapeHTML(item.cli_command || '')}"
                title="Copy CLI command"
                aria-label="Copy CLI command"
                class="glass-icon-btn inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-100"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderCarousel(category, idx) {
    const isPortrait = category.id === 'iranian_vod';
    const trackId = `carousel-track-${idx}`;

    const cardsHTML = category.items
      .map((item) => {
        const m = item.media || {};
        const artworks = m.artworks || {};
        const imageSrc = isPortrait
          ? artworks.poster || artworks.fanart || ''
          : artworks.fanart || artworks.banner || artworks.poster || '';
        const cardSize = isPortrait
          ? 'aspect-[2/3] w-44 sm:w-48'
          : 'aspect-video w-72 sm:w-80';

        return `
          <button
            type="button"
            class="carousel-card group relative shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition duration-300 hover:z-10 hover:scale-[1.03] hover:border-cyanbrand/50 hover:shadow-2xl hover:shadow-black/60 ${cardSize}"
            data-open-item="true"
            data-id="${escapeHTML(item.id)}"
            data-provider="${escapeHTML(item.provider)}"
            data-type="${escapeHTML(m.type || '')}"
          >
            ${
              imageSrc
                ? `<img src="${escapeHTML(imageSrc)}" alt="${escapeHTML(m.title)}" loading="lazy" data-fallback="compact" data-fallback-label="${escapeHTML(m.title)}" class="h-full w-full object-cover transition duration-500 group-hover:scale-105">`
                : placeholderArtworkHTML(m.title, true)
            }
            <div class="card-gradient-bottom pointer-events-none absolute inset-0"></div>

            <div class="absolute right-2.5 top-2.5">
              <span class="rounded-full border border-white/15 bg-navy/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-200 backdrop-blur">
                ${escapeHTML(item.provider || '')}
              </span>
            </div>

            <div class="absolute inset-x-0 bottom-0 p-3.5">
              <h3 dir="auto" class="line-clamp-1 text-sm font-bold text-white sm:text-base">${escapeHTML(m.title)}</h3>
              <div class="mt-1 flex items-center gap-2 text-xs text-slate-300">
                ${
                  m.rating > 0
                    ? `<span class="font-semibold text-amberbrand">★ ${m.rating.toFixed(1)}</span>`
                    : ''
                }
                ${m.year ? `<span>${escapeHTML(m.year)}</span>` : ''}
                ${m.type ? `<span class="uppercase text-slate-400">${escapeHTML(m.type)}</span>` : ''}
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    return `
      <div class="relative">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-bold tracking-tight text-slate-50 sm:text-xl">${escapeHTML(category.title)}</h2>
          <div class="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              data-scroll-target="${trackId}"
              data-scroll-dir="-1"
              aria-label="Scroll ${escapeHTML(category.title)} left"
              class="glass-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:text-white"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
            </button>
            <button
              type="button"
              data-scroll-target="${trackId}"
              data-scroll-dir="1"
              aria-label="Scroll ${escapeHTML(category.title)} right"
              class="glass-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:text-white"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          </div>
        </div>
        <div id="${trackId}" class="carousel-track flex gap-4 overflow-x-auto pb-2 pt-1">
          ${cardsHTML}
        </div>
      </div>
    `;
  }

  function bindExploreInteractions() {
    const inspectBtn = document.getElementById('hero-inspect-btn');
    if (inspectBtn) {
      inspectBtn.addEventListener('click', () => {
        navigateToItem(inspectBtn.dataset.id, inspectBtn.dataset.provider, inspectBtn.dataset.type);
      });
    }

    const copyBtn = document.getElementById('hero-copy-cli-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        copyToClipboard(copyBtn.dataset.cli, 'CLI command copied!');
      });
    }

    els.carouselsContainer.querySelectorAll('[data-open-item="true"]').forEach((card) => {
      card.addEventListener('click', () => {
        navigateToItem(card.dataset.id, card.dataset.provider, card.dataset.type);
      });
    });

    els.carouselsContainer.querySelectorAll('[data-scroll-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const track = document.getElementById(btn.dataset.scrollTarget);
        if (!track) return;
        const dir = Number(btn.dataset.scrollDir) || 1;
        track.scrollBy({ left: dir * Math.max(320, track.clientWidth * 0.75), behavior: 'smooth' });
      });
    });
  }

  async function loadSearch(query, provider, mediaType) {
    const seq = ++state.requestSeq;
    setVisibleView('search');
    state.lastListHash = buildSearchHash(query, provider, mediaType);

    els.omnibarInput.value = query;
    els.omnibarProvider.value = provider || '';
    els.omnibarType.value = mediaType || '';
    updateOmnibarMode();

    els.searchHeading.textContent = `Results for "${query}"`;
    els.searchSubheading.textContent = 'Searching registered providers...';
    els.searchResultsGrid.innerHTML = `
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        ${Array.from({ length: 10 })
          .map(() => '<div class="skeleton aspect-[2/3] rounded-xl"></div>')
          .join('')}
      </div>
    `;

    try {
      const params = new URLSearchParams();
      params.set('q', query);
      if (provider) params.set('provider', provider);
      if (mediaType) params.set('type', mediaType);

      const data = await apiGet(`/api/search?${params.toString()}`);
      if (seq !== state.requestSeq) return;

      const results = Array.isArray(data.results) ? data.results : [];
      els.searchSubheading.textContent = `${results.length} matching ${results.length === 1 ? 'item' : 'items'}`;

      if (!results.length) {
        els.searchResultsGrid.innerHTML = `
          <div class="rounded-2xl border border-white/10 bg-surface p-12 text-center">
            <p class="text-lg font-semibold text-slate-200">No matches found</p>
            <p class="mt-2 text-sm text-slate-400">Try a different title, switch the provider to Auto, or paste a direct URL/ID.</p>
          </div>
        `;
        return;
      }

      els.searchResultsGrid.innerHTML = `
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          ${results
            .map(
              (r) => `
              <button
                type="button"
                class="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition duration-200 hover:-translate-y-1 hover:border-cyanbrand/50 hover:shadow-xl hover:shadow-black/50"
                data-open-item="true"
                data-id="${escapeHTML(r.id)}"
                data-provider="${escapeHTML(r.provider)}"
                data-type="${escapeHTML(r.media_type || '')}"
              >
                <div class="relative aspect-[2/3] w-full overflow-hidden bg-navy">
                  ${
                    r.poster_url
                      ? `<img src="${escapeHTML(r.poster_url)}" alt="${escapeHTML(r.title)}" loading="lazy" data-fallback="compact" data-fallback-label="${escapeHTML(r.title)}" class="h-full w-full object-cover transition duration-300 group-hover:scale-105">`
                      : placeholderArtworkHTML(r.title, true)
                  }
                  <span class="absolute right-2 top-2 rounded-full border border-white/15 bg-navy/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyanbrand backdrop-blur">
                    ${escapeHTML(r.provider)}
                  </span>
                </div>
                <div class="flex flex-1 flex-col justify-between p-3">
                  <h3 dir="auto" class="line-clamp-2 text-sm font-semibold text-slate-100 group-hover:text-cyanbrand">${escapeHTML(r.title)}</h3>
                  <div class="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span>${r.year ? escapeHTML(r.year) : '—'}</span>
                    ${
                      r.media_type
                        ? `<span class="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] uppercase text-slate-300">${escapeHTML(r.media_type)}</span>`
                        : ''
                    }
                  </div>
                </div>
              </button>
            `
            )
            .join('')}
        </div>
      `;

      attachImageFallbacks(els.searchResultsGrid);
      els.searchResultsGrid.querySelectorAll('[data-open-item="true"]').forEach((card) => {
        card.addEventListener('click', () => {
          const providerInfo = state.providers.find((p) => p.name === card.dataset.provider);
          const fetchProvider = providerInfo && providerInfo.supports_fetch === false ? '' : card.dataset.provider;
          navigateToItem(card.dataset.id, fetchProvider, card.dataset.type);
        });
      });
    } catch (err) {
      if (seq !== state.requestSeq) return;
      els.searchSubheading.textContent = 'Search failed';
      els.searchResultsGrid.innerHTML = `
        <div class="rounded-2xl border border-rose-500/30 bg-surface p-10 text-center">
          <p class="text-base font-semibold text-rose-200">Search error</p>
          <p class="mt-1 text-sm text-slate-400">${escapeHTML(err.message)}</p>
        </div>
      `;
    }
  }

  function renderDetailSkeleton() {
    els.detailContent.innerHTML = `
      <div class="relative min-h-[420px] w-full bg-surface">
        <div class="skeleton h-full min-h-[420px] w-full opacity-40"></div>
        <div class="hero-gradient-bottom absolute inset-0"></div>
      </div>
      <div class="mx-auto -mt-56 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div class="relative flex flex-col gap-8 md:flex-row">
          <div class="skeleton hidden aspect-[2/3] w-56 shrink-0 rounded-2xl md:block"></div>
          <div class="flex-1 space-y-4 pt-6">
            <div class="skeleton h-10 w-80 rounded-lg"></div>
            <div class="skeleton h-5 w-60 rounded"></div>
            <div class="skeleton h-24 w-full max-w-2xl rounded"></div>
            <div class="flex gap-3 pt-2">
              <div class="skeleton h-11 w-40 rounded-full"></div>
              <div class="skeleton h-11 w-56 rounded-full"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadDetail(id, provider, mediaType) {
    const seq = ++state.requestSeq;
    setVisibleView('detail');
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderDetailSkeleton();

    try {
      const params = new URLSearchParams();
      params.set('id', id);
      if (provider) params.set('provider', provider);
      if (mediaType) params.set('type', mediaType);

      const data = await apiGet(`/api/fetch?${params.toString()}`);
      if (seq !== state.requestSeq) return;

      state.activeDetail = {
        id,
        provider: data.provider || provider || '',
        mediaType: (data.media && data.media.type) || mediaType || '',
        payload: data,
      };
      state.activeInspectorTab = 'nfo';
      renderDetail(state.activeDetail);
    } catch (err) {
      if (seq !== state.requestSeq) return;
      els.detailContent.innerHTML = `
        <div class="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
          <button type="button" id="detail-error-back" class="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface px-4 py-2 text-sm text-slate-200 hover:border-cyanbrand/50">
            &larr; Back
          </button>
          <div class="rounded-2xl border border-rose-500/30 bg-surface p-10 text-center">
            <p class="text-lg font-semibold text-rose-200">Could not fetch metadata</p>
            <p class="mt-2 text-sm text-slate-400">${escapeHTML(err.message)}</p>
          </div>
        </div>
      `;
      const backBtn = document.getElementById('detail-error-back');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          window.location.hash = state.lastListHash || '#/';
        });
      }
    }
  }

  function renderDetail(detail) {
    const { id, provider, mediaType, payload } = detail;
    const m = payload.media || {};
    const artworks = m.artworks || {};
    const backdrop = artworks.fanart || artworks.banner || artworks.poster || '';
    const nfoHref = buildNFOUrl(id, provider, mediaType);
    const runtime = formatRuntime(m.runtime);
    const votes = formatVotes(m.votes);
    const actors = Array.isArray(m.actors) ? m.actors : [];
    const genres = Array.isArray(m.genres) ? m.genres : [];
    const countries = Array.isArray(m.countries) ? m.countries : [];
    const directors = Array.isArray(m.directors) ? m.directors : [];

    els.detailContent.innerHTML = `
      <!-- Cinema View Header -->
      <section class="relative overflow-hidden">
        <div class="relative h-72 w-full bg-surface sm:h-96">
          ${
            backdrop
              ? `<img src="${escapeHTML(backdrop)}" alt="${escapeHTML(m.title)}" fetchpriority="high" data-fallback="hide" class="h-full w-full object-cover object-center">`
              : ''
          }
          <div class="hero-gradient-left absolute inset-0"></div>
          <div class="hero-gradient-bottom absolute inset-0"></div>

          <div class="absolute left-0 right-0 top-6 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              id="detail-back-btn"
              class="glass-icon-btn inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6"/>
              </svg>
              Back
            </button>
          </div>
        </div>

        <div class="relative mx-auto -mt-36 max-w-7xl px-4 sm:-mt-44 sm:px-6 lg:px-8">
          <div class="flex flex-col gap-8 md:flex-row md:items-start">
            <!-- Poster Column -->
            <div class="w-44 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-surface shadow-2xl shadow-black/70 sm:w-56">
              <div class="aspect-[2/3] w-full">
                ${
                  artworks.poster
                    ? `<img src="${escapeHTML(artworks.poster)}" alt="${escapeHTML(m.title)} poster" data-fallback="poster" data-fallback-label="${escapeHTML(m.title)}" class="h-full w-full object-cover">`
                    : placeholderArtworkHTML(m.title)
                }
              </div>
            </div>

            <!-- Metadata Column -->
            <div class="min-w-0 flex-1">
              <div class="mb-3 flex flex-wrap items-center gap-2">
                <span class="rounded-full border border-cyanbrand/35 bg-cyanbrand/15 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-cyanbrand">
                  ${escapeHTML(provider || 'metanfo')}
                </span>
                ${
                  m.type
                    ? `<span class="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wider text-slate-200">${escapeHTML(m.type)}</span>`
                    : ''
                }
              </div>

              ${
                artworks.clear_logo
                  ? `<img src="${escapeHTML(artworks.clear_logo)}" alt="${escapeHTML(m.title)}" data-fallback="hide" class="mb-3 max-h-20 w-auto object-contain drop-shadow-xl">
                     <h1 dir="auto" data-logo-fallback class="hidden text-3xl font-extrabold tracking-tight text-white sm:text-4xl">${escapeHTML(m.title)}</h1>`
                  : `<h1 dir="auto" class="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">${escapeHTML(m.title)}</h1>`
              }

              ${
                m.original_title && m.original_title !== m.title
                  ? `<p dir="auto" class="mt-1 text-sm text-slate-400">${escapeHTML(m.original_title)}</p>`
                  : ''
              }

              <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-300">
                ${
                  m.rating > 0
                    ? `<span class="inline-flex items-center gap-1.5 rounded-md bg-amberbrand/20 px-2.5 py-0.5 font-semibold text-amberbrand">★ ${m.rating.toFixed(1)}${votes ? ` <span class="text-xs font-normal text-amber-200/80">(${escapeHTML(votes)})</span>` : ''}</span>`
                    : ''
                }
                ${m.year ? `<span>${escapeHTML(m.year)}</span>` : ''}
                ${runtime ? `<span>${escapeHTML(runtime)}</span>` : ''}
                ${countries.length ? `<span class="text-slate-400">${escapeHTML(countries.join(', '))}</span>` : ''}
              </div>

              ${
                genres.length
                  ? `<div class="mt-4 flex flex-wrap gap-2">
                      ${genres.map((g) => `<span class="rounded-full border border-white/10 bg-surface px-3 py-1 text-xs font-medium text-slate-200">${escapeHTML(g)}</span>`).join('')}
                    </div>`
                  : ''
              }

              ${
                directors.length
                  ? `<p class="mt-4 text-sm text-slate-400">
                      <span class="font-medium text-slate-300">Directed by:</span>
                      <span dir="auto" class="text-slate-200"> ${escapeHTML(directors.join(', '))}</span>
                    </p>`
                  : ''
              }

              ${
                m.plot
                  ? `<p dir="auto" class="mt-4 max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base">${escapeHTML(m.plot)}</p>`
                  : ''
              }

              <!-- Action Row -->
              <div class="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="${escapeHTML(nfoHref)}"
                  download
                  class="inline-flex items-center gap-2 rounded-full bg-cyanbrand px-6 py-2.5 text-sm font-semibold text-navy shadow-lg shadow-cyanbrand/25 transition hover:bg-cyanhover active:scale-[0.98]"
                >
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>
                  </svg>
                  Download .nfo
                </a>

                <button
                  type="button"
                  id="detail-copy-cli"
                  class="group inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/15 bg-surface px-4 py-2.5 text-sm text-slate-200 transition hover:border-cyanbrand/50 hover:text-white"
                >
                  <code class="font-mono-code max-w-[16rem] truncate text-xs text-cyanbrand sm:max-w-xs">${escapeHTML(payload.cli_command || '')}</code>
                  <svg class="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-cyanbrand" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                  </svg>
                </button>

                <button
                  type="button"
                  id="detail-jump-inspector"
                  class="glass-icon-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-slate-100"
                >
                  Jump to NFO XML
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="m6 9 6 6 6-6"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <!-- Cast & Crew Row -->
          ${
            actors.length
              ? `
                <section aria-label="Cast and Crew" class="mt-12">
                  <h2 class="mb-4 text-lg font-bold text-slate-50">Cast &amp; Crew</h2>
                  <div class="carousel-track flex gap-5 overflow-x-auto pb-2">
                    ${actors
                      .slice(0, 20)
                      .map(
                        (actor) => `
                        <div class="flex w-24 shrink-0 flex-col items-center text-center sm:w-28">
                          <div class="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-surface shadow-md sm:h-24 sm:w-24">
                            ${
                              actor.thumb
                                ? `<img src="${escapeHTML(actor.thumb)}" alt="${escapeHTML(actor.name)}" loading="lazy" data-fallback="avatar" data-fallback-label="${escapeHTML(actor.name)}" class="h-full w-full object-cover">`
                                : `<span class="text-sm font-semibold text-cyanbrand">${escapeHTML(getInitials(actor.name))}</span>`
                            }
                          </div>
                          <p dir="auto" class="mt-2.5 line-clamp-2 text-xs font-semibold text-slate-100">${escapeHTML(actor.name)}</p>
                          ${
                            actor.role
                              ? `<p dir="auto" class="mt-0.5 line-clamp-1 text-[11px] text-slate-400">${escapeHTML(actor.role)}</p>`
                              : ''
                          }
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                </section>
              `
              : ''
          }

          <!-- Developer Inspector -->
          <section id="inspector-section" aria-label="Developer Inspector" class="mt-12 scroll-mt-24">
            <div class="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-6">
                <div role="tablist" aria-label="Inspector views" class="flex items-center gap-1">
                  <button
                    type="button"
                    role="tab"
                    id="tab-btn-nfo"
                    aria-selected="true"
                    aria-controls="tab-panel-nfo"
                    data-inspector-tab="nfo"
                    class="rounded-full bg-cyanbrand px-4 py-1.5 text-xs font-semibold text-navy transition sm:text-sm"
                  >
                    NFO XML
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="tab-btn-artworks"
                    aria-selected="false"
                    aria-controls="tab-panel-artworks"
                    data-inspector-tab="artworks"
                    class="rounded-full px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white sm:text-sm"
                  >
                    Artworks
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="tab-btn-json"
                    aria-selected="false"
                    aria-controls="tab-panel-json"
                    data-inspector-tab="json"
                    class="rounded-full px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white sm:text-sm"
                  >
                    JSON / Raw
                  </button>
                </div>

                <div id="inspector-actions" class="flex items-center gap-2"></div>
              </div>

              <div class="p-4 sm:p-6">
                <!-- Tab 1: NFO XML -->
                <div id="tab-panel-nfo" role="tabpanel" aria-labelledby="tab-btn-nfo">
                  <div class="code-viewer overflow-hidden rounded-xl">
                    <pre><code id="nfo-code-block" class="language-xml font-mono-code"></code></pre>
                  </div>
                </div>

                <!-- Tab 2: Artworks -->
                <div id="tab-panel-artworks" role="tabpanel" aria-labelledby="tab-btn-artworks" class="hidden">
                  ${renderArtworksPanel(artworks, m.title)}
                </div>

                <!-- Tab 3: JSON / Raw -->
                <div id="tab-panel-json" role="tabpanel" aria-labelledby="tab-btn-json" class="hidden">
                  <div class="code-viewer overflow-hidden rounded-xl">
                    <pre><code id="json-code-block" class="language-json font-mono-code"></code></pre>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </section>
    `;

    const nfoCode = document.getElementById('nfo-code-block');
    const jsonCode = document.getElementById('json-code-block');
    if (nfoCode) {
      nfoCode.textContent = payload.nfo_xml || '';
    }
    if (jsonCode) {
      jsonCode.textContent = JSON.stringify(payload.media || {}, null, 2);
    }

    if (window.hljs) {
      if (nfoCode) window.hljs.highlightElement(nfoCode);
      if (jsonCode) window.hljs.highlightElement(jsonCode);
    }

    attachImageFallbacks(els.detailContent);
    bindDetailInteractions(detail, nfoHref);
    switchInspectorTab('nfo', detail, nfoHref);
  }

  function renderArtworksPanel(artworks, title) {
    const entries = [
      { key: 'poster', label: 'Poster', url: artworks.poster, aspect: 'aspect-[2/3]' },
      { key: 'fanart', label: 'Fanart', url: artworks.fanart, aspect: 'aspect-video' },
      { key: 'clear_logo', label: 'ClearLogo', url: artworks.clear_logo, aspect: 'aspect-video' },
      { key: 'banner', label: 'Banner', url: artworks.banner, aspect: 'aspect-[3/1]' },
    ].filter((a) => Boolean(a.url));

    if (!entries.length) {
      return '<p class="py-8 text-center text-sm text-slate-400">No artwork URLs returned for this item.</p>';
    }

    return `
      <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        ${entries
          .map(
            (art) => `
            <div class="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-codebg">
              <div class="flex items-center justify-center overflow-hidden bg-navy/80 p-3 h-full ${art.aspect}">
                <img
                  src="${escapeHTML(art.url)}"
                  alt="${escapeHTML(title)} ${escapeHTML(art.label)}"
                  loading="lazy"
                  data-artwork-dim="true"
                  data-fallback="compact"
                  data-fallback-label="${escapeHTML(art.label)}"
                  class="max-h-full max-w-full rounded object-contain"
                >
              </div>
              <div class="flex items-center justify-between border-t border-white/[0.08] px-4 py-3">
                <div>
                  <p class="text-sm font-semibold text-slate-100">${escapeHTML(art.label)}</p>
                  <p class="artwork-res text-xs text-slate-500">Loading dimensions...</p>
                </div>
                <a
                  href="${escapeHTML(art.url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="rounded-full border border-white/15 bg-surface px-3 py-1.5 text-xs font-medium text-cyanbrand transition hover:border-cyanbrand/60 hover:bg-cyanbrand/10"
                >
                  Open
                </a>
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    `;
  }

  function bindDetailInteractions(detail, nfoHref) {
    const backBtn = document.getElementById('detail-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        window.location.hash = state.lastListHash || '#/';
      });
    }

    const copyCliBtn = document.getElementById('detail-copy-cli');
    if (copyCliBtn) {
      copyCliBtn.addEventListener('click', () => {
        copyToClipboard(detail.payload.cli_command || '', 'CLI command copied!');
      });
    }

    const jumpBtn = document.getElementById('detail-jump-inspector');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => {
        switchInspectorTab('nfo', detail, nfoHref);
        const target = document.getElementById('inspector-section');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const tabs = Array.from(els.detailContent.querySelectorAll('[data-inspector-tab]'));
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        switchInspectorTab(tab.dataset.inspectorTab, detail, nfoHref);
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[nextIdx].focus();
        switchInspectorTab(tabs[nextIdx].dataset.inspectorTab, detail, nfoHref);
      });
    });

    els.detailContent.querySelectorAll('img[data-artwork-dim="true"]').forEach((img) => {
      const updateDim = () => {
        const card = img.closest('div.flex-col');
        const resEl = card ? card.querySelector('.artwork-res') : null;
        if (resEl && img.naturalWidth && img.naturalHeight) {
          resEl.textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
        }
      };
      if (img.complete) updateDim();
      img.addEventListener('load', updateDim, { once: true });
    });
  }

  function switchInspectorTab(tabName, detail, nfoHref) {
    state.activeInspectorTab = tabName;
    const panels = {
      nfo: document.getElementById('tab-panel-nfo'),
      artworks: document.getElementById('tab-panel-artworks'),
      json: document.getElementById('tab-panel-json'),
    };

    els.detailContent.querySelectorAll('[data-inspector-tab]').forEach((btn) => {
      const active = btn.dataset.inspectorTab === tabName;
      btn.setAttribute('aria-selected', String(active));
      btn.className = active
        ? 'rounded-full bg-cyanbrand px-4 py-1.5 text-xs font-semibold text-navy transition sm:text-sm'
        : 'rounded-full px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white sm:text-sm';
    });

    Object.entries(panels).forEach(([key, panel]) => {
      if (panel) panel.classList.toggle('hidden', key !== tabName);
    });

    const actions = document.getElementById('inspector-actions');
    if (!actions) return;

    if (tabName === 'nfo') {
      actions.innerHTML = `
        <button type="button" id="copy-xml-btn" class="rounded-full border border-white/15 bg-navy px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyanbrand/60 hover:text-cyanbrand">
          Copy XML
        </button>
        <a href="${escapeHTML(nfoHref)}" download class="rounded-full bg-cyanbrand/15 px-3.5 py-1.5 text-xs font-semibold text-cyanbrand transition hover:bg-cyanbrand/25">
          Download .nfo
        </a>
      `;
      const copyXmlBtn = document.getElementById('copy-xml-btn');
      if (copyXmlBtn) {
        copyXmlBtn.addEventListener('click', () => {
          copyToClipboard(detail.payload.nfo_xml || '', 'NFO XML copied!');
        });
      }
    } else if (tabName === 'json') {
      actions.innerHTML = `
        <button type="button" id="copy-json-btn" class="rounded-full border border-white/15 bg-navy px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyanbrand/60 hover:text-cyanbrand">
          Copy JSON
        </button>
      `;
      const copyJsonBtn = document.getElementById('copy-json-btn');
      if (copyJsonBtn) {
        copyJsonBtn.addEventListener('click', () => {
          copyToClipboard(JSON.stringify(detail.payload.media || {}, null, 2), 'JSON copied!');
        });
      }
    } else {
      actions.innerHTML = '';
    }
  }

  function navigateToItem(id, provider, mediaType) {
    if (!id) return;
    window.location.hash = buildItemHash(id, provider, mediaType);
  }

  function route() {
    const rawHash = window.location.hash || '#/';
    const [routePath, queryString] = rawHash.replace(/^#/, '').split('?');
    const params = new URLSearchParams(queryString || '');

    if (routePath === '/item') {
      const id = params.get('id') || '';
      if (!id) {
        window.location.hash = '#/';
        return;
      }
      loadDetail(id, params.get('provider') || '', params.get('type') || '');
      return;
    }

    if (routePath === '/search') {
      const q = params.get('q') || '';
      if (!q) {
        window.location.hash = '#/';
        return;
      }
      loadSearch(q, params.get('provider') || '', params.get('type') || '');
      return;
    }

    loadExplore();
  }

  function initDialogFallback() {
    const dialog = els.providersDialog;
    if (!dialog) return;

    const openDialog = () => {
      if (!dialog.open) dialog.showModal();
    };
    els.navProviders.addEventListener('click', openDialog);
    els.navProvidersMobile.addEventListener('click', openDialog);
    els.providersDialogClose.addEventListener('click', () => dialog.close());

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }
  }

  function initEvents() {
    els.navExplore.addEventListener('click', () => {
      window.location.hash = '#/';
    });

    els.searchBackBtn.addEventListener('click', () => {
      window.location.hash = '#/';
    });

    els.omnibarInput.addEventListener('input', updateOmnibarMode);

    els.omnibarForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = els.omnibarInput.value.trim();
      const provider = els.omnibarProvider.value;
      const mediaType = els.omnibarType.value;
      if (!input) {
        showToast('Enter a title to search or paste a URL / ID to fetch.', 'warning');
        els.omnibarInput.focus();
        return;
      }
      if (isDirectFetchInput(input)) {
        window.location.hash = buildItemHash(input, provider, mediaType);
      } else {
        window.location.hash = buildSearchHash(input, provider, mediaType);
      }
    });

    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        navigateToItem(chip.dataset.id, chip.dataset.provider, chip.dataset.type);
      });
    });

    window.addEventListener('hashchange', route);
  }

  function init() {
    initDialogFallback();
    initEvents();
    loadProviders();
    route();
  }

  init();
})();
