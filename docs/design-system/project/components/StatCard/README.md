# StatCard

A stat card shows one number a role checks many times a day, with one line of context under it.

- Put at most four in a row at the top of a dashboard; everything else belongs in tables or reports.
- The number is set in the mono face (`vital` style family) so digits line up across cards.
- Add a meter only for a ratio with a limit, such as bed occupancy. The meter turns `warning` above 85%.
- The context line answers "is this normal?": compare to a target, show the urgent subset, or split by type.

Classes: `h-stats` grid, `h-stat`, `h-eyebrow`, `h-stat__value`, `h-stat__meta`, `h-meter`.
