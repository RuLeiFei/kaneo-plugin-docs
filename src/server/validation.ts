import { z } from "zod";

const titleSchema = z.string().trim().min(1).max(200);
const contentSchema = z.string().max(200_000);

export const createDocSchema = z.object({
  title: titleSchema,
  content: contentSchema.optional().default(""),
});

export const updateDocSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: "Nothing to update",
  });

export const uploadFileSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().max(150).optional(),
  dataBase64: z.string().min(1),
});
