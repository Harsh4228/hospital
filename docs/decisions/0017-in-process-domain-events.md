# 0017. In-process synchronous domain events

Date: 2026-11-09 · Status: Accepted

## Context

When an event occurs in one clinical module—such as completing an OPD visit (`OpdVisitCompleted`) or verifying a lab result (`LabResultVerified`)—other modules must react without introducing tight coupling or cyclic dependencies between modules (e.g. OPD importing Lab, or Lab importing OPD).

Furthermore, clinical operations often require transactional consistency: if an OPD visit finishes and triggers lab orders, or an inpatient admission triggers bed assignment, they must succeed together or roll back as an atomic unit.

## Decision

We use a lightweight, typed in-process event publisher (`backend/src/common/events.ts`):

1. `publish(ctx, event, tx)` runs registered event handlers synchronously inside the caller's database transaction (`tx: Db`).
2. Event payloads contain plain identifiers and primitives (IDs, numbers, strings), never Prisma entity rows or model instances.
3. Modules register their handlers at application startup (`app.ts`).
4. Heavy asynchronous jobs or background workers remain in `src/jobs/` (BullMQ); domain side-effects requiring transactional consistency use this in-process event bus.

## Consequences

- Modules remain decoupled while maintaining strict transactional atomicity.
- No external message broker (Kafka/RabbitMQ) is needed for v1.
- Handler failures will abort the publishing transaction, preventing orphaned or desynchronized domain state.

