package cache

import (
	"context"
	"log"
	"strings"
	"time"
)

type Store interface {
	Get(ctx context.Context, key string) ([]byte, bool, error)
	Set(ctx context.Context, key string, value []byte, ttl time.Duration) error
	IncrementScore(ctx context.Context, key string) error
	TopKeys(ctx context.Context, limit int) ([]string, error)
	Backend() string
	Close() error
}

func New(ctx context.Context, redisURL string) Store {
	redisURL = strings.TrimSpace(redisURL)
	if redisURL == "" {
		return NewMemoryStore()
	}

	store, err := NewRedisStore(ctx, redisURL)
	if err != nil {
		log.Printf("cache: redis unavailable (%v), falling back to in-memory cache", err)
		return NewMemoryStore()
	}

	log.Printf("cache: connected to redis store")
	return store
}
