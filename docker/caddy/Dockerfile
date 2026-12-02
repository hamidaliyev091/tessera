FROM caddy:2-builder-alpine AS builder

ENV GOTOOLCHAIN=auto

RUN xcaddy build --output /usr/bin/caddy \
    --with github.com/mholt/caddy-ratelimit \
    --with github.com/corazawaf/coraza-caddy/v2

FROM caddy:2-alpine

COPY --from=builder /usr/bin/caddy /tmp/caddy.raw

RUN cat /tmp/caddy.raw > /usr/bin/caddy && \
    rm -f /tmp/caddy.raw && \
    chmod 0755 /usr/bin/caddy && \
    addgroup -g 1000 -S caddy && \
    adduser -u 1000 -S -G caddy caddy && \
    mkdir -p /data /config /var/log/caddy /etc/caddy/waf && \
    chown -R 1000:1000 /data /config /var/log/caddy /etc/caddy/waf

USER 1000:1000
