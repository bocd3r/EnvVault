import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  notFound,
  parseSearchParams,
} from "@/lib/api-utils";
import { diffQuerySchema } from "@/lib/validators";
import { getEnvironmentByName, decryptIfSecret } from "@/lib/env-service";
import { MASKED_VALUE } from "@/lib/api-utils";

type RouteContext = { params: Promise<{ id: string }> };

type DiffStatus = "synced" | "different" | "missing_in_target" | "missing_in_source";

type SideMeta = {
  value: string | null;
  isSecret: boolean;
  hasValue: boolean;
  description: string | null;
  updatedAt: string | null;
};

function mask(value: string, isSecret: boolean, reveal: boolean): string {
  if (isSecret && !reveal) return MASKED_VALUE;
  return value;
}

export async function GET(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const { source, target, reveal } = parseSearchParams(request, diffQuerySchema);

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true, name: true, slug: true },
    });
    if (!project) return notFound("Project not found");

    const [sourceEnv, targetEnv] = await Promise.all([
      getEnvironmentByName(id, source),
      getEnvironmentByName(id, target),
    ]);

    if (!sourceEnv) {
      return notFound(`Environment "${source}" not found for this project`);
    }
    if (!targetEnv) {
      return notFound(`Environment "${target}" not found for this project`);
    }

    const [sourceVars, targetVars] = await Promise.all([
      prisma.variable.findMany({
        where: { environmentId: sourceEnv.id },
        orderBy: { key: "asc" },
      }),
      prisma.variable.findMany({
        where: { environmentId: targetEnv.id },
        orderBy: { key: "asc" },
      }),
    ]);

    const sourceMap = new Map(sourceVars.map((v) => [v.key, v]));
    const targetMap = new Map(targetVars.map((v) => [v.key, v]));

    const allKeys = Array.from(
      new Set([...sourceMap.keys(), ...targetMap.keys()]),
    ).sort((a, b) => a.localeCompare(b));

    let synced = 0;
    let different = 0;
    let missingInTarget = 0;
    let missingInSource = 0;

    const items = allKeys.map((key) => {
      const s = sourceMap.get(key);
      const t = targetMap.get(key);

      let status: DiffStatus;
      let sourceValuePlain: string | null = null;
      let targetValuePlain: string | null = null;

      if (s) sourceValuePlain = decryptIfSecret(s.value, s.isSecret);
      if (t) targetValuePlain = decryptIfSecret(t.value, t.isSecret);

      if (s && !t) {
        status = "missing_in_target";
        missingInTarget += 1;
      } else if (!s && t) {
        status = "missing_in_source";
        missingInSource += 1;
      } else if (sourceValuePlain === targetValuePlain) {
        status = "synced";
        synced += 1;
      } else {
        status = "different";
        different += 1;
      }

      const sourceMeta: SideMeta | null = s
        ? {
            value: mask(sourceValuePlain ?? "", s.isSecret, reveal),
            isSecret: s.isSecret,
            hasValue: s.value.length > 0,
            description: s.description,
            updatedAt: s.updatedAt.toISOString(),
          }
        : null;

      const targetMeta: SideMeta | null = t
        ? {
            value: mask(targetValuePlain ?? "", t.isSecret, reveal),
            isSecret: t.isSecret,
            hasValue: t.value.length > 0,
            description: t.description,
            updatedAt: t.updatedAt.toISOString(),
          }
        : null;

      // Expose whether the value differs from a "secret perspective" is not needed;
      // status already encodes equality. We also flag if either side is secret.
      return {
        key,
        status,
        isSecret: Boolean(s?.isSecret || t?.isSecret),
        source: sourceMeta,
        target: targetMeta,
      };
    });

    return jsonOk({
      data: {
        project: { id: project.id, name: project.name, slug: project.slug },
        source: { id: sourceEnv.id, name: sourceEnv.name },
        target: { id: targetEnv.id, name: targetEnv.name },
        reveal,
        summary: {
          total: allKeys.length,
          synced,
          different,
          missingInTarget,
          missingInSource,
        },
        items,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
