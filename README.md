# FixMate — Backend API

REST API for **FixMate**, a home-repair marketplace. It powers services, repair requests/bookings, saved services, Stripe payments, and role-based dashboards for customers, technicians, and admins.

- **Live API:** https://fixmateserver-three.vercel.app
- **Frontend app:** https://fixmate-ruddy.vercel.app
- **Backend repository:** https://github.com/SobojCoder/fix_mate_server
- **Frontend repository:** https://github.com/SobojCoder/fix_mate

`GET /` returns `FixMate server is running!`.

## Admin credentials

Admin passwords are not stored in this repository. Add the demo account before sharing the README with evaluators:

| Role  | Email           | Password           |
| ----- | --------------- | ------------------ |
| Admin | `<admin email>` | `<admin password>` |

An admin is a Better Auth user with both:

- `role: "admin"` — used by the Better Auth admin plugin and the frontend admin user-management route.
- `accountType: "admin"` — used by this API's `verifyRole` middleware.

To create/promote one:

1. Sign up normally through the frontend.
2. In MongoDB (`FixMate` database → `user` collection), set `role: "admin"` and `accountType: "admin"`.
3. Sign out and sign in again so a fresh JWT is issued.

## Key features

- **JWT authentication:** verifies Better Auth JWTs against the frontend JWKS (`${CLIENT_URL}/api/auth/jwks`) with issuer and audience set to `CLIENT_URL`.
- **Role-based authorization:** `verifyRole([...])` guards routes by `accountType` (`customer`, `technician`, `admin`).
- **Services:** public search/filter/sort, featured services, service details, and technician create/update/delete.
- **Repair requests/bookings:** customers create and cancel requests; technicians list their requests and update statuses.
- **Saved services:** customer-scoped save/list/remove endpoints.
- **Admin moderation:** list/approve/reject services, list all bookings.
- **Payments:** Stripe Checkout session creation and a signature-verified webhook that stores payments idempotently and marks bookings as paid.
- **CORS:** restricted to the configured frontend origin (`CLIENT_URL`).
- **MongoDB:** collections for `services`, `bookings`, `savedServices`, `payments`, and Better Auth `user` data.

## API endpoints

All protected routes expect:

```http
Authorization: Bearer <better-auth-jwt>
```

| Method   | Endpoint                          | Access              | Purpose                                                        |
| -------- | --------------------------------- | ------------------- | -------------------------------------------------------------- |
| `GET`    | `/`                               | Public              | Health check                                                   |
| `GET`    | `/services`                       | Public              | Approved/available services; supports `search`, `category`, `mode`, `sort` |
| `GET`    | `/services?technicianEmail=`      | Public              | Services belonging to one technician                           |
| `GET`    | `/services/:id`                   | Public              | Single service details                                         |
| `GET`    | `/featured-services`              | Public              | Latest 6 approved/available services                           |
| `POST`   | `/services`                       | Technician          | Create a service                                               |
| `PATCH`  | `/services/:id`                   | Technician          | Update a service                                               |
| `DELETE` | `/services/:id`                   | Technician          | Delete a service                                               |
| `POST`   | `/repair-requests`                | Customer            | Create a repair request/booking                                |
| `GET`    | `/repair-requests?technicianEmail=` | Technician        | List repair requests assigned to the technician                |
| `PATCH`  | `/repair-requests/:id/status`     | Technician          | Set status: Requested, Accepted, In Progress, Completed, Rejected |
| `GET`    | `/bookings?customerEmail=`        | Customer            | List the customer's bookings                                   |
| `GET`    | `/repair-requests/:id?email=`     | Customer            | Single booking owned by the customer                           |
| `DELETE` | `/repair-requests/:id?email=`     | Customer            | Cancel/delete the customer's booking                           |
| `POST`   | `/saved-services`                 | Customer            | Save a service                                                 |
| `GET`    | `/saved-services?customerEmail=`  | Customer            | List saved services                                            |
| `DELETE` | `/saved-services`                 | Customer            | Remove a saved service                                         |
| `GET`    | `/admin/services?status=`         | Admin               | List services by approval status (`pending`, `approved`, `rejected`, `all`) |
| `PATCH`  | `/admin/services/:id`             | Admin               | Approve or reject a service                                    |
| `GET`    | `/admin/bookings?status=`         | Admin               | List all bookings, optionally filtered by status               |
| `GET`    | `/payments`                       | Signed-in user      | Payments scoped by role: customer → own, technician → own jobs, admin → all |
| `POST`   | `/create-checkout-session`        | Customer            | Create a Stripe Checkout session for a completed, unpaid booking |
| `POST`   | `/api/webhooks/stripe`            | Stripe signature    | Handle `checkout.session.completed`, store payment, mark booking paid |

### Example responses

- Missing/invalid token → `401 Unauthorized`
- Wrong role → `403 Forbidden: Insufficient role`
- Unknown service/booking → `404`
- Validation errors → `400`

## Tech stack

- **Runtime:** Node.js + Express 5 (ES modules)
- **Database:** MongoDB Atlas via the official `mongodb` driver
- **Auth:** Better Auth JWT verification with `jose` (remote JWKS)
- **Payments:** Stripe Checkout + Stripe webhooks
- **Config:** `dotenv`, `cors`

## npm packages used

| Package          | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `express`        | HTTP server and routing                                                  |
| `cors`           | Allows requests only from the frontend origin                            |
| `dotenv`         | Loads environment variables from `.env`                                  |
| `mongodb`        | MongoDB driver and `ObjectId` helpers                                    |
| `jose`           | Verifies JWTs and loads the Better Auth JWKS                             |
| `stripe`         | Creates Checkout sessions and verifies webhook signatures                |
| `jwks`           | Declared dependency; JWT/JWKS handling is done with `jose`               |
| `@types/node`    | Node.js types (dev dependency)                                           |

## Getting started

### Requirements

- Node.js 20+
- npm
- MongoDB Atlas database
- A Better Auth frontend exposing `/api/auth/jwks`
- Stripe account and webhook secret

### Install and run

```bash
npm install
node index.js
```

The API listens on `PORT` (default `5000`). There is currently no `npm start` script, so run `node index.js` directly.

### Environment variables

Create `.env` in the project root:

| Variable                | Purpose                                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `PORT`                  | Server port (default `5000`)                                            |
| `DB_USER`               | MongoDB Atlas username                                                  |
| `DB_PASSWORD`           | MongoDB Atlas password                                                  |
| `CLIENT_URL`            | Frontend origin; used for CORS, JWKS URL, JWT issuer/audience, Stripe redirects |
| `STRIPE_SECRET_KEY`     | Stripe secret key                                                       |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `/api/webhooks/stripe`                               |

> `CLIENT_URL` must exactly match the frontend origin (for example `http://localhost:3000` locally, or the deployed frontend URL in production). Never commit real secrets.

### Stripe webhook locally

Use the Stripe CLI to forward events and copy the printed signing secret into `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:5000/api/webhooks/stripe
```

The webhook route is registered **before** `express.json()` so Stripe can verify the raw request body.

## Database

Database: `FixMate`

| Collection      | Contents                                              |
| --------------- | ----------------------------------------------------- |
| `services`      | Technician services, pricing, availability, approval  |
| `bookings`      | Repair requests, statuses, payment status             |
| `savedServices` | Customer → saved service references                   |
| `payments`      | Stripe payment records                                |
| `user`          | Better Auth users, roles, and account types           |

## Deployment

The API is deployed on Vercel:

- **Production:** https://fixmateserver-three.vercel.app

Set the environment variables above in the Vercel project, and make sure `CLIENT_URL` points to the deployed frontend.
