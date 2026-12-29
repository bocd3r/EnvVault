import { type NextRequest } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { badRequest, handleApiError, jsonOk, notFound, readJsonBody } from "@/lib/api-utils";
import { parseEnvContent } from "@/lib/env-parser";
import { scanLocalSchema } from "@/lib/validators";

type ScanFile = {
  filename: string;
  suggestedEnv: "development" | "staging" | "production";
  variableCount: number;
  isExample: boolean;
  keysPreview: string[];
};

function suggestEnvFromFilename(filename: string): "development" | "staging" | "production" {
  const lower = filename.toLowerCase();
  if (lower === ".env" || lower === ".env.local" || lower === ".env.development" || lower === ".env.development.local" || lower === ".env.dev" || lower === ".env.dev.local") {
    return "development";
  }
  if (lower === ".env.staging" || lower === ".env.staging.local") {
    return "staging";
  }
  if (lower === ".env.production" || lower === ".env.prod" || lower === ".env.production.local") {
    return "production";
  }
  // Unknown .env.* defaults to development (user can change in UI)
  return "development";
}

function isExampleFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower === ".env.example" || lower.endsWith(".example") || lower.includes(".example.");
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBody<unknown>(request);
    const input = scanLocalSchema.parse(body);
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

    if (!stat.isDirectory()) {
      return badRequest("The provided path is not a directory");
    }

    let entries;
    try {
      entries = await fs.readdir(folderPath, { withFileTypes: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EACCES") return badRequest("Folder is not readable");
      throw err;
    }

    const envFiles = entries
      .filter((e) => e.isFile() && e.name.startsWith(".env"))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));

    const files: ScanFile[] = [];
    for (const filename of envFiles) {
      const fullPath = path.join(folderPath, filename);
      let content = "";
      try {
        content = await fs.readFile(fullPath, "utf8");
      } catch {
        // Skip unreadable files but keep scanning others.
        continue;
      }
      const parsed = parseEnvContent(content);
      files.push({
        filename,
        suggestedEnv: suggestEnvFromFilename(filename),
        variableCount: parsed.length,
        isExample: isExampleFile(filename),
        keysPreview: parsed.slice(0, 8).map((p) => p.key),
      });
    }

    const suggestedName = path.basename(folderPath) || "imported-project";

    return jsonOk({
      data: {
        folderPath,
        suggestedName,
        files,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
