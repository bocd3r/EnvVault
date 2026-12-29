import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { handleApiError, notFound, parseSearchParams } from "@/lib/api-utils";
import { exportQuerySchema } from "@/lib/validators";
import { getEnvironmentByName, decryptIfSecret } from "@/lib/env-service";
import { serializeEnv } from "@/lib/env-parser";

type RouteContext = { params: Promise<{ id: string }> };

function makeSecretPlaceholder(key: string): string {
  return `your_${key.toLowerCase()}_here`;
}

export async function GET(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const { env } = parseSearchParams(request, exportQuerySchema);

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true, slug: true, name: true },
    });
    if (!project) return notFound("Project not found");

    const environment = await getEnvironmentByName(id, env);
    if (!environment) {
      return notFound(`Environment "${env}" not found for this project`);
    }

    const variables = await prisma.variable.findMany({
      where: { environmentId: environment.id },
      orderBy: { key: "asc" },
    });

    const content = serializeEnv(
      variables.map((v) => ({
        key: v.key,
        value: v.isSecret ? makeSecretPlaceholder(v.key) : decryptIfSecret(v.value, v.isSecret),
        description: v.description,
      })),
    );

    const filename = `${project.slug}.env.example`;

    return new Response(content, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
