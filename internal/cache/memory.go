package cache

import (
	"context"
	"sort"
	"sync"
	"time"
)

type memEntry struct {
	data      []byte
	expiresAt time.Time
}

type MemoryStore struct {
	mu      sync.RWMutex
	entries map[string]memEntry
	scores  map[string]int64
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		entries: make(map[string]memEntry),
		scores:  make(map[string]int64),
	}
}

func (m *MemoryStore) Get(_ context.Context, key string) ([]byte, bool, error) {
	m.mu.RLock()
	entry, ok := m.entries[key]
	m.mu.RUnlock()

	if !ok {
		return nil, false, nil
	}

	if !entry.expiresAt.IsZero() && time.Now().After(entry.expiresAt) {
		m.mu.Lock()
		if current, exists := m.entries[key]; exists && !current.expiresAt.IsZero() && time.Now().After(current.expiresAt) {
			delete(m.entries, key)
		}
		m.mu.Unlock()
		return nil, false, nil
	}

	out := make([]byte, len(entry.data))
	copy(out, entry.data)
	return out, true, nil
}

func (m *MemoryStore) Set(_ context.Context, key string, value []byte, ttl time.Duration) error {
	cp := make([]byte, len(value))
	copy(cp, value)

	var exp time.Time
	if ttl > 0 {
		exp = time.Now().Add(ttl)
	}

	m.mu.Lock()
	m.entries[key] = memEntry{
		data:      cp,
		expiresAt: exp,
	}
	m.mu.Unlock()
	return nil
}

func (m *MemoryStore) IncrementScore(_ context.Context, key string) error {
	m.mu.Lock()
	m.scores[key]++
	m.mu.Unlock()
	return nil
}

func (m *MemoryStore) TopKeys(_ context.Context, limit int) ([]string, error) {
	if limit <= 0 {
		return nil, nil
	}

	type scoredKey struct {
		key   string
		score int64
	}

	m.mu.RLock()
	items := make([]scoredKey, 0, len(m.scores))
	for k, s := range m.scores {
		if s > 0 {
			items = append(items, scoredKey{key: k, score: s})
		}
	}
	m.mu.RUnlock()

	sort.Slice(items, func(i, j int) bool {
		if items[i].score != items[j].score {
			return items[i].score > items[j].score
		}
		return items[i].key < items[j].key
	})

	if len(items) > limit {
		items = items[:limit]
	}

	keys := make([]string, len(items))
	for i, it := range items {
		keys[i] = it.key
	}
	return keys, nil
}

func (m *MemoryStore) Backend() string {
	return "memory"
}

func (m *MemoryStore) Close() error {
	return nil
}
