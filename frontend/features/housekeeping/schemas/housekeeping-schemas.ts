import { z } from "zod";
import type { CreateRequestBody } from "../api/housekeeping-api";
import { CLEANING_TYPES, PRIORITIES } from "../types";

// A bed or a free-text area, not both (same rule as the API).
export const requestSchema = z
  .object({
    where: z.enum(["bed", "area"]),
    bedId: z.string(),
    area: z.string().trim().max(120),
    cleaningType: z.enum(CLEANING_TYPES),
    priority: z.enum(PRIORITIES),
    note: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.where === "bed" && !v.bedId) ctx.addIssue({ code: "custom", path: ["bedId"], message: "Choose the bed" });
    if (v.where === "area" && v.area.length < 2) ctx.addIssue({ code: "custom", path: ["area"], message: "Type the area, e.g. OPD corridor" });
  });

export type RequestFormInput = z.input<typeof requestSchema>;
export type RequestFormValues = z.output<typeof requestSchema>;

export function requestToBody(v: RequestFormValues): CreateRequestBody {
  return {
    bedId: v.where === "bed" ? v.bedId : null,
    area: v.where === "area" ? v.area : null,
    cleaningType: v.cleaningType,
    priority: v.priority,
    note: v.note,
  };
}

export const reasonSchema = z.object({ reason: z.string().trim().min(2, "Give the reason").max(300) });

// One item per line; blank lines dropped.
export const checklistSchema = z.object({
  items: z
    .string()
    .transform((v) =>
      v
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(200, "Keep each item under 200 characters")).min(1, "Add at least one item").max(30, "Up to 30 items")),
});
