# StatusPill

A status pill shows the state of one record (appointment, bed, bill, lab order, stock item) in a word or two.

The same state always uses the same tone across modules:

| Tone | Token pair | Means | Examples |
| --- | --- | --- | --- |
| info | `info` on `info-soft` | planned, nothing to do yet | Scheduled, Ordered |
| primary | `primary` on `primary-soft` | in progress with us | Checked in, Occupied, Sample collected |
| warning | `warning` on `warning-soft` | needs attention soon | Waiting 35 min, Part paid, Cleaning |
| success | `success` on `success-soft` | done | Completed, Paid, Discharged |
| critical | `critical` on `critical-soft` | failed or urgent | No-show, Critical value, Low stock |
| neutral | `ink-muted` on `surface-sunken` | not active | Draft, Cancelled |

The dot repeats the tone so the state still reads in a printed grey copy. Keep the label to two words. Classes: `h-pill h-pill--<tone>`.
