package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"
)

type Config struct {
	Port       string
	TMDBAPIKey string
	CacheTTL   time.Duration
	HTTPProxy  *url.URL
	RedisURL   string
}

func Load() (Config, error) {
	cfg := Config{
		Port:       strings.TrimSpace(os.Getenv("PORT")),
		TMDBAPIKey: strings.TrimSpace(os.Getenv("TMDB_API_KEY")),
		CacheTTL:   time.Hour,
		RedisURL:   strings.TrimSpace(os.Getenv("REDIS_URL")),
	}

	if cfg.Port == "" {
		cfg.Port = "8080"
	}

	if rawTTL := strings.TrimSpace(os.Getenv("CACHE_TTL")); rawTTL != "" {
		d, err := time.ParseDuration(rawTTL)
		if err != nil || d <= 0 {
			return Config{}, fmt.Errorf("invalid CACHE_TTL %q: must be a positive duration", rawTTL)
		}
		cfg.CacheTTL = d
	}

	if rawProxy := strings.TrimSpace(os.Getenv("HTTP_PROXY")); rawProxy != "" {
		u, err := url.Parse(rawProxy)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "socks5") || u.Host == "" {
			return Config{}, fmt.Errorf("invalid HTTP_PROXY %q", rawProxy)
		}
		cfg.HTTPProxy = u
	}

	return cfg, nil
}
