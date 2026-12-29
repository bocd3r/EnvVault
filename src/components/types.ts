export type EnvironmentName = "development" | "staging" | "production";

export type ProjectListItem = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  environmentsCount: number;
  variablesCount: number;
};

export type EnvironmentSummary = {
  id: string;
  name: string;
  projectId: string;
  createdAt: string;
  variablesCount: number;
};

export type ProjectDetail = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  environmentsCount: number;
  variablesCount: number;
  environments: EnvironmentSummary[];
};

export type VariableDTO = {
  id: string;
  key: string;
  value: string;
  hasValue: boolean;
  isSecret: boolean;
  description: string | null;
  environmentId: string;
  updatedAt: string;
};

export type VariablesResponse = {
  data: {
    project: { id: string; name: string; slug: string };
    environment: { id: string; name: string };
    reveal: boolean;
    variables: VariableDTO[];
  };
};

export type DiffStatus = "synced" | "different" | "missing_in_target" | "missing_in_source";

export type DiffSide = {
  value: string | null;
  isSecret: boolean;
  hasValue: boolean;
  description: string | null;
  updatedAt: string | null;
} | null;

export type DiffItem = {
  key: string;
  status: DiffStatus;
  isSecret: boolean;
  source: DiffSide;
  target: DiffSide;
};

export type DiffSummary = {
  total: number;
  synced: number;
  different: number;
  missingInTarget: number;
  missingInSource: number;
};

export type DiffResponse = {
  data: {
    project: { id: string; name: string; slug: string };
    source: { id: string; name: string };
    target: { id: string; name: string };
    reveal: boolean;
    summary: DiffSummary;
    items: DiffItem[];
  };
};

export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const err = data as ApiError | null;
    const message =
      err && typeof err === "object" && "error" in err && err.error?.message
        ? err.error.message
        : `Request failed (${res.status})`;
    const details =
      err && typeof err === "object" && "error" in err ? err.error?.details : undefined;
    const e = new Error(message) as Error & { status?: number; details?: unknown };
    e.status = res.status;
    e.details = details;
    throw e;
  }

  return data as T;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function envBadgeClass(env: string): string {
  switch (env) {
    case "production":
      return "bg-emerald-500/12 text-emerald-400 border-emerald-500/20";
    case "staging":
      return "bg-amber-500/12 text-amber-300 border-amber-500/20";
    case "development":
    default:
      return "bg-primary/12 text-primary border-primary/20";
  }
}
