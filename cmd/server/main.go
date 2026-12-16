package main

import (
	"context"
	"io/fs"
	"log"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/gofiber/fiber/v3/middleware/logger"
	"github.com/gofiber/fiber/v3/middleware/recover"
	"github.com/gofiber/fiber/v3/middleware/static"
	"github.com/joho/godotenv"

	"github.com/kzeedev/metanfo-playground/internal/config"
	"github.com/kzeedev/metanfo-playground/internal/handler"
	"github.com/kzeedev/metanfo-playground/internal/service"
	"github.com/kzeedev/metanfo-playground/internal/web"
)

func main() {
	if err := godotenv.Load(); err != nil {
		log.Println("no .env file found")
	}

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	mediaSvc, err := service.NewMediaService(cfg)
	if err != nil {
		log.Fatalf("init media service: %v", err)
	}
	defer mediaSvc.Close()

	app := fiber.New(fiber.Config{
		AppName:      "metanfo-playground",
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 90 * time.Second,
		IdleTimeout:  60 * time.Second,
	})

	app.Use(recover.New())
	app.Use(logger.New())

	rateLimiter := limiter.New(limiter.Config{
		Max:        30,
		Expiration: time.Minute,
		LimitReached: func(c fiber.Ctx) error {
			return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
				"error": "rate limit exceeded, please try again shortly",
			})
		},
	})

	api := handler.NewAPI(mediaSvc)
	api.RegisterRoutes(app, rateLimiter)

	app.Get("/", servePage("index.html"))
	app.Get("/title", servePage("detail.html"))
	app.Get("/detail", servePage("detail.html"))
	app.Get("/search", servePage("search.html"))

	app.Get("/*", static.New("", static.Config{
		FS:         web.FS,
		IndexNames: []string{"index.html"},
	}))

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	addr := "0.0.0.0:" + cfg.Port
	log.Printf("starting metanfo-playground on %s", addr)

	if err := app.Listen(addr, fiber.ListenConfig{
		GracefulContext: ctx,
		ShutdownTimeout: 10 * time.Second,
	}); err != nil {
		log.Fatalf("server error: %v", err)
	}
}

func servePage(name string) fiber.Handler {
	data, err := fs.ReadFile(web.FS, name)
	if err != nil {
		log.Fatalf("read embedded page %s: %v", name, err)
	}
	htmlTemplate := string(data)
	return func(c fiber.Ctx) error {
		c.Set(fiber.HeaderContentType, "text/html; charset=utf-8")
		if base := requestBaseURL(c); base != "" {
			rendered := strings.ReplaceAll(htmlTemplate, `content="/assets/social-preview.jpg"`, `content="`+base+`/assets/social-preview.jpg"`)
			return c.Status(fiber.StatusOK).SendString(rendered)
		}
		return c.Status(fiber.StatusOK).Send(data)
	}
}

func requestBaseURL(c fiber.Ctx) string {
	host := strings.TrimSpace(strings.Split(c.Get("X-Forwarded-Host"), ",")[0])
	if host == "" {
		host = strings.TrimSpace(c.Host())
	}
	if host == "" {
		return ""
	}
	scheme := strings.TrimSpace(strings.Split(c.Get("X-Forwarded-Proto"), ",")[0])
	if scheme == "" {
		scheme = c.Protocol()
	}
	if scheme == "" {
		scheme = "https"
	}
	return scheme + "://" + host
}
