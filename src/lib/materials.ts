export const MATERIAL_CATEGORIES = ["HT_OVERHEAD","DODP","HT_ABC","LT_ABC_CONVERSION","LT_LINE_NEW_AUG"] as const;
export type MaterialCategory = typeof MATERIAL_CATEGORIES[number];
export type MaterialInput = { category: MaterialCategory; specification: string; quantity: number; inputUnit: "km" | "m" | "Nos." };
export function normalizeMaterial(item: MaterialInput) {
  const original = Number(item.quantity);
  if (!Number.isFinite(original) || original <= 0) throw new Error("Material quantity must be greater than zero.");
  if (item.category === "DODP") return {
    category: item.category, specification: item.specification.trim(),
    quantity: original, unit: "Nos.", inputQuantity: original, inputUnit: "Nos.",
  };
  const inputUnit = item.inputUnit === "m" ? "m" : "km";
  return {
    category: item.category, specification: item.specification.trim(),
    quantity: inputUnit === "m" ? original / 1000 : original,
    unit: "km", inputQuantity: original, inputUnit,
  };
}
export function upperCapacity(value: string) {
  const matches = value.match(/\d+(?:\.\d+)?/g);
  if (!matches?.length) return null;
  const upper = Number(matches[matches.length - 1]);
  return Number.isFinite(upper) ? upper : null;
}
