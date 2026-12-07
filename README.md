# Bodeli RDSS Portal

A role-restricted web portal for the Bodeli Division RDSS TS Register and progress reporting.

## Repository and data boundary

- This repository contains application source and deployment documentation.
- The Neon PostgreSQL database is the system of record for users, SDN access, TS records, materials, work lines, project components and audit history.
- No real TS records, OTPs, credentials, SMTP secrets, or database connection strings belong in this public repository.
- Production access must be enforced by application authentication and server-side role checks. Repository visibility does not make application data public.

## Roles

- **Division Admin:** division-wide view, SDN access administration, confirmed-record correction/deletion, reports and exports.
- **SDN Staff:** create and view records for their assigned SDN; division-wide figures are limited to aggregate summaries.

## Core workflow

1. Staff sign in using an approved MGVCL office identity.
2. Staff select **New TS**, enter TS, component, feeder/work-line and material details, then review.
3. **Confirm & Save** persists the record. A confirmed record is immutable to SDN Staff.
4. Division Admin can edit or soft-delete confirmed records with an audit reason.
5. Cumulative reports and Excel exports use the IST confirmation date.

## Environments

Use separate Neon branches and Vercel environments for preview/staging and production. Configure secrets in Vercel Environment Variables only.

Required runtime configuration is documented in the deployment guide as the application is completed.
