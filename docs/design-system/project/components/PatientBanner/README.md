# PatientBanner

The patient banner sits at the top of every screen about one patient, so staff always confirm who they are working on before acting.

- Always shows: full name, sex and age, MRN, current location (bed or OPD room), treating doctor.
- Allergies show as a red outlined flag on the right. If there are none, show "No known allergies" as a neutral pill; never leave it blank, because blank reads as "not checked".
- MRN, bed code and blood group are set in the mono face.
- The banner stays sticky when the page scrolls. It is the only element on clinical screens allowed to stick.

Classes: `h-banner`, `h-avatar`, `h-banner__name`, `h-banner__meta`, `h-banner__flags`, `h-allergy`.
