import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  notFound,
  readJsonBody,
  slugify,
} from "@/lib/api-utils";
import { updateProjectSchema } from "@/lib/validators";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        environments: {
          orderBy: { name: "asc" },
          include: { _count: { select: { variables: true } } },
        },
        _count: { select: { environments: true } },
      },
    });

    if (!project) return notFound("Project not found");

    const variablesCount = project.environments.reduce(
      (acc, env) => acc + env._count.variables,
      0,
    );

    return jsonOk({
      data: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        description: project.description,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        environmentsCount: project._count.environments,
        variablesCount,
        environments: project.environments.map((env) => ({
          id: env.id,
          name: env.name,
          projectId: env.projectId,
          createdAt: env.createdAt,
          variablesCount: env._count.variables,
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const body = await readJsonBody<unknown>(request);
    const input = updateProjectSchema.parse(body);

    const existing = await prisma.project.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) return notFound("Project not found");

    const data: { name?: string; slug?: string; description?: string | null } = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.slug !== undefined) data.slug = slugify(input.slug);
    if (input.description !== undefined) data.description = input.description ?? null;

    const project = await prisma.project.update({
      where: { id },
      data,
      include: {
        environments: {
          orderBy: { name: "asc" },
          include: { _count: { select: { variables: true } } },
        },
        _count: { select: { environments: true } },
      },
    });

    const variablesCount = project.environments.reduce(
      (acc, env) => acc + env._count.variables,
      0,
    );

    return jsonOk({
      data: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        description: project.description,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        environmentsCount: project._count.environments,
        variablesCount,
        environments: project.environments.map((env) => ({
          id: env.id,
          name: env.name,
          projectId: env.projectId,
          createdAt: env.createdAt,
          variablesCount: env._count.variables,
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const existing = await prisma.project.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) return notFound("Project not found");

    await prisma.project.delete({ where: { id } });
    return jsonOk({ data: { id, deleted: true } });
  } catch (error) {
    return handleApiError(error);
  }
}
