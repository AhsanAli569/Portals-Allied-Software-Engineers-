import { z } from "zod";

export const PresentationScoreSchema = z.object({
  internId: z.string().uuid(),
  score: z.number().min(0).max(10),
  contentScore: z.number().min(0).max(10).optional(),
  deliveryScore: z.number().min(0).max(10).optional(),
  qaScore: z.number().min(0).max(10).optional(),
  notes: z.string().max(2000).optional(),
});
export type PresentationScoreInput = z.infer<typeof PresentationScoreSchema>;
