# DataTable

Tables are the main surface of the staff app: queues, bed lists, lab results, bills, stock.

- Header row on `surface-sunken`, 13px `ink-muted` labels. Rows are separated by `border` hairlines; no zebra stripes and no vertical rules.
- Numbers, IDs and times are mono and right-aligned when they are values to compare.
- A selected row uses `primary-soft`. Row actions sit in the last column, one secondary button at most, the rest as ghost.
- Lab values out of range get a tinted cell and a text flag ("H", "L", "H!" for critical) so the meaning survives printing and color blindness.
- Wide tables scroll inside their own container; the page itself never scrolls sideways.

Classes: `h-table-wrap`, `h-table`, `num`, `flag-high`, `flag-abn`, `is-selected`.
