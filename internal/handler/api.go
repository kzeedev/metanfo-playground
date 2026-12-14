package handler

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/kzeedev/metanfo"
	"github.com/kzeedev/metanfo/provider/imdb"
	"github.com/kzeedev/metanfo/provider/telewebion"

	"github.com/kzeedev/metanfo-playground/internal/service"
)

const (
	browserUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
	maxImageBytes    = 15 << 20
)

var intlImageDomains = []string{
	"image.tmdb.org",
	"tmdb.org",
	"m.media-amazon.com",
	"ia.media-imdb.com",
	"images-na.ssl-images-amazon.com",
	"s4.anilist.co",
	"anilist.co",
}

var iranianImageDomains = []string{
	"filimo.com",
	"aparat.com",
	"namava.ir",
	"filmnet.ir",
	"sheyda.tv",
	"telewebion.ir",
	"telewebion.com",
	"tamashakhoneh.ir",
	"tmk.ir",
}

type API struct {
	svc             *service.MediaService
	directProxyHTTP *http.Client
	intlProxyHTTP   *http.Client
}

func NewAPI(svc *service.MediaService) *API {
	return &API{
		svc:             svc,
		directProxyHTTP: newProxyClient(svc.DirectHTTPClient()),
		intlProxyHTTP:   newProxyClient(svc.IntlHTTPClient()),
	}
}

func newProxyClient(base *http.Client) *http.Client {
	return &http.Client{
		Transport: base.Transport,
		Timeout:   base.Timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return errors.New("stopped after 5 redirects")
			}
			if !isAllowedImageURL(req.URL) {
				return errors.New("redirect target host is not allowed")
			}
			return nil
		},
	}
}

func (a *API) RegisterRoutes(app *fiber.App, rateLimiter fiber.Handler) {
	api := app.Group("/api")
	api.Get("/health", a.Health)
	api.Get("/providers", a.Providers)
	api.Get("/featured", a.Featured)
	api.Get("/trending", a.Trending)
	api.Get("/search", rateLimiter, a.Search)
	api.Get("/fetch", rateLimiter, a.Fetch)
	api.Get("/nfo", a.NFO)
	api.Get("/image", a.ImageProxy)
}

type actorResponse struct {
	Name  string `json:"name"`
	Role  string `json:"role,omitempty"`
	Thumb string `json:"thumb,omitempty"`
}

type artworksResponse struct {
	Poster    string `json:"poster,omitempty"`
	Fanart    string `json:"fanart,omitempty"`
	ClearLogo string `json:"clear_logo,omitempty"`
	Banner    string `json:"banner,omitempty"`
}

type mediaResponse struct {
	IDs           map[string]string `json:"ids,omitempty"`
	Type          metanfo.MediaType `json:"type"`
	Title         string            `json:"title"`
	OriginalTitle string            `json:"original_title,omitempty"`
	Year          int               `json:"year,omitempty"`
	Plot          string            `json:"plot,omitempty"`
	Rating        float64           `json:"rating,omitempty"`
	Votes         int               `json:"votes,omitempty"`
	Runtime       int               `json:"runtime,omitempty"`
	Genres        []string          `json:"genres,omitempty"`
	Countries     []string          `json:"countries,omitempty"`
	Directors     []string          `json:"directors,omitempty"`
	Actors        []actorResponse   `json:"actors,omitempty"`
	Artworks      artworksResponse  `json:"artworks"`
}

type searchResultResponse struct {
	ID        string            `json:"id"`
	Title     string            `json:"title"`
	Year      int               `json:"year,omitempty"`
	MediaType metanfo.MediaType `json:"media_type"`
	PosterURL string            `json:"poster_url,omitempty"`
	Provider  string            `json:"provider"`
}

type fetchResponse struct {
	Media      mediaResponse `json:"media"`
	NFOXML     string        `json:"nfo_xml"`
	CLICommand string        `json:"cli_command"`
	Provider   string        `json:"provider"`
}

type featuredItemResponse struct {
	ID         string        `json:"id"`
	Provider   string        `json:"provider"`
	CLICommand string        `json:"cli_command"`
	Media      mediaResponse `json:"media"`
}

type featuredCategoryResponse struct {
	ID    string                 `json:"id"`
	Title string                 `json:"title"`
	Items []featuredItemResponse `json:"items"`
}

func (a *API) Health(c fiber.Ctx) error {
	return c.Status(fiber.StatusOK).JSON(fiber.Map{
		"status": "ok",
		"cache":  a.svc.CacheBackend(),
	})
}

func (a *API) Providers(c fiber.Ctx) error {
	return c.JSON(fiber.Map{
		"providers": a.svc.Providers(),
	})
}

func toFeaturedItemsResponse(items []service.FeaturedItem) []featuredItemResponse {
	out := make([]featuredItemResponse, 0, len(items))
	for _, item := range items {
		out = append(out, featuredItemResponse{
			ID:         item.ID,
			Provider:   item.Provider,
			CLICommand: item.CLICommand,
			Media:      toMediaResponse(item.Media),
		})
	}
	return out
}

func (a *API) Trending(c fiber.Ctx) error {
	trending := a.svc.GetTrending(c.Context(), 10)
	return c.JSON(fiber.Map{
		"items": toFeaturedItemsResponse(trending),
	})
}

func (a *API) Featured(c fiber.Ctx) error {
	cats := a.svc.Featured(c.Context())
	trending := a.svc.GetTrending(c.Context(), 10)

	resp := make([]featuredCategoryResponse, 0, len(cats)+1)
	if len(trending) > 0 {
		resp = append(resp, featuredCategoryResponse{
			ID:    "trending",
			Title: "Trending Now",
			Items: toFeaturedItemsResponse(trending),
		})
	}

	for _, cat := range cats {
		resp = append(resp, featuredCategoryResponse{
			ID:    cat.ID,
			Title: cat.Title,
			Items: toFeaturedItemsResponse(cat.Items),
		})
	}
	return c.JSON(fiber.Map{
		"categories": resp,
	})
}

func (a *API) Search(c fiber.Ctx) error {
	query := strings.TrimSpace(c.Query("q"))
	if query == "" {
		return writeError(c, fiber.StatusBadRequest, "query parameter 'q' is required")
	}

	mediaType, err := parseMediaType(c.Query("type"))
	if err != nil {
		return writeError(c, fiber.StatusBadRequest, err.Error())
	}

	providerName := strings.TrimSpace(c.Query("provider"))
	results, err := a.svc.Search(c.Context(), query, providerName, mediaType)
	if err != nil {
		return handleServiceError(c, err)
	}

	items := make([]searchResultResponse, 0, len(results))
	for _, r := range results {
		items = append(items, searchResultResponse{
			ID:        r.ID,
			Title:     r.Title,
			Year:      r.Year,
			MediaType: r.MediaType,
			PosterURL: proxyImageURL(r.PosterURL),
			Provider:  r.Provider,
		})
	}

	return c.JSON(fiber.Map{
		"query":   query,
		"results": items,
	})
}

func (a *API) Fetch(c fiber.Ctx) error {
	id := strings.TrimSpace(c.Query("id"))
	if id == "" {
		return writeError(c, fiber.StatusBadRequest, "query parameter 'id' is required")
	}

	mediaType, err := parseMediaType(c.Query("type"))
	if err != nil {
		return writeError(c, fiber.StatusBadRequest, err.Error())
	}

	providerName := strings.TrimSpace(c.Query("provider"))
	res, err := a.svc.FetchAndTrack(c.Context(), id, providerName, mediaType)
	if err != nil {
		return handleServiceError(c, err)
	}

	return c.JSON(fetchResponse{
		Media:      toMediaResponse(res.Media),
		NFOXML:     res.NFOXML,
		CLICommand: res.CLICommand,
		Provider:   res.Provider,
	})
}

func (a *API) NFO(c fiber.Ctx) error {
	id := strings.TrimSpace(c.Query("id"))
	if id == "" {
		return writeError(c, fiber.StatusBadRequest, "query parameter 'id' is required")
	}

	mediaType, err := parseMediaType(c.Query("type"))
	if err != nil {
		return writeError(c, fiber.StatusBadRequest, err.Error())
	}

	providerName := strings.TrimSpace(c.Query("provider"))
	res, err := a.svc.Fetch(c.Context(), id, providerName, mediaType)
	if err != nil {
		return handleServiceError(c, err)
	}

	filename := "movie.nfo"
	if res.Media != nil && res.Media.Type == metanfo.MediaTypeTVShow {
		filename = "tvshow.nfo"
	}

	c.Set(fiber.HeaderContentType, "application/xml; charset=utf-8")
	c.Set(fiber.HeaderContentDisposition, fmt.Sprintf(`attachment; filename="%s"`, filename))
	return c.Status(fiber.StatusOK).Send([]byte(res.NFOXML))
}

func (a *API) ImageProxy(c fiber.Ctx) error {
	rawURL := strings.TrimSpace(c.Query("url"))
	if rawURL == "" {
		return writeError(c, fiber.StatusBadRequest, "query parameter 'url' is required")
	}

	parsed, err := url.Parse(rawURL)
	if err != nil || !isAllowedImageURL(parsed) {
		return writeError(c, fiber.StatusForbidden, "image host is not allowed")
	}

	req, err := http.NewRequestWithContext(c.Context(), http.MethodGet, parsed.String(), nil)
	if err != nil {
		return writeError(c, fiber.StatusBadRequest, "invalid image url")
	}
	req.Header.Set("User-Agent", browserUserAgent)
	req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")

	client := a.directProxyHTTP
	if isInternationalHost(parsed.Hostname()) {
		client = a.intlProxyHTTP
	}

	resp, err := client.Do(req)
	if err != nil {
		return writeError(c, fiber.StatusBadGateway, "failed to fetch upstream image")
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return writeError(c, fiber.StatusBadGateway, fmt.Sprintf("upstream returned status %d", resp.StatusCode))
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, maxImageBytes+1))
	if err != nil {
		return writeError(c, fiber.StatusBadGateway, "failed to read upstream image")
	}
	if len(data) > maxImageBytes {
		return writeError(c, fiber.StatusBadGateway, "upstream image exceeds maximum allowed size")
	}

	contentType := resp.Header.Get("Content-Type")
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}

	c.Set(fiber.HeaderContentType, contentType)
	c.Set(fiber.HeaderCacheControl, "public, max-age=86400")
	return c.Send(data)
}

func toMediaResponse(m *metanfo.Media) mediaResponse {
	if m == nil {
		return mediaResponse{}
	}

	actors := make([]actorResponse, 0, len(m.Actors))
	for _, actor := range m.Actors {
		actors = append(actors, actorResponse{
			Name:  actor.Name,
			Role:  actor.Role,
			Thumb: proxyImageURL(actor.Thumb),
		})
	}

	ids := make(map[string]string, len(m.IDs))
	for k, v := range m.IDs {
		ids[k] = v
	}

	return mediaResponse{
		IDs:           ids,
		Type:          m.Type,
		Title:         m.Title,
		OriginalTitle: m.OriginalTitle,
		Year:          m.Year,
		Plot:          m.Plot,
		Rating:        m.Rating,
		Votes:         m.Votes,
		Runtime:       m.Runtime,
		Genres:        m.Genres,
		Countries:     m.Countries,
		Directors:     m.Directors,
		Actors:        actors,
		Artworks: artworksResponse{
			Poster:    proxyImageURL(m.Artworks.Poster),
			Fanart:    proxyImageURL(m.Artworks.Fanart),
			ClearLogo: proxyImageURL(m.Artworks.ClearLogo),
			Banner:    proxyImageURL(m.Artworks.Banner),
		},
	}
}

func proxyImageURL(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	parsed, err := url.Parse(raw)
	if err != nil || !isAllowedImageURL(parsed) {
		return raw
	}
	return "/api/image?url=" + url.QueryEscape(raw)
}

func isAllowedImageURL(u *url.URL) bool {
	if u == nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if host == "" {
		return false
	}
	return matchesDomainList(host, intlImageDomains) || matchesDomainList(host, iranianImageDomains)
}

func isInternationalHost(host string) bool {
	return matchesDomainList(strings.ToLower(host), intlImageDomains)
}

func matchesDomainList(host string, domains []string) bool {
	for _, domain := range domains {
		if host == domain || strings.HasSuffix(host, "."+domain) {
			return true
		}
	}
	return false
}

func parseMediaType(raw string) (metanfo.MediaType, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "":
		return metanfo.MediaTypeAny, nil
	case string(metanfo.MediaTypeMovie):
		return metanfo.MediaTypeMovie, nil
	case string(metanfo.MediaTypeTVShow):
		return metanfo.MediaTypeTVShow, nil
	default:
		return metanfo.MediaTypeAny, fmt.Errorf("invalid type %q: must be 'movie' or 'tvshow'", raw)
	}
}

func handleServiceError(c fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, metanfo.ErrNotFound):
		return writeError(c, fiber.StatusNotFound, err.Error())
	case errors.Is(err, metanfo.ErrProviderNotFound),
		errors.Is(err, metanfo.ErrUnsupportedID),
		errors.Is(err, metanfo.ErrUnsupportedMediaType),
		errors.Is(err, imdb.ErrFetchDisabled),
		errors.Is(err, telewebion.ErrSearchDisabled):
		return writeError(c, fiber.StatusBadRequest, err.Error())
	default:
		return writeError(c, fiber.StatusBadGateway, err.Error())
	}
}

func writeError(c fiber.Ctx, status int, msg string) error {
	return c.Status(status).JSON(fiber.Map{
		"error": msg,
	})
}
