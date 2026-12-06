# 0023. Blood bank tracks each bag; issue only after a compatible cross-match

Date: 2026-12-06 · Status: Accepted

## Context

Blood is stock, but a wrong unit can kill a patient. Each donation splits into components (whole blood, PRBC, FFP, platelets, cryo) with very different shelf lives, and every unit must be traceable from donor to recipient. A count per group, as pharmacy keeps per batch, cannot answer "who got bag X".

## Decision

- The `bloodbank` module keeps one row per bag: component, group, collected and expiry dates, screening status and where it went. Bag numbers come from `blood_bag`.
- Bags stay in quarantine until screening is recorded: non-reactive releases them to stock, reactive discards them and withdraws the donor.
- Donor eligibility (age 18 to 65, interval since the last donation, deferrals, haemoglobin and weight) is a service rule.
- A bag can be issued to a patient only when its latest cross-match for that request is COMPATIBLE, inside a transaction that stops two people issuing the same bag.
- Nothing is deleted: expired or broken bags are discarded with a reason, and transfusion reactions are recorded against the issue.
- Issuing publishes `BloodbankUnitIssued` so billing can charge it without blood bank knowing about bills.

## Consequences

- Full donor-to-recipient traceability, and near-expiry stock is visible per bag.
- More rows than a count per group, which is fine at hospital volumes.
- Billing has no handler for `BloodbankUnitIssued` yet, so issued bags are not charged until it does.
