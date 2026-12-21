package handler

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/kzeedev/metanfo"
	"github.com/kzeedev/metanfo/provider/imdb"
	"github.com/kzeedev/metanfo/provider/telewebion"

	"github.com/kzeedev/metanfo-playground/internal/service"
	"github.com/kzeedev/metanfo-playground/internal/web"
)

type stubProvider struct {
	name       string
	items      map[string]*metanfo.Media
	fetchCount atomic.Int32
}

func (p *stubProvider) Name() string { return p.name }

func (p *stubProvider) CanHandleID(id string) bool {
	_, ok := p.items[id]
	return ok
}

func (p *stubProvider) Fetch(_ context.Context, id string, _ metanfo.MediaType) (*metanfo.Media, error) {
	p.fetchCount.Add(1)
	m, ok := p.items[id]
	if !ok {
		return nil, metanfo.ErrNotFound
	}
	return m, nil
}

func (p *stubProvider) Search(_ context.Context, _ string, _ metanfo.MediaType) ([]metanfo.SearchResult, error) {
	return nil, nil
}

func newTestApp(p metanfo.Provider) *fiber.App {
	svc := service.NewMediaServiceWithProviders([]metanfo.Provider{p}, time.Hour)
	app := fiber.New()
	api := NewAPI(svc)
	noopLimiter := func(c fiber.Ctx) error { return c.Next() }
	api.RegisterRoutes(app, noopLimiter)
	return app
}

func TestFetchAndNFOSharedCacheAndOriginalArtworkURLs(t *testing.T) {
	origPoster := "https://m.media-amazon.com/images/M/poster.jpg"
	origFanart := "https://m.media-amazon.com/images/M/fanart.jpg"
	origThumb := "https://m.media-amazon.com/images/M/actor.jpg"

	provider := &stubProvider{
		name: "imdb",
		items: map[string]*metanfo.Media{
			"tt0133093": {
				IDs:   map[string]string{"imdb": "tt0133093"},
				Type:  metanfo.MediaTypeMovie,
				Title: "The Matrix",
				Year:  1999,
				Plot:  "A computer hacker learns about the true nature of reality.",
				Cast: []metanfo.Person{
					{Name: "Keanu Reeves", Role: "Neo", Thumb: origThumb},
				},
				Artworks: metanfo.Artworks{
					Poster: origPoster,
					Fanart: origFanart,
				},
			},
			"tt0903747": {
				IDs:   map[string]string{"imdb": "tt0903747"},
				Type:  metanfo.MediaTypeTVShow,
				Title: "Breaking Bad",
				Year:  2008,
				Artworks: metanfo.Artworks{
					Poster: origPoster,
				},
			},
		},
	}

	app := newTestApp(provider)

	fetchReq := httptest.NewRequest(http.MethodGet, "/api/fetch?id=tt0133093", nil)
	fetchResp, err := app.Test(fetchReq)
	if err != nil {
		t.Fatalf("GET /api/fetch failed: %v", err)
	}
	defer fetchResp.Body.Close()

	if fetchResp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/fetch status = %d, want 200", fetchResp.StatusCode)
	}

	var payload fetchResponse
	if err := json.NewDecoder(fetchResp.Body).Decode(&payload); err != nil {
		t.Fatalf("decode /api/fetch JSON: %v", err)
	}

	if !strings.HasPrefix(payload.Media.Artworks.Poster, "/api/image?url=") {
		t.Errorf("JSON media poster = %q, want /api/image?url= prefix", payload.Media.Artworks.Poster)
	}
	if !strings.HasPrefix(payload.Media.Artworks.Fanart, "/api/image?url=") {
		t.Errorf("JSON media fanart = %q, want /api/image?url= prefix", payload.Media.Artworks.Fanart)
	}
	if len(payload.Media.Cast) != 1 || !strings.HasPrefix(payload.Media.Cast[0].Thumb, "/api/image?url=") {
		t.Errorf("JSON media cast thumb not proxied: %+v", payload.Media.Cast)
	}

	if strings.Contains(payload.NFOXML, "/api/image?url=") {
		t.Errorf("nfo_xml must not contain proxied image URLs:\n%s", payload.NFOXML)
	}
	for _, want := range []string{origPoster, origFanart, origThumb} {
		if !strings.Contains(payload.NFOXML, want) {
			t.Errorf("nfo_xml missing original artwork URL %q", want)
		}
	}

	nfoCases := []string{
		"/api/nfo?id=tt0133093",
		"/api/nfo?id=%20tt0133093%20&provider=%20IMDB%20&type=%20MOVIE%20",
	}
	for _, target := range nfoCases {
		nfoReq := httptest.NewRequest(http.MethodGet, target, nil)
		nfoResp, err := app.Test(nfoReq)
		if err != nil {
			t.Fatalf("GET %s failed: %v", target, err)
		}
		body, _ := io.ReadAll(nfoResp.Body)
		nfoResp.Body.Close()

		if nfoResp.StatusCode != http.StatusOK {
			t.Fatalf("GET %s status = %d, want 200", target, nfoResp.StatusCode)
		}
		if got := nfoResp.Header.Get("Content-Type"); got != "application/xml; charset=utf-8" {
			t.Errorf("GET %s Content-Type = %q, want application/xml; charset=utf-8", target, got)
		}
		if got := nfoResp.Header.Get("Content-Disposition"); got != `attachment; filename="movie.nfo"` {
			t.Errorf("GET %s Content-Disposition = %q, want attachment; filename=\"movie.nfo\"", target, got)
		}

		var parsed any
		if err := xml.Unmarshal(body, &parsed); err != nil {
			t.Errorf("GET %s returned invalid XML: %v", target, err)
		}
		xmlStr := string(body)
		if xmlStr != payload.NFOXML {
			t.Errorf("GET %s XML does not match /api/fetch nfo_xml", target)
		}
		if strings.Contains(xmlStr, "/api/image?url=") {
			t.Errorf("GET %s XML contains proxied image URL", target)
		}
		for _, want := range []string{origPoster, origFanart, origThumb} {
			if !strings.Contains(xmlStr, want) {
				t.Errorf("GET %s XML missing original artwork URL %q", target, want)
			}
		}
	}

	if got := provider.fetchCount.Load(); got != 1 {
		t.Fatalf("upstream provider fetch count = %d, want 1 (expected cache hit)", got)
	}

	tvReq := httptest.NewRequest(http.MethodGet, "/api/nfo?id=tt0903747", nil)
	tvResp, err := app.Test(tvReq)
	if err != nil {
		t.Fatalf("GET /api/nfo tvshow failed: %v", err)
	}
	tvResp.Body.Close()

	if tvResp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/nfo tvshow status = %d, want 200", tvResp.StatusCode)
	}
	if got := tvResp.Header.Get("Content-Disposition"); got != `attachment; filename="tvshow.nfo"` {
		t.Errorf("tvshow Content-Disposition = %q, want attachment; filename=\"tvshow.nfo\"", got)
	}
}

func TestEmbeddedStaticAssetsServed(t *testing.T) {
	app := fiber.New()
	servePage := func(name string) fiber.Handler {
		data, err := fs.ReadFile(web.FS, name)
		if err != nil {
			t.Fatalf("read embedded page %s: %v", name, err)
		}
		return func(c fiber.Ctx) error {
			c.Set(fiber.HeaderContentType, "text/html; charset=utf-8")
			return c.Status(fiber.StatusOK).Send(data)
		}
	}

	app.Get("/", servePage("index.html"))
	app.Get("/title", servePage("detail.html"))
	app.Get("/detail", servePage("detail.html"))
	app.Get("/search", servePage("search.html"))
	app.Get("/*", static.New("", static.Config{
		FS:         web.FS,
		IndexNames: []string{"index.html"},
	}))

	paths := []string{
		"/",
		"/title",
		"/detail",
		"/search",
		"/styles.css",
		"/assets/logo.png",
		"/assets/social-preview.jpg",
		"/assets/social-preview.webp",
		"/js/common.js",
		"/js/home.js",
		"/js/detail.js",
		"/js/search.js",
	}
	for _, p := range paths {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("GET %s failed: %v", p, err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Errorf("GET %s status = %d, want 200", p, resp.StatusCode)
		}
	}
}

func TestIMDbFetchDisabledAndProviderCapabilities(t *testing.T) {
	svc := service.NewMediaServiceWithProviders([]metanfo.Provider{
		imdb.New(),
		telewebion.New(),
	}, time.Hour)
	app := fiber.New()
	api := NewAPI(svc)
	noopLimiter := func(c fiber.Ctx) error { return c.Next() }
	api.RegisterRoutes(app, noopLimiter)

	provReq := httptest.NewRequest(http.MethodGet, "/api/providers", nil)
	provResp, err := app.Test(provReq)
	if err != nil {
		t.Fatalf("GET /api/providers failed: %v", err)
	}
	defer provResp.Body.Close()

	var provPayload struct {
		Providers []service.ProviderInfo `json:"providers"`
	}
	if err := json.NewDecoder(provResp.Body).Decode(&provPayload); err != nil {
		t.Fatalf("decode /api/providers: %v", err)
	}

	byName := make(map[string]service.ProviderInfo, len(provPayload.Providers))
	for _, p := range provPayload.Providers {
		byName[p.Name] = p
	}
	if !byName["imdb"].SupportsSearch || byName["imdb"].SupportsFetch {
		t.Errorf("imdb capabilities = %+v, want supports_search=true supports_fetch=false", byName["imdb"])
	}
	if byName["telewebion"].SupportsSearch || !byName["telewebion"].SupportsFetch {
		t.Errorf("telewebion capabilities = %+v, want supports_search=false supports_fetch=true", byName["telewebion"])
	}

	fetchReq := httptest.NewRequest(http.MethodGet, "/api/fetch?id=tt0133093&provider=imdb", nil)
	fetchResp, err := app.Test(fetchReq)
	if err != nil {
		t.Fatalf("GET /api/fetch imdb failed: %v", err)
	}
	fetchResp.Body.Close()

	if fetchResp.StatusCode != http.StatusBadRequest {
		t.Fatalf("GET /api/fetch imdb status = %d, want 400", fetchResp.StatusCode)
	}
}

func TestTrendingNowZeroUpstreamAndHitTracking(t *testing.T) {
	provider := &stubProvider{
		name: "anilist",
		items: map[string]*metanfo.Media{
			"https://anilist.co/anime/16498": {
				IDs:   map[string]string{"anilist": "16498"},
				Type:  metanfo.MediaTypeTVShow,
				Title: "Attack on Titan",
				Year:  2013,
				Artworks: metanfo.Artworks{
					Poster: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/aot.jpg",
					Fanart: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/aot.jpg",
				},
			},
			"https://anilist.co/anime/21519": {
				IDs:   map[string]string{"anilist": "21519"},
				Type:  metanfo.MediaTypeMovie,
				Title: "Your Name.",
				Year:  2016,
				Artworks: metanfo.Artworks{
					Poster: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/yn.jpg",
				},
			},
		},
	}

	app := newTestApp(provider)

	// Fresh server: /api/trending is empty and /api/featured has no "trending" category.
	emptyTrendResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/trending", nil))
	if err != nil {
		t.Fatalf("GET /api/trending failed: %v", err)
	}
	var emptyTrend struct {
		Items []featuredItemResponse `json:"items"`
	}
	if err := json.NewDecoder(emptyTrendResp.Body).Decode(&emptyTrend); err != nil {
		t.Fatalf("decode empty /api/trending: %v", err)
	}
	emptyTrendResp.Body.Close()
	if len(emptyTrend.Items) != 0 {
		t.Fatalf("expected 0 trending items initially, got %d", len(emptyTrend.Items))
	}

	// /api/nfo must NOT increment trending score.
	nfoResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/nfo?id=https%3A%2F%2Fanilist.co%2Fanime%2F21519", nil))
	if err != nil {
		t.Fatalf("GET /api/nfo failed: %v", err)
	}
	nfoResp.Body.Close()

	afterNfoTrendResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/trending", nil))
	if err != nil {
		t.Fatalf("GET /api/trending after nfo failed: %v", err)
	}
	var afterNfoTrend struct {
		Items []featuredItemResponse `json:"items"`
	}
	_ = json.NewDecoder(afterNfoTrendResp.Body).Decode(&afterNfoTrend)
	afterNfoTrendResp.Body.Close()
	if len(afterNfoTrend.Items) != 0 {
		t.Fatalf("expected /api/nfo not to increment trending, got %d items", len(afterNfoTrend.Items))
	}

	// Call /api/fetch twice on Attack on Titan and once on Your Name.
	for _, target := range []string{
		"/api/fetch?id=https%3A%2F%2Fanilist.co%2Fanime%2F16498",
		"/api/fetch?id=https%3A%2F%2Fanilist.co%2Fanime%2F16498",
		"/api/fetch?id=https%3A%2F%2Fanilist.co%2Fanime%2F21519",
	} {
		resp, err := app.Test(httptest.NewRequest(http.MethodGet, target, nil))
		if err != nil {
			t.Fatalf("GET %s failed: %v", target, err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("GET %s status = %d, want 200", target, resp.StatusCode)
		}
	}

	// Upstream should have been called only twice total (once per unique title).
	if got := provider.fetchCount.Load(); got != 2 {
		t.Fatalf("upstream fetchCount = %d, want 2", got)
	}

	// /api/trending returns Attack on Titan first (2 hits) then Your Name. (1 hit), with zero upstream calls.
	trendResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/trending", nil))
	if err != nil {
		t.Fatalf("GET /api/trending failed: %v", err)
	}
	var trendPayload struct {
		Items []featuredItemResponse `json:"items"`
	}
	if err := json.NewDecoder(trendResp.Body).Decode(&trendPayload); err != nil {
		t.Fatalf("decode /api/trending: %v", err)
	}
	trendResp.Body.Close()

	if len(trendPayload.Items) != 2 {
		t.Fatalf("trending count = %d, want 2", len(trendPayload.Items))
	}
	if trendPayload.Items[0].Media.Title != "Attack on Titan" || trendPayload.Items[1].Media.Title != "Your Name." {
		t.Fatalf("trending order = [%q, %q], want [Attack on Titan, Your Name.]",
			trendPayload.Items[0].Media.Title, trendPayload.Items[1].Media.Title)
	}
	if !strings.HasPrefix(trendPayload.Items[0].Media.Artworks.Poster, "/api/image?url=") {
		t.Errorf("trending poster not proxied: %q", trendPayload.Items[0].Media.Artworks.Poster)
	}

	// /api/featured prepends "trending" ("Trending Now") at index 0.
	featResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/featured", nil))
	if err != nil {
		t.Fatalf("GET /api/featured failed: %v", err)
	}
	var featPayload struct {
		Categories []featuredCategoryResponse `json:"categories"`
	}
	if err := json.NewDecoder(featResp.Body).Decode(&featPayload); err != nil {
		t.Fatalf("decode /api/featured: %v", err)
	}
	featResp.Body.Close()

	if len(featPayload.Categories) == 0 || featPayload.Categories[0].ID != "trending" || featPayload.Categories[0].Title != "Trending Now" {
		t.Fatalf("expected first featured category to be trending/Trending Now, got %+v", featPayload.Categories)
	}
	if len(featPayload.Categories[0].Items) != 2 || featPayload.Categories[0].Items[0].Media.Title != "Attack on Titan" {
		t.Fatalf("unexpected trending items in /api/featured: %+v", featPayload.Categories[0].Items)
	}
	if got := provider.fetchCount.Load(); got != 2 {
		t.Fatalf("upstream fetchCount after trending/featured = %d, want 2 (zero upstream calls)", got)
	}
}

func TestHealthEndpoint(t *testing.T) {
	provider := &stubProvider{name: "anilist", items: map[string]*metanfo.Media{}}
	app := newTestApp(provider)

	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if err != nil {
		t.Fatalf("GET /api/health failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/health status = %d, want 200", resp.StatusCode)
	}

	var payload struct {
		Status         string `json:"status"`
		Cache          string `json:"cache"`
		MetanfoVersion string `json:"metanfo_version"`
		UpdatedAt      string `json:"updated_at"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		t.Fatalf("decode /api/health: %v", err)
	}
	if payload.Status != "ok" || payload.Cache != "memory" {
		t.Fatalf("GET /api/health = %+v, want {Status:ok Cache:memory}", payload)
	}
	if payload.MetanfoVersion == "" || payload.UpdatedAt == "" {
		t.Fatalf("GET /api/health missing build metadata: %+v", payload)
	}
	if got := provider.fetchCount.Load(); got != 0 {
		t.Fatalf("upstream fetchCount = %d, want 0", got)
	}
}

func TestBundleEndpointDownloadsZipWithNFOAndArtworks(t *testing.T) {
	// Minimal 1x1 JPEG bytes so http.DetectContentType / extension detection works cleanly.
	jpegHeader := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01}
	imgSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write(jpegHeader)
	}))
	defer imgSrv.Close()

	origPoster := imgSrv.URL + "/poster.jpg"
	origFanart := imgSrv.URL + "/fanart.jpg"
	origActor := imgSrv.URL + "/keanu.jpg"

	provider := &stubProvider{
		name: "tmdb",
		items: map[string]*metanfo.Media{
			"tt0133093": {
				IDs:   map[string]string{"imdb": "tt0133093"},
				Type:  metanfo.MediaTypeMovie,
				Title: "The Matrix",
				Year:  1999,
				Cast: []metanfo.Person{
					{Name: "Keanu Reeves", Role: "Neo", Thumb: origActor},
				},
				Artworks: metanfo.Artworks{
					Poster: origPoster,
					Fanart: origFanart,
				},
			},
		},
	}

	app := newTestApp(provider)

	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/bundle?id=tt0133093", nil))
	if err != nil {
		t.Fatalf("GET /api/bundle failed: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/bundle status = %d, want 200 (body=%s)", resp.StatusCode, string(body))
	}
	if got := resp.Header.Get("Content-Type"); got != "application/zip" {
		t.Errorf("Content-Type = %q, want application/zip", got)
	}
	if got := resp.Header.Get("Content-Disposition"); got != `attachment; filename="The Matrix (tt0133093).zip"` {
		t.Errorf("Content-Disposition = %q, want attachment; filename=\"The Matrix (tt0133093).zip\"", got)
	}

	zr, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatalf("open response zip: %v", err)
	}

	files := make(map[string]string, len(zr.File))
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatalf("open zip entry %s: %v", f.Name, err)
		}
		data, err := io.ReadAll(rc)
		rc.Close()
		if err != nil {
			t.Fatalf("read zip entry %s: %v", f.Name, err)
		}
		files[f.Name] = string(data)
	}

	nfoContent, ok := files["movie.nfo"]
	if !ok {
		t.Fatalf("zip missing movie.nfo; got files: %v", files)
	}
	if _, ok := files["poster.jpg"]; !ok {
		t.Errorf("zip missing poster.jpg")
	}
	if _, ok := files["fanart.jpg"]; !ok {
		t.Errorf("zip missing fanart.jpg")
	}
	hasActor := false
	for name := range files {
		if strings.HasPrefix(name, ".actors/") {
			hasActor = true
			break
		}
	}
	if !hasActor {
		t.Errorf("zip missing .actors/* entry")
	}
	if strings.Contains(nfoContent, imgSrv.URL) {
		t.Errorf("bundled movie.nfo should reference local paths, not %s", imgSrv.URL)
	}
	if !strings.Contains(nfoContent, "poster.jpg") || !strings.Contains(nfoContent, "fanart.jpg") {
		t.Errorf("bundled movie.nfo missing local artwork paths:\n%s", nfoContent)
	}

	// Verify /api/nfo still serves the unmutated original upstream URLs from cache.
	nfoResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/nfo?id=tt0133093", nil))
	if err != nil {
		t.Fatalf("GET /api/nfo failed: %v", err)
	}
	nfoBody, _ := io.ReadAll(nfoResp.Body)
	nfoResp.Body.Close()
	if !strings.Contains(string(nfoBody), origPoster) {
		t.Errorf("cached /api/nfo mutated after /api/bundle; missing %q", origPoster)
	}
}

func TestBundleContentDispositionNonEnglishWithID(t *testing.T) {
	m := &metanfo.Media{
		IDs:   map[string]string{"filimo": "NmKDT"},
		Type:  metanfo.MediaTypeMovie,
		Title: "جدایی نادر از سیمین",
	}
	got := buildBundleContentDisposition(m, "filimo", "https://www.filimo.com/m/NmKDT")
	want := `attachment; filename="metanfo-bundle (NmKDT).zip"; filename*=UTF-8''` + url.PathEscape("جدایی نادر از سیمین (NmKDT).zip")
	if got != want {
		t.Fatalf("Content-Disposition = %q, want %q", got, want)
	}
}

func TestImageProxyUpstream404Returns404(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	// Point static.telewebion.ir check via directProxyHTTP transport rewrite in test.
	provider := &stubProvider{name: "telewebion", items: map[string]*metanfo.Media{}}
	svc := service.NewMediaServiceWithProviders([]metanfo.Provider{provider}, time.Hour)
	app := fiber.New()
	api := NewAPI(svc)
	api.directProxyHTTP = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			cloned := req.Clone(req.Context())
			target, _ := url.Parse(srv.URL + req.URL.Path)
			cloned.URL = target
			cloned.Host = target.Host
			return http.DefaultTransport.RoundTrip(cloned)
		}),
	}
	noopLimiter := func(c fiber.Ctx) error { return c.Next() }
	api.RegisterRoutes(app, noopLimiter)

	req := httptest.NewRequest(http.MethodGet, "/api/image?url="+url.QueryEscape("https://static.telewebion.ir/missing.jpg"), nil)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("GET /api/image failed: %v", err)
	}
	resp.Body.Close()

	if resp.StatusCode != http.StatusNotFound {
		t.Fatalf("GET /api/image status = %d, want 404", resp.StatusCode)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestLanguageValidationCacheIsolationAndCLICommand(t *testing.T) {
	provider := &stubProvider{
		name: "tmdb",
		items: map[string]*metanfo.Media{
			"tt0133093": {
				IDs:   map[string]string{"imdb": "tt0133093"},
				Type:  metanfo.MediaTypeMovie,
				Title: "The Matrix",
				Year:  1999,
			},
		},
	}

	app := newTestApp(provider)

	// Invalid lang returns 400.
	badResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/fetch?id=tt0133093&lang=xx-INVALID", nil))
	if err != nil {
		t.Fatalf("GET /api/fetch invalid lang failed: %v", err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid lang status = %d, want 400", badResp.StatusCode)
	}

	// Fetch en-US (default) -> 1 upstream call, no --lang flag in CLI.
	enResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/fetch?id=tt0133093&lang=en-US", nil))
	if err != nil {
		t.Fatalf("GET /api/fetch en-US failed: %v", err)
	}
	var enPayload fetchResponse
	_ = json.NewDecoder(enResp.Body).Decode(&enPayload)
	enResp.Body.Close()
	if enResp.StatusCode != http.StatusOK {
		t.Fatalf("en-US status = %d, want 200", enResp.StatusCode)
	}
	if strings.Contains(enPayload.CLICommand, "--lang") {
		t.Errorf("default en-US CLI command should omit --lang: %q", enPayload.CLICommand)
	}

	// Fetch fa-IR -> 2nd upstream call (cache isolated by lang), includes --lang fa-IR.
	faResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/fetch?id=tt0133093&lang=FA-ir", nil))
	if err != nil {
		t.Fatalf("GET /api/fetch fa-IR failed: %v", err)
	}
	var faPayload fetchResponse
	_ = json.NewDecoder(faResp.Body).Decode(&faPayload)
	faResp.Body.Close()
	if faResp.StatusCode != http.StatusOK {
		t.Fatalf("fa-IR status = %d, want 200", faResp.StatusCode)
	}
	if !strings.Contains(faPayload.CLICommand, "--lang fa-IR") {
		t.Errorf("fa-IR CLI command = %q, want --lang fa-IR", faPayload.CLICommand)
	}

	// /api/nfo?id=tt0133093&lang=fa-IR hits cache (still 2 upstream calls).
	nfoResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/nfo?id=tt0133093&lang=fa-IR", nil))
	if err != nil {
		t.Fatalf("GET /api/nfo fa-IR failed: %v", err)
	}
	nfoResp.Body.Close()
	if nfoResp.StatusCode != http.StatusOK {
		t.Fatalf("nfo fa-IR status = %d, want 200", nfoResp.StatusCode)
	}
	if got := provider.fetchCount.Load(); got != 2 {
		t.Fatalf("upstream fetchCount = %d, want 2", got)
	}

	// /api/providers returns supported languages.
	provResp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/providers", nil))
	if err != nil {
		t.Fatalf("GET /api/providers failed: %v", err)
	}
	var provPayload struct {
		Languages []service.LanguageInfo `json:"languages"`
	}
	_ = json.NewDecoder(provResp.Body).Decode(&provPayload)
	provResp.Body.Close()
	if len(provPayload.Languages) != 8 {
		t.Fatalf("len(languages) = %d, want 8", len(provPayload.Languages))
	}
}
