# 0003. JWT access tokens and rotating refresh tokens in httpOnly cookies

Date: 2026-10-21 · Status: Accepted

## Context

Staff use shared ward and front-desk computers. Health data must not leak through stolen tokens or forgotten sessions. A mobile app is planned later.

## Decision

- **Access token**: a JWT (HS256) valid for 15 minutes. It names the user only; role, permissions and active status are loaded on each request, with a 30-second cache, so a deactivation or permission change applies within seconds.
- **Refresh token**: 32 random bytes, stored only as a SHA-256 hash. It rotates on every refresh, and a session ends 12 hours after login at most. Reuse of a rotated token ends the whole session, after a 30-second grace window for two tabs refreshing together.
- **Web app**: both tokens travel in httpOnly, `SameSite=Strict` cookies. The web app forwards `/api/*` to the API, so the cookies are same-origin. JavaScript never sees a token.
- **Mobile and scripts**: the same tokens come back in the login response body and can be sent as `Authorization: Bearer`.
- **Shared computers**: logout after inactivity (set per hospital, default 15 minutes), lockout after 5 wrong passwords, and a temporary password that must be changed after an account is created or reset.

## Consequences

- No token can be read by page scripts, which limits the damage from cross-site scripting.
- `SameSite=Strict` cookies and JSON-only request bodies block cross-site request forgery without a separate CSRF token.
- Revoking a session takes effect at once for refresh, and within 15 minutes at most for an access token already issued.
- The session cache lives in the API process. With several API processes later, permission changes may take up to 30 seconds to reach all of them.
