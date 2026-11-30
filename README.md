# SnapKart

SnapKart is a barcode-assisted self-checkout web application with customer shopping, digital receipts, store operations, and an admin console. Customers scan or enter a product barcode, add catalog items to a cart, check out, and show the resulting receipt. Staff can inspect receipts at the exit and record a clear or a mismatch. The API and database remain the source of truth for prices, stock, orders, roles, and audit events.

## Current implementation

### Customer experience

- Email/password sign-up and sign-in through Supabase Auth, email confirmation, password recovery, and persisted sessions.
- Product catalog, category/search views, product details, barcode scanning and manual barcode entry.
- Shopping cart, checkout, order history, bills/receipts, profile, store map, and help screens.
- Checkout validates stock and snapshots item names/prices in a serializable database transaction. Customer orders, carts, and return requests are scoped to the authenticated customer.

### Store and admin operations

- Admin overview with daily paid-units chart, net-sales summary, category stock chart, automatic demand signals, and in-dashboard restock alerts. Inventory is shown in a searchable, paginated table with direct stock-level editing and an adjustment audit trail.
- Product inventory management, stock adjustments with reasons and movement history, and stock receiving records.
- Order and cash collection workflows, return review and disposition, staff access management, and gate-check exception review.
- Admin routes require a server-verified Supabase session, a database `ADMIN` role, and a verified AAL2/TOTP MFA session. Gate actions require staff or an MFA-verified admin.
- Gate staff scan a receipt QR, compare its order lines to the customer’s items, and record a clear or a flagged mismatch. The QR is a receipt lookup aid; it does not independently detect unscanned products.

### Sales, returns, and payment behavior

- Sales analytics group eligible real paid orders by day, week, or month, separate currencies, subtract completed returns from net sales and returned units, and report simulated payment activity separately. Dashboard sales and demand values are derived from SnapKart orders and events; they are not entered manually into reports.
- Product demand analytics record barcode lookups, cart adds/removals, purchases, returns, and out-of-stock attempts. A scan is a demand signal, not a sale.
- Return requests are item-quantity scoped, auditable, and limited by the configured 30-day unused-item policy.
- Cash-at-handoff is supported. UPI/card flows are mock simulations only and do not transfer money or collect payment credentials. Real online payments/refunds require a payment gateway and verified callbacks/refund integration.

## Technology

| Area | Technology |
| --- | --- |
| Frontend | React 18, Vite, React Router, MUI components, CSS |
| Barcode decoding | Browser camera access with ZXing browser/library packages; manual entry fallback |
| API | Node.js, TypeScript, Fastify, REST endpoints, Zod validation |
| Authentication | Supabase Auth, verified access tokens, email verification, admin TOTP MFA |
| Database | PostgreSQL on Neon, Prisma ORM and migrations |
| API protection | Fastify Helmet, exact-origin CORS, request-size limit, global and route-specific rate limits |
| Monitoring | Protected Prometheus-format `/metrics` endpoint for request/error counts and latency histograms |

## Keep backend secrets out of the frontend

Every variable prefixed with `VITE_` is compiled into browser-delivered JavaScript and must be treated as public. The frontend needs only the API address and Supabase’s public project URL/publishable key. It must never receive a database URL/password, a Supabase secret/service-role key, a metrics bearer token, or a payment-provider secret.

| Location | Put these values here | Never put here |
| --- | --- | --- |
| `snapkart/.env` (local backend) or backend service’s secret/environment settings | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_PASSWORD` when using local Docker, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORS_ORIGIN`, `METRICS_TOKEN`, `PAYMENT_PROVIDER`, `NODE_ENV` | Do not commit this file or paste its values into chat/screenshots |
| `frontend/.env.local` (local frontend) or frontend build settings | `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | No database credentials, Supabase secret/service-role key, metrics token, or payment secret |
| Public frontend configuration | Supabase project URL and publishable/anon key only | Any key with secret or service-role privileges |

`SUPABASE_PUBLISHABLE_KEY` is intended for browser use; it is not a substitute for backend authorization. Supabase Row Level Security and server authorization must still be configured correctly. The Fastify API validates the Supabase token and applies role and ownership checks for protected data.

### If a secret was put in a `VITE_*` variable

1. Remove it from `frontend/.env.local` and the frontend hosting/build settings.
2. Rotate/revoke that credential in its provider immediately; deleting it from the current file does not invalidate copies already built or deployed.
3. Put the replacement only in the backend `.env` or backend hosting secret store.
4. Rebuild and redeploy the frontend after removing the secret. Never send the key to support/chat or commit it.

Both `.env` and `frontend/.env.local` are Git-ignored. Templates contain placeholders only. Check the Git ignore rules before adding new environment files.

## Run locally

Requirements: Node.js 22+, npm, and (only for local PostgreSQL) Docker.

### 1. Configure the backend

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` locally. Use either a local PostgreSQL database (the supplied Docker Compose file) or a Neon connection string. Keep Supabase values server-side in this file. For local development, the template allows `http://localhost:5173` as the API CORS origin.

To use local PostgreSQL, set a unique local `POSTGRES_PASSWORD` in `.env`, then run:

```powershell
docker compose up -d
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

For Neon, do not start the local PostgreSQL container. Put the intended Neon branch’s pooled URL in `DATABASE_URL` and its direct/unpooled URL in `DATABASE_URL_UNPOOLED`. Confirm the branch before running migrations. Production startup requires a PostgreSQL URL with TLS (`sslmode=require` or stricter), Supabase settings, and exact HTTPS CORS origins.

### 2. Configure and start the frontend

In a second PowerShell window at the repository root:

```powershell
Copy-Item frontend/.env.example frontend/.env.local
Set-Location frontend
npm install
npm run dev
```

Set only the documented public `VITE_*` frontend values in `frontend/.env.local`. `VITE_CHART_API_URL` points to the Matplotlib chart-rendering service; it is a public URL, not a secret. Open the URL printed by Vite (normally `http://localhost:5173`). The Vite dev server binds to `127.0.0.1`; it is for local development and should not be exposed as a production website.

### Matplotlib charts

The dashboard renders its sales, category-stock, and demand charts with Matplotlib in a small Python/FastAPI service. The service forwards the signed-in administrator's Supabase bearer token to the existing Fastify API; the Fastify `requireAdmin` guard (including MFA) remains the authority for all chart data. The Python service has no database credentials and does not accept chart data from unauthenticated callers.

Run the chart service locally in a separate terminal:

```powershell
Set-Location python-charts
python -m pip install -r requirements.txt
$env:SNAPKART_API_URL = "http://127.0.0.1:3000"
$env:CORS_ORIGIN = "http://localhost:5173"
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Set `VITE_CHART_API_URL=http://127.0.0.1:8000` in `frontend/.env.local` and restart Vite. On Render, create a Python Web Service from this same repository with **Root Directory** `python-charts`, **Build Command** `pip install -r requirements.txt`, and **Start Command** `uvicorn main:app --host 0.0.0.0 --port $PORT`. Configure `SNAPKART_API_URL` to the Fastify API's HTTPS URL and `CORS_ORIGIN` to the exact HTTPS frontend origin. Then set the frontend service's `VITE_CHART_API_URL` to the Python service URL and redeploy the frontend. The renderer's `/health` endpoint confirms it is online.

### 3. Authentication setup

Configure Supabase Auth’s site URL and redirect allow list for the local frontend and deployed frontend. Email confirmation must be enabled for the intended account policy. Admin accounts must enroll a TOTP authenticator and verify the challenge before using admin APIs. Provision the first admin role through a controlled database operation; public signup always creates a customer.

## API surface

Protected endpoints require `Authorization: Bearer <Supabase access token>`. The API validates the token server-side. Zod validates request/query data; Prisma parameterizes database operations.

| Area | Endpoints |
| --- | --- |
| Health/auth | `GET /health`, `GET /auth/me` |
| Catalog/barcodes | `GET /products`, `GET /products/barcode/:barcode` |
| Cart | `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:id`, `DELETE /cart/items/:id` |
| Checkout/orders | `POST /checkout` (requires `Idempotency-Key`), `GET /orders`, `GET /orders/:id` |
| Customer returns | `POST /orders/:id/returns`, `GET /orders/:id/returns` |
| Public receipt | `GET /receipts/:token` |
| Staff gate | `GET /staff/gate/receipts/:token`, `POST /staff/gate/receipts/:token/checks` |
| Admin overview/analytics | `GET /admin/summary`, `GET /admin/analytics/sales`, `GET /admin/analytics/demand`; Matplotlib images are rendered by `python-charts` after the same authenticated API checks |
| Admin inventory/receiving | `GET /admin/inventory`, `GET /admin/inventory/summary`, `/admin/products` create/update/adjustment/history routes, `PATCH /admin/products/:id/stock`, `/admin/stock-receipts` and receive route |
| Admin orders/returns/staff/gate | `/admin/orders`, `/admin/returns`, `/admin/staff-access`, `/admin/gate-checks` and their action routes |
| Monitoring | `GET /metrics` (requires a long `METRICS_TOKEN`; otherwise returns 404) |

The full route behavior and operations limits are defined in `src/server.ts` and related frontend API client code. Keep database migrations and the API version aligned before deployment.

## Security and operations

- Backend production startup rejects missing database/Supabase configuration, placeholder Supabase values, non-TLS PostgreSQL URLs, wildcard CORS, non-origin CORS values, and non-HTTPS production origins.
- Fastify uses Helmet, a 256 KiB request-body limit, global rate limiting, and tighter limits on sensitive endpoints. Production logging is fixed at `info`; authorization/cookie/API-key headers are redacted.
- React escapes rendered text by default. Continue to avoid raw HTML insertion. Validate and constrain inputs on the API even when the frontend also validates them.
- The legacy nullable `passwordHash` field is not used for current sign-in and is not included in API response selections. Authentication is handled by Supabase Auth.
- Review [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) for this repository’s security findings, verification, and required hosting/database checks. Review [docs/OPERATIONS.md](docs/OPERATIONS.md) for monitoring, backups, and recovery.
- A code change does not protect the live website until it has been pushed and deployed. Apply pending database migrations to the intended branch before using features that require them.

## Build and verification

From the repository root:

```powershell
npm run build
npm run test:api
npm run test:e2e
npm run test:barcode
```

From `frontend/`:

```powershell
npm run build
```

`npm run test:api` covers API validation, auth boundaries, CORS, and metrics behavior. `npm run test:e2e` uses mocked browser flows. `npm run test:e2e:live` uses real credentials and can create an order/reduce inventory on its configured database; run it only against a dedicated test branch and test account. `npm run test:load` is a small read-only smoke load, not capacity certification. Read [docs/OPERATIONS.md](docs/OPERATIONS.md) before remote load tests or real-store use.

## Scope and readiness

The repository contains the customer app, API, persistence model, admin/store workflows, and security controls described above. The seeded/mock catalog uses synthetic identifiers and must not be treated as a verified retail catalog. Mock payment records do not move money. Before real-store checkout, provision verified product/barcode data, deploy against the intended database branch, verify backups and restore, configure the hosting secrets and security headers, and integrate real payment/refund processing with signed callbacks.

Amazon or another external marketplace is not connected. A marketplace connector needs one-time seller authorization, provider API credentials stored only on the backend, and a SKU-to-SnapKart product mapping. A scheduled server-side sync can then import order and inventory reports, deduplicate provider order/reference IDs, and feed the same analytics without manual per-sale entry. This integration cannot be activated without the store's authorized marketplace account and credentials.
