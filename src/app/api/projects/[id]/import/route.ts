import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/api-utils";
import { importEnvSchema } from "@/lib/validators";
import { parseEnvContent } from "@/lib/env-parser";
import { encryptIfSecret, getEnvironmentByName } from "@/lib/env-service";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const body = await readJsonBody<unknown>(request);
    const input = importEnvSchema.parse(body);

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!project) return notFound("Project not found");

    const environment = await getEnvironmentByName(id, input.env);
    if (!environment) {
      return notFound(`Environment "${input.env}" not found for this project`);
    }

    const parsed = parseEnvContent(input.content);
    // Deduplicate by key within the payload; last occurrence wins.
    const byKey = new Map<string, { key: string; value: string; comment?: string }>();
    for (const entry of parsed) {
      byKey.set(entry.key, entry);
    }
    const entries = Array.from(byKey.values());

    if (entries.length === 0) {
      return jsonOk({
        data: {
          environment: environment.name,
          created: 0,
          updated: 0,
          skipped: 0,
          totalParsed: 0,
        },
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.variable.findMany({
        where: {
          environmentId: environment.id,
          key: { in: entries.map((e) => e.key) },
        },
        select: { id: true, key: true },
      });
      const existingByKey = new Map(existing.map((v) => [v.key, v]));

      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const entry of entries) {
        const found = existingByKey.get(entry.key);
        const isSecret = input.markAsSecret ?? true;
        const storedValue = encryptIfSecret(entry.value, isSecret);

        if (found) {
          if (!input.overwrite) {
            skipped += 1;
            continue;
          }
          await tx.variable.update({
            where: { id: found.id },
            data: {
              value: storedValue,
              isSecret,
              // Only set description when the import provides one; preserve existing otherwise.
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

      return { created, updated, skipped };
    });

    return jsonOk({
      data: {
        environment: environment.name,
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
        totalParsed: entries.length,
        overwrite: input.overwrite ?? false,
        markAsSecret: input.markAsSecret ?? true,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
