import { auditService } from '../../audit/index.ts';
import { badRequest, businessRule, forbidden, notFound } from '../../common/errors.ts';
import { toPage } from '../../common/pagination.ts';
import { assertVersion } from '../../common/optimistic-lock.ts';
import type { AuthedContext } from '../../common/request-context.ts';
import { prisma } from '../../database/client.ts';
import { usersService } from '../auth/index.ts';
import { settingsService } from '../settings/index.ts';
import { inventoryRepository as repo } from './inventory.repository.ts';
import { activeItems, allocateFirstExpiry, checkLowStock, hospitalToday, inDate, scope, stamp } from './inventory.shared.ts';
import type { CreateIndentInput, IssueIndentInput, ListIndentsQuery } from './inventory.schemas.ts';

export const indentsService = {
  // ---- Indents ----

  async listIndents(ctx: AuthedContext, query: ListIndentsQuery) {
    const { rows, total } = await repo.listIndents(ctx.user.branchId, query);
    const [departments, names] = await Promise.all([
      settingsService.departmentNames(ctx, rows.map((r) => r.departmentId)),
      usersService.names(ctx, rows.map((r) => r.requestedBy)),
    ]);
    return toPage(
      rows.map(({ _count, ...i }) => ({
        ...i,
        department: { id: i.departmentId, name: departments.get(i.departmentId) ?? null },
        requestedByName: names.get(i.requestedBy) ?? null,
        lineCount: _count.lines,
      })),
      total,
      query,
    );
  },

  async getIndent(ctx: AuthedContext, id: string) {
    const indent = await repo.findIndent(ctx.user.branchId, id);
    if (!indent) throw notFound('Indent');
    const [departments, names] = await Promise.all([
      settingsService.departmentNames(ctx, [indent.departmentId]),
      usersService.names(ctx, [indent.requestedBy]),
    ]);
    return {
      ...indent,
      department: { id: indent.departmentId, name: departments.get(indent.departmentId) ?? null },
      requestedByName: names.get(indent.requestedBy) ?? null,
      lines: indent.lines.map((l) => ({ ...l, quantityRemaining: l.quantityRequested - l.quantityIssued })),
    };
  },

  async createIndent(ctx: AuthedContext, input: CreateIndentInput) {
    const department = await settingsService.getDepartment(ctx, input.departmentId);
    if (!department || !department.isActive) throw businessRule('INVALID_DEPARTMENT', 'Choose an active department from this branch.');
    await activeItems(ctx, input.lines.map((l) => l.itemId));

    const id = await prisma.$transaction(async (tx) => {
      const indentNumber = await settingsService.nextId(ctx, 'inventory_indent', tx);
      const indent = await repo.createIndent(
        {
          ...scope(ctx),
          ...stamp(ctx),
          indentNumber,
          departmentId: department.id,
          note: input.note,
          requestedBy: ctx.user.id,
          lines: { create: input.lines.map((l) => ({ ...scope(ctx), itemId: l.itemId, quantityRequested: l.quantity })) },
        },
        tx,
      );
      await auditService.record(
        ctx,
        { action: 'create', entity: 'inventory_indent', entityId: indent.id, summary: `Raised indent ${indentNumber} for ${department.name}` },
        tx,
      );
      return indent.id;
    });
    return this.getIndent(ctx, id);
  },

  // The store hands over stock: never more than was asked for or than is on the shelf, taken
  // from the batches that expire first. Partial issues are fine; the rest can follow later.
  async issueIndent(ctx: AuthedContext, id: string, input: IssueIndentInput) {
    const today = await hospitalToday(ctx);
    await prisma.$transaction(async (tx) => {
      const indent = await repo.findIndent(ctx.user.branchId, id, tx);
      if (!indent) throw notFound('Indent');
      if (indent.status !== 'REQUESTED' && indent.status !== 'PARTLY_ISSUED') {
        throw businessRule('INDENT_CLOSED', `Indent ${indent.indentNumber} is ${indent.status === 'ISSUED' ? 'already fully issued' : 'cancelled'}.`);
      }
      assertVersion('indent', indent, input.version);

      const lines = new Map(indent.lines.map((l) => [l.id, l]));
      const issued = new Map<string, number>();
      for (const { lineId, quantity } of input.lines) {
        const line = lines.get(lineId);
        if (!line) throw badRequest('One of the lines is not on this indent. Reload and try again.');
        const remaining = line.quantityRequested - line.quantityIssued;
        if (quantity > remaining) {
          throw businessRule('MORE_THAN_REQUESTED', `Only ${remaining} ${line.item.unit} of ${line.item.name} are still to issue on this indent.`);
        }
        if (quantity > 0) issued.set(lineId, quantity);
      }

      // Items in a fixed order, so two issues touching the same items lock them in the same
      // order and cannot deadlock.
      const toIssue = [...issued.entries()].sort(([a], [b]) => lines.get(a)!.itemId.localeCompare(lines.get(b)!.itemId));
      for (const [lineId, quantity] of toIssue) {
        const line = lines.get(lineId)!;
        const balance = await repo.takeStock(line.itemId, quantity, tx);
        if (balance === null) {
          const item = await repo.findItem(ctx.user.branchId, line.itemId, tx);
          throw businessRule(
            'INSUFFICIENT_STOCK',
            `Only ${item?.quantityOnHand ?? 0} ${line.item.unit} of ${line.item.name} in stock. Issue that many now and the rest after the next delivery.`,
          );
        }
        const usable = (await repo.batchesInStock(line.itemId, tx)).filter(inDate(today));
        const takes = allocateFirstExpiry(usable, quantity);
        if (!takes) {
          const inDateTotal = usable.reduce((sum, b) => sum + b.quantity, 0);
          throw businessRule(
            'EXPIRED_STOCK',
            `Only ${inDateTotal} ${line.item.unit} of ${line.item.name} are within expiry. Write off the expired batches, and issue at most that many now.`,
          );
        }
        let running = balance + quantity;
        for (const take of takes) {
          await repo.takeFromBatch(take.batchId, take.quantity, tx);
          running -= take.quantity;
          await repo.createMovement(
            {
              ...scope(ctx),
              itemId: line.itemId,
              batchId: take.batchId,
              type: 'ISSUE',
              quantity: -take.quantity,
              balanceAfter: running,
              referenceId: indent.id,
              referenceNumber: indent.indentNumber,
              departmentId: indent.departmentId,
              createdBy: ctx.user.id,
            },
            tx,
          );
        }
        await repo.addIssuedToLine(lineId, quantity, tx);
        await checkLowStock(ctx, tx, line.item, balance);
      }

      const complete = indent.lines.every((l) => l.quantityIssued + (issued.get(l.id) ?? 0) >= l.quantityRequested);
      await repo.updateIndent(id, { status: complete ? 'ISSUED' : 'PARTLY_ISSUED', lastIssuedAt: new Date(), updatedBy: ctx.user.id }, tx, input.version);
      const units = [...issued.values()].reduce((sum, q) => sum + q, 0);
      await auditService.record(
        ctx,
        { action: 'update', entity: 'inventory_indent', entityId: id, summary: `Issued ${units} units on indent ${indent.indentNumber}${complete ? ' (complete)' : ''}` },
        tx,
      );
    });
    return this.getIndent(ctx, id);
  },

  // The person who raised it, or the store, can stop what has not been issued yet.
  async cancelIndent(ctx: AuthedContext, id: string, input: { version: number }) {
    await prisma.$transaction(async (tx) => {
      const indent = await repo.findIndent(ctx.user.branchId, id, tx);
      if (!indent) throw notFound('Indent');
      if (indent.requestedBy !== ctx.user.id && !ctx.user.permissions.has('inventory.indents.issue')) {
        throw forbidden('Only the person who raised this indent, or the store, can cancel it.');
      }
      if (indent.status !== 'REQUESTED' && indent.status !== 'PARTLY_ISSUED') {
        throw businessRule('INDENT_CLOSED', `Indent ${indent.indentNumber} is already ${indent.status === 'ISSUED' ? 'fully issued' : 'cancelled'}.`);
      }
      assertVersion('indent', indent, input.version);
      await repo.updateIndent(id, { status: 'CANCELLED', cancelledAt: new Date(), updatedBy: ctx.user.id }, tx, input.version);
      await auditService.record(ctx, { action: 'update', entity: 'inventory_indent', entityId: id, summary: `Cancelled indent ${indent.indentNumber}` }, tx);
    });
    return this.getIndent(ctx, id);
  },
};
