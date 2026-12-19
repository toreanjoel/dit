// The shop types: named lists of merchant category codes with the words used
// in the sentence (docs/SPEC.md section 5). These are starting lists, to be
// checked against Investec's merchant reference data.
import { ShopType } from "./schema.js";

/** The words used for a shop type in the sentence, and its merchant category codes. */
export interface ShopEntry {
  /** The words used in the sentence, for example "grocery stores". */
  words: string;
  /** The merchant category codes that belong to this shop type. */
  mccs: readonly number[];
}

/** Every shop type with its sentence words and merchant category codes. */
export const SHOP_TYPES: Record<ShopType, ShopEntry> = {
  groceries: { words: "grocery stores", mccs: [5411, 5422, 5441, 5451, 5462, 5499] },
  restaurants: { words: "restaurants", mccs: [5812, 5813, 5814] },
  fuel: { words: "fuel stations", mccs: [5541, 5542] },
  transport: { words: "transport", mccs: [4111, 4112, 4121, 4131] },
  pharmacy: { words: "pharmacies", mccs: [5912] },
};

/**
 * The merchant category codes for one shop type.
 * @param shop the shop type from the schema.
 * @returns the list of merchant category codes for that shop type.
 */
export function mccsFor(shop: ShopType): readonly number[] {
  return SHOP_TYPES[shop].mccs;
}

/** The list of every merchant category code known to the schema, for the compiler. */
export const ALL_MCCS: readonly number[] = ShopType.options.flatMap((shop) => SHOP_TYPES[shop].mccs);