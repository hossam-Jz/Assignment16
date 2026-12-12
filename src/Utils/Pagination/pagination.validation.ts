import { z } from "zod";

/**
 * Shared page/limit validation for every list endpoint.
 * Both values arrive from the query string, so they come in as strings and
 * z.coerce turns them into numbers before the min/max checks run.
 */
export const paginationSchema = {
  query: z.strictObject({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  }),
};

export type IPaginationDto = z.infer<typeof paginationSchema.query>;
