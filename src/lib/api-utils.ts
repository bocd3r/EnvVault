import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
) {
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    },
  };
  return NextResponse.json(body, { status });
}

export function badRequest(message: string, details?: unknown) {
  return jsonError(400, "BAD_REQUEST", message, details);
}

export function notFound(message = "Resource not found") {
  return jsonError(404, "NOT_FOUND", message);
}

export function conflict(message: string, details?: unknown) {
  return jsonError(409, "CONFLICT", message, details);
}

export function internalError() {
  // Never leak internal details or secrets.
  return jsonError(500, "INTERNAL_ERROR", "An unexpected error occurred");
}

export function zodErrorResponse(error: ZodError) {
  const details = error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
  return badRequest("Validation failed", details);
}

export function isPrismaKnownError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return zodErrorResponse(error);
  }

  // Bad JSON body
  if (error instanceof SyntaxError && "message" in error) {
    return badRequest("Invalid JSON body");
  }

  if (isPrismaKnownError(error)) {
    // Unique constraint violation
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | string | undefined) ?? undefined;
      return conflict("A record with the same unique value already exists", {
        target,
      });
    }
    // Record not found (e.g. update/delete on missing)
    if (error.code === "P2025") {
      return notFound("Resource not found");
    }
    // Foreign key constraint failed
    if (error.code === "P2003") {
      return badRequest("Invalid reference to a related resource");
    }
  }

  console.error("[api] unhandled error:", error);
  return internalError();
}

export async function readJsonBody<T = unknown>(request: Request): Promise<T> {
  // Returns {} for empty body to allow optional-body endpoints if needed.
  const text = await request.text();
  if (!text.trim()) return {} as T;
  return JSON.parse(text) as T;
}

export function parseSearchParams<T>(
  request: Request,
  schema: { parse: (data: unknown) => T },
): T {
  const url = new URL(request.url);
  const obj: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    obj[key] = value;
  });
  return schema.parse(obj);
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80) || "project";
}

export const MASKED_VALUE = "••••••••";
