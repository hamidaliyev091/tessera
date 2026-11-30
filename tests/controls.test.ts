import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const rawBaseUrl = process.env.BASE_URL;
const BASE_URL = (
  rawBaseUrl && /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl : 'https://localhost'
).replace(/\/+$/, '');
const GATE_KEY = process.env.DEMO_GATE_KEY || 'tessera-local-dev';
const MODE = (process.env.TEST_MODE || 'baseline') as 'baseline' | 'hardened';

interface ApiResponse<T = any> {
  status: number;
  headers: Headers;
  setCookies: string[];
  text: string;
  json: T | null;
}

function getSetCookies(headers: Headers): string[] {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === 'function') {
    return anyHeaders.getSetCookie();
  }
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

function extractCookiePair(setCookies: string[], cookieName = 'tessera_token'): string {
  for (const line of setCookies) {
    const firstPart = line.split(';')[0]?.trim() ?? '';
    if (firstPart.startsWith(`${cookieName}=`)) {
      return firstPart;
    }
  }
  return '';
}

async function apiRequest<T = any>(
  routePath: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    headers?: Record<string, string>;
    skipGate?: boolean;
  } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
  };

  if (!options.skipGate) {
    headers['X-Demo-Gate'] = GATE_KEY;
  }
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }

  let bodyInit: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyInit = JSON.stringify(options.body);
  }

  const res = await fetch(`${BASE_URL}${routePath}`, {
    method: options.method ?? 'GET',
    headers,
    body: bodyInit,
    redirect: 'manual',
  });

  const text = await res.text();
  let json: T | null = null;
  try {
    json = text ? (JSON.parse(text) as T) : null;
  } catch {
    json = null;
  }

  return {
    status: res.status,
    headers: res.headers,
    setCookies: getSetCookies(res.headers),
    text,
    json,
  };
}

async function loginAs(email: string, password: string) {
  const res = await apiRequest<{ user: { id: number; email: string; role: string; walletCents?: number } }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: { email, password },
    }
  );
  const tokenCookie = extractCookiePair(res.setCookies, 'tessera_token');
  return { res, tokenCookie };
}

function forgeAlgNoneJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.`;
}

describe(`Tessera Course Lab (${MODE} mode)`, () => {
  describe('Suite 0 — Edge Gate & Container Hygiene', () => {
    it('blocks GET / without X-Demo-Gate or tessera_gate cookie with 404', async () => {
      const res = await apiRequest('/', { skipGate: true });
      expect(res.status).toBe(404);
    });

    it('blocks GET /api/health without X-Demo-Gate or tessera_gate cookie with 404', async () => {
      const res = await apiRequest('/api/health', { skipGate: true });
      expect(res.status).toBe(404);
    });
  });

  describe('Suite A — Functional Storefront Smoke Tests', () => {
    let aliceCookie = '';
    let aliceInitialWallet = 0;

    it('serves storefront HTML at / and telemetry dashboard HTML at /telemetry/', async () => {
      const storefront = await apiRequest('/');
      expect(storefront.status).toBe(200);
      expect(storefront.text).toContain('Tessera');

      const telemetry = await apiRequest('/telemetry/');
      expect(telemetry.status).toBe(200);
      expect(telemetry.text).toContain('Tessera');
    });

    it('returns 200 on GET /api/health', async () => {
      const health = await apiRequest('/api/health');
      expect(health.status).toBe(200);
      expect(health.json?.status).toBe('ok');
    });

    it('returns matching products for GET /api/products?q=Token', async () => {
      const res = await apiRequest<{ products: Array<{ id: number; name: string }> }>('/api/products?q=Token');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.json?.products)).toBe(true);
      expect(res.json!.products.length).toBeGreaterThanOrEqual(1);
      expect(res.json!.products[0].name).toMatch(/Token/i);
    });

    it('logs in as alice@tessera.edu, sets tessera_token cookie, and resolves /api/auth/me', async () => {
      const { res, tokenCookie } = await loginAs('alice@tessera.edu', 'CourseLab!Alice2026');
      expect(res.status).toBe(200);
      expect(tokenCookie).toMatch(/^tessera_token=/);
      aliceCookie = tokenCookie;
      aliceInitialWallet = res.json?.user?.walletCents ?? 25000;

      const me = await apiRequest<{ user: { email: string; role: string } }>('/api/auth/me', {
        cookie: aliceCookie,
      });
      expect(me.status).toBe(200);
      expect(me.json?.user?.email).toBe('alice@tessera.edu');
    });

    it('creates a clean product review and includes it in GET /api/products/1', async () => {
      const createRes = await apiRequest('/api/products/1/reviews', {
        method: 'POST',
        cookie: aliceCookie,
        body: { rating: 5, body: 'Great lab hardware' },
      });
      expect(createRes.status).toBe(201);

      const detail = await apiRequest<{ reviews: Array<{ body: string; rating: number }> }>('/api/products/1');
      expect(detail.status).toBe(200);
      expect(detail.json?.reviews.some((r) => r.body === 'Great lab hardware' && r.rating === 5)).toBe(true);
    });

    it('updates displayName and bio via PATCH /api/profile', async () => {
      const patchRes = await apiRequest<{ user: { displayName: string; bio: string } }>('/api/profile', {
        method: 'PATCH',
        cookie: aliceCookie,
        body: { displayName: 'Alice C.', bio: 'Security student' },
      });
      expect(patchRes.status).toBe(200);
      expect(patchRes.json?.user?.displayName).toBe('Alice C.');
      expect(patchRes.json?.user?.bio).toBe('Security student');
    });

    it('completes checkout with WELCOME10, creates invoice, and decrements wallet', async () => {
      const checkout = await apiRequest<{ invoice: { id: number }; walletCents: number }>('/api/checkout', {
        method: 'POST',
        cookie: aliceCookie,
        body: { items: [{ productId: 1, quantity: 1 }], couponCode: 'WELCOME10' },
      });
      expect(checkout.status).toBe(201);
      expect(checkout.json?.invoice?.id).toBeGreaterThan(0);
      expect(checkout.json?.walletCents).toBeLessThan(aliceInitialWallet);
    });

    it('reads Alice invoice /api/invoices/1 and text receipt /api/invoices/1/receipt', async () => {
      const invoice = await apiRequest('/api/invoices/1', { cookie: aliceCookie });
      expect(invoice.status).toBe(200);

      const receipt = await apiRequest('/api/invoices/1/receipt', { cookie: aliceCookie });
      expect(receipt.status).toBe(200);
      expect(receipt.text.length).toBeGreaterThan(10);
    });

    it('exposes telemetry endpoints /api/telemetry/events and /api/telemetry/webhooks', async () => {
      const events = await apiRequest<{ events: unknown[] }>('/api/telemetry/events');
      expect(events.status).toBe(200);
      expect(Array.isArray(events.json?.events)).toBe(true);

      const webhooks = await apiRequest<{ deliveries: unknown[] }>('/api/telemetry/webhooks');
      expect(webhooks.status).toBe(200);
      expect(Array.isArray(webhooks.json?.deliveries)).toBe(true);
    });
  });

  describe('Suite B — Modules 01–09 State Assertions', () => {
    let aliceCookie = '';
    let aliceLoginSetCookies: string[] = [];
    let merchantCookie = '';
    let adminCookie = '';

    beforeAll(async () => {
      const aliceLogin = await loginAs('alice@tessera.edu', 'CourseLab!Alice2026');
      aliceCookie = aliceLogin.tokenCookie;
      aliceLoginSetCookies = aliceLogin.res.setCookies;

      const merchantLogin = await loginAs('merchant@tessera.edu', 'CourseLab!Merch2026');
      merchantCookie = merchantLogin.tokenCookie;

      const adminLogin = await loginAs('admin@tessera.edu', 'CourseLab!Admin2026');
      adminCookie = adminLogin.tokenCookie;
    });

    it('Module 02 — Parameterized SQL search query', async () => {
      const payload = encodeURIComponent("' OR '1'='1");
      const sqli = await apiRequest<{ products: unknown[] }>(`/api/products?q=${payload}`);
      expect(sqli.status).toBe(200);

      if (MODE === 'baseline') {
        expect(sqli.json!.products.length).toBeGreaterThanOrEqual(6);
      } else {
        expect(sqli.json!.products.length).toBe(0);
      }
    });

    it('Module 03 — Output encoding, CSP headers, and HttpOnly/SameSite/Secure cookies', async () => {
      const reviewItemPath = path.resolve(process.cwd(), 'packages/frontend/src/components/ReviewItem.tsx');
      const reviewItemSource = fs.readFileSync(reviewItemPath, 'utf8');
      const rootRes = await apiRequest('/');
      const csp = rootRes.headers.get('content-security-policy') ?? '';
      const tokenSetCookie =
        aliceLoginSetCookies.find((line) => line.split(';')[0]?.trim().startsWith('tessera_token=')) ?? '';

      if (MODE === 'baseline') {
        expect(reviewItemSource).toContain('dangerouslySetInnerHTML');
        expect(tokenSetCookie.toLowerCase()).not.toContain('httponly');
        expect(csp).not.toContain("script-src 'self'");
      } else {
        expect(reviewItemSource).not.toContain('dangerouslySetInnerHTML');
        expect(csp).toContain("script-src 'self'");
        expect(tokenSetCookie.toLowerCase()).toContain('httponly');
        expect(tokenSetCookie.toLowerCase()).toContain('samesite=lax');
        expect(tokenSetCookie.toLowerCase()).toContain('secure');
      }
    });

    it('Module 04 — Invoice ownership check', async () => {
      const res = await apiRequest('/api/invoices/2', { cookie: aliceCookie });

      if (MODE === 'baseline') {
        expect(res.status).toBe(200);
      } else {
        expect(res.status).toBe(403);
        const telemetry = await apiRequest<{ events: Array<{ eventType?: string; event_type?: string }> }>(
          '/api/telemetry/events'
        );
        expect(telemetry.status).toBe(200);
        const hasEvent = telemetry.json!.events.some(
          (ev) => (ev.eventType ?? ev.event_type) === 'ownership_violation'
        );
        expect(hasEvent).toBe(true);
      }
    });

    it('Module 05 — Outbound URL validation for merchant webhooks', async () => {
      if (MODE === 'baseline') {
        const res = await apiRequest<{ allowed: boolean; responsePreview?: string }>(
          '/api/merchant/webhooks/test',
          {
            method: 'POST',
            cookie: merchantCookie,
            body: { targetUrl: 'http://internal-api:9000/metadata' },
          }
        );
        expect(res.status).toBe(200);
        expect(res.json?.allowed).toBe(true);
      } else {
        const blockedTargets = [
          'http://internal-api:9000/metadata',
          'https://127.0.0.1',
          'https://169.254.169.254',
          'https://10.0.0.1',
          'https://[::1]',
        ];
        for (const targetUrl of blockedTargets) {
          const res = await apiRequest('/api/merchant/webhooks/test', {
            method: 'POST',
            cookie: merchantCookie,
            body: { targetUrl },
          });
          expect(res.status).toBe(403);
        }

        const webhooks = await apiRequest<{
          deliveries: Array<{
            eventType?: string;
            detail?: { targetUrl?: string; status?: string };
            detailJson?: { targetUrl?: string; status?: string };
            targetUrl?: string;
            allowed?: boolean;
          }>;
        }>('/api/telemetry/webhooks');
        expect(webhooks.status).toBe(200);
        const serialized = JSON.stringify(webhooks.json?.deliveries ?? []).toLowerCase();
        expect(serialized).toContain('blocked');
      }
    });

    it('Module 06 — Strict JWT verification and RBAC enforcement', async () => {
      const forgedAlgNone = forgeAlgNoneJwt({
        id: 1,
        email: 'alice@tessera.edu',
        role: 'admin',
      });
      const algNoneRes = await apiRequest('/api/admin/overview', {
        headers: { Authorization: `Bearer ${forgedAlgNone}` },
      });

      if (MODE === 'baseline') {
        expect(algNoneRes.status).toBe(200);
      } else {
        expect([401, 403]).toContain(algNoneRes.status);

        const wrongSecretToken = jwt.sign(
          { id: 4, email: 'admin@tessera.edu', role: 'admin' },
          'wrong-classroom-secret',
          { algorithm: 'HS256' }
        );
        const wrongSecretRes = await apiRequest('/api/admin/overview', {
          headers: { Authorization: `Bearer ${wrongSecretToken}` },
        });
        expect([401, 403]).toContain(wrongSecretRes.status);

        const customerRes = await apiRequest('/api/admin/overview', {
          cookie: aliceCookie,
        });
        expect([401, 403]).toContain(customerRes.status);

        const adminRes = await apiRequest('/api/admin/overview', {
          cookie: adminCookie,
        });
        expect(adminRes.status).toBe(200);
      }
    });

    it('Module 07 — Receipt path containment', async () => {
      const res = await apiRequest('/api/invoices/1/receipt?file=../../../package.json', {
        cookie: aliceCookie,
      });

      if (MODE === 'baseline') {
        expect(res.status).toBe(200);
        expect(res.text).toContain('tessera-course-lab');
      } else {
        expect(res.status).toBe(400);
      }
    });

    it('Module 08 — Profile DTO field allowlist', async () => {
      if (MODE === 'baseline') {
        const res = await apiRequest<{ user: { walletCents: number } }>('/api/profile', {
          method: 'PATCH',
          cookie: aliceCookie,
          body: { wallet_cents: 99999 },
        });
        expect(res.status).toBe(200);
        expect(res.json?.user?.walletCents).toBe(99999);
      } else {
        const roleRes = await apiRequest('/api/profile', {
          method: 'PATCH',
          cookie: aliceCookie,
          body: { role: 'admin' },
        });
        expect(roleRes.status).toBe(400);

        const walletRes = await apiRequest('/api/profile', {
          method: 'PATCH',
          cookie: aliceCookie,
          body: { wallet_cents: 99999 },
        });
        expect(walletRes.status).toBe(400);

        const telemetry = await apiRequest<{ events: Array<{ eventType?: string; event_type?: string }> }>(
          '/api/telemetry/events'
        );
        expect(telemetry.status).toBe(200);
        const hasEvent = telemetry.json!.events.some(
          (ev) => (ev.eventType ?? ev.event_type) === 'mass_assignment_blocked'
        );
        expect(hasEvent).toBe(true);
      }
    });

    it('Module 09 — Atomic checkout and positive integer quantities', async () => {
      const negRes = await apiRequest('/api/checkout', {
        method: 'POST',
        cookie: aliceCookie,
        body: { items: [{ productId: 1, quantity: -2 }] },
      });

      if (MODE === 'baseline') {
        expect(negRes.status).toBe(201);
      } else {
        expect(negRes.status).toBe(400);
      }

      const concurrentResponses = await Promise.all(
        Array.from({ length: 5 }, () =>
          apiRequest('/api/checkout', {
            method: 'POST',
            cookie: aliceCookie,
            body: { items: [{ productId: 1, quantity: 1 }], couponCode: 'SINGLEUSE50' },
          })
        )
      );
      const statuses = concurrentResponses.map((r) => r.status);

      if (MODE === 'baseline') {
        const successes = statuses.filter((s) => s === 201).length;
        expect(successes).toBeGreaterThan(1);
      } else {
        const createdCount = statuses.filter((s) => s === 201).length;
        const conflictCount = statuses.filter((s) => s === 409).length;
        expect(createdCount).toBe(1);
        expect(conflictCount).toBe(4);
      }
    });

    // Run login rate-limit burst last in Suite B so Caddy/Redis IP throttling does not block prior tests.
    it('Module 01 — Auth rate limiting on POST /api/auth/login', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email: 'bob@tessera.edu', password: `WrongPassword!${i}` },
        });
        statuses.push(res.status);
      }

      if (MODE === 'baseline') {
        expect(statuses.includes(429)).toBe(false);
      } else {
        expect(statuses.includes(429)).toBe(true);
        const telemetry = await apiRequest<{ events: Array<{ eventType?: string; event_type?: string }> }>(
          '/api/telemetry/events'
        );
        expect(telemetry.status).toBe(200);
        const hasRateLimitEvent = telemetry.json!.events.some(
          (ev) => (ev.eventType ?? ev.event_type) === 'rate_limit_exceeded'
        );
        expect(hasRateLimitEvent).toBe(true);
      }
    });
  });
});
