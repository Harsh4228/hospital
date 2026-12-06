# 0022. Radiology is its own module; PACS is a viewer link

Date: 2026-12-06 · Status: Accepted

## Context

Imaging (X-ray, CT, MRI, ultrasound) was ordered from OPD as a service on the visit bill, with no worklist or report. Radiology shares lab's shape (order, work, report, verify) but has different staff, permissions, modalities and a narrative report rather than result values. Images themselves live in a PACS, which hospitals buy separately.

## Decision

- A separate `radiology` module (`radiology_order`, `radiology_report`, `radiology_addendum`) with its own permissions, not more columns in `lab`.
- One order per study, from an IMAGING service in the price master, with an accession number (`radiology_accession`). Flow: ORDERED, SCHEDULED, PERFORMED, REPORTED (draft), VERIFIED (released).
- The writer of a draft cannot verify it. A released report is never edited; corrections are addenda.
- OPD studies are created by radiology's own `OpdVisitCompleted` handler and are already charged on the visit bill; walk-in orders open a bill like walk-in lab orders.
- We store no images. When `PACS_VIEWER_URL` is set (decision 0021), a performed study returns a viewer link with the accession number; otherwise none.

## Consequences

- Lab and radiology can change separately, and roles can give one without the other.
- A hospital needs at least two people who can report or verify.
- Inpatient studies are not yet charged to the running bill: IPD has no way to give radiology the admission's bill. Until it does, the ward adds them by hand.
- Real DICOM integration (modality worklist, storing studies) is a later driver behind the same switch.
