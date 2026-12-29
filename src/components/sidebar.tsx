"use client";

import React, { useRef, useState } from "react";
import {
  Plus,
  Moon,
  Sun,
  Trash2,
  FolderKanban,
  KeyRound,
  Loader2,
  FolderSearch,
  FileText,
  FolderOpen,
} from "lucide-react";
import { Button, Input, Modal, cn } from "@/components/ui";
import { apiFetch, type ProjectListItem } from "@/components/types";
import { parseEnvContent } from "@/lib/env-parser";

type EnvName = "development" | "staging" | "production";

type ScanFile = {
  filename: string;
  suggestedEnv: EnvName;
  variableCount: number;
  isExample: boolean;
  keysPreview: string[];
  selected: boolean;
  targetEnv: EnvName;
  content?: string;
};

function suggestEnvFromFilename(filename: string): EnvName {
  const lower = filename.toLowerCase();
  if (
    lower === ".env" ||
    lower === ".env.local" ||
    lower === ".env.development" ||
    lower === ".env.development.local" ||
    lower === ".env.dev" ||
    lower === ".env.dev.local"
  ) {
    return "development";
  }
  if (lower === ".env.staging" || lower === ".env.staging.local") return "staging";
  if (lower === ".env.production" || lower === ".env.prod" || lower === ".env.production.local") return "production";
  return "development";
}

function isExampleFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower === ".env.example" || lower.endsWith(".example") || lower.includes(".example.");
}

function LogoMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M12 2.5 20 7v10l-8 4.5L4 17V7l8-4.5Z" className="fill-primary/15 stroke-primary" strokeWidth="1.2" />
      <path d="M12 6.2 16.2 8.6v4.8L12 15.8 7.8 13.4V8.6L12 6.2Z" className="fill-accent/20 stroke-accent" strokeWidth="1" />
      <circle cx="12" cy="11" r="1.2" className="fill-primary" />
    </svg>
  );
}

export function Sidebar({
  projects,
  selectedProjectId,
  onSelectProject,
  onCreateProject,
  onImportLocalProject,
  onImportBrowserProject,
  onDeleteProject,
  loading,
  theme,
  onToggleTheme,
}: {
  projects: ProjectListItem[];
  selectedProjectId: string | null;
  onSelectProject: (id: string) => void;
  onCreateProject: (input: { name: string; description?: string }) => Promise<void>;
  onImportLocalProject: (input: {
    name: string;
    description?: string;
    folderPath: string;
    files: Array<{ filename: string; env: EnvName; markAsSecret: boolean }>;
  }) => Promise<void>;
  onImportBrowserProject: (input: {
    name: string;
    description?: string;
    files: Array<{ filename: string; env: EnvName; content: string; markAsSecret: boolean }>;
  }) => Promise<void>;
  onDeleteProject: (project: ProjectListItem) => Promise<void>;
  loading: boolean;
  theme: "dark" | "light";
  onToggleTheme: () => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [mode, setMode] = useState<"blank" | "local">("blank");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProjectListItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // local import state
  const [folderPath, setFolderPath] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scannedPath, setScannedPath] = useState<string | null>(null);
  const [browserFolderName, setBrowserFolderName] = useState<string | null>(null);
  const [scanFiles, setScanFiles] = useState<ScanFile[]>([]);
  const [markAsSecret, setMarkAsSecret] = useState(true);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const resetCreate = () => {
    setMode("blank");
    setName("");
    setDescription("");
    setCreateError(null);
    setFolderPath("");
    setScanning(false);
    setScanError(null);
    setScannedPath(null);
    setBrowserFolderName(null);
    setScanFiles([]);
    setMarkAsSecret(true);
  };

  const closeCreate = () => {
    if (creating || scanning) return;
    setCreateOpen(false);
    resetCreate();
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!name.trim()) {
      setCreateError("Project name is required.");
      return;
    }
    setCreating(true);
    try {
      await onCreateProject({ name: name.trim(), description: description.trim() || undefined });
      setCreateOpen(false);
      resetCreate();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const scanFolder = async () => {
    setScanError(null);
    setCreateError(null);
    if (!folderPath.trim()) {
      setScanError("Folder path is required.");
      return;
    }
    setScanning(true);
    try {
      const res = await apiFetch<{
        data: {
          folderPath: string;
          suggestedName: string;
          files: Omit<ScanFile, "selected" | "targetEnv" | "content">[];
        };
      }>("/api/projects/scan-local", {
        method: "POST",
        body: JSON.stringify({ folderPath: folderPath.trim() }),
      });
      const files: ScanFile[] = res.data.files.map((f) => ({
        ...f,
        selected: !f.isExample && f.variableCount > 0,
        targetEnv: f.suggestedEnv,
      }));
      setScannedPath(res.data.folderPath);
      setBrowserFolderName(null);
      setScanFiles(files);
      if (!name.trim()) setName(res.data.suggestedName);
      if (files.length === 0) setScanError("No .env* files were found in that folder.");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to scan folder");
      setScannedPath(null);
      setBrowserFolderName(null);
      setScanFiles([]);
    } finally {
      setScanning(false);
    }
  };

  const handleBrowseFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setScanError(null);
    setCreateError(null);
    try {
      const all = Array.from(list);
      const first = all[0];
      const folderName = first.webkitRelativePath.split("/")[0] || "imported-project";

      const envFiles = all
        .filter((file) => {
          const parts = file.webkitRelativePath.split("/");
          return parts.length === 2 && parts[1].startsWith(".env");
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      const files: ScanFile[] = [];
      for (const file of envFiles) {
        const content = await file.text();
        const parsed = parseEnvContent(content);
        const filename = file.name;
        const example = isExampleFile(filename);
        files.push({
          filename,
          suggestedEnv: suggestEnvFromFilename(filename),
          variableCount: parsed.length,
          isExample: example,
          keysPreview: parsed.slice(0, 8).map((p) => p.key),
          selected: !example && parsed.length > 0,
          targetEnv: suggestEnvFromFilename(filename),
          content,
        });
      }

      setBrowserFolderName(folderName);
      setScannedPath(null);
      setScanFiles(files);
      if (!name.trim()) setName(folderName);
      if (files.length === 0) setScanError("No .env* files were found in the selected folder root.");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to read selected folder");
      setBrowserFolderName(null);
      setScannedPath(null);
      setScanFiles([]);
    } finally {
      // allow re-selecting the same folder
      e.target.value = "";
    }
  };

  const submitImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!name.trim()) {
      setCreateError("Project name is required.");
      return;
    }
    const selected = scanFiles.filter((f) => f.selected);
    if (selected.length === 0) {
      setCreateError("Select at least one .env file to import.");
      return;
    }

    // Browser-selected folder flow: create project then import via existing import route.
    if (browserFolderName) {
      setCreating(true);
      try {
        await onImportBrowserProject({
          name: name.trim(),
          description: description.trim() || undefined,
          files: selected.map((f) => ({
            filename: f.filename,
            env: f.targetEnv,
            content: f.content ?? "",
            markAsSecret,
          })),
        });
        setCreateOpen(false);
        resetCreate();
      } catch (err) {
        setCreateError(err instanceof Error ? err.message : "Failed to import project");
      } finally {
        setCreating(false);
      }
      return;
    }

    // Typed path flow: use server-side scan/import routes.
    if (!scannedPath) {
      setCreateError("Scan a folder first, or use Browse folder.");
      return;
    }
    setCreating(true);
    try {
      await onImportLocalProject({
        name: name.trim(),
        description: description.trim() || undefined,
        folderPath: scannedPath,
        files: selected.map((f) => ({ filename: f.filename, env: f.targetEnv, markAsSecret })),
      });
      setCreateOpen(false);
      resetCreate();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to import project");
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteProject = async () => {
    if (!confirmDelete) return;
    setDeletingId(confirmDelete.id);
    try {
      await onDeleteProject(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeletingId(null);
    }
  };

  const localSourceReady = Boolean(scannedPath || browserFolderName);

  return (
    <aside className="flex h-full w-full flex-col border-r border-border bg-surface/70 backdrop-blur-sm lg:h-screen">
      <div className="shrink-0 border-b border-border px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-background ring-1 ring-border">
            <LogoMark />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold tracking-tight text-foreground">EnvVault</p>
            <p className="text-xs text-muted-foreground">Local .env manager</p>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between px-5 py-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Projects</p>
          <p className="mt-1 text-xs text-muted-foreground/80">{projects.length} {projects.length === 1 ? "project" : "projects"}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setCreateOpen(true)} title="Create project">
          <Plus className="h-3.5 w-3.5" />
          New
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {loading ? (
          <div className="space-y-2 px-2">
            {[1, 2, 3].map((i) => <div key={i} className="h-[68px] animate-pulse rounded-xl bg-surface-muted/70" />)}
          </div>
        ) : projects.length === 0 ? (
          <div className="mx-2 rounded-xl border border-dashed border-border bg-background/40 px-4 py-8 text-center">
            <FolderKanban className="mx-auto mb-3 h-5 w-5 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">No projects yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Create a project to start managing env vars.</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {projects.map((project) => {
              const active = project.id === selectedProjectId;
              return (
                <li key={project.id}>
                  <button onClick={() => onSelectProject(project.id)} className={cn("group flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors", active ? "border-primary/30 bg-primary/10" : "border-transparent bg-transparent hover:border-border hover:bg-surface-muted/60")}> 
                    <div className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", active ? "bg-primary/15 text-primary" : "bg-surface-muted text-muted-foreground")}> 
                      <FolderKanban className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn("truncate text-sm font-medium", active ? "text-foreground" : "text-foreground/90")}>{project.name}</p>
                        <span className="shrink-0 rounded-md bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{project.variablesCount}</span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{project.slug}</p>
                      <div className="mt-2 flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><KeyRound className="h-3 w-3" />{project.variablesCount} vars</span>
                        <span className="text-muted-foreground/40">•</span>
                        <span>{project.environmentsCount} envs</span>
                      </div>
                    </div>
                  </button>
                  {active ? (
                    <div className="mt-1 flex justify-end px-1">
                      <button onClick={() => setConfirmDelete(project)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-danger/10 hover:text-danger" title="Delete project">
                        <Trash2 className="h-3 w-3" />Delete
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="shrink-0 border-t border-border p-4 pb-6">
        <button onClick={onToggleTheme} className="flex w-full items-center justify-between rounded-xl border border-border bg-background/50 px-3 py-2.5 text-sm text-foreground hover:bg-surface-muted" aria-label="Toggle theme" title="Toggle dark/light mode">
          <span className="flex items-center gap-2 text-muted-foreground">
            {theme === "dark" ? <Moon className="h-4 w-4 text-primary" /> : <Sun className="h-4 w-4 text-accent" />}
            <span className="text-foreground/90">{theme === "dark" ? "Dark mode" : "Light mode"}</span>
          </span>
          <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">{theme === "dark" ? "#0B0B12" : "#F7F7FB"}</span>
        </button>
      </div>

      <Modal open={createOpen} title="Create project" description="Create a blank project or import existing .env files from a local folder." onClose={closeCreate} wide>
        <div className="space-y-4">
          <div className="inline-flex rounded-lg border border-border bg-surface-muted/40 p-1">
            <button type="button" onClick={() => setMode("blank")} className={cn("rounded-md px-3 py-1.5 text-sm", mode === "blank" ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>New blank</button>
            <button type="button" onClick={() => setMode("local")} className={cn("rounded-md px-3 py-1.5 text-sm", mode === "local" ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>From local folder</button>
          </div>

          {mode === "blank" ? (
            <form onSubmit={submitCreate} className="space-y-4">
              <Input label="Project name" placeholder="e.g. Payments API" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              <Input label="Description (optional)" placeholder="Short description for this project" value={description} onChange={(e) => setDescription(e.target.value)} />
              {createError ? <p className="text-sm text-danger">{createError}</p> : null}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={closeCreate} disabled={creating} className="whitespace-nowrap">Cancel</Button>
                <Button type="submit" variant="primary" disabled={creating} className="whitespace-nowrap">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Create project
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={submitImport} className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Input label="Local folder path" placeholder="/home/user/projects/my-app" value={folderPath} onChange={(e) => setFolderPath(e.target.value)} className="font-mono text-xs" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={() => folderInputRef.current?.click()} disabled={scanning || creating} className="whitespace-nowrap">
                      <FolderOpen className="h-4 w-4" />Browse folder
                    </Button>
                    <Button variant="secondary" onClick={() => void scanFolder()} disabled={scanning || creating} className="whitespace-nowrap">
                      {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderSearch className="h-4 w-4" />}Scan folder
                    </Button>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">Use <span className="font-medium text-foreground/80">Browse folder</span> to pick a directory in your file explorer, or paste a path and use <span className="font-medium text-foreground/80">Scan folder</span>.</p>
                <input
                  ref={folderInputRef}
                  type="file"
                  className="hidden"
                  multiple
                  onChange={(e) => void handleBrowseFolder(e)}
                  {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
                />
              </div>

              {scanError ? <p className="text-sm text-danger">{scanError}</p> : null}
              {browserFolderName ? (
                <p className="text-xs text-muted-foreground">Selected folder: <span className="font-mono text-foreground/80">{browserFolderName}</span> (files loaded in browser)</p>
              ) : null}

              {localSourceReady ? (
                <div className="rounded-xl border border-border bg-background/40 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-foreground">Found .env files</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">{scannedPath ?? browserFolderName}</p>
                  </div>
                  {scanFiles.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No .env* files found.</p>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {scanFiles.map((f, idx) => (
                        <label key={`${f.filename}-${idx}`} className={cn("flex items-start gap-3 rounded-lg border px-3 py-2", f.selected ? "border-primary/30 bg-primary/5" : "border-border bg-surface/40")}> 
                          <input type="checkbox" checked={f.selected} onChange={(e) => setScanFiles((prev) => prev.map((x, i) => i === idx ? { ...x, selected: e.target.checked } : x))} className="mt-1 h-4 w-4 rounded border-border accent-primary" />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-foreground">{f.filename}</span>
                              <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{f.variableCount} vars</span>
                              {f.isExample ? <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">example</span> : null}
                            </div>
                            <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/80">{f.keysPreview.length ? f.keysPreview.join(", ") : "No keys parsed"}</p>
                          </div>
                          <select value={f.targetEnv} onChange={(e) => setScanFiles((prev) => prev.map((x, i) => i === idx ? { ...x, targetEnv: e.target.value as EnvName } : x))} className="rounded-md border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground">
                            <option value="development">development</option>
                            <option value="staging">staging</option>
                            <option value="production">production</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Project name" placeholder="Suggested from folder" value={name} onChange={(e) => setName(e.target.value)} />
                <Input label="Description (optional)" placeholder="Short description" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>

              <label className={cn("flex items-start gap-3 rounded-xl border px-3 py-3", markAsSecret ? "border-primary/30 bg-primary/5" : "border-border bg-background/30")}>
                <input type="checkbox" checked={markAsSecret} onChange={(e) => setMarkAsSecret(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border accent-primary" />
                <div>
                  <p className="text-sm font-medium text-foreground">Mark imported values as secret</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Encrypts imported values at rest (recommended).</p>
                </div>
              </label>

              {createError ? <p className="text-sm text-danger">{createError}</p> : null}
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={closeCreate} disabled={creating || scanning} className="whitespace-nowrap">Cancel</Button>
                <Button type="submit" variant="primary" disabled={creating || scanning || !localSourceReady} className="whitespace-nowrap">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}Import project
                </Button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      <Modal open={!!confirmDelete} title="Delete project" description="This will permanently delete the project, its environments, and all variables." onClose={() => !deletingId && setConfirmDelete(null)}>
        <div className="space-y-4">
          <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-3">
            <p className="text-sm text-foreground">Delete <span className="font-semibold">{confirmDelete?.name}</span>?</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{confirmDelete?.slug}</p>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)} disabled={!!deletingId}>Cancel</Button>
            <Button variant="danger" onClick={() => void confirmDeleteProject()} disabled={!!deletingId}>
              {deletingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}Delete project
            </Button>
          </div>
        </div>
      </Modal>
    </aside>
  );
}
