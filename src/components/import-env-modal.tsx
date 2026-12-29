"use client";

import React, { useRef, useState } from "react";
import { Upload, FileText, Loader2 } from "lucide-react";
import { Button, Modal, Textarea, cn } from "@/components/ui";
import { apiFetch, type EnvironmentName } from "@/components/types";

type ImportResult = {
  data: {
    environment: string;
    created: number;
    updated: number;
    skipped: number;
    totalParsed: number;
    overwrite: boolean;
    markAsSecret: boolean;
  };
};

export function ImportEnvModal({
  open,
  onClose,
  projectId,
  environment,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  environment: EnvironmentName;
  onImported: (result: ImportResult["data"]) => void;
}) {
  const [content, setContent] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [markAsSecret, setMarkAsSecret] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult["data"] | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const reset = () => {
    setContent("");
    setOverwrite(false);
    setMarkAsSecret(true);
    setError(null);
    setResult(null);
  };

  const close = () => {
    if (loading) return;
    reset();
    onClose();
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setContent(text);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!content.trim()) {
      setError("Paste or upload .env content to import.");
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<ImportResult>(`/api/projects/${projectId}/import`, {
        method: "POST",
        body: JSON.stringify({ env: environment, content, overwrite, markAsSecret }),
      });
      setResult(res.data);
      onImported(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import .env"
      description={`Parse and import variables into ${environment}. Existing keys can be skipped or overwritten.`}
      wide
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".env,text/plain"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
            />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Upload .env file
            </Button>
            <span className="text-xs text-muted-foreground">or paste content below</span>
          </div>
          <div className="rounded-md border border-border bg-surface-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">
            target: {environment}
          </div>
        </div>

        <Textarea
          label=".env content"
          placeholder={"# Example\nDATABASE_URL=postgres://...\nAPI_KEY=secret"}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={12}
          className="font-mono text-xs leading-relaxed"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={cn("flex items-start gap-3 rounded-xl border px-3 py-3", overwrite ? "border-accent/40 bg-accent/5" : "border-border bg-background/30")}>
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
            />
            <div>
              <p className="text-sm font-medium text-foreground">Overwrite existing keys</p>
              <p className="mt-0.5 text-xs text-muted-foreground">If off, existing keys are skipped.</p>
            </div>
          </label>
          <label className={cn("flex items-start gap-3 rounded-xl border px-3 py-3", markAsSecret ? "border-primary/30 bg-primary/5" : "border-border bg-background/30")}>
            <input
              type="checkbox"
              checked={markAsSecret}
              onChange={(e) => setMarkAsSecret(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
            />
            <div>
              <p className="text-sm font-medium text-foreground">Mark imported values as secret</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Encrypts values at rest (recommended).</p>
            </div>
          </label>
        </div>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        {result ? (
          <div className="rounded-xl border border-success/25 bg-success/5 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-medium text-success">
              <FileText className="h-4 w-4" />
              Import complete
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
              <span>created: <span className="text-foreground">{result.created}</span></span>
              <span>updated: <span className="text-foreground">{result.updated}</span></span>
              <span>skipped: <span className="text-foreground">{result.skipped}</span></span>
              <span>parsed: <span className="text-foreground">{result.totalParsed}</span></span>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={close} disabled={loading} className="whitespace-nowrap">
            {result ? "Close" : "Cancel"}
          </Button>
          {!result ? (
            <Button type="submit" variant="primary" disabled={loading} className="whitespace-nowrap">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Import variables
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
