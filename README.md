# Virtual Bank – Angular web app

Angular 22 (standalone components, signals, zoneless), plain CSS design tokens with light and dark themes.
It talks to the Spring Boot API in `../virtual-bank-api` and uses the same brand as the Flutter app.

## Run

```bash
# 1. API (from ../virtual-bank-api). DEV_TOOLS_ENABLED enables "Add test money";
#    PUBLIC_BASE_URL makes password-reset emails link to this app.
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
DEV_TOOLS_ENABLED=true PUBLIC_BASE_URL=http://localhost:4200 mvn spring-boot:run

# 2. Web app
npm install
npm start            # http://localhost:4200 (use `npx ng serve --port 4300` if 4200 is taken)
```

`ng serve` forwards `/api` to `http://localhost:8080` (`proxy.conf.json`), so the API needs no CORS setup in
development. For a production deployment, serve `dist/` behind the same domain as the API with a reverse proxy
for `/api`, or add a CORS configuration to `SecurityConfig`.

Activation emails and SMS codes are printed in the API log. On the Activate page paste the whole email link
(or just the token) and type the 6-digit code.

## Screens

| Route | What it does |
| --- | --- |
| `/login`, `/register`, `/activate`, `/forgot-password`, `/reset-password?token=` | Sign-in with a lockout countdown (423), sign-up with the API's validation rules, two-step activation, password recovery |
| `/` | Balance cards per currency, quick actions, recent activity, today's limit for the selected account |
| `/accounts`, `/accounts/:number` | All accounts, open a USD/ZWG account, details with limits, paged history, "Add test money" (dev only) |
| `/send` | Details → review + PIN → receipt. Live recipient check (Luhn check digit, then `/accounts/lookup`), balance and limit checks before sending |
| `/settings` | Profile, set or change the transaction PIN (same weak-PIN rule as the API), theme, security activity, sign out |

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

## Test

```bash
npm test             # Vitest: formatting, account-number check, error mapping, PIN rule, refresh interceptor
npm run build
```
