# Deployment and environment configuration

## Environments

- Vercel project: `bodeli-rdss-portal`
- Preview builds come from branch `main`.
- Neon staging branch and database are separate from production.
- Production must not be enabled until login, role boundaries, exports and live data have been acceptance-tested.

## Required application variables

Configure these in Vercel Project Settings → Environment Variables. Do not commit values to this repository.

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon staging connection using the restricted `bodeli_rdss_app` role |
| `BETTER_AUTH_SECRET` | Random Better Auth session/signing secret |
| `BETTER_AUTH_URL` | Canonical application origin |
| `NEXT_PUBLIC_APP_URL` | Canonical browser auth origin |
| `ALLOWED_EMAIL_DOMAINS` | Approved office email domain allowlist |

## Approved office email OTP

The application uses Better Auth email OTP. Sign-up is disabled and OTP requests are accepted only for an active `user_access` entry. A recipient-based rate limit is recorded in `otp_send_events`.

The MGVCL-approved mail relay must be supplied by MGVCL IT before staff sign-in can work. Configure these Vercel variables only after the relay has been approved:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM`

Until all required SMTP values are present, OTP delivery fails closed with a clear configuration message. Do not place relay credentials in GitHub, screenshots or chat.

## Release checklist

1. Confirm the GitHub repository default branch is `main`.
2. Connect the existing Vercel project to `18-monarch/bodeli-rdss-portal` under Project Settings → Git if automatic push deployments are required.
3. Add approved SMTP variables to Preview and verify OTP send, verify, session persistence and sign-out.
4. Test SDN Staff cross-SDN detail denial, Admin access, duplicate TS rejection, correction reason, soft deletion and audit trail.
5. Verify 2-second refresh and all four Excel sheets with test-only data.
6. Only then plan the production database branch, production secrets and production deployment.

## Attachments

Staging uses the `ts_attachments` table for private 4 MB PDF/JPG/PNG copies. The empty `bodeli-ts-copies` object-storage bucket is not part of the application upload path yet.
