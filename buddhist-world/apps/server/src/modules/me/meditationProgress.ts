import { z } from "zod";

export const meditationProgressBody = z.object({
  minutes: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(10), z.literal(15)]),
  remainingMs: z.number().int().min(0).max(15 * 60_000),
  endAt: z.number().int().nonnegative().nullable(),
  completed: z.boolean(),
  completedSessions: z.number().int().min(0).max(10_000_000),
  lastCompletedAt: z.string().datetime({ offset: true }).nullable(),
}).strict().superRefine((value, context) => {
  if (value.remainingMs > value.minutes * 60_000) {
    context.addIssue({ code: "custom", path: ["remainingMs"], message: "Thời gian còn lại vượt thời lượng đã chọn." });
  }
  if (value.completed && value.endAt !== null) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "Phiên đã hoàn tất không thể còn đang chạy." });
  }
});

export type MeditationProgressInput = z.infer<typeof meditationProgressBody>;