# build stage
FROM golang:1.26-alpine AS builder

WORKDIR /app

RUN apk add --no-cache git ca-certificates

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /app/bin/api ./cmd/api \
    && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /app/bin/seed ./cmd/seed

# runtime stage
FROM alpine:3.20

RUN apk add --no-cache tzdata ca-certificates \
    && addgroup -S appgroup \
    && adduser -S -G appgroup appuser

# enforce wib timezone inside container
ENV TZ=Asia/Jakarta

WORKDIR /app
COPY --from=builder /app/bin/api /app/api
COPY --from=builder /app/bin/seed /app/seed

USER appuser

EXPOSE 8080

CMD ["/app/api"]

