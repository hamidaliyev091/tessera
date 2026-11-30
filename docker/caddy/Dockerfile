FROM caddy:2.8-builder-alpine AS builder

RUN xcaddy build --output /usr/bin/caddy \
    --with github.com/mholt/caddy-ratelimit

FROM caddy:2.8-alpine

COPY --from=builder /usr/bin/caddy /tmp/caddy.raw

RUN cat /tmp/caddy.raw > /usr/bin/caddy && \
    rm -f /tmp/caddy.raw && \
    chmod 0755 /usr/bin/caddy && \
    addgroup -g 1000 -S caddy && \
    adduser -u 1000 -S -G caddy caddy && \
    mkdir -p /data /config && \
    chown -R 1000:1000 /data /config

USER 1000:1000
