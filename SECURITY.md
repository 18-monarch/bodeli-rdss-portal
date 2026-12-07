# Security policy

This is a public source repository for an internal-use portal. Public source visibility does not grant access to portal data.

- Never commit database URLs, Better Auth secrets, bootstrap tokens, staff temporary passwords, staff email lists, TS records or client files.
- Use Vercel sensitive environment variables for deployment secrets.
- Password sign-up is disabled. Only an authenticated Division Admin may create or reset an SDN staff credential.
- Initial Division Admin setup uses a one-time token and is disabled after the credential account has been created. Remove the token from Vercel after setup.
- Passwords are hashed with Better Auth's credential password implementation; plaintext values are never stored.
- First-login setup is enforced at both the page and portal API layer. A temporary credential cannot access portal data until changed.
- Revoking or reassigning staff access invalidates existing sessions.
- All database access goes through server-side route handlers after checking the Better Auth session and active `user_access` record.
- SDN Staff detail access remains restricted to the assigned SDN. Division-wide access is reserved for Division Admin.
- Do not add public database endpoints or client-side database credentials.
- Report security issues privately to the repository owner instead of opening a public issue containing sensitive information.
