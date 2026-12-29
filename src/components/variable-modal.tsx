"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Save, Plus, Lock, Eye } from "lucide-react";
import { Button, Input, Modal, Textarea, cn } from "@/components/ui";
import { apiFetch, type EnvironmentName, type VariableDTO } from "@/components/types";

type SavePayload = {
  env: EnvironmentName;
  key: string;
  value: string;
  isSecret: boolean;
  description?: string | null;
};

export function VariableModal({
  open,
  onClose,
  projectId,
  environment,
  mode,
  initial,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  environment: EnvironmentName;
  mode: "create" | "edit";
  initial?: VariableDTO | null;
  onSaved: () => void;
}) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [description, setDescription] = useState("");
  const [isSecret, setIsSecret] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingValue, setLoadingValue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showValue, setShowValue] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoading(false);
    setShowValue(false);
    if (mode === "edit" && initial) {
      setKey(initial.key);
      setDescription(initial.description ?? "");
      setIsSecret(initial.isSecret);
      // If the value is masked, fetch the real value for editing.
      if (initial.isSecret && initial.value === "••••••••") {
        setValue("");
        setLoadingValue(true);
        void apiFetch<{ data: { variables: VariableDTO[] } }>(
          `/api/projects/${projectId}/variables?env=${encodeURIComponent(environment)}&reveal=true`,
        )
          .then((res) => {
            const found = res.data.variables.find((v) => v.id === initial.id);
            setValue(found?.value ?? "");
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : "Failed to load current value");
          })
          .finally(() => setLoadingValue(false));
      } else {
        setValue(initial.value);
      }
    } else {
      setKey("");
      setValue("");
      setDescription("");
      setIsSecret(true);
    }
  }, [open, mode, initial, projectId, environment]);

  const close = () => {
    if (loading) return;
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedKey = key.trim().toUpperCase();
    if (!normalizedKey) {
      setError("Key is required.");
      return;
    }
    if (!/^[A-Z_][A-Z0-9_]*$/.test(normalizedKey)) {
      setError("Key must be UPPER_SNAKE_CASE (A-Z, 0-9, underscore).");
      return;
    }
    if (mode === "create" && value.length === 0) {
      setError("Value is required.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "create") {
        const payload: SavePayload = {
          env: environment,
          key: normalizedKey,
          value,
          isSecret,
          description: description.trim() || null,
        };
        await apiFetch(`/api/projects/${projectId}/variables`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } else if (initial) {
        const patch: Record<string, unknown> = {};
        if (normalizedKey !== initial.key) patch.key = normalizedKey;
        if (value !== "" || !initial.isSecret) patch.value = value;
        // Always send value when editing to keep behavior explicit and safe.
        patch.value = value;
        if (isSecret !== initial.isSecret) patch.isSecret = isSecret;
        const nextDesc = description.trim() || null;
        if (nextDesc !== (initial.description ?? null)) patch.description = nextDesc;

        // Ensure at least one field is sent.
        if (Object.keys(patch).length === 0) patch.description = initial.description ?? null;

        await apiFetch(`/api/variables/${initial.id}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save variable");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={mode === "create" ? "New variable" : "Edit variable"}
      description={
        mode === "create"
          ? `Create a variable in ${environment}.`
          : `Update ${initial?.key ?? "variable"} in ${environment}.`
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Key"
          placeholder="DATABASE_URL"
          value={key}
          onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))}
          className="font-mono"
          autoFocus={mode === "create"}
          hint="Auto-uppercased. Use UPPER_SNAKE_CASE."
        />

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="block text-sm font-medium text-foreground">Value</span>
            <button
              type="button"
              onClick={() => setShowValue((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <Eye className="h-3.5 w-3.5" />
              {showValue ? "Hide" : "Show"}
            </button>
          </div>
          <div className="relative">
            <input
              type={showValue ? "text" : "password"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={loadingValue ? "Loading current value..." : "Value"}
              disabled={loadingValue}
              className={cn(
                "w-full rounded-lg border border-border bg-background px-3 py-2 pr-10 font-mono text-sm text-foreground outline-none ring-primary/30 placeholder:text-muted-foreground/60 focus:border-primary/50 focus:ring-4",
                loadingValue && "opacity-70",
              )}
            />
            {loadingValue ? (
              <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {isSecret ? "Stored encrypted (AES-256-GCM) when saved." : "Stored as plain text."}
          </p>
        </div>

        <label className={cn("flex items-start gap-3 rounded-xl border px-3 py-3", isSecret ? "border-primary/30 bg-primary/5" : "border-border bg-background/30")}>
          <input
            type="checkbox"
            checked={isSecret}
            onChange={(e) => setIsSecret(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Lock className="h-3.5 w-3.5 text-primary" />
              Secret value
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Masked in the UI by default and encrypted in the database.
            </p>
          </div>
        </label>

        <Textarea
          label="Description (optional)"
          placeholder="What this variable is used for"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />

        {error ? (
          <div className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-sm text-danger">
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={close} disabled={loading} className="whitespace-nowrap">
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={loading || loadingValue} className="whitespace-nowrap">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "create" ? <Plus className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {mode === "create" ? "Create variable" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
