export type UserRole = 'customer' | 'merchant' | 'admin';

export interface UserPublic {
  id: number;
  email: string;
  role: UserRole;
  displayName: string;
  bio: string;
  walletCents: number;
  createdAt: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  imageUrl: string;
}

export interface Review {
  id: number;
  productId: number;
  userId: number;
  authorName: string;
  rating: number;
  body: string;
  createdAt: string;
}

export interface Invoice {
  id: number;
  userId: number;
  orderTotalCents: number;
  status: string;
  receiptFilename: string;
  createdAt: string;
}

export interface Coupon {
  code: string;
  discountCents: number;
  maxUses: number;
  usesCount: number;
  active: boolean;
}

export interface WebhookConfig {
  id: number;
  merchantId: number;
  targetUrl: string;
  lastStatus: number | null;
  updatedAt: string;
}

export interface SecurityEvent {
  id: number;
  ts: string;
  layer: 'edge' | 'auth' | 'api' | 'db' | 'egress' | string;
  eventType: string;
  httpStatus: number;
  actor: string;
  path: string;
  detail: Record<string, unknown>;
}

export interface WebhookDeliveryRecord {
  id: number;
  ts: string;
  actor: string;
  targetUrl: string;
  allowed: boolean;
  httpStatus: number | null;
  reason: string;
  responsePreview?: string;
}
