"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  RefreshCw,
  Eye,
  EyeOff,
  Loader2,
  Copy,
  CheckCircle2,
  AlertTriangle,
  MinusCircle,
  PlusCircle,
  GitCompareArrows,
} from "lucide-react";
import { Badge, Button, EmptyState, Spinner, cn } from "@/components/ui";
import { apiFetch, envBadgeClass, type DiffItem, type DiffResponse, type EnvironmentName } from "@/components/types";
import { useToast } from "@/components/toast";

type Filter = "all" | "different" | "missing" | "synced";

const ENV_OPTIONS: EnvironmentName[] = ["development", "staging", "production"];

function StatusBadge({ status }: { status: DiffItem["status"] }) {
  switch (status) {
    case "synced":
      return <Badge className="border-emerald-500/20 bg-emerald-500/10 text-emerald-400">Synced</Badge>;
    case "different":
      return <Badge className="border-amber-300/80 bg-amber-100/80 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-[#F5C84B]">Different</Badge>;
    case "missing_in_target":
      return <Badge className="border-accent/30 bg-accent/10 text-accent">Missing in target</Badge>;
    case "missing_in_source":
      return <Badge className="border-sky-500/20 bg-sky-500/10 text-sky-300">Missing in source</Badge>;
  }
}

function ValueCell({ side, reveal }: { side: DiffItem["source"]; reveal: boolean }) {
  if (!side) {
    return <span className="font-mono text-xs text-muted-foreground/40">— missing —</span>;
  }
  const masked = side.isSecret && !reveal && side.value === "••••••••";
  return (
    <div className="min-w-0">
      <span
        className={cn(
          "block truncate font-mono text-xs",
          masked ? "tracking-wider text-muted-foreground" : "text-foreground/90",
        )}
        title={masked ? "Hidden secret" : side.value ?? ""}
      >
        {side.value ?? ""}
      </span>
      {side.isSecret ? (
        <span className="mt-1 inline-block text-[10px] text-primary/80">secret</span>
      ) : (
        <span className="mt-1 inline-block text-[10px] text-muted-foreground/60">plain</span>
      )}
    </div>
  );
}

export function DiffView({
  projectId,
}: {
  projectId: string;
}) {
  const toast = useToast();
  const [source, setSource] = useState<EnvironmentName>("development");
  const [target, setTarget] = useState<EnvironmentName>("production");
  const [reveal, setReveal] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [diff, setDiff] = useState<DiffResponse["data"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyingKey, setCopyingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DiffResponse>(
        `/api/projects/${projectId}/diff?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}&reveal=${reveal ? "true" : "false"}`,
      );
      setDiff(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load diff");
      setDiff(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, source, target, reveal]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredItems = useMemo(() => {
    const items = diff?.items ?? [];
    switch (filter) {
      case "different":
        return items.filter((i) => i.status === "different");
      case "missing":
        return items.filter((i) => i.status === "missing_in_target" || i.status === "missing_in_source");
      case "synced":
        return items.filter((i) => i.status === "synced");
      default:
        return items;
    }
  }, [diff, filter]);

  const copyToTarget = async (item: DiffItem) => {
    if (!item.source) return;
    setCopyingKey(item.key);
    try {
      // Need the real source value. If masked, fetch revealed diff for this pair.
      let value = item.source.value ?? "";
      let isSecret = item.source.isSecret;
      if (item.source.isSecret && !reveal) {
        const revealed = await apiFetch<DiffResponse>(
          `/api/projects/${projectId}/diff?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}&reveal=true`,
        );
        const found = revealed.data.items.find((i) => i.key === item.key);
        if (!found?.source) throw new Error("Source value not found");
        value = found.source.value ?? "";
        isSecret = found.source.isSecret;
      }

      await apiFetch(`/api/projects/${projectId}/variables`, {
        method: "POST",
        body: JSON.stringify({
          env: target,
          key: item.key,
          value,
          isSecret,
          description: item.source.description ?? null,
        }),
      });

      toast.success("Copied to target", `${item.key} was copied to ${target}.`);
      await load();
    } catch (err) {
      toast.error("Copy failed", err instanceof Error ? err.message : undefined);
    } finally {
      setCopyingKey(null);
    }
  };

  const copyFromTargetToSource = async (item: DiffItem) => {
    if (!item.target) return;
    setCopyingKey(item.key);
    try {
      let value = item.target.value ?? "";
      let isSecret = item.target.isSecret;
      if (item.target.isSecret && !reveal) {
        const revealed = await apiFetch<DiffResponse>(
          `/api/projects/${projectId}/diff?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}&reveal=true`,
        );
        const found = revealed.data.items.find((i) => i.key === item.key);
        if (!found?.target) throw new Error("Target value not found");
        value = found.target.value ?? "";
        isSecret = found.target.isSecret;
      }

      await apiFetch(`/api/projects/${projectId}/variables`, {
        method: "POST",
        body: JSON.stringify({
          env: source,
          key: item.key,
          value,
          isSecret,
          description: item.target.description ?? null,
        }),
      });

      toast.success("Copied to source", `${item.key} was copied to ${source}.`);
      await load();
    } catch (err) {
      toast.error("Copy failed", err instanceof Error ? err.message : undefined);
    } finally {
      setCopyingKey(null);
    }
  };

  const summary = diff?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:items-end">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Source</span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as EnvironmentName)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground outline-none ring-primary/30 focus:border-primary/50 focus:ring-4 lg:w-44"
            >
              {ENV_OPTIONS.map((env) => (
                <option key={env} value={env}>{env}</option>
              ))}
            </select>
          </label>
          <div className="hidden items-center justify-center pb-2 text-muted-foreground lg:flex">
            <ArrowRight className="h-4 w-4" />
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Target</span>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as EnvironmentName)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground outline-none ring-primary/30 focus:border-primary/50 focus:ring-4 lg:w-44"
            >
              {ENV_OPTIONS.map((env) => (
                <option key={env} value={env}>{env}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setReveal((v) => !v)}>
            {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {reveal ? "Hide values" : "Reveal values"}
          </Button>
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </Button>
        </div>
      </div>

      {source === target ? (
        <div className="rounded-xl border border-accent/25 bg-accent/5 px-4 py-3 text-sm text-accent">
          Source and target are the same. Pick two different environments to compare.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Total</p>
            <GitCompareArrows className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-foreground">{summary?.total ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Synced</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-foreground">{summary?.synced ?? "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Different</p>
            <AlertTriangle className="h-4 w-4 text-orange-300" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-foreground">{summary?.different ?? "—"}</p>
        </div>
        <div className={cn("rounded-xl border p-4", (summary?.missingInTarget ?? 0) > 0 ? "border-accent/40 bg-accent/5" : "border-border bg-surface")}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Missing in target</p>
            <MinusCircle className={cn("h-4 w-4", (summary?.missingInTarget ?? 0) > 0 ? "text-accent" : "text-muted-foreground")} />
          </div>
          <p className={cn("mt-3 text-2xl font-semibold", (summary?.missingInTarget ?? 0) > 0 ? "text-accent" : "text-foreground")}>
            {summary?.missingInTarget ?? "—"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Missing in source</p>
            <PlusCircle className="h-4 w-4 text-sky-300" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-foreground">{summary?.missingInSource ?? "—"}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([
          ["all", "All"],
          ["different", "Different"],
          ["missing", "Missing"],
          ["synced", "Synced"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm transition-colors",
              filter === value
                ? "bg-primary/15 text-primary ring-1 ring-primary/25"
                : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className={cn("rounded-md border px-2 py-1 font-mono", envBadgeClass(source))}>{source}</span>
          <ArrowRight className="h-3.5 w-3.5" />
          <span className={cn("rounded-md border px-2 py-1 font-mono", envBadgeClass(target))}>{target}</span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-danger">{error}</p>
            <div className="mt-4">
              <Button variant="secondary" onClick={() => void load()}>Try again</Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-surface-muted/50 text-xs uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Key</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2">
                      Source <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[10px] normal-case tracking-normal", envBadgeClass(source))}>{source}</span>
                    </span>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2">
                      Target <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[10px] normal-case tracking-normal", envBadgeClass(target))}>{target}</span>
                    </span>
                  </th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3"><div className="h-4 w-36 animate-pulse rounded bg-surface-muted" /></td>
                      <td className="px-4 py-3"><div className="h-5 w-24 animate-pulse rounded bg-surface-muted" /></td>
                      <td className="px-4 py-3"><div className="h-4 w-40 animate-pulse rounded bg-surface-muted" /></td>
                      <td className="px-4 py-3"><div className="h-4 w-40 animate-pulse rounded bg-surface-muted" /></td>
                      <td className="px-4 py-3"><div className="ml-auto h-7 w-28 animate-pulse rounded bg-surface-muted" /></td>
                    </tr>
                  ))
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10">
                      <EmptyState
                        icon={<GitCompareArrows className="h-5 w-5" />}
                        title={diff?.items.length ? "No matches for this filter" : "No variables to compare"}
                        description={
                          diff?.items.length
                            ? "Try another filter to see more results."
                            : "Add variables to the source or target environment to see a diff."
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const canCopyToTarget =
                      item.status === "missing_in_target" || item.status === "different";
                    const canCopyToSource = item.status === "missing_in_source";
                    const busy = copyingKey === item.key;
                    return (
                      <tr key={item.key} className="hover:bg-surface-muted/25">
                        <td className="px-4 py-3 align-top">
                          <span className="font-mono text-[13px] text-foreground">{item.key}</span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="max-w-[320px]">
                            <ValueCell side={item.source} reveal={reveal} />
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="max-w-[320px]">
                            <ValueCell side={item.target} reveal={reveal} />
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex justify-end">
                            {canCopyToTarget ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void copyToTarget(item)}
                                disabled={busy || source === target}
                                title={`Copy ${item.key} from ${source} to ${target}`}
                              >
                                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                                Copy to target
                              </Button>
                            ) : canCopyToSource ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void copyFromTargetToSource(item)}
                                disabled={busy || source === target}
                                title={`Copy ${item.key} from ${target} to ${source}`}
                              >
                                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                                Copy to source
                              </Button>
                            ) : (
                              <span className="px-2 py-1.5 text-xs text-muted-foreground/50">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !error && filteredItems.length > 0 ? (
          <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
            Showing <span className="font-mono text-foreground/80">{filteredItems.length}</span> of{" "}
            <span className="font-mono text-foreground/80">{diff?.items.length ?? 0}</span> keys
          </div>
        ) : null}
      </div>
    </div>
  );
}
