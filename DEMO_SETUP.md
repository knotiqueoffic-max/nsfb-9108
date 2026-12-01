# Knotique Demo Environment Setup

The demo seed populates three synthetic organizations (`Thread & Bloom Studio`, `KalaWeave Supply Co.`, and `Deccan Stitch Collective`) across all 6 application roles (`owner`, `admin`, `vendor`, `subvendor`, `worker`, `super_admin`) with realistic Indian craft studio catalog, inventory, orders, production requests, payouts, expenses, billing invoices, and work sessions.

## Safety Guards

`demoSeed.js` strictly refuses execution unless **both** conditions hold:

1. `NODE_ENV` is explicitly one of `development`, `test`, or `demo` (`production` and unset/unknown environments are rejected).
2. `ENABLE_DEMO_SEED=true` is explicitly set.

Re-running the seed clears only the synthetic demo tenants and demo email accounts (`*.demo`) inside a database transaction before recreating fresh records, leaving any non-demo workspaces untouched.

## Commands (PowerShell)

```powershell
# 1. Apply latest database migrations
cd server
npx knex migrate:latest

# 2. Seed rich demo data & generate gitignored local credentials file
$env:NODE_ENV = "development"
$env:ENABLE_DEMO_SEED = "true"
# Optional custom password for demo accounts:
# $env:DEMO_USER_PASSWORD = "YourLocalDemoPassword"
npm run demo:seed

# 3. Reset / remove only the demo organizations and demo accounts
npm run demo:reset
```

## Credentials

Running `npm run demo:seed` writes login credentials for all 6 role accounts into `DEMO_CREDENTIALS.local.md` at the repository root. That file matches `*.local.md` in `.gitignore` and is never committed to Git or bundled into the frontend.

## Automated Tests

```powershell
cd server
npm test
```
