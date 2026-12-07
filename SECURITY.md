# Security policy

This is a public source repository for an internal-use portal. Public source visibility does not grant access to portal data.

- Never commit database URLs, Better Auth secrets, SMTP credentials, OTPs, staff email lists, TS records or client files.
- Use Vercel environment variables for deployment secrets.
- All database access must go through server-side route handlers after checking the Better Auth session and active `user_access` record.
- SDN Staff detail access must remain restricted to the assigned SDN. Division-wide access is reserved for Division Admin.
- Do not add public database endpoints or client-side database credentials.
- Report security issues privately to the repository owner instead of opening a public issue containing sensitive information.
