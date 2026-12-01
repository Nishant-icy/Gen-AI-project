# Monthly Bill & Subscription Tracker

The tracker supports email-and-password accounts. Bills, monthly budget, and theme are stored in MongoDB, so signing in from another device loads the same account data. Passwords are stored as salted scrypt hashes. The browser receives an HTTP-only session cookie; database and signing secrets remain on the server.

## MongoDB setup

Compass is the desktop client used to inspect and manage a MongoDB database; the website connects to a MongoDB server. For access across devices, create a reachable MongoDB Atlas cluster (or another hosted MongoDB deployment). [MongoDB's Compass instructions](https://www.mongodb.com/docs/compass/connect/) explain how to connect Compass to an Atlas cluster using its connection string.

1. Create an Atlas cluster and a database user for the application. Use a separate database user for Compass if you want separate credentials.
2. Set network access rules so the deployed app and your Compass device can connect. Keep database credentials private and avoid unrestricted network access where possible.
3. Copy the driver's connection string for the cluster and put it in `MONGODB_URI`. Set `MONGODB_DB` to `monthly_bill_tracker` or another database name.
4. In Compass, add a connection using the cluster URI and sign in with the database user. After the app has been used, Compass will show the `users`, `bills`, and `webhook_subscriptions` collections. Account documents contain salted password hashes, never plaintext passwords.

## Deploy

Deploy this folder to Vercel. Configure these environment variables in the Vercel project; do not commit a real `.env` file:

- `MONGODB_URI` and `MONGODB_DB` for the database connection.
- `SESSION_SECRET`, a randomly generated secret with at least 32 characters, for signing sessions.
- `API_KEY` and `API_KEY_OWNER_EMAIL` for authenticated external API clients. The key grants access to that account's bills; keep it private.
- `WEBHOOK_SECRET` for signing outbound webhook notifications.
- `GEMINI_API_KEY` to enable Gemini insights, and optionally `GEMINI_MODEL`.

The `.env.example` file lists the expected variables. Install dependencies with `npm install` and run/deploy the project using Vercel's Node.js functions. Registration and sign-in require the deployed API and a reachable MongoDB instance; opening `public/index.html` directly will not connect to the cloud database.

## Run on your own network (any device on the same Wi-Fi)

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI` (Atlas) and `SESSION_SECRET`.
2. Run `npm install` and then `npm run dev` (Node 20.6 or newer).
3. The terminal prints an address such as `http://192.168.1.20:3000`. Open it on your phone or another computer on the same Wi-Fi and sign in.

Session cookies are marked `Secure` only when the request arrives over HTTPS, so sign-in also works over plain HTTP on a local network. On Vercel the site is always HTTPS and the cookie is `Secure`.

## Troubleshooting sign-in

- **"Could not reach the database"**: in Atlas open Network Access and allow your server. Vercel uses changing IP addresses, so it needs `0.0.0.0/0`, protected by a strong database password. Also check that `MONGODB_URI` is set in the Vercel project (Settings, Environment Variables) and that you redeployed after adding it.
- **Password has special characters** such as `@`, `:` or `/`: URL-encode it inside `MONGODB_URI` (for example `@` becomes `%40`).
- **"SESSION_SECRET must contain at least 32 characters"**: set a longer secret.
- **Password rejected**: passwords must be 12 to 128 characters.
- **Opening `public/index.html` by double-click or Live Server** will not work, because the page needs the `/api` backend. Use `npm run dev` or the Vercel deployment.

## Accounts and data

Create an account once, then sign in with the same email and password on each device. Bills, settings, and webhook subscriptions are scoped to that account. The browser session cookie is HTTP-only, SameSite Lax, and Secure whenever the site is served over HTTPS. To sign out, use the profile button in the header or sidebar. There is no password reset flow yet.

The first sign-in on a device migrates bills and settings from the previous local profile into a newly created cloud account if that account has no bills yet. Cloud data is the source of truth after that migration.

## API

Browser requests use the signed-in session cookie. External clients can instead send `Authorization: Bearer <API_KEY>`; `API_KEY_OWNER_EMAIL` selects the account that key can access. API responses are JSON with standard HTTP status codes. Send `Content-Type: application/json` on requests with a body.

- `GET /api/auth` returns the signed-in account and settings.
- `POST /api/auth` with `action: "signup"` and `name`, `email`, `password` creates an account; use `action: "login"` with `email` and `password` to sign in; `action: "logout"` clears the session.
- `GET /api/bills` lists the current account's bills.
- `POST /api/bills` creates a bill. Required fields: `name`, `amount`, `due` (YYYY-MM-DD), `category`, `frequency`, `method`, `type`, `paid`.
- `PATCH /api/bills` updates a bill; send its `id` and the full bill fields.
- `DELETE /api/bills` deletes a bill; send its `id`.
- `GET` and `PUT /api/settings` read or update the current account's budget and theme.
- `POST /api/insights` calls Gemini using only the signed-in account's bills.
- `GET`, `POST`, and `DELETE /api/webhooks` manage account-scoped outbound webhooks.

Webhook registrations require a public HTTPS URL and event names `bill.created`, `bill.updated`, or `bill.deleted`. Deliveries contain JSON `{ "id", "event", "createdAt", "data" }` and use `X-Ledger-Signature: sha256=<hex>` (HMAC-SHA256 of the raw body with `WEBHOOK_SECRET`). Delivery is best effort and times out after four seconds.

## Data model

Amounts are INR. Categories are Utilities, Entertainment, Housing, Internet, Phone, Health, Transport, or Other. Frequencies are Monthly, Weekly, Yearly, or One-time. The dashboard total sums monthly and one-time bills. Gemini receives bill details when an insight is requested.

