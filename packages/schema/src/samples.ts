// Sample purchases for local simulation (docs/SPEC.md sections 4 and 6).
// The fixed list of samples used by the documents page is added in a later
// task; this file defines the shape every sample has.
import { z } from "zod";

/** One purchase to run through the compiled card code locally. */
export const SamplePurchase = z.object({
  /** The purchase amount in integer ZAR cents. */
  cents: z.number().int().min(1).max(10_000_000),
  /** The merchant category code of the shop. */
  mcc: z.number().int().min(1),
});

/** The inferred type of one sample purchase. */
export type SamplePurchaseType = z.infer<typeof SamplePurchase>;