package main

import (
	"context"
	"log"
	"os/signal"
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

	app := fiber.New(fiber.Config{
		AppName:      "metanfo-playground",
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second,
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

	app.Get("/*", static.New("", static.Config{
		FS:         web.FS,
		IndexNames: []string{"index.html"},
	}))

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	addr := ":" + cfg.Port
	log.Printf("starting metanfo-playground on %s", addr)

	if err := app.Listen(addr, fiber.ListenConfig{
		GracefulContext: ctx,
		ShutdownTimeout: 10 * time.Second,
	}); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
