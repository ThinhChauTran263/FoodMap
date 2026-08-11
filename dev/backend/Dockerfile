# Build Go backend thành image gọn (~15MB) — dùng khi chạy full stack bằng
# docker compose --profile full up, hoặc khi deploy.
FROM golang:1.23-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY . .
RUN go mod tidy && CGO_ENABLED=0 GOOS=linux go build -o /foodmap-api ./cmd/api

FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /foodmap-api /usr/local/bin/foodmap-api
EXPOSE 8080
CMD ["foodmap-api"]
