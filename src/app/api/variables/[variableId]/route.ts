import { type NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import {
  handleApiError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/api-utils";
import { patchVariableSchema } from "@/lib/validators";
import { encryptIfSecret, decryptIfSecret } from "@/lib/env-service";

type RouteContext = { params: Promise<{ variableId: string }> };

export async function PATCH(request: NextRequest, ctx: RouteContext) {
  try {
    const { variableId } = await ctx.params;
    const body = await readJsonBody<unknown>(request);
    const input = patchVariableSchema.parse(body);

    const existing = await prisma.variable.findUnique({
      where: { id: variableId },
    });
    if (!existing) return notFound("Variable not found");

    const nextIsSecret = input.isSecret ?? existing.isSecret;

    // Determine the plaintext value to store (so we can re-encrypt correctly
    // when toggling isSecret or when updating value).
    let plainValue: string;
    if (input.value !== undefined) {
      plainValue = input.value;
    } else {
      // No new value provided; decrypt existing if needed so we can re-encode.
      plainValue = decryptIfSecret(existing.value, existing.isSecret);
    }

    const storedValue = encryptIfSecret(plainValue, nextIsSecret);

    const updated = await prisma.variable.update({
      where: { id: variableId },
      data: {
        key: input.key ?? existing.key,
        value: storedValue,
        isSecret: nextIsSecret,
        description:
          input.description === undefined ? existing.description : input.description,
      },
    });

    return jsonOk({
      data: {
        id: updated.id,
        key: updated.key,
        value: nextIsSecret ? "••••••••" : plainValue,
        hasValue: true,
        isSecret: updated.isSecret,
        description: updated.description,
        environmentId: updated.environmentId,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, ctx: RouteContext) {
  try {
    const { variableId } = await ctx.params;

    const existing = await prisma.variable.findUnique({
      where: { id: variableId },
      select: { id: true },
    });
    if (!existing) return notFound("Variable not found");

    await prisma.variable.delete({ where: { id: variableId } });
    return jsonOk({ data: { id: variableId, deleted: true } });
  } catch (error) {
    return handleApiError(error);
  }
}
