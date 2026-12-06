# Accounts module: entries for the shared files

The `accounts` module (backend `src/modules/accounts`, schema `accounts.prisma`, migration
`20261206470000_accounts`, frontend `features/accounts` and `app/(dashboard)/accounts`) is built,
but it does not edit the shared files. Paste the blocks below into them. Until you do, backend
`npm run typecheck` fails only on the missing permission strings and the `accounts_voucher` ID key;
in frontend `contract-check.ts` fails until `openapi.yaml` has the schemas and `npm run gen:api` is run.

After pasting: `npm run db:deploy`, `npm run db:seed` (permissions, the new role and the ID format),
`npm run gen:api` in frontend.

Double entry, money in paise. Vouchers are never edited or deleted: a wrong one is reversed by a
contra entry (a new voucher with debits and credits swapped). The default chart of accounts is
created on first use, per branch.

---

## 1. `backend/src/app.ts`

With the other route imports:

```ts
import { accountsRoutes } from './modules/accounts/accounts.routes.ts';
```

With the other `v1.use(...)` lines:

```ts
  v1.use(accountsRoutes);
```

No events are registered (accounts reads billing through `billingService`, on demand).

---

## 2. `backend/src/modules/auth/permissions.ts`

In `PERMISSIONS`:

```ts
  'accounts.read': { module: 'accounts', description: 'View the chart of accounts, vouchers, ledger statements, trial balance and day book, and export vouchers for Tally' },
  'accounts.vouchers.manage': { module: 'accounts', description: 'Add account groups and ledgers, post receipt, payment, journal and contra vouchers, and reverse a voucher' },
  'accounts.post': { module: 'accounts', description: 'Post the day-end summary journal from billing collections and bills' },
```

Default role bundles (`DEFAULT_ROLES`). Add to the existing role:

- `management`: `'accounts.read'`

And a new role (after `billing`):

```ts
  {
    key: 'accountant',
    name: 'Accountant',
    description: 'Chart of accounts, vouchers, day-end posting, ledgers and trial balance.',
    permissions: ['settings.read', 'billing.read', 'reports.read', 'accounts.read', 'accounts.vouchers.manage', 'accounts.post'],
  },
```

(`admin` gets everything through `ALL_PERMISSIONS`. If `reports.read` is not a permission key in
this file, drop it from the list.)

---

## 3. `backend/src/modules/settings/id-formats.ts`

In `ID_SEQUENCES`:

```ts
  accounts_voucher: { label: 'Accounts voucher', prefix: 'JV', resetRule: 'FINANCIAL_YEAR', padding: 6 },
```

---

## 4. `backend/src/common/events.ts`

Nothing.

---

## 5. Other modules: billing

Accounts uses only what `billingService` already exports: `collections(ctx, date)` and
`revenueLines(ctx, range)`. One small, optional improvement in
`backend/src/modules/billing/billing.repository.ts` (`revenueLines`) and `billing.service.ts`
(`revenueLines`) so GST is posted to "GST output" instead of being counted as income:

In the repository's `revenueLines` SQL, add the tax column:

```ts
    return prisma.$queryRaw<{ billId: string; serviceId: string | null; code: string; name: string; category: string; quantity: bigint; total: bigint; tax: bigint }[]>`
      SELECT i.bill_id AS "billId", i.service_id AS "serviceId", i.code, i.name, i.category,
             SUM(i.quantity)::bigint AS quantity, SUM(i.total_minor)::bigint AS total, SUM(i.tax_minor)::bigint AS tax
```

and in the service's `revenueLines` map, add `taxMinor: Number(r.tax)`. The accounts day-end reads
`taxMinor` when present and treats it as 0 otherwise, so it works before and after this change.

Known v1 limits of the day-end journal (documented in the day-end screen too): collections are
credited to "Patient receivables" whatever their kind (payments and advance deposits alike);
payer shares and credit notes are not posted separately.

---

## 6. `frontend/shared/config/navigation.ts`

Import `BookOpen`, `FileText`, `Scale`, `CalendarCheck` from `lucide-react` (skip any already
imported). New group after "Billing":

```ts
  {
    label: "Accounts",
    items: [
      { href: "/accounts", label: "Chart of accounts", icon: BookOpen, description: "Account groups and ledgers", permission: "accounts.read" },
      { href: "/accounts/vouchers", label: "Vouchers", icon: FileText, description: "Receipts, payments, journals and contra entries", permission: "accounts.read" },
      { href: "/accounts/trial-balance", label: "Trial balance", icon: Scale, description: "Ledger balances as on a date, and the Tally export", permission: "accounts.read" },
      { href: "/accounts/day-end", label: "Day-end posting", icon: CalendarCheck, description: "Post a day's billing to the books, and the day book", permission: "accounts.read" },
    ],
  },
```

---

## 7. `backend/openapi.yaml`

At the end of `tags:`:

```yaml
  - name: Accounts
```

Just before `components:` (at the end of `paths:`):

```yaml
  /accounts/chart:
    get:
      tags: [ Accounts ]
      summary: The chart of accounts, groups with their ledgers
      description: 'Permission: accounts.read. The first call for a branch creates the default groups and ledgers (cash, bank, patient receivables, OPD, IPD, pharmacy and lab income, GST output, suppliers payable).'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountChart' }
  /accounts/groups:
    post:
      tags: [ Accounts ]
      summary: Add an account group
      description: |
        Permission: accounts.vouchers.manage.
        422 DUPLICATE_CODE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ code, name, nature ]
              properties:
                code: { type: string, minLength: 1, maxLength: 20 }
                name: { type: string, minLength: 2, maxLength: 100 }
                nature: { $ref: '#/components/schemas/AccountNature' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountGroup' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/ledgers:
    post:
      tags: [ Accounts ]
      summary: Add a ledger to a group
      description: |
        Permission: accounts.vouchers.manage.
        422 DUPLICATE_CODE, GROUP_NOT_FOUND.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AccountLedgerInput' }
      responses:
        '201':
          description: Added
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountLedger' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/ledgers/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    patch:
      tags: [ Accounts ]
      summary: Edit a ledger, or deactivate it
      description: 'Permission: accounts.vouchers.manage. System ledgers keep their group and cannot be deactivated (422 SYSTEM_LEDGER). 409 when the version is stale.'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version ]
              properties:
                version: { type: integer }
                name: { type: string, minLength: 2, maxLength: 100 }
                groupId: { type: string, format: uuid }
                cashOrBank: { type: boolean }
                openingBalanceMinor: { type: integer, description: Paise; positive is a debit balance, negative a credit balance }
                isActive: { type: boolean }
      responses:
        '200':
          description: Saved
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountLedger' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/ledgers/{id}/statement:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Accounts ]
      summary: A ledger's entries in a date range, with the running balance
      description: 'Permission: accounts.read. Balances are signed: positive is debit, negative credit. The opening balance includes every entry before from. 422 INVALID_RANGE (to before from, or more than 366 days).'
      parameters:
        - { name: from, in: query, required: true, schema: { type: string, format: date } }
        - { name: to, in: query, required: true, description: Last day included, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/LedgerStatement' }
        '404': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/vouchers:
    get:
      tags: [ Accounts ]
      summary: Vouchers, newest first
      description: 'Permission: accounts.read. Search by voucher number or narration.'
      parameters:
        - $ref: '#/components/parameters/page'
        - $ref: '#/components/parameters/pageSize'
        - $ref: '#/components/parameters/search'
        - { name: type, in: query, schema: { $ref: '#/components/schemas/VoucherType' } }
        - { name: from, in: query, schema: { type: string, format: date } }
        - { name: to, in: query, schema: { type: string, format: date } }
        - { name: sort, in: query, description: "Column to sort by, with a leading - for the reverse order. Without it the list is newest first.", schema: { type: string, enum: [ voucherDate, -voucherDate, voucherNumber, -voucherNumber, totalMinor, -totalMinor ] } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                allOf:
                  - $ref: '#/components/schemas/PageMeta'
                  - type: object
                    required: [ data ]
                    properties:
                      data: { type: array, items: { $ref: '#/components/schemas/AccountVoucher' } }
    post:
      tags: [ Accounts ]
      summary: Post a receipt, payment, journal or contra voucher
      description: |
        Permission: accounts.vouchers.manage. Posted at once; never edited (reverse it instead).
        Each line is a debit or a credit, not both; total debits must equal total credits.
        A receipt debits a cash or bank ledger, a payment credits one, and a contra uses only cash and bank ledgers.
        422 UNBALANCED_VOUCHER, INVALID_LINE, LEDGER_NOT_FOUND, LEDGER_INACTIVE, VOUCHER_TYPE_RULE, DATE_IN_FUTURE.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/AccountVoucherInput' }
      responses:
        '201':
          description: Posted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountVoucher' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/vouchers/{id}:
    parameters:
      - $ref: '#/components/parameters/id'
    get:
      tags: [ Accounts ]
      summary: One voucher with its lines
      description: 'Permission: accounts.read.'
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountVoucher' }
        '404': { $ref: '#/components/responses/Error' }
  /accounts/vouchers/{id}/reverse:
    parameters:
      - $ref: '#/components/parameters/id'
    post:
      tags: [ Accounts ]
      summary: Reverse a voucher with a contra entry
      description: |
        Permission: accounts.vouchers.manage. Posts a new voucher dated today with the debits and credits swapped, and marks the original reversed. Returns the new voucher.
        A reversed day-end journal lets that day be posted again.
        422 VOUCHER_REVERSED, VOUCHER_IS_REVERSAL. 409 when the version is stale.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ version, reason ]
              properties:
                version: { type: integer }
                reason: { type: string, minLength: 3, maxLength: 300 }
      responses:
        '201':
          description: Reversed
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountVoucher' }
        '404': { $ref: '#/components/responses/Error' }
        '409': { $ref: '#/components/responses/Error' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/day-end:
    get:
      tags: [ Accounts ]
      summary: The summary journal a day's billing would post, and whether it is posted
      description: 'Permission: accounts.read. Reads the day''s collections by payment mode and the bills finalised that day from billing.'
      parameters:
        - { name: date, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DayEndPreview' }
    post:
      tags: [ Accounts ]
      summary: Post a day's billing to the books as one summary journal
      description: |
        Permission: accounts.post. Once per date: 422 DAY_END_POSTED if the day already has a journal that is not reversed.
        422 DAY_NOT_OVER (the date must be before today), NOTHING_TO_POST.
      parameters:
        - $ref: '#/components/parameters/idempotencyKey'
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [ date ]
              properties:
                date: { type: string, format: date }
      responses:
        '201':
          description: Posted
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/AccountVoucher' }
        '400': { $ref: '#/components/responses/ValidationError' }
        '422': { $ref: '#/components/responses/Error' }
  /accounts/trial-balance:
    get:
      tags: [ Accounts ]
      summary: Every ledger's balance as on a date
      description: 'Permission: accounts.read. Includes opening balances. Without asOn, as on today.'
      parameters:
        - { name: asOn, in: query, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/TrialBalance' }
  /accounts/day-book:
    get:
      tags: [ Accounts ]
      summary: Every voucher dated a day, with its lines
      description: 'Permission: accounts.read.'
      parameters:
        - { name: date, in: query, required: true, schema: { type: string, format: date } }
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: object
                required: [ data ]
                properties:
                  data: { $ref: '#/components/schemas/DayBook' }
  /accounts/tally-export:
    get:
      tags: [ Accounts ]
      summary: Vouchers in a date range as Tally import XML
      description: 'Permission: accounts.read. A download for Tally''s Import Data; ledger names must exist in Tally with the same names. 422 INVALID_RANGE (more than 366 days).'
      parameters:
        - { name: from, in: query, required: true, schema: { type: string, format: date } }
        - { name: to, in: query, required: true, description: Last day included, schema: { type: string, format: date } }
      responses:
        '200':
          description: The XML file
          content:
            application/xml: {}
        '422': { $ref: '#/components/responses/Error' }
```

At the end of the file (under `components: schemas:`):

```yaml
    AccountNature:
      type: string
      enum: [ ASSET, LIABILITY, INCOME, EXPENSE, EQUITY ]

    VoucherType:
      type: string
      enum: [ RECEIPT, PAYMENT, JOURNAL, CONTRA ]

    AccountGroup:
      type: object
      required: [ id, code, name, nature, isSystem ]
      properties:
        id: { type: string, format: uuid }
        code: { type: string }
        name: { type: string }
        nature: { $ref: '#/components/schemas/AccountNature' }
        isSystem: { type: boolean }

    AccountLedgerInput:
      type: object
      required: [ groupId, code, name ]
      properties:
        groupId: { type: string, format: uuid }
        code: { type: string, minLength: 1, maxLength: 20 }
        name: { type: string, minLength: 2, maxLength: 100 }
        cashOrBank: { type: boolean, default: false }
        openingBalanceMinor: { type: integer, default: 0, description: Paise; positive is a debit balance, negative a credit balance }

    AccountLedger:
      type: object
      required: [ id, groupId, groupName, nature, code, name, systemKey, cashOrBank, openingBalanceMinor, isActive, version ]
      properties:
        id: { type: string, format: uuid }
        groupId: { type: string, format: uuid }
        groupName: { type: string }
        nature: { $ref: '#/components/schemas/AccountNature' }
        code: { type: string }
        name: { type: string }
        systemKey: { type: string, nullable: true, description: 'Set on the default ledgers the day-end posting uses (CASH, BANK, PATIENT_RECEIVABLES ...)' }
        cashOrBank: { type: boolean }
        openingBalanceMinor: { type: integer }
        isActive: { type: boolean }
        version: { type: integer }

    AccountChart:
      type: object
      required: [ groups ]
      properties:
        groups:
          type: array
          items:
            allOf:
              - $ref: '#/components/schemas/AccountGroup'
              - type: object
                required: [ ledgers ]
                properties:
                  ledgers: { type: array, items: { $ref: '#/components/schemas/AccountLedger' } }

    AccountVoucherInput:
      type: object
      required: [ type, voucherDate, narration, lines ]
      properties:
        type: { $ref: '#/components/schemas/VoucherType' }
        voucherDate: { type: string, format: date }
        narration: { type: string, minLength: 3, maxLength: 500 }
        lines:
          type: array
          minItems: 2
          maxItems: 50
          items:
            type: object
            required: [ ledgerId, debitMinor, creditMinor ]
            properties:
              ledgerId: { type: string, format: uuid }
              debitMinor: { type: integer, minimum: 0 }
              creditMinor: { type: integer, minimum: 0 }
              note: { type: string, maxLength: 200, nullable: true }

    AccountVoucherLine:
      type: object
      required: [ id, ledgerId, ledgerCode, ledgerName, debitMinor, creditMinor, note ]
      properties:
        id: { type: string, format: uuid }
        ledgerId: { type: string, format: uuid }
        ledgerCode: { type: string }
        ledgerName: { type: string }
        debitMinor: { type: integer }
        creditMinor: { type: integer }
        note: { type: string, nullable: true }

    AccountVoucher:
      type: object
      required: [ id, voucherNumber, type, voucherDate, narration, totalMinor, status, source, dayEndDate, reversalOf, reversedBy, reversedAt, reverseReason, createdAt, createdByName, lines, version ]
      properties:
        id: { type: string, format: uuid }
        voucherNumber: { type: string, example: JV-2026-000123 }
        type: { $ref: '#/components/schemas/VoucherType' }
        voucherDate: { type: string, format: date }
        narration: { type: string }
        totalMinor: { type: integer, description: Total of the debits (equal to the credits) }
        status: { type: string, enum: [ POSTED, REVERSED ] }
        source: { type: string, enum: [ MANUAL, DAY_END, REVERSAL ] }
        dayEndDate: { type: string, format: date, nullable: true, description: The billing day a day-end journal posts }
        reversalOf:
          type: object
          nullable: true
          required: [ id, voucherNumber ]
          properties:
            id: { type: string, format: uuid }
            voucherNumber: { type: string }
        reversedBy:
          type: object
          nullable: true
          required: [ id, voucherNumber ]
          properties:
            id: { type: string, format: uuid }
            voucherNumber: { type: string }
        reversedAt: { type: string, format: date-time, nullable: true }
        reverseReason: { type: string, nullable: true }
        createdAt: { type: string, format: date-time }
        createdByName: { type: string, nullable: true }
        lines: { type: array, items: { $ref: '#/components/schemas/AccountVoucherLine' } }
        version: { type: integer }

    LedgerStatement:
      type: object
      required: [ ledger, from, to, openingMinor, debitMinor, creditMinor, closingMinor, entries ]
      properties:
        ledger: { $ref: '#/components/schemas/AccountLedger' }
        from: { type: string, format: date }
        to: { type: string, format: date }
        openingMinor: { type: integer, description: Signed; positive is debit }
        debitMinor: { type: integer }
        creditMinor: { type: integer }
        closingMinor: { type: integer }
        entries:
          type: array
          items:
            type: object
            required: [ voucherId, voucherNumber, voucherDate, type, narration, debitMinor, creditMinor, balanceMinor ]
            properties:
              voucherId: { type: string, format: uuid }
              voucherNumber: { type: string }
              voucherDate: { type: string, format: date }
              type: { $ref: '#/components/schemas/VoucherType' }
              narration: { type: string }
              debitMinor: { type: integer }
              creditMinor: { type: integer }
              balanceMinor: { type: integer }

    TrialBalance:
      type: object
      required: [ asOn, rows, debitMinor, creditMinor ]
      properties:
        asOn: { type: string, format: date }
        rows:
          type: array
          items:
            type: object
            required: [ ledgerId, code, name, groupName, nature, debitMinor, creditMinor ]
            properties:
              ledgerId: { type: string, format: uuid }
              code: { type: string }
              name: { type: string }
              groupName: { type: string }
              nature: { $ref: '#/components/schemas/AccountNature' }
              debitMinor: { type: integer, description: The closing balance when it is a debit, else 0 }
              creditMinor: { type: integer, description: The closing balance when it is a credit, else 0 }
        debitMinor: { type: integer }
        creditMinor: { type: integer }

    DayBook:
      type: object
      required: [ date, vouchers, debitMinor, creditMinor ]
      properties:
        date: { type: string, format: date }
        vouchers: { type: array, items: { $ref: '#/components/schemas/AccountVoucher' } }
        debitMinor: { type: integer }
        creditMinor: { type: integer }

    DayEndPreview:
      type: object
      required: [ date, posted, voucher, collectedMinor, billedMinor, lines ]
      properties:
        date: { type: string, format: date }
        posted: { type: boolean }
        voucher: { allOf: [ { $ref: '#/components/schemas/AccountVoucher' } ], nullable: true }
        collectedMinor: { type: integer, description: Net money taken (payments and deposits less refunds), advance moves excluded }
        billedMinor: { type: integer, description: Total of bills finalised that day }
        lines:
          type: array
          items:
            type: object
            required: [ ledgerId, ledgerName, debitMinor, creditMinor ]
            properties:
              ledgerId: { type: string, format: uuid }
              ledgerName: { type: string }
              debitMinor: { type: integer }
              creditMinor: { type: integer }
```

---

## 8. Docs (`docs/features.md`)

Change the row:

```md
| Export to accounting software (Tally, QuickBooks) | v1 (built: Tally XML voucher export from Accounts; QuickBooks later) | Accounts |
```

And add a new section (or rows, after the Billing section):

```md
## Accounts (`accounts`)

| Feature | Scope | Used by |
| --- | --- | --- |
| Chart of accounts: groups and ledgers, defaults created on first use | v1 (built) | Accounts |
| Receipt, payment, journal and contra vouchers; debits equal credits; reversal by contra entry | v1 (built) | Accounts |
| Day-end posting of billing collections and bills as one summary journal, once per day | v1 (built) | Accounts |
| Ledger statement, trial balance, day book | v1 (built) | Accounts, management |
```

---

## 9. Env

None.

---

## 10. Left for polish

- Ledger edit screen (the `PATCH /accounts/ledgers/{id}` API exists; no form yet).
- Voucher detail page and printable voucher (lines show in the voucher list).
- Day book date range and print; trial balance grouped by account group with subtotals.
- Server-side sort/search on the chart of accounts (it is a small, fully loaded list).
- Day-end: separate posting of deposits (as advance liability), payer shares and credit notes.
- Tally export of ledger masters (only vouchers are exported; ledgers must exist in Tally).
- An API test for concurrent day-end posts (the service locks per date; untested against a real DB).

---

## 11. Verification

- Backend: `npx prisma validate` and `npx prisma generate` passed. `npx vitest run src/modules/accounts`:
  12 tests passed. `npx tsc --noEmit`: the only errors in accounts files are the missing
  `accounts.*` permission strings (routes) and the `accounts_voucher` ID key, both supplied above.
- Frontend: `npx vitest run features/accounts`: 8 tests passed (schemas, voucher form, reverse dialog).
  `npx eslint` clean. `npx tsc --noEmit`: only `contract-check.ts` errors, until the openapi blocks
  are pasted and `npm run gen:api` is run.
- `routes.test.ts` will fail on the 15 accounts routes until the openapi paths are pasted.
