import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  readJsonBody,
  slugify,
  conflict,
} from "@/lib/api-utils";
import { createProjectSchema } from "@/lib/validators";

const DEFAULT_ENVIRONMENTS = ["development", "staging", "production"] as const;

async function ensureUniqueSlug(base: string): Promise<string> {
  const clean = base || "project";
  let candidate = clean;
  let suffix = 2;

  while (true) {
    const existing = await prisma.project.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${clean}-${suffix}`;
    suffix += 1;
    if (suffix > 200) {
      throw new Error("Could not generate a unique slug");
    }
  }
}

export async function GET() {
  try {
    const projects = await prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { environments: true } },
        environments: {
          select: {
            _count: { select: { variables: true } },
          },
        },
      },
    });

    const data = projects.map((p) => {
      const variablesCount = p.environments.reduce(
        (acc, env) => acc + env._count.variables,
        0,
      );
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        environmentsCount: p._count.environments,
        variablesCount,
      };
    });

    return jsonOk({ data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBody<unknown>(request);
    const input = createProjectSchema.parse(body);

    const baseSlug = slugify(input.slug ?? input.name);
    const slug = await ensureUniqueSlug(baseSlug);

    // If user explicitly provided a slug and it exists, return 409.
    if (input.slug) {
      const taken = await prisma.project.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (taken && slug === baseSlug) {
        return conflict("A project with this slug already exists");
      }
    }

    const project = await prisma.project.create({
      data: {
        name: input.name,
        slug,
        description: input.description ?? null,
        environments: {
          create: DEFAULT_ENVIRONMENTS.map((name) => ({ name })),
        },
      },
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

    return jsonOk(
      {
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
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
