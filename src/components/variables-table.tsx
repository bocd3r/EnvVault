"use client";

import React, { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Copy,
  Check,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  Search,
  Plus,
  Loader2,
  KeyRound,
  AlertTriangle,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, Modal, cn } from "@/components/ui";
import { apiFetch, type EnvironmentName, type VariableDTO } from "@/components/types";
import { VariableModal } from "@/components/variable-modal";
import { useToast } from "@/components/toast";

type Props = {
  projectId: string;
  environment: EnvironmentName;
  variables: VariableDTO[];
  loading: boolean;
  revealAll: boolean;
  onToggleRevealAll: () => void;
  onRefresh: () => Promise<void>;
  search: string;
  onSearchChange: (v: string) => void;
};

export function VariablesTable({
  projectId,
  environment,
  variables,
  loading,
  revealAll,
  onToggleRevealAll,
  onRefresh,
  search,
  onSearchChange,
}: Props) {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<VariableDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VariableDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return variables;
    return variables.filter((v) => {
      return (
        v.key.toLowerCase().includes(q) ||
        (v.description ?? "").toLowerCase().includes(q) ||
        (!v.isSecret && v.value.toLowerCase().includes(q))
      );
    });
  }, [variables, search]);

  const warnings = useMemo(() => {
    let emptyCount = 0;
    let missingDescription = 0;
    for (const v of variables) {
      const isEmpty = !v.hasValue || (!v.isSecret && v.value.trim() === "");
      if (isEmpty) emptyCount += 1;
      if (!v.description || !v.description.trim()) missingDescription += 1;
    }
    return {
      emptyCount,
      missingDescription,
      total: emptyCount + missingDescription,
    };
  }, [variables]);

  const openCreate = () => {
    setEditTarget(null);
    setModalOpen(true);
  };

  const openEdit = (v: VariableDTO) => {
    setEditTarget(v);
    setModalOpen(true);
  };

  const revealOne = async (v: VariableDTO) => {
    if (!v.isSecret) return;
    if (revealedIds[v.id]) {
      setRevealedIds((prev) => {
        const next = { ...prev };
        delete next[v.id];
        return next;
      });
      return;
    }
    setRevealingId(v.id);
    try {
      const res = await apiFetch<{ data: { variables: VariableDTO[] } }>(
        `/api/projects/${projectId}/variables?env=${encodeURIComponent(environment)}&reveal=true`,
      );
      const found = res.data.variables.find((x) => x.id === v.id);
      if (!found) throw new Error("Variable not found");
      setRevealedIds((prev) => ({ ...prev, [v.id]: found.value }));
    } catch (err) {
      toast.error("Could not reveal value", err instanceof Error ? err.message : undefined);
    } finally {
      setRevealingId(null);
    }
  };

  const copyValue = async (v: VariableDTO) => {
    try {
      let value = v.value;
      if (v.isSecret) {
        if (revealedIds[v.id]) {
          value = revealedIds[v.id];
        } else {
          // Fetch real value for copy without forcing UI reveal state.
          const res = await apiFetch<{ data: { variables: VariableDTO[] } }>(
            `/api/projects/${projectId}/variables?env=${encodeURIComponent(environment)}&reveal=true`,
          );
          const found = res.data.variables.find((x) => x.id === v.id);
          if (!found) throw new Error("Variable not found");
          value = found.value;
        }
      }
      await navigator.clipboard.writeText(value);
      setCopiedId(v.id);
      window.setTimeout(() => setCopiedId((c) => (c === v.id ? null : c)), 1400);
      toast.success("Copied", `${v.key} copied to clipboard.`);
    } catch (err) {
      toast.error("Copy failed", err instanceof Error ? err.message : undefined);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/variables/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("Variable deleted", `${deleteTarget.key} was removed.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      toast.error("Delete failed", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  const displayValue = (v: VariableDTO) => {
    if (!v.isSecret) return v.value;
    if (revealAll) return v.value; // when revealAll is on, parent loaded revealed values
    if (revealedIds[v.id]) return revealedIds[v.id];
    return "••••••••";
  };

  const isRevealed = (v: VariableDTO) => {
    if (!v.isSecret) return true;
    if (revealAll) return true;
    return Boolean(revealedIds[v.id]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by key or description..."
            className="pl-9"
            aria-label="Search variables"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={onToggleRevealAll} title="Reveal or hide secret values">
            {revealAll ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {revealAll ? "Hide values" : "Reveal all"}
          </Button>
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New variable
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-surface-muted/50 text-xs uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Key</th>
                <th className="px-4 py-3 font-medium">Value</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3"><div className="h-4 w-40 animate-pulse rounded bg-surface-muted" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-56 animate-pulse rounded bg-surface-muted" /></td>
                    <td className="px-4 py-3"><div className="h-5 w-16 animate-pulse rounded bg-surface-muted" /></td>
                    <td className="px-4 py-3"><div className="h-4 w-44 animate-pulse rounded bg-surface-muted" /></td>
                    <td className="px-4 py-3"><div className="ml-auto h-7 w-28 animate-pulse rounded bg-surface-muted" /></td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10">
                    <div className="flex flex-col items-center justify-center text-center">
                      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-medium text-foreground">
                        {variables.length === 0 ? "No variables in this environment" : "No matching variables"}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {variables.length === 0
                          ? "Add a variable or import a .env file to get started."
                          : "Try a different search term."}
                      </p>
                      {variables.length === 0 ? (
                        <div className="mt-4">
                          <Button variant="primary" size="sm" onClick={openCreate}>
                            <Plus className="h-4 w-4" />
                            New variable
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((v) => {
                  const shown = displayValue(v);
                  const revealed = isRevealed(v);
                  const copied = copiedId === v.id;
                  const isEmpty = !v.hasValue || (!v.isSecret && v.value.trim() === "");
                  const missingDescription = !v.description || !v.description.trim();
                  return (
                    <tr key={v.id} className="group hover:bg-surface-muted/25">
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[13px] text-foreground">{v.key}</span>
                          {isEmpty ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-[#F5C84B]">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Empty
                            </span>
                          ) : null}
                          {missingDescription ? (
                            <span className="hidden rounded-md border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] text-muted-foreground xl:inline-flex">
                              No description
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="max-w-[420px]">
                          <span
                            className={cn(
                              "block truncate font-mono text-[12px]",
                              v.isSecret && !revealed ? "tracking-wider text-muted-foreground" : "text-foreground/90",
                            )}
                            title={v.isSecret && !revealed ? "Secret value hidden" : shown}
                          >
                            {shown}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {v.isSecret ? (
                          <Badge className="border-primary/20 bg-primary/10 text-primary">
                            <Lock className="h-3 w-3" />
                            Secret
                          </Badge>
                        ) : (
                          <Badge className="border-border bg-surface-muted text-muted-foreground">
                            <Unlock className="h-3 w-3" />
                            Plain
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className={cn("block max-w-[260px] truncate text-sm", v.description ? "text-muted-foreground" : "text-muted-foreground/50")} title={v.description ?? ""}>
                          {v.description || <span className="inline-flex items-center gap-1 text-amber-700 dark:text-[#F5C84B]"><AlertTriangle className="h-3 w-3" />Missing description</span>}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center justify-end gap-1">
                          {v.isSecret ? (
                            <button
                              onClick={() => void revealOne(v)}
                              disabled={revealingId === v.id || revealAll}
                              className="rounded-md p-2 text-muted-foreground hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
                              title={revealAll ? "Values are revealed globally" : revealed ? "Hide value" : "Reveal value"}
                              aria-label={revealed ? "Hide value" : "Reveal value"}
                            >
                              {revealingId === v.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : revealed ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          ) : (
                            <span className="w-9" />
                          )}
                          <button
                            onClick={() => void copyValue(v)}
                            className={cn(
                              "rounded-md p-2 hover:bg-surface-muted",
                              copied ? "text-success" : "text-muted-foreground hover:text-foreground",
                            )}
                            title="Copy value"
                            aria-label="Copy value"
                          >
                            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                          </button>
                          <button
                            onClick={() => openEdit(v)}
                            className="rounded-md p-2 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                            title="Edit variable"
                            aria-label="Edit variable"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(v)}
                            className="rounded-md p-2 text-muted-foreground hover:bg-danger/10 hover:text-danger"
                            title="Delete variable"
                            aria-label="Delete variable"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {!loading && filtered.length > 0 ? (
          <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div>
              Showing <span className="font-mono text-foreground/80">{filtered.length}</span> of{" "}
              <span className="font-mono text-foreground/80">{variables.length}</span> variables
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {warnings.total > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/80 bg-amber-100/80 px-2 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-[#F5C84B]">
                  <AlertTriangle className="h-3 w-3" />
                  {warnings.total} warning{warnings.total === 1 ? "" : "s"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-400">
                  <Check className="h-3 w-3" />
                  No warnings
                </span>
              )}
              {warnings.emptyCount > 0 ? (
                <span className="font-mono text-[11px] text-muted-foreground">{warnings.emptyCount} empty</span>
              ) : null}
              {warnings.missingDescription > 0 ? (
                <span className="font-mono text-[11px] text-muted-foreground">{warnings.missingDescription} no description</span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <VariableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        projectId={projectId}
        environment={environment}
        mode={editTarget ? "edit" : "create"}
        initial={editTarget}
        onSaved={() => void onRefresh()}
      />

      <Modal
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete variable"
        description="This removes the variable from the selected environment."
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-3">
            <p className="text-sm text-foreground">
              Delete <span className="font-mono font-semibold">{deleteTarget?.key}</span>?
            </p>
            <p className="mt-1 text-xs text-muted-foreground">This action cannot be undone.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete variable
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
