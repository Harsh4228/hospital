import { skipTake } from '../../common/pagination.ts';
import { prisma, type Db, type Prisma } from '../../database/client.ts';
import type { ListRequestsQuery } from './ai.schemas.ts';

export const aiRepository = {
  async createLog(data: Prisma.AiRequestLogUncheckedCreateInput, db: Db = prisma) {
    return db.aiRequestLog.create({ data });
  },

  async listLogs(branchId: string, query: ListRequestsQuery, range: { start?: Date; end?: Date }) {
    const where: Prisma.AiRequestLogWhereInput = {
      branchId,
      feature: query.feature,
      ...(range.start || range.end ? { createdAt: { gte: range.start, lt: range.end } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.aiRequestLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...skipTake(query) }),
      prisma.aiRequestLog.count({ where }),
    ]);
    return { rows, total };
  },

  // Uses per day (in the hospital's time zone) and feature.
  async usageByDay(branchId: string, timezone: string, start: Date, end: Date) {
    return prisma.$queryRaw<{ day: string; feature: string; count: bigint; failed: bigint; inputTokens: bigint | null; outputTokens: bigint | null }[]>`
      SELECT to_char((created_at AT TIME ZONE ${timezone})::date, 'YYYY-MM-DD') AS "day",
             feature::text AS "feature",
             COUNT(*) AS "count",
             COUNT(*) FILTER (WHERE status = 'FAILED') AS "failed",
             SUM(input_tokens) AS "inputTokens",
             SUM(output_tokens) AS "outputTokens"
      FROM ai.ai_request_log
      WHERE branch_id = ${branchId}::uuid AND created_at >= ${start} AND created_at < ${end}
      GROUP BY 1, 2
      ORDER BY 1 DESC, 2`;
  },
};
