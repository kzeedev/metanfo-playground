package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/kzeedev/metanfo"
	"github.com/kzeedev/metanfo/nfo"
	"github.com/kzeedev/metanfo/provider/anilist"
	"github.com/kzeedev/metanfo/provider/filimo"
	"github.com/kzeedev/metanfo/provider/filmnet"
	"github.com/kzeedev/metanfo/provider/imdb"
	"github.com/kzeedev/metanfo/provider/namava"
	"github.com/kzeedev/metanfo/provider/sheyda"
	"github.com/kzeedev/metanfo/provider/tamashakhoneh"
	"github.com/kzeedev/metanfo/provider/telewebion"
	"github.com/kzeedev/metanfo/provider/tmdb"

	"github.com/kzeedev/metanfo-playground/internal/cache"
	"github.com/kzeedev/metanfo-playground/internal/config"
)

type ProviderInfo struct {
	Name           string `json:"name"`
	SupportsSearch bool   `json:"supports_search"`
	SupportsFetch  bool   `json:"supports_fetch"`
}

type FetchResult struct {
	ID         string         `json:"id"`
	Media      *metanfo.Media `json:"media"`
	NFOXML     string         `json:"nfo_xml"`
	CLICommand string         `json:"cli_command"`
	Provider   string         `json:"provider"`
}

type FeaturedItem struct {
	ID         string         `json:"id"`
	Provider   string         `json:"provider"`
	CLICommand string         `json:"cli_command"`
	Media      *metanfo.Media `json:"media"`
}

type FeaturedCategory struct {
	ID    string         `json:"id"`
	Title string         `json:"title"`
	Items []FeaturedItem `json:"items"`
}

type featuredSeed struct {
	ID        string
	Provider  string
	MediaType metanfo.MediaType
}

type featuredCategorySeed struct {
	ID    string
	Title string
	Items []featuredSeed
}

var defaultFeaturedSeeds = []featuredCategorySeed{
	{
		ID:    "movies_tv",
		Title: "Movies & TV",
		Items: []featuredSeed{
			{ID: "tt11126994", MediaType: metanfo.MediaTypeTVShow}, // Arcane
			{ID: "tt0816692", MediaType: metanfo.MediaTypeMovie},   // Interstellar
			{ID: "tt15239678", MediaType: metanfo.MediaTypeMovie},  // Dune: Part Two
			{ID: "tt0903747", MediaType: metanfo.MediaTypeTVShow},  // Breaking Bad
			{ID: "tt0133093", MediaType: metanfo.MediaTypeMovie},   // The Matrix
			{ID: "tt0468569", MediaType: metanfo.MediaTypeMovie},   // The Dark Knight
			{ID: "tt1375666", MediaType: metanfo.MediaTypeMovie},   // Inception
			{ID: "tt4574334", MediaType: metanfo.MediaTypeTVShow},  // Stranger Things
		},
	},
	{
		ID:    "anime",
		Title: "Anime",
		Items: []featuredSeed{
			{ID: "https://anilist.co/anime/16498", MediaType: metanfo.MediaTypeTVShow},  // Attack on Titan
			{ID: "https://anilist.co/anime/154587", MediaType: metanfo.MediaTypeTVShow}, // Frieren: Beyond Journey's End
			{ID: "https://anilist.co/anime/21519", MediaType: metanfo.MediaTypeMovie},   // Your Name.
			{ID: "https://anilist.co/anime/1535", MediaType: metanfo.MediaTypeTVShow},   // Death Note
			{ID: "https://anilist.co/anime/101922", MediaType: metanfo.MediaTypeTVShow}, // Demon Slayer
			{ID: "https://anilist.co/anime/5114", MediaType: metanfo.MediaTypeTVShow},   // Fullmetal Alchemist: Brotherhood
		},
	},
	{
		ID:    "iranian_vod",
		Title: "Iranian VODs",
		Items: []featuredSeed{
			{ID: "https://telewebion.ir/product/0xc847d4c", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://www.namava.ir/series/277479", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://www.filimo.com/m/NmKDT", MediaType: metanfo.MediaTypeMovie},
			{ID: "https://www.filimo.com/m/U2q6m", MediaType: metanfo.MediaTypeMovie},
			{ID: "https://www.filimo.com/m/94071", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://filmnet.ir/contents/scnA7yr", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://www.filimo.com/m/85436", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://www.namava.ir/series/195315-actor", MediaType: metanfo.MediaTypeTVShow},
			{ID: "https://www.filimo.com/m/3995", MediaType: metanfo.MediaTypeTVShow},
		},
	},
}

const (
	fetchKeyPrefix   = "metanfo:fetch:"
	featuredCacheKey = "metanfo:featured"
)

type MediaService struct {
	client        *metanfo.Client
	providers     []metanfo.Provider
	providerInfos []ProviderInfo
	directHTTP    *http.Client
	intlHTTP      *http.Client
	store         cache.Store
	cacheTTL      time.Duration
}

func NewMediaService(cfg config.Config) (*MediaService, error) {
	directClient := newHTTPClient(nil)
	intlClient := newHTTPClient(cfg.HTTPProxy)

	providers := make([]metanfo.Provider, 0, 9)

	if cfg.TMDBAPIKey != "" {
		tmdbProvider, err := tmdb.New(cfg.TMDBAPIKey, tmdb.WithHTTPClient(intlClient))
		if err != nil {
			return nil, fmt.Errorf("init tmdb provider: %w", err)
		}
		providers = append(providers, tmdbProvider)
	}

	providers = append(providers,
		imdb.New(imdb.WithHTTPClient(intlClient)),
		anilist.New(anilist.WithHTTPClient(intlClient)),
		filimo.New(filimo.WithHTTPClient(directClient)),
		namava.New(namava.WithHTTPClient(directClient)),
		filmnet.New(filmnet.WithHTTPClient(directClient)),
		sheyda.New(sheyda.WithHTTPClient(directClient)),
		telewebion.New(
			telewebion.WithHTTPClient(directClient),
			telewebion.WithLegacyCDNURL("https://gateway.telewebion.ir"),
		),
		tamashakhoneh.New(tamashakhoneh.WithHTTPClient(directClient)),
	)

	store := cache.New(context.Background(), cfg.RedisURL)
	return newMediaService(providers, directClient, intlClient, store, cfg.CacheTTL), nil
}

func NewMediaServiceWithProviders(providers []metanfo.Provider, cacheTTL time.Duration) *MediaService {
	directClient := newHTTPClient(nil)
	return newMediaService(providers, directClient, directClient, cache.NewMemoryStore(), cacheTTL)
}

func NewMediaServiceWithStore(providers []metanfo.Provider, store cache.Store, cacheTTL time.Duration) *MediaService {
	directClient := newHTTPClient(nil)
	if store == nil {
		store = cache.NewMemoryStore()
	}
	return newMediaService(providers, directClient, directClient, store, cacheTTL)
}

func newMediaService(providers []metanfo.Provider, directClient, intlClient *http.Client, store cache.Store, cacheTTL time.Duration) *MediaService {
	client := metanfo.New(
		metanfo.WithHTTPClient(directClient),
		metanfo.WithProvider(providers...),
	)

	infos := make([]ProviderInfo, 0, len(providers))
	for _, p := range providers {
		infos = append(infos, ProviderInfo{
			Name:           p.Name(),
			SupportsSearch: p.Name() != "telewebion",
			SupportsFetch:  p.Name() != "imdb",
		})
	}

	return &MediaService{
		client:        client,
		providers:     providers,
		providerInfos: infos,
		directHTTP:    directClient,
		intlHTTP:      intlClient,
		store:         store,
		cacheTTL:      cacheTTL,
	}
}

func (s *MediaService) CacheBackend() string {
	if s.store != nil {
		return s.store.Backend()
	}
	return "memory"
}

func (s *MediaService) Close() error {
	if s.store != nil {
		return s.store.Close()
	}
	return nil
}

func newHTTPClient(proxyURL *url.URL) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	if proxyURL != nil {
		transport.Proxy = http.ProxyURL(proxyURL)
	}
	return &http.Client{
		Transport: transport,
		Timeout:   20 * time.Second,
	}
}

func (s *MediaService) DirectHTTPClient() *http.Client {
	return s.directHTTP
}

func (s *MediaService) IntlHTTPClient() *http.Client {
	return s.intlHTTP
}

func (s *MediaService) Providers() []ProviderInfo {
	out := make([]ProviderInfo, len(s.providerInfos))
	copy(out, s.providerInfos)
	return out
}

func (s *MediaService) Search(ctx context.Context, query, providerName string, mediaType metanfo.MediaType) ([]metanfo.SearchResult, error) {
	query = strings.TrimSpace(query)
	providerName = strings.ToLower(strings.TrimSpace(providerName))

	if providerName != "" {
		return s.client.SearchFrom(ctx, providerName, query, mediaType)
	}
	return s.client.Search(ctx, query, mediaType)
}

func normalizeMediaType(mt metanfo.MediaType) metanfo.MediaType {
	return metanfo.MediaType(strings.ToLower(strings.TrimSpace(string(mt))))
}

func fetchCacheKey(providerName, id string, mediaType metanfo.MediaType) string {
	return fmt.Sprintf("%s%s|%s|%s",
		fetchKeyPrefix,
		strings.ToLower(strings.TrimSpace(providerName)),
		strings.TrimSpace(id),
		normalizeMediaType(mediaType),
	)
}

func canonicalFetchKey(res *FetchResult) string {
	var mt metanfo.MediaType
	if res.Media != nil {
		mt = res.Media.Type
	}
	return fetchCacheKey(res.Provider, res.ID, mt)
}

func (s *MediaService) getCachedFetch(ctx context.Context, key string) (*FetchResult, bool) {
	raw, ok, err := s.store.Get(ctx, key)
	if err != nil || !ok {
		return nil, false
	}
	var res FetchResult
	if err := json.Unmarshal(raw, &res); err != nil || res.Media == nil {
		return nil, false
	}
	return &res, true
}

func (s *MediaService) FetchAndTrack(ctx context.Context, id, providerName string, mediaType metanfo.MediaType) (*FetchResult, error) {
	res, err := s.Fetch(ctx, id, providerName, mediaType)
	if err != nil {
		return nil, err
	}
	if res != nil && res.Media != nil {
		_ = s.store.IncrementScore(ctx, canonicalFetchKey(res))
	}
	return res, nil
}

func (s *MediaService) Fetch(ctx context.Context, id, providerName string, mediaType metanfo.MediaType) (*FetchResult, error) {
	id = strings.TrimSpace(id)
	providerName = strings.ToLower(strings.TrimSpace(providerName))
	mediaType = normalizeMediaType(mediaType)

	cacheKey := fetchCacheKey(providerName, id, mediaType)
	if cached, ok := s.getCachedFetch(ctx, cacheKey); ok {
		return cached, nil
	}

	var (
		media *metanfo.Media
		err   error
	)
	if providerName != "" {
		media, err = s.client.FetchFrom(ctx, providerName, id, mediaType)
	} else {
		media, err = s.client.Fetch(ctx, id, mediaType)
	}
	if err != nil {
		return nil, err
	}

	nfoBytes, err := nfo.Marshal(media)
	if err != nil {
		return nil, fmt.Errorf("marshal nfo: %w", err)
	}

	resolvedProvider := s.resolveProviderName(providerName, id, media)
	result := &FetchResult{
		ID:         id,
		Media:      media,
		NFOXML:     string(nfoBytes),
		CLICommand: CLICommand(id, providerName, mediaType),
		Provider:   resolvedProvider,
	}

	if encoded, err := json.Marshal(result); err == nil {
		keys := map[string]struct{}{
			cacheKey:                 {},
			canonicalFetchKey(result): {},
		}
		if providerName == "" {
			if mediaType != metanfo.MediaTypeAny {
				keys[fetchCacheKey("", id, metanfo.MediaTypeAny)] = struct{}{}
			} else if media != nil && media.Type != metanfo.MediaTypeAny {
				keys[fetchCacheKey("", id, media.Type)] = struct{}{}
			}
			if resolvedProvider != "" {
				keys[fetchCacheKey(resolvedProvider, id, mediaType)] = struct{}{}
				if media != nil && media.Type != metanfo.MediaTypeAny {
					keys[fetchCacheKey(resolvedProvider, id, media.Type)] = struct{}{}
				}
			}
		} else if media != nil && media.Type != metanfo.MediaTypeAny && mediaType == metanfo.MediaTypeAny {
			keys[fetchCacheKey(providerName, id, media.Type)] = struct{}{}
		}
		for k := range keys {
			_ = s.store.Set(ctx, k, encoded, s.cacheTTL)
		}
	}

	return result, nil
}

func (s *MediaService) GetTrending(ctx context.Context, limit int) []FeaturedItem {
	if limit <= 0 {
		limit = 10
	}
	keys, err := s.store.TopKeys(ctx, limit)
	if err != nil || len(keys) == 0 {
		return nil
	}

	items := make([]FeaturedItem, 0, len(keys))
	for _, key := range keys {
		res, ok := s.getCachedFetch(ctx, key)
		if !ok || res.Media == nil {
			continue
		}
		items = append(items, FeaturedItem{
			ID:         res.ID,
			Provider:   res.Provider,
			CLICommand: res.CLICommand,
			Media:      res.Media,
		})
	}
	return items
}

func (s *MediaService) Featured(ctx context.Context) []FeaturedCategory {
	if raw, ok, err := s.store.Get(ctx, featuredCacheKey); err == nil && ok {
		var cached []FeaturedCategory
		if err := json.Unmarshal(raw, &cached); err == nil {
			return cached
		}
	}

	categories := make([]FeaturedCategory, len(defaultFeaturedSeeds))
	var wg sync.WaitGroup

	for ci, catSeed := range defaultFeaturedSeeds {
		categories[ci] = FeaturedCategory{
			ID:    catSeed.ID,
			Title: catSeed.Title,
			Items: make([]FeaturedItem, len(catSeed.Items)),
		}
		present := make([]bool, len(catSeed.Items))

		var catWG sync.WaitGroup
		for ii, seed := range catSeed.Items {
			catWG.Add(1)
			wg.Add(1)
			go func(catIdx, itemIdx int, itemSeed featuredSeed) {
				defer catWG.Done()
				defer wg.Done()

				itemCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
				defer cancel()

				res, err := s.Fetch(itemCtx, itemSeed.ID, itemSeed.Provider, itemSeed.MediaType)
				if err != nil || res == nil || res.Media == nil {
					return
				}

				categories[catIdx].Items[itemIdx] = FeaturedItem{
					ID:         itemSeed.ID,
					Provider:   res.Provider,
					CLICommand: res.CLICommand,
					Media:      res.Media,
				}
				present[itemIdx] = true
			}(ci, ii, seed)
		}

		wg.Add(1)
		go func(catIdx int, flags []bool) {
			defer wg.Done()
			catWG.Wait()
			filtered := make([]FeaturedItem, 0, len(flags))
			for i, ok := range flags {
				if ok {
					filtered = append(filtered, categories[catIdx].Items[i])
				}
			}
			categories[catIdx].Items = filtered
		}(ci, present)
	}

	wg.Wait()

	nonEmpty := false
	for _, cat := range categories {
		if len(cat.Items) > 0 {
			nonEmpty = true
			break
		}
	}
	if nonEmpty {
		if encoded, err := json.Marshal(categories); err == nil {
			_ = s.store.Set(ctx, featuredCacheKey, encoded, s.cacheTTL)
		}
	}
	return categories
}

func CLICommand(id, providerName string, mediaType metanfo.MediaType) string {
	var parts []string
	parts = append(parts, "metanfo", "fetch")
	if providerName != "" {
		parts = append(parts, "--provider", providerName)
	}
	if mediaType != metanfo.MediaTypeAny {
		parts = append(parts, "--type", string(mediaType))
	}
	parts = append(parts, fmt.Sprintf("%q", id))
	return strings.Join(parts, " ")
}

func (s *MediaService) resolveProviderName(explicitProvider, id string, media *metanfo.Media) string {
	if explicitProvider != "" {
		return explicitProvider
	}
	for _, p := range s.providers {
		if p.CanHandleID(id) {
			return p.Name()
		}
	}
	if media != nil {
		for _, p := range s.providers {
			if _, ok := media.IDs[p.Name()]; ok {
				return p.Name()
			}
		}
	}
	return ""
}
