import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  notFound,
  parseSearchParams,
  readJsonBody,
} from "@/lib/api-utils";
import { upsertVariableSchema, variablesQuerySchema } from "@/lib/validators";
import {
  encryptIfSecret,
  getEnvironmentByName,
  toMaskedVariableDTO,
} from "@/lib/env-service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const { env, reveal } = parseSearchParams(request, variablesQuerySchema);

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true, name: true, slug: true },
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

    return jsonOk({
      data: {
        project: { id: project.id, name: project.name, slug: project.slug },
        environment: { id: environment.id, name: environment.name },
        reveal,
        variables: variables.map((v) => toMaskedVariableDTO(v, reveal)),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const body = await readJsonBody<unknown>(request);
    const input = upsertVariableSchema.parse(body);

    const project = await prisma.project.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!project) return notFound("Project not found");

    const environment = await getEnvironmentByName(id, input.env);
    if (!environment) {
      return notFound(`Environment "${input.env}" not found for this project`);
    }

    const isSecret = input.isSecret ?? true;
    const storedValue = encryptIfSecret(input.value, isSecret);

    const existing = await prisma.variable.findUnique({
      where: {
        environmentId_key: { environmentId: environment.id, key: input.key },
      },
      select: { id: true },
    });

    const variable = await prisma.variable.upsert({
      where: {
        environmentId_key: { environmentId: environment.id, key: input.key },
      },
      create: {
        key: input.key,
        value: storedValue,
        isSecret,
        description: input.description ?? null,
        environmentId: environment.id,
      },
      update: {
        value: storedValue,
        isSecret,
        description:
          input.description === undefined ? undefined : input.description,
      },
    });

    return jsonOk(
      {
        data: {
          id: variable.id,
          key: variable.key,
          // Return masked by default; caller just wrote it so we don't echo secrets.
          value: isSecret ? "••••••••" : input.value,
          hasValue: true,
          isSecret: variable.isSecret,
          description: variable.description,
          environmentId: variable.environmentId,
          updatedAt: variable.updatedAt,
        },
        meta: {
          action: existing ? "updated" : "created",
          environment: environment.name,
        },
      },
      { status: existing ? 200 : 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
