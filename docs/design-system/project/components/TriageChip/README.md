# TriageChip

The triage chip shows a patient's Manchester Triage category in the emergency module, with the number and the name together so it never relies on color alone.

- Target times: 1 Immediate (0 min), 2 Very urgent (10 min), 3 Urgent (60 min), 4 Standard (120 min), 5 Non-urgent (240 min).
- Colors are the `triage-*` tokens. They are the same in light and dark themes, because staff learn them as fixed colors.
- Use these colors only for triage. Do not reuse triage red for errors or triage green for success; those use `critical` and `success`.
- If the hospital uses a different scale (ESI, CTAS), keep five levels and rename the labels.

Classes: `h-triage h-triage--1` to `--5`, number in a `<b>`.
