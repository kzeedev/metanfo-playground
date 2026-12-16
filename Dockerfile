FROM golang:alpine AS builder

WORKDIR /src

ENV GOTOOLCHAIN=auto

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN BUILD_DATE=$(date -u +"%Y-%m-%d") && \
    CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w -X github.com/kzeedev/metanfo-playground/internal/buildinfo.BuildDate=${BUILD_DATE}" -o /out/metanfo-playground ./cmd/server

FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -H -u 10001 appuser

WORKDIR /app

COPY --from=builder /out/metanfo-playground /app/metanfo-playground

USER appuser

EXPOSE 8080

ENTRYPOINT ["/app/metanfo-playground"]
