# Field

A field is a label, an input, and an optional hint or error, stacked in that order.

- Labels sit above inputs, never inside as placeholder text, so they stay visible while typing.
- Required fields carry a `critical` asterisk; optional ones say "(optional)" only on long forms.
- Errors replace the hint, say what to do ("Enter a real date, for example 14/03/1984"), and thicken the border to 2px `critical`.
- Input borders use `border-strong` to meet 3:1 contrast. Height is 40px.
- Size the input to the expected answer: a phone field is not full width.

Classes: `h-field` (add `h-field--error`), `h-label`, `h-input`, `h-hint`, `h-error`.
