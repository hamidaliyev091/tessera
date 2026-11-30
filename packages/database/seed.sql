INSERT INTO users (id, email, password_hash, role, display_name, bio, wallet_cents) VALUES
  (1, 'alice@tessera.edu', '$2a$10$QLzgIOUnRnTlbQGtA6BzH.TdBoEQ.rPT2g8GJh2OM0mHI56fkxulS', 'customer', 'Alice Chen', 'Computer science undergraduate studying application security.', 25000),
  (2, 'bob@tessera.edu', '$2a$10$.Zp/ggtBAgu..Mz8LtUK5u6pRC/KeSjTkuAhqb6aa6zNXwgui0r9u', 'customer', 'Bob Patel', 'Electrical and systems engineering student.', 15000),
  (3, 'merchant@tessera.edu', '$2a$10$AzWc.DVkSuhkIvMNrL4YtuSl1VXTv9GaVbTXXucSrk9/ZMGnaqE3O', 'merchant', 'Campus Tech Vendor', 'Authorized campus hardware and laboratory supplier.', 50000),
  (4, 'admin@tessera.edu', '$2a$10$nec5WVaTQW7yV/H6Eygk1.fie05MHJps1vTupOjNjY4dzEkQewevW', 'admin', 'Course Lab Admin', 'Tessera Course Lab administrator.', 100000);

INSERT INTO products (id, sku, name, category, description, price_cents, stock, image_url) VALUES
  (1, 'SEC-TOK-01', 'Hardware Security Token', 'Security Hardware', 'FIDO2/WebAuthn USB-C authenticator key for campus lab accounts.', 4900, 40, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23eef2ff"/><rect x="22" y="28" width="58" height="24" rx="5" fill="%234f46e5"/><rect x="80" y="33" width="18" height="14" rx="2" fill="%2394a3b8"/><circle cx="48" cy="40" r="6" fill="%23fbbf24"/></svg>'),
  (2, 'LAB-LGC-02', 'USB-C Logic Analyzer', 'Lab Instruments', '8-channel 24 MHz digital protocol analyzer for embedded coursework.', 8900, 25, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23ecfeff"/><rect x="24" y="22" width="72" height="36" rx="6" fill="%230f172a"/><path d="M34 46h10v-12h12v12h10v-12h12v12h8" stroke="%2338bdf8" stroke-width="3" fill="none"/></svg>'),
  (3, 'PRV-SCR-03', 'Privacy Screen Filter', 'Workstation', '14-inch micro-louver display filter for shared lecture halls.', 3500, 50, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23f1f5f9"/><rect x="20" y="16" width="80" height="48" rx="4" fill="%23334155"/><rect x="28" y="22" width="64" height="36" fill="%2364748b"/></svg>'),
  (4, 'ENC-NVM-04', 'Encrypted NVMe Enclosure', 'Storage', 'Hardware-AES USB 3.2 external M.2 enclosure with PIN keypad.', 6400, 30, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23f0fdf4"/><rect x="26" y="24" width="68" height="32" rx="5" fill="%231e293b"/><circle cx="42" cy="40" r="6" fill="%2322c55e"/><rect x="56" y="34" width="26" height="12" rx="2" fill="%23475569"/></svg>'),
  (5, 'RF-SLV-05', 'Faraday Laptop Sleeve', 'Security Hardware', 'Dual-layer RF shielding sleeve blocking Wi-Fi, BLE, and NFC.', 4200, 35, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23fef2f2"/><rect x="20" y="20" width="80" height="42" rx="6" fill="%23475569"/><path d="M20 28l40 16 40-16" stroke="%23cbd5e1" stroke-width="2.5" fill="none"/></svg>'),
  (6, 'DOC-NTB-06', 'Lab Notebook Set', 'Stationery', 'Numbered grid engineering notebooks for architecture diagrams.', 1500, 80, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="10" fill="%23fffbeb"/><rect x="34" y="14" width="52" height="52" rx="4" fill="%234f46e5"/><rect x="42" y="24" width="36" height="6" rx="2" fill="%23e0e7ff"/><rect x="42" y="36" width="28" height="4" rx="2" fill="%23c7d2fe"/></svg>');

INSERT INTO reviews (id, product_id, user_id, rating, body) VALUES
  (1, 1, 1, 5, 'Reliable FIDO2 token; works cleanly across Linux and Windows lab machines.'),
  (2, 1, 2, 4, 'Compact build and fast touch response during lab sign-ins.'),
  (3, 2, 2, 5, 'Captured SPI and I2C traces cleanly for the embedded systems assignment.');

INSERT INTO invoices (id, user_id, order_total_cents, status, receipt_filename) VALUES
  (1, 1, 4900, 'paid', 'receipt-1001.txt'),
  (2, 2, 8900, 'paid', 'receipt-1002.txt');

INSERT INTO coupons (code, discount_cents, max_uses, uses_count, active) VALUES
  ('WELCOME10', 1000, 100, 0, TRUE),
  ('SINGLEUSE50', 5000, 1, 0, TRUE);

INSERT INTO webhook_configs (id, merchant_id, target_url, last_status) VALUES
  (1, 3, 'https://hooks.tessera.edu/orders', 200);

SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1));
SELECT setval(pg_get_serial_sequence('products', 'id'), COALESCE((SELECT MAX(id) FROM products), 1));
SELECT setval(pg_get_serial_sequence('reviews', 'id'), COALESCE((SELECT MAX(id) FROM reviews), 1));
SELECT setval(pg_get_serial_sequence('invoices', 'id'), COALESCE((SELECT MAX(id) FROM invoices), 1));
SELECT setval(pg_get_serial_sequence('webhook_configs', 'id'), COALESCE((SELECT MAX(id) FROM webhook_configs), 1));
SELECT setval(pg_get_serial_sequence('security_events', 'id'), COALESCE((SELECT MAX(id) FROM security_events), 1));
