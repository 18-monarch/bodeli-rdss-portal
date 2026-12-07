# Bodeli RDSS Portal

A responsive, role-restricted portal for the Bodeli Division TS Register, RDSS cumulative progress and reporting.

## Application modules

- **Dashboard:** Day, Week, Month and All Time cumulative summaries, SDN-wise totals, material totals and project-component progress.
- **New TS:** Review-first registration with multiple project components, feeders, work lines and material rows.
- **TS Register:** Confirmed records filtered by server-enforced role and SDN access.
- **Reports:** Excel workbook with TS Register, SDN TS Amount, SDN Material and Project Components worksheets.
- **Staff Access:** Division Admin grant, reassign, re-enable and revoke actions.
- **Audit Log:** Recorded TS creation, Admin correction/soft deletion, attachments and access changes.

## Roles and visibility

- **Division Admin** can view division-wide details, manage SDN staff access, create TS for any SDN, correct confirmed records with a reason, and soft-delete with a reason.
- **SDN Staff** can create TS for their assigned SDN and see detailed TS records for that SDN only. Other SDNs are visible only as cumulative aggregate figures.
- SDN Staff cannot edit or delete a confirmed TS record.

All authorization is checked server-side against the active `user_access` record. The browser does not connect directly to the database.

## Data rules

- TS number is unique per SDN after normalization.
- A TS can be linked to multiple project components and is counted once per selected component.
- TC Capacity preserves the entered text; cumulative capacity uses the upper numeric value.
- DODP quantity is stored in Nos.; other line materials are normalized to km. Original input quantity/unit is retained.
- Reporting periods use India Standard Time. Weekly ranges run Monday through Sunday.
- Confirmed TS deletions are soft deletions. Administrative changes require a reason and write before/after audit data.

## Environment and security

- Neon PostgreSQL is the system of record.
- Better Auth email OTP is configured for pre-approved staff identities; sign-up is disabled.
- Staff OTP delivery requires the approved MGVCL SMTP relay. The application fails closed until the SMTP settings are configured.
- The public GitHub repository contains source only. Do not commit credentials, office email lists, TS records, client screenshots or any other private data.
- Staging and production must use separate database branches and Vercel environment variables.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Fill the required values using an approved development environment.
3. Run `npm install`.
4. Run `npm run dev`.

The full client workflow and deployment notes are in [docs/CLIENT_REQUIREMENTS.md](docs/CLIENT_REQUIREMENTS.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). The supplied KP.zip contained screenshots rather than the original historical workbook, so no historical TS entries were fabricated or imported.
