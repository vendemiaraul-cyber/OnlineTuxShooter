FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod *.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /rooms .

FROM scratch
COPY --from=build /rooms /rooms
ENV PORT=80
EXPOSE 80
CMD ["/rooms"]
