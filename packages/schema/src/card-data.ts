// The shape of the one data line in the card program (docs/SPEC.md section 6).
// This is copied from the spec, not redesigned.
import { z } from "zod";

/** One clause on the card: an amount limit and a shop list, either nullable. */
export const CardClause = z.object({
  limit: z.number().int().nullable(),          // approve when cents < limit; null = no amount check
  mcc: z.array(z.number().int()).nullable(),   // approve when the code is in the list; null = any shop
});

/** The one data line written into the card program. */
export const CardData = z.object({
  v: z.literal(1),
  mode: z.enum(["documents", "open"]),
  uploadedAt: z.number().int(),                // epoch ms
  default: z.array(CardClause),
  custom: z.object({
    id: z.string(),
    clauses: z.array(CardClause).min(1),
    expiresAt: z.number().int().nullable(),    // epoch ms; null = not timed
  }).nullable(),
});

/** The inferred type of one card clause. */
export type CardClauseType = z.infer<typeof CardClause>;

/** The inferred type of the card data line. */
export type CardDataType = z.infer<typeof CardData>;