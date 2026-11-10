# nsfb-9108
This repo does not contain any useful information.

# 🧶 Knotique — Business Management App

Knotique is a full-stack web application for managing a handmade crochet products business.
Manage production, inventory, raw materials, workers, costing, and multi-platform orders
(Flipkart, Meesho, Myntra, Etsy, Amazon) — all in one place.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite 5 + TailwindCSS 3 |
| State | Zustand + React Query |
| Backend | Node.js + Express 4 |
| Database | SQLite (via Knex.js — swap to PostgreSQL with one config change) |
| Auth | JWT + bcrypt |
| PDF | PDFKit (packing slips) |
| Excel | xlsx (import/export) |

---

## Quick Start

### Prerequisites
- Node.js 18+ installed
- npm 9+

### 1. Clone / Open the project

```bash
cd knotique
```

### 2. Install all dependencies

```bash
npm run setup
```

### 3. Run database migrations

```bash
npm run migrate
```

### 4. Seed the database (sample data)

```bash
npm run seed
```

### 5. Start the app (both server + client)

```bash
npm run dev
```

- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:5000

---

## Default Login Credentials

| Role | Email | Password |
|---|---|---|
| **Admin/Owner** | admin@knotique.com | admin123 |
| Worker | priya@knotique.com | worker123 |
| Worker | meena@knotique.com | worker123 |
| Worker | radha@knotique.com | worker123 |

> ⚠️ **Change the admin password after first login** via Settings → Change Password.

---

## Switching to PostgreSQL

1. Install PostgreSQL and create a database named `knotique`
2. Edit `server/.env`:
   ```env
   KNEX_CLIENT=pg
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=yourpassword
   DB_NAME=knotique
   ```
3. Install the pg driver:
   ```bash
   cd server && npm install pg
   ```
4. Re-run migrations and seed:
   ```bash
   npm run migrate && npm run seed
   ```

---

## Importing Orders from Platforms

Each platform lets you download an order report as CSV. Here's how:

### Flipkart
1. Seller Hub → Orders → Download Orders (select date range)
2. In Knotique → Orders → Import CSV → upload file (auto-detected)

### Meesho
1. Supplier Panel → Orders → All Orders → Export
2. Import in Knotique

### Amazon
1. Seller Central → Reports → Fulfillment → All Orders → Download
2. Import in Knotique (the `order-id` column is auto-detected)

### Etsy
1. Shop Manager → Orders → Download CSV
2. Import in Knotique

### Myntra
1. Myntra Partner Portal → Orders → Export
2. Import in Knotique

**Knotique auto-detects the platform** from the CSV column headers. You can also manually select the platform in the import dialog.

**Duplicate orders are skipped** (detected by external_order_id + platform).

---

## Modules Overview

| Module | Features |
|---|---|
| **Dashboard** | KPI cards, revenue charts, production trends, low-stock alerts |
| **Products** | Product catalog with BOM (recipe), COGS calculation, platform pricing, photo upload |
| **Materials** | Raw material inventory, purchase log, avg cost tracking, low-stock alerts |
| **Production** | Daily entry logging (worker-friendly), auto material deduction, labor cost calc |
| **Orders** | Unified order dashboard, CSV import, status pipeline, packing slip PDF |
| **Workers** | Worker management, wage modes, payout calculation and tracking |
| **Reports** | Sales analytics, profit margins, best sellers, material usage, Excel export |
| **Settings** | Platform commissions, user management, database backup |

---

## Platform API Integration (Live Sync — Future)

The app is built with a **two-layer architecture** for order integration:

- **Layer 1 (works now):** CSV/Excel import from any platform
- **Layer 2 (plug-in ready):** API connector stubs in `server/connectors/`

To activate live API sync for a platform, add its credentials to `server/.env`:

```env
FLIPKART_CLIENT_ID=your_client_id
FLIPKART_CLIENT_SECRET=your_client_secret
AMAZON_SELLER_ID=your_seller_id
AMAZON_SP_API_TOKEN=your_token
MEESHO_API_KEY=your_key
ETSY_API_KEY=your_key
ETSY_SHOP_ID=your_shop_id
MYNTRA_API_KEY=your_key
```

Then implement the `fetchOrders()` method in the respective `server/connectors/*.connector.js` file.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | 5000 | Server port |
| `CLIENT_URL` | http://localhost:5173 | CORS allowed origin |
| `JWT_SECRET` | (change this!) | JWT signing secret |
| `KNEX_CLIENT` | better-sqlite3 | Database driver |
| `DB_PATH` | ../knotique.db | SQLite file path |

---

## File Structure

```
knotique/
├── server/             # Node.js + Express backend
│   ├── routes/         # API route handlers
│   ├── services/       # Business logic (cost, CSV, payouts)
│   ├── connectors/     # Platform API stubs
│   ├── middleware/     # Auth + upload middleware
│   └── db/             # Knex migrations + seeds
├── client/             # React + Vite frontend
│   └── src/
│       ├── pages/      # Page components
│       ├── components/ # Shared UI components
│       ├── store/      # Zustand state
│       └── utils/      # Helpers
├── uploads/            # Product photos + CSV uploads
├── knotique.db         # SQLite database
└── package.json        # Root workspace
```

---

## Support

For issues or questions, check the server logs in your terminal.
The API health check is available at: http://localhost:5000/api/health
