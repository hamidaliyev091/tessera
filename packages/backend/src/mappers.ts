import type {
  Invoice,
  Product,
  Review,
  UserPublic,
  UserRole,
  WebhookConfig,
} from '@tessera/shared';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  role: UserRole;
  display_name: string;
  bio: string;
  wallet_cents: number;
  created_at: Date | string;
}

export function toUserPublic(row: UserRow): UserPublic {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    displayName: row.display_name,
    bio: row.bio,
    walletCents: row.wallet_cents,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function toProduct(row: Record<string, unknown>): Product {
  return {
    id: Number(row.id),
    sku: String(row.sku),
    name: String(row.name),
    category: String(row.category),
    description: String(row.description),
    priceCents: Number(row.price_cents),
    stock: Number(row.stock),
    imageUrl: String(row.image_url),
  };
}

export function toReview(row: Record<string, unknown>): Review {
  return {
    id: Number(row.id),
    productId: Number(row.product_id),
    userId: Number(row.user_id),
    authorName: String(row.author_name ?? 'Customer'),
    rating: Number(row.rating),
    body: String(row.body),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export function toInvoice(row: Record<string, unknown>): Invoice {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    orderTotalCents: Number(row.order_total_cents),
    status: String(row.status),
    receiptFilename: String(row.receipt_filename),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export function toWebhookConfig(row: Record<string, unknown>): WebhookConfig {
  return {
    id: Number(row.id),
    merchantId: Number(row.merchant_id),
    targetUrl: String(row.target_url),
    lastStatus: row.last_status === null ? null : Number(row.last_status),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}
