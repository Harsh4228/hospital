# 0016. Patients see their records through a shared link, not an account

Date: 2026-11-02 · Status: Accepted

## Context

Patients want to see their bills, receipts and appointments without coming to the desk. A full patient portal (accounts, passwords, self-booking) is listed as Later in `docs/features.md`. Sending one-time codes by SMS or WhatsApp costs money per message, and the project uses free services only for now.

Patient data is sensitive (DPDP Act): whatever is shown must be limited, read-only, auditable and easy to switch off.

## Decision

A new `portal` module. Staff with `portal.links.manage` share a **link** from the patient's record:

- The link holds a random 256-bit token, shown once; only its SHA-256 hash is stored. It expires after `PORTAL_LINK_DAYS` (default 7) and staff can switch it off.
- To open it, the patient enters their **date of birth and the last 4 digits of their phone**. Five wrong tries lock the link for good (staff share a new one); a per-device rate limit stops guessing across links.
- Opening gives a 30-minute `hs_portal` cookie (httpOnly, SameSite=Strict, path `/api/v1/public/portal`), separate from staff cookies. Switching a link off ends open views at once.
- The view is read-only: final bills with their lines, receipts, what is due, the deposit, and appointments from the last 90 days. No clinical notes, documents or other people's data.
- Every open, wrong try and view is audited against the patient, with the actor recorded as the patient (not the staff member who shared it).
- The page is `/my/<token>` on the hospital's own web address, not indexed by search engines.

The portal reads other modules only through their services (`billingService.portalView`, `appointmentsService.portalView`, `patientsService.brief`), so billing and appointments stay unaware of it.

## Consequences

- Date of birth and phone digits are weaker than a code sent to the phone. They are acceptable for read-only financial and appointment data with a short-lived, revocable link; when an SMS provider is added, the check becomes a one-time code to the phone on record without changing the link model.
- Staff must send the link only to the patient's own phone or email; the screen says so.
- Patient accounts, self-booking and online payment remain Later.
