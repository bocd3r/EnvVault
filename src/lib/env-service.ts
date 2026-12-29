import prisma from "@/lib/prisma";
import { decrypt, encrypt } from "@/lib/crypto";
import { MASKED_VALUE } from "@/lib/api-utils";

export type MaskedVariableDTO = {
  id: string;
  key: string;
  value: string;
  hasValue: boolean;
  isSecret: boolean;
  description: string | null;
  environmentId: string;
  updatedAt: Date;
};

export function maskValue(value: string, isSecret: boolean, reveal: boolean): string {
  if (!isSecret || reveal) return value;
  return MASKED_VALUE;
}

export function safeDecrypt(stored: string): string {
  // Values are stored encrypted only when isSecret=true. Plain values pass through.
  // We still only call decrypt for secret-marked records at call sites.
  return decrypt(stored);
}

export function encryptIfSecret(value: string, isSecret: boolean): string {
  return isSecret ? encrypt(value) : value;
}

export function decryptIfSecret(value: string, isSecret: boolean): string {
  return isSecret ? safeDecrypt(value) : value;
}

export async function getProjectOrNull(id: string) {
  return prisma.project.findUnique({
    where: { id },
  });
}

export async function getEnvironmentByName(projectId: string, name: string) {
  return prisma.environment.findUnique({
    where: { projectId_name: { projectId, name } },
  });
}

export async function getEnvironmentOrThrow(projectId: string, name: string) {
  const env = await getEnvironmentByName(projectId, name);
  if (!env) {
    const err = new Error("ENV_NOT_FOUND");
    err.name = "EnvNotFoundError";
    throw err;
  }
  return env;
}

export function isEnvNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: string }).name === "EnvNotFoundError"
  );
}

export function toMaskedVariableDTO(
  v: {
    id: string;
    key: string;
    value: string;
    isSecret: boolean;
    description: string | null;
    environmentId: string;
    updatedAt: Date;
  },
  reveal: boolean,
): MaskedVariableDTO {
  const realValue = decryptIfSecret(v.value, v.isSecret);
  return {
    id: v.id,
    key: v.key,
    value: maskValue(realValue, v.isSecret, reveal),
    hasValue: v.value.length > 0,
    isSecret: v.isSecret,
    description: v.description,
    environmentId: v.environmentId,
    updatedAt: v.updatedAt,
  };
}
