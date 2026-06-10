# Smart Kiosk Order & Queue Management API

A production-grade REST API backend built with Node.js, Express, and PostgreSQL — simulating the backend infrastructure of a self-service retail kiosk system.

**Key Features:**
- **JWT-based Authentication** with role-based access (Admin / Staff).
- **Real-time Queue Updates** via Socket.io to keep screens in sync.
- **Dynamic Wait Time Estimation** using a rolling average of actual completed order durations.
- **Multi-counter Load Balancing** — new orders are automatically assigned to the least-busy counter.
- **Automatic Order Expiry** via a scheduled cron job (`node-cron`) to cancel unpaid/unconfirmed orders.
- **Full Audit Log Table** tracking every status change (who changed it, old vs. new status, timestamp).
- **Input Validation (Joi)** + security rate limiting on all public routes.
- **PostgreSQL Database** with raw SQL migrations (no ORM) to demonstrate raw query maturity.

**Tech Stack:** Node.js · Express.js · PostgreSQL · Socket.io · node-cron · JWT · Joi

---

## Directory Structure

```
smart-kiosk-api/
├── src/
│   ├── config/
│   │   ├── db.js              # PostgreSQL connection pool
│   │   └── socket.js          # Socket.io helper singleton
│   ├── migrations/            # Raw SQL migration scripts
│   │   ├── 001_users.sql
│   │   ├── 002_menu.sql
│   │   ├── 003_orders.sql
│   │   ├── 004_queue.sql
│   │   ├── 005_audit_log.sql
│   │   └── migrate.js         # Auto-run migration orchestrator
│   ├── middleware/
│   │   ├── auth.js            # JWT verification & RBAC
│   │   ├── rateLimiter.js     # express-rate-limit
│   │   ├── validate.js        # Joi body validator
│   │   └── errorHandler.js    # Global error handler
│   ├── modules/
│   │   ├── auth/              # Registration and login logic
│   │   │   ├── auth.routes.js
│   │   │   ├── auth.controller.js
│   │   │   └── auth.service.js
│   │   ├── menu/              # Menu catalog & availability
│   │   │   ├── menu.routes.js
│   │   │   ├── menu.controller.js
│   │   │   └── menu.service.js
│   │   ├── orders/            # Order placement & processing
│   │   │   ├── orders.routes.js
│   │   │   ├── orders.controller.js
│   │   │   └── orders.service.js
│   │   └── queue/             # Queue lists & counter metrics
│   │       ├── queue.routes.js
│   │       ├── queue.controller.js
│   │       └── queue.service.js
│   ├── jobs/
│   │   └── expireOrders.job.js  # node-cron: auto-cancel unconfirmed
│   ├── utils/
│   │   ├── waitTime.js          # Rolling average wait prediction
│   │   └── tokenAssigner.js     # Load balancer & token generator
│   └── app.js
├── tests/
│   └── kiosk.test.js          # Jest + Supertest integration tests
├── .env.example
├── README.md                  # Setup & API documentation
└── postman_collection.json    # Importable Postman tests
```

---

## Getting Started

### 1. Prerequisites
- **Node.js** (v18+)
- **PostgreSQL** database running on host or Docker.

### 2. Database Configuration
By default, the database is configured to connect to PostgreSQL container running at `localhost:5433` (externally mapped from 5432).

### 3. Setup Environment
Create a `.env` file from the example:
```bash
cp .env.example .env
```
Default config variables:
```env
PORT=3000
NODE_ENV=development
DB_HOST=localhost
DB_PORT=5433
DB_USER=genc_user
DB_PASSWORD=genc_secret
DB_NAME=smart_kiosk_db
JWT_SECRET=super_secret_kiosk_key_123!
JWT_EXPIRES_IN=24h
ORDER_EXPIRY_MINUTES=5
```

### 4. Install Dependencies & Start Server
Install NPM packages:
```bash
npm install
```
Start server in development mode (with nodemon):
```bash
npm run dev
```
*Note: Database migrations run automatically on startup. If it is the first time running, tables will be created and seed data (admin, staff, counters, and menu items) will be populated.*

### 5. Running Automated Tests
Run integration tests using Jest:
```bash
npm test
```

---

## Core Differentiators & Implementation Logic

### 1. Dynamic Wait Time Prediction
Instead of hardcoding a standard duration per order, `src/utils/waitTime.js` queries the database for the actual completion time of the **last 10 completed orders** (using transition timestamps in `audit_log` minus order creation time). 
- If no history exists, it falls back to 5 minutes.
- Remaining wait time for a pending order is calculated dynamically:
  $$\text{Wait Time} = (\text{Orders Ahead in Queue at the Counter} + 1) \times \text{Rolling Average Duration}$$
- If the order status is already `preparing`, orders ahead is $0$, predicting $1 \times \text{Rolling Average}$.

### 2. Multi-Counter Load Balancing
Orders are assigned to the least-busy counter in a thread-safe database transaction:
- The server selects active counters and locks rows with `SELECT FOR UPDATE` to prevent concurrent collisions.
- It determines counter load based on active (pending/preparing) order count, assigning the new order to the counter with the lowest load.
- It increments the load and updates order properties dynamically.

### 3. Expiry Cron Job
If a customer leaves their cart/order unconfirmed:
- Orders start in `unconfirmed` status with `expires_at` set (default: 5 minutes).
- `src/jobs/expireOrders.job.js` checks every minute, updates expired unconfirmed orders to `cancelled`, and records the auto-cancellation in the `audit_log`.

### 4. Database Schema & Audit Log
To demonstrate database design maturity, every order status change is captured in `audit_log` with fields:
`id, order_id, changed_by (user_id / null if customer/cron), old_status, new_status, changed_at`.

---

## API Endpoints Reference

| Method | Route | Auth | Description |
|---|---|---|---|
| **POST** | `/api/auth/register` | ❌ | Register staff/admin |
| **POST** | `/api/auth/login` | ❌ | Login, returns JWT |
| **GET** | `/api/menu` | ❌ | Get all menu items grouped by category |
| **POST** | `/api/menu` | Admin | Add menu item |
| **PATCH** | `/api/menu/:id/availability` | Staff | Toggle item availability on/off |
| **POST** | `/api/orders` | ❌ | Place order, get unconfirmed order status |
| **POST** | `/api/orders/:id/confirm` | ❌ | Confirm order, assigns counter & generates token |
| **GET** | `/api/orders/:id` | ❌ | Get order details + dynamic wait prediction |
| **PATCH** | `/api/orders/:id/status` | Staff | Update order status (with audit trail) |
| **DELETE** | `/api/orders/:id/cancel` | ❌ | Customer cancels own order |
| **GET** | `/api/queue/status` | ❌ | Live queue status (active orders) |
| **GET** | `/api/queue/counters` | Staff | Counter workload and loads overview |

---

## Seed Accounts (Pre-configured)
- **Admin**: `admin@kiosk.com` (password: `admin123`)
- **Staff**: `staff@kiosk.com` (password: `staff123`)
