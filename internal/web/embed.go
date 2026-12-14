package web

import "embed"

//go:embed index.html detail.html search.html styles.css assets js
var FS embed.FS
