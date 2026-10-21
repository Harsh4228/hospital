# Alert

An alert is a message about the current screen, with a bold one-line title and a sentence that says what to do next.

- **Critical**: something clinical or irreversible, such as critical lab values or a drug interaction. Stays until acknowledged.
- **Warning**: something that blocks later, such as a pending pre-auth or an expiring batch.
- **Info**: instructions, such as fasting or a room change.
- **Success**: a completed action that had side effects elsewhere. Short-lived actions use a toast instead.
- The 4px stripe on the left repeats the tone. Text is `ink` on the soft background; only the title takes the tone color.

Classes: `h-alert h-alert--critical | --warning | --info | --success`.
