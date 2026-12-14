package service

import (
	"context"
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

	"github.com/kzeedev/metanfo-playground/internal/config"
)

type ProviderInfo struct {
	Name           string `json:"name"`
	SupportsSearch bool   `json:"supports_search"`
	SupportsFetch  bool   `json:"supports_fetch"`
}

type FetchResult struct {
	Media      *metanfo.Media
	NFOXML     string
	CLICommand string
	Provider   string
}

type FeaturedItem struct {
	ID         string         `json:"id"`
	Provider   string         `json:"provider"`
	CLICommand string         `json:"cli_command"`
	Media      *metanfo.Media `json:"-"`
}

type FeaturedCategory struct {
	ID    string
	Title string
	Items []FeaturedItem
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

type cacheEntry[T any] struct {
	value     T
	expiresAt time.Time
}

type ttlCache[T any] struct {
	mu      sync.RWMutex
	ttl     time.Duration
	entries map[string]cacheEntry[T]
}

func newTTLCache[T any](ttl time.Duration) *ttlCache[T] {
	return &ttlCache[T]{
		ttl:     ttl,
		entries: make(map[string]cacheEntry[T]),
	}
}

func (c *ttlCache[T]) Get(key string) (T, bool) {
	c.mu.RLock()
	entry, ok := c.entries[key]
	c.mu.RUnlock()

	if !ok {
		var zero T
		return zero, false
	}
	if time.Now().After(entry.expiresAt) {
		c.mu.Lock()
		if current, exists := c.entries[key]; exists && time.Now().After(current.expiresAt) {
			delete(c.entries, key)
		}
		c.mu.Unlock()
		var zero T
		return zero, false
	}
	return entry.value, true
}

func (c *ttlCache[T]) Set(key string, value T) {
	c.mu.Lock()
	c.entries[key] = cacheEntry[T]{
		value:     value,
		expiresAt: time.Now().Add(c.ttl),
	}
	c.mu.Unlock()
}

type MediaService struct {
	client        *metanfo.Client
	providers     []metanfo.Provider
	providerInfos []ProviderInfo
	directHTTP    *http.Client
	intlHTTP      *http.Client
	fetchCache    *ttlCache[*FetchResult]
	featuredCache *ttlCache[[]FeaturedCategory]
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
		telewebion.New(telewebion.WithHTTPClient(directClient)),
		tamashakhoneh.New(tamashakhoneh.WithHTTPClient(directClient)),
	)

	return newMediaService(providers, directClient, intlClient, cfg.CacheTTL), nil
}

func NewMediaServiceWithProviders(providers []metanfo.Provider, cacheTTL time.Duration) *MediaService {
	directClient := newHTTPClient(nil)
	return newMediaService(providers, directClient, directClient, cacheTTL)
}

func newMediaService(providers []metanfo.Provider, directClient, intlClient *http.Client, cacheTTL time.Duration) *MediaService {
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
		fetchCache:    newTTLCache[*FetchResult](cacheTTL),
		featuredCache: newTTLCache[[]FeaturedCategory](cacheTTL),
	}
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
	return fmt.Sprintf("%s|%s|%s",
		strings.ToLower(strings.TrimSpace(providerName)),
		strings.TrimSpace(id),
		normalizeMediaType(mediaType),
	)
}

func (s *MediaService) Fetch(ctx context.Context, id, providerName string, mediaType metanfo.MediaType) (*FetchResult, error) {
	id = strings.TrimSpace(id)
	providerName = strings.ToLower(strings.TrimSpace(providerName))
	mediaType = normalizeMediaType(mediaType)

	cacheKey := fetchCacheKey(providerName, id, mediaType)
	if cached, ok := s.fetchCache.Get(cacheKey); ok {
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
		Media:      media,
		NFOXML:     string(nfoBytes),
		CLICommand: CLICommand(id, providerName, mediaType),
		Provider:   resolvedProvider,
	}

	s.fetchCache.Set(cacheKey, result)
	if providerName == "" {
		if mediaType != metanfo.MediaTypeAny {
			s.fetchCache.Set(fetchCacheKey("", id, metanfo.MediaTypeAny), result)
		} else if media != nil && media.Type != metanfo.MediaTypeAny {
			s.fetchCache.Set(fetchCacheKey("", id, media.Type), result)
		}
		if resolvedProvider != "" {
			s.fetchCache.Set(fetchCacheKey(resolvedProvider, id, mediaType), result)
			if media != nil && media.Type != metanfo.MediaTypeAny {
				s.fetchCache.Set(fetchCacheKey(resolvedProvider, id, media.Type), result)
			}
		}
	} else if media != nil && media.Type != metanfo.MediaTypeAny && mediaType == metanfo.MediaTypeAny {
		s.fetchCache.Set(fetchCacheKey(providerName, id, media.Type), result)
	}

	return result, nil
}

func (s *MediaService) Featured(ctx context.Context) []FeaturedCategory {
	const cacheKey = "featured"
	if cached, ok := s.featuredCache.Get(cacheKey); ok {
		return cached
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
		s.featuredCache.Set(cacheKey, categories)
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
