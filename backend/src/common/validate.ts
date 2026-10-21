import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';

type Schemas = {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
};

type Output<S, K extends keyof Schemas> = S extends { [P in K]: infer T extends z.ZodType } ? z.output<T> : undefined;

type Parsed<S extends Schemas> = {
  body: Output<S, 'body'>;
  query: Output<S, 'query'>;
  params: Output<S, 'params'>;
};

export type ValidatedRequest<S extends Schemas> = Request & { valid: Parsed<S> };

// Parses body, query and params with the given Zod schemas before the handler runs.
// A ZodError reaches the error handler and becomes a 400 VALIDATION_ERROR.
// Parsed values are on req.valid (Express 5 makes req.query read-only).
export function validate<S extends Schemas>(
  schemas: S,
  handler: (req: ValidatedRequest<S>, res: Response, next: NextFunction) => Promise<unknown> | unknown,
): RequestHandler {
  return async (req, res, next) => {
    const valid = {
      body: schemas.body?.parse(req.body ?? {}),
      query: schemas.query?.parse(req.query),
      params: schemas.params?.parse(req.params),
    } as Parsed<S>;
    await handler(Object.assign(req, { valid }), res, next);
  };
}

export const idParams = z.object({ id: z.uuid('Invalid id') });
