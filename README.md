# Virtual Bank – web portal

The Angular web portal for **Virtual Bank**, a multi-currency banking project. It talks to the
[Virtual Bank API](https://github.com/al-zero/virtual-bank-api), and shares its brand with the
[Flutter mobile app](https://github.com/al-zero/virtual-bank-app).

Angular 22 (standalone components, signals, zoneless) and plain CSS design tokens with light and dark themes.

## Getting started

### 1. Install

| Tool | Version | Check with |
| --- | --- | --- |
| Node.js | 22 LTS (20.19 or newer also works) | `node -v` |
| npm | comes with Node | `npm -v` |

### 2. Start the API

The portal needs the API running on `http://localhost:8080`. Follow
[the API's Getting started](https://github.com/al-zero/virtual-bank-api#getting-started) first. Clone the three
repositories side by side:

```
virtual-bank/
  virtual-bank-api/
  virtual-bank-web/    <- this one
  virtual-bank-app/
```

Starting the API with `DEV_TOOLS_ENABLED=true` adds "Add test money" to the account page, and with
`PUBLIC_BASE_URL=http://localhost:4200` password-reset emails link back to this portal.

### 3. Run the portal

```bash
cd virtual-bank-web
npm install
npm start            # opens on http://localhost:4200
```

Port 4200 taken? Run `npx ng serve --port 4300` instead.

`ng serve` forwards `/api` to `http://localhost:8080` (`proxy.conf.json`), so the API needs no CORS setup in
development. If your API runs on another port, change the target in `proxy.conf.json`.

### 4. Sign up

Register on the portal. The activation link and 6-digit code are printed in the **API's** log (no real email or
SMS is sent). On the Activate page paste the whole link (or just the token) and type the code. Then set a
transaction PIN in Settings and use "Add test money" on an account.

## Screens

| Route | What it does |
| --- | --- |
| `/login`, `/register`, `/activate`, `/forgot-password`, `/reset-password` | Sign-in with a lockout countdown, sign-up, two-step activation, password recovery |
| `/` | Balance cards per currency, quick actions, recent activity, today's limit |
| `/accounts`, `/accounts/:number` | All accounts, open one in any of nine currencies, details with limits and history |
| `/send` | Details, review with PIN, receipt. Checks the recipient's name before anything is sent |
| `/convert` | Convert between your own currencies at a rate held for 60 seconds |
| `/add-money` | Top up by card (Stripe), PayPal or EcoCash, depending on the currency |
| `/withdraw` | Send money out to PayPal or EcoCash |
| `/move` | PayPal to EcoCash (or back) in one step |
| `/settings` | Profile, transaction PIN, light or dark theme, security activity, sign out |

## How it works

- `core/auth.service.ts` – login, profile, logout, and a single-flight token refresh.
- `core/auth.interceptor.ts` – adds the Bearer token; on a 401 it refreshes once and retries. A rejected refresh
  ends the session and returns to `/login?expired=1`.
- `core/api-error.ts` – turns the API's `{code, message, details}` into readable text (PIN attempts left, lock
  minutes, limits, validation fields).
- Transfers send an `Idempotency-Key`. The same key is kept while from/to/amount stay the same, so retrying after a
  timeout or a wrong PIN can never send twice.
- Tokens are kept in `localStorage` so a reload stays signed in. Any script on the page could read them; an
  httpOnly refresh cookie would be safer but needs an API change.

## Tests

```bash
npm test             # Vitest: money formatting, currencies, account-number check, error mapping, PIN rule, token refresh
npm run build
```
