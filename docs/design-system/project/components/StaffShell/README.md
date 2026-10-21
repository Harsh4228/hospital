# StaffShell

The staff shell is the frame for every internal screen: a top bar, a left sidebar grouped by task, and a main area on `ground`.

- **Top bar** (52px, `surface`): logo, global patient search (name, MRN or phone), the user's current location (OPD room, ward, counter), and their avatar.
- **Sidebar** (208px, `surface-sunken`): links grouped under eyebrow labels by when staff use them (Today, Clinical, Admin). Show only modules the user's role can open. The active link uses `primary-soft`.
- **Main**: page title row with one primary action on the right, then up to four stat cards, then the working table. Padding `space-6`.
- On tablets the sidebar collapses to icons; on phones it becomes a bottom sheet. Nurses on ward rounds use tablets, so test there first.
- The night-shift dark theme is a user setting in the top bar menu, not automatic.
