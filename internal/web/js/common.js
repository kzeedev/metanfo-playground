(() => {
  'use strict';

  let providersCache = null;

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

  const DEFAULT_LANG = 'en-US';
  const LANG_STORAGE_KEY = 'metanfo_lang';

  function getPreferredLang() {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved) return saved;
    } catch {
      // Ignore storage access errors
    }
    return DEFAULT_LANG;
  }

  function setPreferredLang(lang) {
    const val = (lang || '').trim() || DEFAULT_LANG;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, val);
    } catch {
      // Ignore storage access errors
    }
    return val;
  }

  function appendLangParam(params, lang) {
    const resolved = (lang || getPreferredLang() || DEFAULT_LANG).trim();
    if (resolved && resolved !== DEFAULT_LANG) {
      params.set('lang', resolved);
    }
  }

  function buildTitleUrl(id, provider, mediaType, lang) {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    appendLangParam(params, lang);
    return `/title?${params.toString()}`;
  }

  function buildSearchUrl(q, provider, mediaType, lang) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    appendLangParam(params, lang);
    return `/search?${params.toString()}`;
  }

  function buildNFOUrl(id, provider, mediaType, lang) {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    appendLangParam(params, lang);
    return `/api/nfo?${params.toString()}`;
  }

  function buildBundleUrl(id, provider, mediaType, lang) {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (provider) params.set('provider', provider);
    if (mediaType) params.set('type', mediaType);
    appendLangParam(params, lang);
    return `/api/bundle?${params.toString()}`;
  }

  function showToast(message, variant = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
      info: 'border-cyanbrand/40 bg-surface text-slate-100',
      success: 'border-emerald-500/40 bg-surface text-emerald-200',
      warning: 'border-amberbrand/50 bg-surface text-amber-200',
      error: 'border-rose-500/50 bg-surface text-rose-200',
    };

    const toast = document.createElement('div');
    toast.className = `toast-item pointer-events-auto flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl ${colors[variant] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);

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

  function createArtworkPlaceholder(title, compact = false) {
    const wrap = document.createElement('div');
    wrap.className = 'flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-surface to-navy p-4 text-center';
    wrap.innerHTML = `
      <svg class="${compact ? 'h-7 w-7' : 'h-10 w-10'} text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2"/>
        <path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>
      </svg>
      <span dir="auto" class="mt-2 line-clamp-2 text-xs font-medium text-slate-400">${escapeHTML(title || 'No artwork')}</span>
    `;
    return wrap;
  }

  function attachImageFallbacks(root) {
    if (!root) return;
    root.querySelectorAll('img[data-fallback]').forEach((img) => {
      if (img.dataset.fallbackBound === 'true') return;
      img.dataset.fallbackBound = 'true';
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
          parent.prepend(createArtworkPlaceholder(label, mode === 'compact'));
        }
      }, { once: true });
    });
  }

  function createFeaturedCard(item, isPortrait) {
    const m = item.media || {};
    const artworks = m.artworks || {};
    const imageSrc = isPortrait
      ? artworks.poster || artworks.fanart || ''
      : artworks.fanart || artworks.banner || artworks.poster || '';

    const link = document.createElement('a');
    link.href = buildTitleUrl(item.id, item.provider, m.type || '');
    link.className = `carousel-card group relative block shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition duration-300 hover:z-10 hover:scale-[1.03] hover:border-cyanbrand/50 hover:shadow-2xl hover:shadow-black/60 ${
      isPortrait ? 'aspect-[2/3] w-44 sm:w-48' : 'aspect-video w-72 sm:w-80'
    }`;

    if (imageSrc) {
      const img = document.createElement('img');
      img.src = imageSrc;
      img.alt = m.title || '';
      img.loading = 'lazy';
      img.dataset.fallback = 'compact';
      img.dataset.fallbackLabel = m.title || '';
      img.className = 'h-full w-full object-cover transition duration-500 group-hover:scale-105';
      link.appendChild(img);
    } else {
      link.appendChild(createArtworkPlaceholder(m.title, true));
    }

    const overlay = document.createElement('div');
    overlay.className = 'card-gradient-bottom pointer-events-none absolute inset-0';
    link.appendChild(overlay);

    if (item.provider) {
      const badgeWrap = document.createElement('div');
      badgeWrap.className = 'absolute right-2.5 top-2.5';
      badgeWrap.innerHTML = `<span class="rounded-full border border-white/15 bg-navy/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-200 backdrop-blur">${escapeHTML(item.provider)}</span>`;
      link.appendChild(badgeWrap);
    }

    const meta = document.createElement('div');
    meta.className = 'absolute inset-x-0 bottom-0 p-3.5';
    const metaBits = [];
    if (m.rating > 0) metaBits.push(`<span class="font-semibold text-amberbrand">★ ${m.rating.toFixed(1)}</span>`);
    if (m.year) metaBits.push(`<span>${escapeHTML(m.year)}</span>`);
    if (m.type) metaBits.push(`<span class="uppercase text-slate-400">${escapeHTML(m.type)}</span>`);
    meta.innerHTML = `
      <h3 dir="auto" class="line-clamp-1 text-sm font-bold text-white sm:text-base">${escapeHTML(m.title)}</h3>
      <div class="mt-1 flex items-center gap-2 text-xs text-slate-300">${metaBits.join('')}</div>
    `;
    link.appendChild(meta);

    attachImageFallbacks(link);
    return link;
  }

  function createSearchCard(result, providers) {
    const info = Array.isArray(providers)
      ? providers.find((p) => p.name === result.provider)
      : null;
    const fetchProvider = info && info.supports_fetch === false ? '' : result.provider;

    const link = document.createElement('a');
    link.href = buildTitleUrl(result.id, fetchProvider, result.media_type || '');
    link.className = 'group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-surface text-left transition duration-200 hover:-translate-y-1 hover:border-cyanbrand/50 hover:shadow-xl hover:shadow-black/50';

    const mediaBox = document.createElement('div');
    mediaBox.className = 'relative aspect-[2/3] w-full overflow-hidden bg-navy';
    if (result.poster_url) {
      const img = document.createElement('img');
      img.src = result.poster_url;
      img.alt = result.title || '';
      img.loading = 'lazy';
      img.dataset.fallback = 'compact';
      img.dataset.fallbackLabel = result.title || '';
      img.className = 'h-full w-full object-cover transition duration-300 group-hover:scale-105';
      mediaBox.appendChild(img);
    } else {
      mediaBox.appendChild(createArtworkPlaceholder(result.title, true));
    }

    const provBadge = document.createElement('span');
    provBadge.className = 'absolute right-2 top-2 rounded-full border border-white/15 bg-navy/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyanbrand backdrop-blur';
    provBadge.textContent = result.provider || '';
    mediaBox.appendChild(provBadge);
    link.appendChild(mediaBox);

    const body = document.createElement('div');
    body.className = 'flex flex-1 flex-col justify-between p-3';
    body.innerHTML = `
      <h3 dir="auto" class="line-clamp-2 text-sm font-semibold text-slate-100 group-hover:text-cyanbrand">${escapeHTML(result.title)}</h3>
      <div class="mt-2 flex items-center justify-between text-xs text-slate-400">
        <span>${result.year ? escapeHTML(result.year) : '—'}</span>
        ${
          result.media_type
            ? `<span class="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] uppercase text-slate-300">${escapeHTML(result.media_type)}</span>`
            : ''
        }
      </div>
    `;
    link.appendChild(body);

    attachImageFallbacks(link);
    return link;
  }

  function updateOmnibarMode() {
    const input = document.getElementById('omnibar-input');
    const providerSelect = document.getElementById('omnibar-provider');
    const submitLabel = document.getElementById('omnibar-submit-label');
    const modeBadge = document.getElementById('omnibar-mode-badge');
    if (!input || !providerSelect || !submitLabel || !modeBadge) return;

    const direct = isDirectFetchInput(input.value);
    submitLabel.textContent = direct ? 'Fetch' : 'Search';
    modeBadge.textContent = direct ? 'Direct fetch mode' : 'Search mode';
    modeBadge.className = direct
      ? 'rounded-full bg-cyanbrand/15 px-2 py-0.5 text-[11px] font-medium text-cyanbrand'
      : 'rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-400';

    Array.from(providerSelect.options).forEach((opt) => {
      if (!opt.value) return;
      const supportsSearch = opt.dataset.supportsSearch !== 'false';
      const supportsFetch = opt.dataset.supportsFetch !== 'false';
      opt.disabled = direct ? !supportsFetch : !supportsSearch;
      if (opt.disabled && opt.selected) {
        providerSelect.value = '';
      }
    });
  }

  async function loadProviders() {
    if (providersCache) return providersCache;
    try {
      const data = await apiGet('/api/providers');
      providersCache = Array.isArray(data.providers) ? data.providers : [];
      populateProviderUI(providersCache);
      return providersCache;
    } catch (err) {
      showToast(`Could not load providers: ${err.message}`, 'error');
      return [];
    }
  }

  function populateProviderUI(providers) {
    const select = document.getElementById('omnibar-provider');
    if (select) {
      const desired = select.dataset.initialValue || select.value || '';
      select.innerHTML = '<option value="">Auto</option>';
      providers.forEach((p) => {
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
        select.appendChild(opt);
      });
      if (desired) {
        select.value = desired;
        delete select.dataset.initialValue;
      }
      updateOmnibarMode();
    }

    const dialogList = document.getElementById('providers-dialog-list');
    if (dialogList) {
      if (!providers.length) {
        dialogList.innerHTML = '<p class="text-sm text-slate-400">No providers registered.</p>';
        return;
      }
      dialogList.innerHTML = providers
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
  }

  function initProvidersDialog() {
    const dialog = document.getElementById('providers-dialog');
    const openBtn = document.getElementById('nav-providers');
    const openMobileBtn = document.getElementById('nav-providers-mobile');
    const closeBtn = document.getElementById('providers-dialog-close');
    if (!dialog) return;

    const openDialog = () => {
      if (!dialog.open) dialog.showModal();
    };
    if (openBtn) openBtn.addEventListener('click', openDialog);
    if (openMobileBtn) openMobileBtn.addEventListener('click', openDialog);
    if (closeBtn) closeBtn.addEventListener('click', () => dialog.close());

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

  function initOmnibar() {
    const form = document.getElementById('omnibar-form');
    const input = document.getElementById('omnibar-input');
    const providerSelect = document.getElementById('omnibar-provider');
    const typeSelect = document.getElementById('omnibar-type');
    const langSelect = document.getElementById('omnibar-lang');
    if (!form || !input) return;

    if (langSelect) {
      const urlLang = new URLSearchParams(window.location.search).get('lang');
      const initialLang = urlLang || getPreferredLang();
      if (Array.from(langSelect.options).some((o) => o.value === initialLang)) {
        langSelect.value = initialLang;
      }
      if (urlLang) {
        setPreferredLang(langSelect.value);
      }
      langSelect.addEventListener('change', () => {
        setPreferredLang(langSelect.value);
      });
    }

    input.addEventListener('input', updateOmnibarMode);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = input.value.trim();
      const provider = providerSelect ? providerSelect.value : '';
      const mediaType = typeSelect ? typeSelect.value : '';
      const lang = langSelect ? langSelect.value : getPreferredLang();
      if (!raw) {
        showToast('Enter a title to search or paste a URL / ID to fetch.', 'warning');
        input.focus();
        return;
      }
      if (isDirectFetchInput(raw)) {
        window.location.href = buildTitleUrl(raw, provider, mediaType, lang);
      } else {
        window.location.href = buildSearchUrl(raw, provider, mediaType, lang);
      }
    });
  }

  async function loadHeaderMetadata() {
    const versionEl = document.getElementById('header-metanfo-version');
    const updatedEl = document.getElementById('header-updated-at');
    if (!versionEl && !updatedEl) return;

    try {
      const resp = await fetch('/api/health', { headers: { Accept: 'application/json' } });
      if (!resp.ok) return;
      const data = await resp.json();
      if (versionEl && data.metanfo_version) {
        versionEl.textContent = `metanfo ${data.metanfo_version}`;
        versionEl.classList.remove('hidden');
        versionEl.classList.add('hidden', 'lg:inline-flex', 'items-center');
      }
      if (updatedEl && data.updated_at) {
        updatedEl.textContent = `Updated ${data.updated_at}`;
        updatedEl.classList.remove('hidden');
        updatedEl.classList.add('hidden', 'lg:inline-flex', 'items-center');
      }
    } catch {
      // Non-blocking metadata fetch
    }
  }

  function initCommon() {
    initProvidersDialog();
    initOmnibar();
    loadHeaderMetadata();
    return loadProviders();
  }

  window.MetanfoUI = {
    escapeHTML,
    isDirectFetchInput,
    formatRuntime,
    formatVotes,
    getInitials,
    getPreferredLang,
    setPreferredLang,
    buildTitleUrl,
    buildSearchUrl,
    buildNFOUrl,
    buildBundleUrl,
    showToast,
    copyToClipboard,
    apiGet,
    createArtworkPlaceholder,
    attachImageFallbacks,
    createFeaturedCard,
    createSearchCard,
    updateOmnibarMode,
    loadProviders,
    initCommon,
  };
})();
