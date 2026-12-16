package buildinfo

import (
	"runtime/debug"
	"strings"
	"sync"
)

var BuildDate = "dev"

type Info struct {
	MetanfoVersion string
	UpdatedAt      string
}

var (
	once       sync.Once
	cachedInfo Info
)

func Get() Info {
	once.Do(func() {
		cachedInfo = Info{
			MetanfoVersion: resolveMetanfoVersion(),
			UpdatedAt:      resolveUpdatedAt(),
		}
	})
	return cachedInfo
}

func resolveMetanfoVersion() string {
	info, ok := debug.ReadBuildInfo()
	if !ok || info == nil {
		return "dev"
	}
	for _, dep := range info.Deps {
		if strings.HasSuffix(dep.Path, "/metanfo") && strings.TrimSpace(dep.Version) != "" {
			return dep.Version
		}
	}
	return "dev"
}

func resolveUpdatedAt() string {
	v := strings.TrimSpace(BuildDate)
	if v == "" {
		return "dev"
	}
	return v
}
