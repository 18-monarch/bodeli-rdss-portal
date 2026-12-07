# Deployment and environment configuration

## Environments

- Vercel project: `bodeli-rdss-portal`
- GitHub repository: `18-monarch/bodeli-rdss-portal`
- Production branch: `main`
- Preview branches use the separate Neon staging branch.
- Production uses the separate Neon `production` branch.
- The Vercel project keeps SSO protection on Preview deployments; Production is intended to be reachable by approved portal users after release.

## Required application variables

Configure values in Vercel Project Settings → Environment Variables. Never commit credential values to GitHub.

| Name | Preview / Development | Production |
| --- | --- | --- |
| `DATABASE_URL` | Staging Neon connection using `bodeli_rdss_app` | Production Neon connection using `bodeli_rdss_app` |
| `BETTER_AUTH_SECRET` | Staging-only random secret | Separate Production-only random secret |
| `BETTER_AUTH_URL` | Canonical portal origin | `https://bodeli-rdss-portal.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | Canonical portal origin | `https://bodeli-rdss-portal.vercel.app` |
| `ALLOWED_EMAIL_DOMAINS` | `gebmail.com` | `gebmail.com` |
| `BOOTSTRAP_ADMIN_EMAIL` | Division Admin office email | Division Admin office email |
| `BOOTSTRAP_ADMIN_NAME` | `Division Admin` | `Division Admin` |
| `BOOTSTRAP_ADMIN_TOKEN` | One-time initial setup token | Separate one-time initial setup token |

The `BOOTSTRAP_ADMIN_TOKEN` must be stored as a sensitive Vercel environment variable. It is used only when the Division Admin credential account does not yet exist.

## Language preference schema migration

Apply `db/migrations/20261207_add_preferred_language.sql` using the direct connection for the target Neon branch before deploying the application code to that environment. The staging branch has already received this additive migration. Apply it to the separate production branch only as part of the production release, before production code is deployed. The migration defaults existing and new accounts to English and allows only `en`, `hi` or `gu`.

## Initial administrator setup

1. Deploy the application to the target environment.
2. Open `/setup-admin` on that environment.
3. Enter the configured Division Admin email and the matching environment's one-time setup token.
4. The Division Admin chooses a password of at least 14 characters.
5. Sign in at `/login`.
6. Remove that environment's `BOOTSTRAP_ADMIN_TOKEN` from Vercel after setup.

The endpoint is one-time: once the credential account exists, it returns a conflict and will not reset or replace the password.

## Staff provisioning

1. Division Admin opens **Staff Access**.
2. Create or reset the staff member using the pre-approved email, name and SDN.
3. Copy the randomly generated temporary password from the one-time display.
4. Share it with that staff member through a separate secure channel.
5. The staff member signs in and must set a new password before any portal data API is available.

Revoking a staff account or changing its SDN assignment invalidates existing sessions. Public self-registration is disabled.

## Release checklist

1. Confirm the GitHub default branch is `main` and CI passes.
2. Confirm the target Neon branch has the `preferred_language` migration before deploying the matching application code.
2. Confirm Preview uses the staging connection and Production uses the separate Production connection.
3. Complete the initial Division Admin setup in the target environment.
4. Test SDN Staff cross-SDN detail denial, Division Admin access, staff provisioning/reset, session revocation, duplicate TS rejection, correction reason, soft deletion and audit trail.
5. Verify 2-second refresh and all four Excel sheets using test-only data.
6. Confirm the historical workbook with the client before importing old TS data. The supplied KP.zip contained conversation screenshots, not the original workbook.

## Attachments

The application upload path stores private 4 MB PDF/JPG/PNG TS copies in the `ts_attachments` table. The empty `bodeli-ts-copies` object-storage bucket is not used by the application upload route.
