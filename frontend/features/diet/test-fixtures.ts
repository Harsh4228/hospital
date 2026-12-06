// Test data for the diet feature's tests, shaped like the API's responses.
import type { DietType } from "./types";

export function dietType(overrides: Partial<DietType> = {}): DietType {
  return { id: "type-1", name: "Diabetic", description: "No added sugar", dailyChargeMinor: 15000, serviceId: null, isActive: true, version: 3, ...overrides };
}
