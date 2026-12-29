export type ParsedEnvVar = {
  key: string;
  value: string;
  comment?: string;
};

export type SerializableEnvVar = {
  key: string;
  value: string;
  description?: string | null;
};

const ENV_LINE_RE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function unescapeDoubleQuoted(value: string): string {
  // Basic unescape for common .env sequences.
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = value[i + 1];
    if (next === undefined) {
      out += "\\";
      continue;
    }
    switch (next) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case '"':
        out += '"';
        break;
      case "'":
        out += "'";
        break;
      case "\\":
        out += "\\";
        break;
      default:
        // Preserve unknown escapes literally (e.g. \d).
        out += `\\${next}`;
        break;
    }
    i++;
  }
  return out;
}

function parseValue(raw: string): { value: string; inlineComment?: string } {
  const valuePart = raw.trimStart();
  if (valuePart.length === 0) return { value: "" };

  const quote = valuePart[0];
  if (quote === '"' || quote === "'") {
    let closing = -1;
    for (let i = 1; i < valuePart.length; i++) {
      const ch = valuePart[i];
      if (ch === "\\" && quote === '"') {
        // Skip escaped char in double-quoted strings.
        i++;
        continue;
      }
      if (ch === quote) {
        closing = i;
        break;
      }
    }

    if (closing !== -1) {
      const inner = valuePart.slice(1, closing);
      const value = quote === '"' ? unescapeDoubleQuoted(inner) : inner;
      const remainder = valuePart.slice(closing + 1).trim();
      let inlineComment: string | undefined;
      if (remainder.startsWith("#")) {
        inlineComment = remainder.slice(1).trim() || undefined;
      }
      return { value, inlineComment };
    }
    // Unterminated quote: treat rest of line as the value (minus opening quote).
    return { value: valuePart.slice(1) };
  }

  // Unquoted: split on first inline comment marker (" #").
  // Also allow lines that are just "value#comment" is ambiguous; we prefer space+#
  // to avoid breaking URLs like https://...#hash (rare in env values) while
  // still supporting common "VALUE # comment" style.
  const commentIdx = valuePart.search(/\s+#/);
  if (commentIdx !== -1) {
    const value = valuePart.slice(0, commentIdx).trimEnd();
    const inlineComment = valuePart.slice(commentIdx).trim().slice(1).trim() || undefined;
    return { value, inlineComment };
  }

  return { value: valuePart.trimEnd() };
}

/**
 * Parses .env content into key/value pairs.
 * - Ignores empty lines and pure comment lines.
 * - Preserves an optional comment from the immediately preceding comment line.
 * - Supports `export KEY=VALUE`.
 * - Supports single/double quoted values (basic unescape for double quotes).
 * - Supports unquoted values with inline comments (`KEY=val # comment`).
 */
export function parseEnvContent(content: string): ParsedEnvVar[] {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const result: ParsedEnvVar[] = [];

  let pendingComment: string | undefined;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === "") {
      // Blank line breaks a pending comment association.
      pendingComment = undefined;
      continue;
    }

    if (trimmed.startsWith("#")) {
      // Pure comment line: keep as pending comment (last one wins).
      const commentText = trimmed.slice(1).trim();
      pendingComment = commentText || undefined;
      continue;
    }

    const match = line.match(ENV_LINE_RE);
    if (!match) {
      // Not a KEY=VALUE line; ignore but do not carry comment forward.
      pendingComment = undefined;
      continue;
    }

    const key = match[1];
    const rawValue = match[2] ?? "";
    const { value, inlineComment } = parseValue(rawValue);

    const comment = inlineComment ?? pendingComment;
    const entry: ParsedEnvVar = { key, value };
    if (comment) entry.comment = comment;
    result.push(entry);

    // Comment applies only to the immediately next variable.
    pendingComment = undefined;
  }

  return result;
}

function needsQuoting(value: string): boolean {
  if (value === "") return true;
  if (/^\s|\s$/.test(value)) return true;
  if (/[\n\r"'#]/.test(value)) return true;
  if (value.includes("=")) return true;
  // Leading export-like confusion is harmless, but quote if it contains spaces/specials handled above.
  return false;
}

function escapeDoubleQuoted(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function formatEnvValue(value: string): string {
  if (!needsQuoting(value)) return value;
  // Prefer double quotes for values with newlines/tabs; also fine generally.
  return `"${escapeDoubleQuoted(value)}"`;
}

function formatCommentLine(comment: string): string[] {
  // Support multi-line descriptions as multiple comment lines.
  return comment
    .split(/\r?\n/)
    .map((line) => `# ${line}`.trimEnd());
}

/**
 * Serializes variables into a valid .env file.
 * Quotes/escapes values that contain spaces, #, newlines, or '='.
 */
export function serializeEnv(variables: SerializableEnvVar[]): string {
  const lines: string[] = [];

  variables.forEach((variable, index) => {
    const description = variable.description?.trim();
    if (description) {
      lines.push(...formatCommentLine(description));
    }
    lines.push(`${variable.key}=${formatEnvValue(variable.value ?? "")}`);
    // Add a blank line between blocks when a description is present for readability,
    // except after the last entry.
    if (description && index < variables.length - 1) {
      lines.push("");
    }
  });

  return lines.join("\n") + (lines.length > 0 ? "\n" : "");
}
