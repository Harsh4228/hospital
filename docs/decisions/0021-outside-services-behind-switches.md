# 0021. Outside services are built behind switches that start off

Date: 2026-12-06 · Status: Accepted

## Context

Many hospital features depend on someone else's service: ABDM (ABHA numbers), SMS and WhatsApp gateways, video calls for teleconsultation, a PACS viewer for images, lab analyser imports, accounting exports and AI helpers. Each needs a contract, credentials or approval the hospital may not have yet. Waiting for all of them would hold back the screens that use them, and building to one vendor's API would tie the hospital to it.

## Decision

- Each outside service has one switch in `backend/.env.example`, off by default: `ABDM_ENABLED`, `MESSAGING_PROVIDER` (`none` or `console`), `VIDEO_PROVIDER` (`none` or `jitsi`), `LAB_ANALYSER_IMPORT`, `PACS_VIEWER_URL`, `AI_FEATURES_ENABLED`.
- The feature is complete without the service. A message is saved in the outbox as "not sent (messaging off)" and can be resent once a provider is set. Staff paste a video link by hand. ABHA numbers are typed in.
- A provider is a small driver behind one function (for example `messaging.send(message)`), chosen by the switch. A real gateway is a new driver, not a change to the modules that send.
- Turning a switch on never sends patient data anywhere new without that switch. AI helpers also need `ANTHROPIC_API_KEY`, and send patient data only while `AI_FEATURES_ENABLED` is true.

## Consequences

- A fresh install sends nothing outside the hospital. Staff see in the outbox and on screens that a service is off rather than finding out by silence.
- Each real integration (a specific SMS gateway, the ABDM sandbox, Tally) is still to be written as a driver, and needs its own credentials in `.env`.
