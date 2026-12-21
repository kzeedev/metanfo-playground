(() => {
  'use strict';

  const ui = window.MetanfoUI;

  const els = {
    skeleton: document.getElementById('detail-skeleton'),
    errorBox: document.getElementById('detail-error'),
    errorMsg: document.getElementById('detail-error-msg'),
    content: document.getElementById('detail-content'),

    backBtn: document.getElementById('detail-back-btn'),
    backdrop: document.getElementById('detail-backdrop'),
    posterWrap: document.getElementById('detail-poster-wrap'),
    providerBadge: document.getElementById('detail-provider'),
    typeBadge: document.getElementById('detail-type'),
    clearLogo: document.getElementById('detail-clearlogo'),
    title: document.getElementById('detail-title'),
    originalTitle: document.getElementById('detail-original-title'),
    rating: document.getElementById('detail-rating'),
    year: document.getElementById('detail-year'),
    runtime: document.getElementById('detail-runtime'),
    countries: document.getElementById('detail-countries'),
    genres: document.getElementById('detail-genres'),
    directorsRow: document.getElementById('detail-directors-row'),
    directors: document.getElementById('detail-directors'),
    plot: document.getElementById('detail-plot'),

    downloadNfoLink: document.getElementById('detail-download-nfo'),
    copyCliBtn: document.getElementById('detail-copy-cli'),
    cliCode: document.getElementById('detail-cli-code'),
    jumpInspectorBtn: document.getElementById('detail-jump-inspector'),

    castSection: document.getElementById('detail-cast-section'),
    castList: document.getElementById('detail-cast-list'),

    inspectorSection: document.getElementById('inspector-section'),
    copyXmlBtn: document.getElementById('copy-xml-btn'),
    inspectorDownloadNfo: document.getElementById('inspector-download-nfo'),
    copyJsonBtn: document.getElementById('copy-json-btn'),
    nfoCodeBlock: document.getElementById('nfo-code-block'),
    jsonCodeBlock: document.getElementById('json-code-block'),
    artworksGrid: document.getElementById('artworks-grid'),
    artworksEmpty: document.getElementById('artworks-empty'),
  };

  let activeDetail = null;

  function showError(message) {
    els.skeleton.classList.add('hidden');
    els.content.classList.add('hidden');
    els.errorMsg.textContent = message;
    els.errorBox.classList.remove('hidden');
  }

  function renderCast(actors) {
    if (!Array.isArray(actors) || actors.length === 0) {
      els.castSection.classList.add('hidden');
      return;
    }

    els.castList.innerHTML = '';
    actors.slice(0, 20).forEach((actor) => {
      const card = document.createElement('div');
      card.className = 'flex w-24 shrink-0 flex-col items-center text-center sm:w-28';

      const avatar = document.createElement('div');
      avatar.className = 'flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-surface shadow-md sm:h-24 sm:w-24';

      if (actor.thumb) {
        const img = document.createElement('img');
        img.src = actor.thumb;
        img.alt = actor.name || '';
        img.loading = 'lazy';
        img.dataset.fallback = 'avatar';
        img.dataset.fallbackLabel = actor.name || '';
        img.className = 'h-full w-full object-cover';
        avatar.appendChild(img);
      } else {
        avatar.innerHTML = `<span class="text-sm font-semibold text-cyanbrand">${ui.escapeHTML(ui.getInitials(actor.name))}</span>`;
      }

      card.appendChild(avatar);

      const name = document.createElement('p');
      name.dir = 'auto';
      name.className = 'mt-2.5 line-clamp-2 text-xs font-semibold text-slate-100';
      name.textContent = actor.name || '';
      card.appendChild(name);

      if (actor.role) {
        const role = document.createElement('p');
        role.dir = 'auto';
        role.className = 'mt-0.5 line-clamp-1 text-[11px] text-slate-400';
        role.textContent = actor.role;
        card.appendChild(role);
      }

      els.castList.appendChild(card);
    });

    ui.attachImageFallbacks(els.castList);
    els.castSection.classList.remove('hidden');
  }

  function renderArtworks(artworks, title) {
    const entries = [
      { label: 'Poster', url: artworks.poster, aspect: 'aspect-[2/3]' },
      { label: 'Fanart', url: artworks.fanart, aspect: 'aspect-video' },
      { label: 'ClearLogo', url: artworks.clear_logo, aspect: 'aspect-video' },
      { label: 'Banner', url: artworks.banner, aspect: 'aspect-[3/1]' },
    ].filter((a) => Boolean(a.url));

    els.artworksGrid.innerHTML = '';
    if (!entries.length) {
      els.artworksGrid.classList.add('hidden');
      els.artworksEmpty.classList.remove('hidden');
      return;
    }

    els.artworksEmpty.classList.add('hidden');
    els.artworksGrid.classList.remove('hidden');

    entries.forEach((art) => {
      const card = document.createElement('div');
      card.className = 'flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-codebg';

      const preview = document.createElement('div');
      preview.className = `flex items-center justify-center h-full overflow-hidden bg-navy/80 p-3 ${art.aspect}`;

      const img = document.createElement('img');
      img.src = art.url;
      img.alt = `${title || ''} ${art.label}`.trim();
      img.loading = 'lazy';
      img.dataset.fallback = 'compact';
      img.dataset.fallbackLabel = art.label;
      img.className = 'max-h-full max-w-full rounded object-contain';
      preview.appendChild(img);
      card.appendChild(preview);

      const footer = document.createElement('div');
      footer.className = 'flex items-center justify-between border-t border-white/[0.08] px-4 py-3';

      const meta = document.createElement('div');
      const lbl = document.createElement('p');
      lbl.className = 'text-sm font-semibold text-slate-100';
      lbl.textContent = art.label;
      const resEl = document.createElement('p');
      resEl.className = 'text-xs text-slate-500';
      resEl.textContent = 'Loading dimensions...';
      meta.appendChild(lbl);
      meta.appendChild(resEl);

      const openLink = document.createElement('a');
      openLink.href = art.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.className = 'rounded-full border border-white/15 bg-surface px-3 py-1.5 text-xs font-medium text-cyanbrand transition hover:border-cyanbrand/60 hover:bg-cyanbrand/10';
      openLink.textContent = 'Open';

      footer.appendChild(meta);
      footer.appendChild(openLink);
      card.appendChild(footer);

      const updateDim = () => {
        if (img.naturalWidth && img.naturalHeight) {
          resEl.textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
        }
      };
      if (img.complete) updateDim();
      img.addEventListener('load', updateDim, { once: true });

      els.artworksGrid.appendChild(card);
    });

    ui.attachImageFallbacks(els.artworksGrid);
  }

  function switchTab(tabName) {
    const panels = {
      nfo: document.getElementById('tab-panel-nfo'),
      artworks: document.getElementById('tab-panel-artworks'),
      json: document.getElementById('tab-panel-json'),
    };

    document.querySelectorAll('[data-inspector-tab]').forEach((btn) => {
      const active = btn.dataset.inspectorTab === tabName;
      btn.setAttribute('aria-selected', String(active));
      btn.className = active
        ? 'rounded-full bg-cyanbrand px-4 py-1.5 text-xs font-semibold text-navy transition sm:text-sm'
        : 'rounded-full px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white sm:text-sm';
    });

    Object.entries(panels).forEach(([key, panel]) => {
      if (panel) panel.classList.toggle('hidden', key !== tabName);
    });

    els.copyXmlBtn.classList.toggle('hidden', tabName !== 'nfo');
    els.inspectorDownloadNfo.classList.toggle('hidden', tabName !== 'nfo');
    els.copyJsonBtn.classList.toggle('hidden', tabName !== 'json');
  }

  function populateDetail(id, provider, mediaType, lang, payload) {
    const m = payload.media || {};
    const artworks = m.artworks || {};
    const resolvedProvider = payload.provider || provider || '';
    const resolvedType = m.type || mediaType || '';
    const nfoHref = ui.buildNFOUrl(id, resolvedProvider, resolvedType, lang);
    const bundleHref = ui.buildBundleUrl(id, resolvedProvider, resolvedType, lang);

    activeDetail = {
      nfoXml: payload.nfo_xml || '',
      mediaJson: JSON.stringify(m, null, 2),
      cliCommand: payload.cli_command || '',
    };

    if (m.title) {
      document.title = `${m.title} — metanfo playground`;
    }

    const backdrop = artworks.fanart || artworks.banner || artworks.poster || '';
    if (backdrop) {
      els.backdrop.src = backdrop;
      els.backdrop.alt = m.title || '';
      els.backdrop.classList.remove('hidden');
    } else {
      els.backdrop.classList.add('hidden');
    }

    els.posterWrap.innerHTML = '';
    if (artworks.poster) {
      const posterImg = document.createElement('img');
      posterImg.src = artworks.poster;
      posterImg.alt = `${m.title || ''} poster`.trim();
      posterImg.dataset.fallback = 'poster';
      posterImg.dataset.fallbackLabel = m.title || '';
      posterImg.className = 'h-full w-full object-cover';
      els.posterWrap.appendChild(posterImg);
    } else {
      els.posterWrap.appendChild(ui.createArtworkPlaceholder(m.title));
    }

    els.providerBadge.textContent = resolvedProvider || 'metanfo';
    if (m.type) {
      els.typeBadge.textContent = m.type;
      els.typeBadge.classList.remove('hidden');
    } else {
      els.typeBadge.classList.add('hidden');
    }

    els.title.textContent = m.title || '';
    if (artworks.clear_logo) {
      els.clearLogo.src = artworks.clear_logo;
      els.clearLogo.alt = m.title || '';
      els.clearLogo.classList.remove('hidden');
      els.title.classList.add('hidden');
    } else {
      els.clearLogo.classList.add('hidden');
      els.title.classList.remove('hidden');
    }

    if (m.original_title && m.original_title !== m.title) {
      els.originalTitle.textContent = m.original_title;
      els.originalTitle.classList.remove('hidden');
    } else {
      els.originalTitle.classList.add('hidden');
    }

    if (m.rating > 0) {
      const votes = ui.formatVotes(m.votes);
      els.rating.innerHTML = `★ ${m.rating.toFixed(1)}${votes ? ` <span class="text-xs font-normal text-amber-200/80">(${ui.escapeHTML(votes)})</span>` : ''}`;
      els.rating.classList.remove('hidden');
    } else {
      els.rating.classList.add('hidden');
    }

    if (m.year) {
      els.year.textContent = String(m.year);
      els.year.classList.remove('hidden');
    } else {
      els.year.classList.add('hidden');
    }

    const runtime = ui.formatRuntime(m.runtime);
    if (runtime) {
      els.runtime.textContent = runtime;
      els.runtime.classList.remove('hidden');
    } else {
      els.runtime.classList.add('hidden');
    }

    const countries = Array.isArray(m.countries) ? m.countries : [];
    if (countries.length) {
      els.countries.textContent = countries.join(', ');
      els.countries.classList.remove('hidden');
    } else {
      els.countries.classList.add('hidden');
    }

    const genres = Array.isArray(m.genres) ? m.genres : [];
    els.genres.innerHTML = genres
      .map((g) => `<span class="rounded-full border border-white/10 bg-surface px-3 py-1 text-xs font-medium text-slate-200">${ui.escapeHTML(g)}</span>`)
      .join('');
    els.genres.classList.toggle('hidden', genres.length === 0);

    const directors = Array.isArray(m.directors) ? m.directors : [];
    if (directors.length) {
      els.directors.textContent = directors.join(', ');
      els.directorsRow.classList.remove('hidden');
    } else {
      els.directorsRow.classList.add('hidden');
    }

    if (m.plot) {
      els.plot.textContent = m.plot;
      els.plot.classList.remove('hidden');
    } else {
      els.plot.classList.add('hidden');
    }

    els.downloadNfoLink.href = bundleHref;
    els.inspectorDownloadNfo.href = nfoHref;
    els.cliCode.textContent = activeDetail.cliCommand;

    renderCast(m.cast);
    renderArtworks(artworks, m.title);

    els.nfoCodeBlock.textContent = activeDetail.nfoXml;
    els.jsonCodeBlock.textContent = activeDetail.mediaJson;
    if (window.hljs) {
      window.hljs.highlightElement(els.nfoCodeBlock);
      window.hljs.highlightElement(els.jsonCodeBlock);
    }

    ui.attachImageFallbacks(els.content);
    switchTab('nfo');

    els.skeleton.classList.add('hidden');
    els.errorBox.classList.add('hidden');
    els.content.classList.remove('hidden');
  }

  function initEvents() {
    if (els.backBtn) {
      els.backBtn.addEventListener('click', () => {
        if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
          window.history.back();
        } else {
          window.location.href = '/';
        }
      });
    }

    els.copyCliBtn.addEventListener('click', () => {
      if (activeDetail) ui.copyToClipboard(activeDetail.cliCommand, 'CLI command copied!');
    });

    els.jumpInspectorBtn.addEventListener('click', () => {
      switchTab('nfo');
      els.inspectorSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    els.copyXmlBtn.addEventListener('click', () => {
      if (activeDetail) ui.copyToClipboard(activeDetail.nfoXml, 'NFO XML copied!');
    });

    els.copyJsonBtn.addEventListener('click', () => {
      if (activeDetail) ui.copyToClipboard(activeDetail.mediaJson, 'JSON copied!');
    });

    const tabs = Array.from(document.querySelectorAll('[data-inspector-tab]'));
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => switchTab(tab.dataset.inspectorTab));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[nextIdx].focus();
        switchTab(tabs[nextIdx].dataset.inspectorTab);
      });
    });
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const id = (params.get('id') || '').trim();
    const provider = (params.get('provider') || '').trim();
    const mediaType = (params.get('type') || '').trim();
    const lang = (params.get('lang') || ui.getPreferredLang()).trim();

    const input = document.getElementById('omnibar-input');
    const providerSelect = document.getElementById('omnibar-provider');
    const typeSelect = document.getElementById('omnibar-type');
    const langSelect = document.getElementById('omnibar-lang');
    if (input && id) input.value = id;
    if (providerSelect && provider) providerSelect.dataset.initialValue = provider;
    if (typeSelect && mediaType) typeSelect.value = mediaType;

    ui.initCommon();
    initEvents();

    if (langSelect && id) {
      langSelect.addEventListener('change', () => {
        window.location.href = ui.buildTitleUrl(id, provider, mediaType, langSelect.value);
      });
    }

    if (!id) {
      showError("Missing required 'id' query parameter.");
      return;
    }

    try {
      const apiParams = new URLSearchParams();
      apiParams.set('id', id);
      if (provider) apiParams.set('provider', provider);
      if (mediaType) apiParams.set('type', mediaType);
      if (lang && lang !== 'en-US') apiParams.set('lang', lang);

      const data = await ui.apiGet(`/api/fetch?${apiParams.toString()}`);
      populateDetail(id, provider, mediaType, lang, data);
    } catch (err) {
      showError(err.message || 'Could not fetch metadata for this item.');
    }
  }

  init();
})();
