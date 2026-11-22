# 0019. A ward can be kept for one gender, and admission enforces it

Date: 2026-11-22 · Status: Accepted

## Context

General wards are often separate for men and women. The ward name said so ("General ward (female)"), but nothing stopped the admissions desk from putting a man in a female ward bed: the bed picker listed every free bed and the API accepted any.

## Decision

- `beds_ward.gender` (`MALE`, `FEMALE` or null for anyone), set on the bed setup screen.
- The beds service refuses to assign or move a patient into a bed whose ward is kept for the other gender (`WARD_GENDER`, 422). It checks the patient's recorded gender itself, so every path (admission, emergency admission, transfer) is covered.
- A patient whose gender is `OTHER` or `UNKNOWN` (an unidentified emergency arrival) is not held back; staff decide.
- The admit, emergency admit and move-bed dialogs list only beds that suit the patient.

## Consequences

- Existing wards have no gender until someone sets it; until then they take anyone, as before.
- A ward cannot take "children only" or similar; age is not part of the rule.
