package cache

import (
	"context"
	"testing"
	"time"
)

func TestMemoryStoreCacheAndTrending(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore()
	defer store.Close()

	if err := store.Set(ctx, "k1", []byte("v1"), 50*time.Millisecond); err != nil {
		t.Fatalf("Set k1: %v", err)
	}
	got, ok, err := store.Get(ctx, "k1")
	if err != nil || !ok || string(got) != "v1" {
		t.Fatalf("Get k1 = (%q, %v, %v), want (v1, true, nil)", string(got), ok, err)
	}

	time.Sleep(70 * time.Millisecond)
	if _, ok, err := store.Get(ctx, "k1"); err != nil || ok {
		t.Fatalf("Get expired k1 = (%v, %v), want (false, nil)", ok, err)
	}

	_ = store.IncrementScore(ctx, "b")
	_ = store.IncrementScore(ctx, "a")
	_ = store.IncrementScore(ctx, "a")
	_ = store.IncrementScore(ctx, "c")
	_ = store.IncrementScore(ctx, "c")
	_ = store.IncrementScore(ctx, "c")

	top, err := store.TopKeys(ctx, 2)
	if err != nil {
		t.Fatalf("TopKeys: %v", err)
	}
	if len(top) != 2 || top[0] != "c" || top[1] != "a" {
		t.Fatalf("TopKeys(2) = %v, want [c a]", top)
	}
}

func TestNewFallsBackToMemoryWhenRedisUnreachable(t *testing.T) {
	store := New(context.Background(), "redis://127.0.0.1:1")
	defer store.Close()

	if _, ok := store.(*MemoryStore); !ok {
		t.Fatalf("expected *MemoryStore fallback, got %T", store)
	}
}
