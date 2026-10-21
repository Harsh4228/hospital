# Button

Buttons start an action; use one primary button per view and label it with the verb plus the object ("Book appointment", not "Submit").

- **Primary** (`primary` fill): the main action of the screen or dialog.
- **Secondary** (surface with `border-strong`): every other action next to it.
- **Ghost**: low-stakes actions in tables and toolbars, such as Cancel or Edit.
- **Danger** (`critical` fill): discharge, delete, cancel a bill. Always confirm in a dialog that repeats the patient name.
- Height is 40px (32px for `--sm` inside tables). Corners are `radius-sm`.
- Disabled buttons explain why nearby (for example "Add at least one item to generate a bill").

Classes: `h-btn` plus `h-btn--primary | --secondary | --ghost | --danger`, optional `h-btn--sm`.
