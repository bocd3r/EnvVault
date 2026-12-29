import { z } from "zod";

export const ENV_NAME_REGEX = /^[a-z0-9][a-z0-9-_]*$/;
export const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const envNameSchema = z
  .string()
  .trim()
  .min(1, "Environment name is required")
  .max(64, "Environment name is too long")
  .regex(
    ENV_NAME_REGEX,
    "Environment name must use lowercase letters, numbers, hyphens, or underscores",
  );

export const variableKeySchema = z
  .string()
  .trim()
  .min(1, "Variable key is required")
  .max(128, "Variable key is too long")
  .transform((v) => v.toUpperCase())
  .refine((v) => ENV_KEY_REGEX.test(v), {
    message:
      "Variable key must be UPPER_SNAKE_CASE (start with A-Z/_ and contain only A-Z, 0-9, _)",
  });

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Project name is required")
  .max(100, "Project name is too long");

export const slugSchema = z
  .string()
  .trim()
  .min(1, "Slug is required")
  .max(100, "Slug is too long")
  .regex(slugRegex, "Slug must be lowercase kebab-case (e.g. my-project)");

export const createProjectSchema = z.object({
  name: projectNameSchema,
  slug: slugSchema.optional(),
  description: z
    .string()
    .trim()
    .max(500, "Description is too long")
    .optional()
    .nullable(),
});

export const updateProjectSchema = z
  .object({
    name: projectNameSchema.optional(),
    slug: slugSchema.optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description is too long")
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const createEnvironmentSchema = z.object({
  name: envNameSchema,
});

export const upsertVariableSchema = z.object({
  env: envNameSchema,
  key: variableKeySchema,
  value: z.string().max(100_000, "Value is too large"),
  isSecret: z.boolean().optional().default(true),
  description: z
    .string()
    .trim()
    .max(500, "Description is too long")
    .optional()
    .nullable(),
});

export const patchVariableSchema = z
  .object({
    key: variableKeySchema.optional(),
    value: z.string().max(100_000, "Value is too large").optional(),
    isSecret: z.boolean().optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description is too long")
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const importEnvSchema = z.object({
  env: envNameSchema,
  content: z
    .string()
    .min(1, "Import content is required")
    .max(500_000, "Import content is too large"),
  overwrite: z.boolean().optional().default(false),
  markAsSecret: z.boolean().optional().default(true),
});

export const envQuerySchema = z.object({
  env: envNameSchema,
});

export const variablesQuerySchema = z.object({
  env: envNameSchema,
  reveal: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
});

export const diffQuerySchema = z.object({
  source: envNameSchema,
  target: envNameSchema,
  reveal: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((v) => v === "true"),
});

export const exportQuerySchema = z.object({
  env: envNameSchema,
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type UpsertVariableInput = z.infer<typeof upsertVariableSchema>;
export type PatchVariableInput = z.infer<typeof patchVariableSchema>;
export type ImportEnvInput = z.infer<typeof importEnvSchema>;

export const scanLocalSchema = z.object({
  folderPath: z.string().trim().min(1, "Folder path is required").max(2000, "Folder path is too long"),
});

export const importLocalFileSchema = z.object({
  filename: z.string().trim().min(1, "Filename is required").max(255),
  env: envNameSchema,
  markAsSecret: z.boolean().optional().default(true),
});

export const importLocalSchema = z.object({
  name: projectNameSchema,
  description: z.string().trim().max(500, "Description is too long").optional().nullable(),
  folderPath: z.string().trim().min(1, "Folder path is required").max(2000, "Folder path is too long"),
  files: z.array(importLocalFileSchema).min(1, "Select at least one .env file to import"),
});

export type ScanLocalInput = z.infer<typeof scanLocalSchema>;
export type ImportLocalInput = z.infer<typeof importLocalSchema>;
