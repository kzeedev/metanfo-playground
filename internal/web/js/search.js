(() => {
  'use strict';

  const ui = window.MetanfoUI;

  const els = {
    heading: document.getElementById('search-heading'),
    subheading: document.getElementById('search-subheading'),
    skeleton: document.getElementById('search-skeleton'),
    grid: document.getElementById('search-results-grid'),
    emptyState: document.getElementById('search-empty'),
    errorState: document.getElementById('search-error'),
    errorMsg: document.getElementById('search-error-msg'),
  };

  async function init() {
    const params = new URLSearchParams(window.location.search);
    const query = (params.get('q') || '').trim();
    const provider = (params.get('provider') || '').trim();
    const mediaType = (params.get('type') || '').trim();
    const lang = (params.get('lang') || ui.getPreferredLang()).trim();

    const input = document.getElementById('omnibar-input');
    const providerSelect = document.getElementById('omnibar-provider');
    const typeSelect = document.getElementById('omnibar-type');
    const langSelect = document.getElementById('omnibar-lang');
    if (input) input.value = query;
    if (providerSelect && provider) providerSelect.dataset.initialValue = provider;
    if (typeSelect && mediaType) typeSelect.value = mediaType;

    const providersPromise = ui.initCommon();

    if (langSelect && query) {
      langSelect.addEventListener('change', () => {
        window.location.href = ui.buildSearchUrl(query, provider, mediaType, langSelect.value);
      });
    }

    if (!query) {
      els.skeleton.classList.add('hidden');
      els.heading.textContent = 'Search Media';
      els.subheading.textContent = 'Enter a movie, TV show, or anime title in the search bar above.';
      els.emptyState.classList.remove('hidden');
      return;
    }

    document.title = `Search "${query}" — metanfo playground`;
    els.heading.textContent = `Results for "${query}"`;
    els.subheading.textContent = 'Searching registered providers...';

    try {
      const apiParams = new URLSearchParams();
      apiParams.set('q', query);
      if (provider) apiParams.set('provider', provider);
      if (mediaType) apiParams.set('type', mediaType);
      if (lang && lang !== 'en-US') apiParams.set('lang', lang);

      const [data, providers] = await Promise.all([
        ui.apiGet(`/api/search?${apiParams.toString()}`),
        providersPromise,
      ]);

      const results = Array.isArray(data.results) ? data.results : [];
      els.skeleton.classList.add('hidden');
      els.subheading.textContent = `${results.length} matching ${results.length === 1 ? 'item' : 'items'}`;

      if (!results.length) {
        els.emptyState.classList.remove('hidden');
        return;
      }

      els.grid.innerHTML = '';
      results.forEach((result) => {
        els.grid.appendChild(ui.createSearchCard(result, providers));
      });
      els.grid.classList.remove('hidden');
    } catch (err) {
      els.skeleton.classList.add('hidden');
      els.subheading.textContent = 'Search failed';
      els.errorMsg.textContent = err.message || 'An unexpected error occurred.';
      els.errorState.classList.remove('hidden');
    }
  }

  init();
})();
