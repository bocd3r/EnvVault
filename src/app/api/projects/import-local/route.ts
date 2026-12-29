import { type NextRequest } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import prisma from "@/lib/prisma";
import { badRequest, handleApiError, jsonOk, notFound, readJsonBody, slugify } from "@/lib/api-utils";
import { parseEnvContent } from "@/lib/env-parser";
import { importLocalSchema } from "@/lib/validators";

const DEFAULT_ENVIRONMENTS = ["development", "staging", "production"] as const;

async function ensureUniqueSlug(base: string): Promise<string> {
  const clean = base || "project";
  let candidate = clean;
  let suffix = 2;
  while (true) {
    const existing = await prisma.project.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) return candidate;
    candidate = `${clean}-${suffix}`;
    suffix += 1;
    if (suffix > 200) throw new Error("Could not generate a unique slug");
  }
}

function safeFilename(filename: string): string | null {
  // Prevent path traversal; only allow plain filenames.
  const base = path.basename(filename);
  if (base !== filename) return null;
  if (!base.startsWith(".env")) return null;
  if (base.includes("/") || base.includes("\\")) return null;
  return base;
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBody<unknown>(request);
    const input = importLocalSchema.parse(body);
    const folderPath = path.resolve(input.folderPath);

    let stat;
    try {
      stat = await fs.stat(folderPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return notFound("Folder not found");
      if (code === "EACCES") return badRequest("Folder is not readable");
      throw err;
    }
    if (!stat.isDirectory()) return badRequest("The provided path is not a directory");

    // Validate and read files before transaction.
    const prepared: Array<{
      filename: string;
      env: string;
      markAsSecret: boolean;
      entries: Array<{ key: string; value: string; comment?: string }>;
    }> = [];

    for (const file of input.files) {
      const safe = safeFilename(file.filename);
      if (!safe) return badRequest(`Invalid filename: ${file.filename}`);
      const fullPath = path.join(folderPath, safe);
      let content: string;
      try {
        content = await fs.readFile(fullPath, "utf8");
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return badRequest(`File not found: ${safe}`);
        if (code === "EACCES") return badRequest(`File is not readable: ${safe}`);
        throw err;
      }
      const parsed = parseEnvContent(content);
      // Deduplicate by key; last wins.
      const byKey = new Map<string, { key: string; value: string; comment?: string }>();
      for (const p of parsed) byKey.set(p.key, p);
      prepared.push({
        filename: safe,
        env: file.env,
        markAsSecret: file.markAsSecret ?? true,
        entries: Array.from(byKey.values()),
      });
    }

    const baseSlug = slugify(input.name);
    const slug = await ensureUniqueSlug(baseSlug);

    const result = await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name: input.name,
          slug,
          description: input.description ?? null,
          environments: {
            create: DEFAULT_ENVIRONMENTS.map((name) => ({ name })),
          },
        },
        include: { environments: true },
      });

      const envByName = new Map(project.environments.map((e) => [e.name, e]));
      let created = 0;
      let updated = 0;
      let importedFiles = 0;

      for (const file of prepared) {
        const environment = envByName.get(file.env);
        if (!environment) continue; // should not happen (validated)
        importedFiles += 1;

        for (const entry of file.entries) {
          const isSecret = file.markAsSecret;
          // Reuse encrypt logic by importing lazily to avoid circular issues? no, just inline.
          const { encrypt } = await import("@/lib/crypto");
          const storedValue = isSecret ? encrypt(entry.value) : entry.value;

          const existing = await tx.variable.findUnique({
            where: { environmentId_key: { environmentId: environment.id, key: entry.key } },
            select: { id: true },
          });

          if (existing) {
            await tx.variable.update({
              where: { id: existing.id },
              data: {
                value: storedValue,
                isSecret,
                ...(entry.comment ? { description: entry.comment } : {}),
              },
            });
            updated += 1;
          } else {
            await tx.variable.create({
              data: {
                key: entry.key,
                value: storedValue,
                isSecret,
                description: entry.comment ?? null,
                environmentId: environment.id,
              },
            });
            created += 1;
          }
        }
      }

      const full = await tx.project.findUnique({
        where: { id: project.id },
        include: {
          environments: {
            orderBy: { name: "asc" },
            include: { _count: { select: { variables: true } } },
          },
          _count: { select: { environments: true } },
        },
      });

      return { project: full!, imported: { files: importedFiles, created, updated } };
    });

    const p = result.project;
    const variablesCount = p.environments.reduce((acc, e) => acc + e._count.variables, 0);

    return jsonOk({
      data: {
        project: {
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          environmentsCount: p._count.environments,
          variablesCount,
          environments: p.environments.map((env) => ({
            id: env.id,
            name: env.name,
            projectId: env.projectId,
            createdAt: env.createdAt,
            variablesCount: env._count.variables,
          })),
        },
        imported: result.imported,
      },
    }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
