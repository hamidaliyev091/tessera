import type {
  Invoice,
  Product,
  Review,
  UserPublic,
  WebhookConfig,
} from '@tessera/shared';

export interface ApiErrorPayload {
  error?: string;
  message?: string;
  reason?: string;
  allowed?: boolean;
}

export class ApiError extends Error {
  status: number;
  payload: ApiErrorPayload;

  constructor(status: number, message: string, payload: ApiErrorPayload = {}) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const payload = (typeof data === 'object' && data !== null ? data : {}) as ApiErrorPayload;
    const msg = payload.error || payload.message || payload.reason || `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, payload);
  }

  return data as T;
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export const authApi = {
  me: () => apiFetch<{ user: UserPublic }>('/api/auth/me'),
  login: (email: string, password: string) =>
    apiFetch<{ user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
};

export const catalogApi = {
  list: (q?: string, category?: string) => {
    const params = new URLSearchParams();
    if (q && q.trim()) params.set('q', q.trim());
    if (category && category !== 'All') params.set('category', category);
    const qs = params.toString();
    return apiFetch<{ products: Product[] }>(`/api/products${qs ? `?${qs}` : ''}`);
  },
  detail: (id: number) =>
    apiFetch<{ product: Product; reviews: Review[] }>(`/api/products/${id}`),
  addReview: (productId: number, rating: number, body: string) =>
    apiFetch<{ review: Review }>(`/api/products/${productId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating, body }),
    }),
};

export const orderApi = {
  checkout: (items: Array<{ productId: number; quantity: number }>, couponCode?: string) =>
    apiFetch<{ invoice: Invoice; walletCents: number }>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        items,
        couponCode: couponCode?.trim() ? couponCode.trim() : undefined,
      }),
    }),
  listInvoices: () => apiFetch<{ invoices: Invoice[] }>('/api/invoices'),
  getInvoice: (id: number) => apiFetch<{ invoice: Invoice }>(`/api/invoices/${id}`),
  getReceiptText: async (id: number): Promise<string> => {
    const res = await fetch(`/api/invoices/${id}/receipt`, {
      credentials: 'include',
    });
    const text = await res.text();
    if (!res.ok) {
      let payload: ApiErrorPayload = {};
      if (text) {
        try {
          const parsed: unknown = JSON.parse(text);
          if (typeof parsed === 'object' && parsed !== null) {
            payload = parsed as ApiErrorPayload;
          }
        } catch {
          payload = { message: text };
        }
      }
      const msg =
        payload.error || payload.message || payload.reason || `Request failed (${res.status})`;
      throw new ApiError(res.status, msg, payload);
    }
    return text;
  },
};

export const profileApi = {
  update: (payload: { displayName: string; bio: string }) =>
    apiFetch<{ user: UserPublic }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export interface WebhookTestResult {
  allowed: boolean;
  targetUrl: string;
  httpStatus?: number | null;
  responsePreview?: string;
  reason?: string;
  error?: string;
}

export const merchantApi = {
  getWebhook: () => apiFetch<{ webhook: WebhookConfig | null }>('/api/merchant/webhooks'),
  testWebhook: (targetUrl: string) =>
    apiFetch<WebhookTestResult>('/api/merchant/webhooks/test', {
      method: 'POST',
      body: JSON.stringify({ targetUrl }),
    }),
};

export interface AdminOverviewResponse {
  metrics: {
    userCount: number;
    productCount: number;
    invoiceCount: number;
    totalRevenueCents: number;
  };
  users: UserPublic[];
}

export const adminApi = {
  overview: () => apiFetch<AdminOverviewResponse>('/api/admin/overview'),
};
