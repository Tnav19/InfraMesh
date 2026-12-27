# Build from the repository root: docker build -f apps/api/Dockerfile -t inframesh-api .
FROM rust:1-slim-bookworm AS builder
WORKDIR /workspace
COPY Cargo.toml Cargo.lock ./
COPY apps/api ./apps/api
COPY crates ./crates
COPY migrations ./migrations
COPY scripts/provision-db-roles.sql ./scripts/
RUN cargo build --locked --release -p api

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=builder /workspace/target/release/api /usr/local/bin/inframesh-api
USER 65532
EXPOSE 8080
CMD ["/usr/local/bin/inframesh-api"]
