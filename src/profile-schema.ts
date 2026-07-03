import { z } from "zod";
import type { BusinessProfile } from "./types";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const dayHours = z.object({ open: hhmm, close: hhmm })
  .refine((h) => h.open < h.close, "open must be before close")
  .nullable();

export const profileSchema: z.ZodType<BusinessProfile> = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(500),
  services: z.array(z.object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string().min(2).max(80),
    durationMinutes: z.number().int().min(15).max(480).multipleOf(5),
    price: z.string().min(1).max(40),
    description: z.string().max(300).optional(),
  })).min(1).max(20),
  hours: z.object({
    mon: dayHours, tue: dayHours, wed: dayHours, thu: dayHours, fri: dayHours, sat: dayHours, sun: dayHours,
  }),
});
