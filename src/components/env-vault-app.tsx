"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Upload,
  Download,
  GitCompareArrows,
  Table2,
  Plus,
  Loader2,
  FileKey2,
  AlertTriangle,
  FileCode2,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { VariablesTable } from "@/components/variables-table";
import { DiffView } from "@/components/diff-view";
import { ImportEnvModal } from "@/components/import-env-modal";
import { Button, EmptyState, Spinner, cn } from "@/components/ui";
import { ToastProvider, useToast } from "@/components/toast";
import {
  apiFetch,
  envBadgeClass,
  type EnvironmentName,
  type ProjectDetail,
  type ProjectListItem,
  type VariableDTO,
  type VariablesResponse,
} from "@/components/types";

const ENV_OPTIONS: EnvironmentName[] = ["development", "staging", "production"];

function AppInner() {
  const toast = useToast();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectDetail, setProjectDetail] = useState<ProjectDetail | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<"variables" | "diff">("variables");
  const [activeEnv, setActiveEnv] = useState<EnvironmentName>("development");
  const [variables, setVariables] = useState<VariableDTO[]>([]);
  const [variablesLoading, setVariablesLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [revealAll, setRevealAll] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingExample, setExportingExample] = useState(false);

  // Theme init/persist
  useEffect(() => {
    const stored = window.localStorage.getItem("envvault-theme");
    const next = stored === "light" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem("envvault-theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  };

  const loadProjects = useCallback(async (preferredId?: string | null) => {
    setProjectsLoading(true);
    try {
      const res = await apiFetch<{ data: ProjectListItem[] }>("/api/projects");
      setProjects(res.data);
      setSelectedProjectId((current) => {
        const candidate = preferredId ?? current;
        if (candidate && res.data.some((p) => p.id === candidate)) return candidate;
        return res.data[0]?.id ?? null;
      });
    } catch (err) {
      toast.error("Failed to load projects", err instanceof Error ? err.message : undefined);
    } finally {
      setProjectsLoading(false);
    }
  }, [toast]);

  const loadProjectDetail = useCallback(async (projectId: string) => {
    setProjectLoading(true);
    try {
      const res = await apiFetch<{ data: ProjectDetail }>(`/api/projects/${projectId}`);
      setProjectDetail(res.data);
    } catch (err) {
      setProjectDetail(null);
      toast.error("Failed to load project", err instanceof Error ? err.message : undefined);
    } finally {
      setProjectLoading(false);
    }
  }, [toast]);

  const loadVariables = useCallback(async (projectId: string, env: EnvironmentName, reveal: boolean) => {
    setVariablesLoading(true);
    try {
      const res = await apiFetch<VariablesResponse>(
        `/api/projects/${projectId}/variables?env=${encodeURIComponent(env)}&reveal=${reveal ? "true" : "false"}`,
      );
      setVariables(res.data.variables);
    } catch (err) {
      setVariables([]);
      toast.error("Failed to load variables", err instanceof Error ? err.message : undefined);
    } finally {
      setVariablesLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!selectedProjectId) {
      setProjectDetail(null);
      setVariables([]);
      return;
    }
    void loadProjectDetail(selectedProjectId);
  }, [selectedProjectId, loadProjectDetail]);

  useEffect(() => {
    if (!selectedProjectId) return;
    void loadVariables(selectedProjectId, activeEnv, revealAll);
  }, [selectedProjectId, activeEnv, revealAll, loadVariables]);

  const refreshCurrent = useCallback(async () => {
    if (!selectedProjectId) return;
    await Promise.all([
      loadProjects(selectedProjectId),
      loadProjectDetail(selectedProjectId),
      loadVariables(selectedProjectId, activeEnv, revealAll),
    ]);
  }, [selectedProjectId, loadProjects, loadProjectDetail, loadVariables, activeEnv, revealAll]);

  const handleCreateProject = async (input: { name: string; description?: string }) => {
    const res = await apiFetch<{ data: ProjectDetail }>("/api/projects", {
      method: "POST",
      body: JSON.stringify(input),
    });
    toast.success("Project created", `${res.data.name} is ready.`);
    await loadProjects(res.data.id);
    setSelectedProjectId(res.data.id);
  };

  const handleImportLocalProject = async (input: {
    name: string;
    description?: string;
    folderPath: string;
    files: Array<{ filename: string; env: "development" | "staging" | "production"; markAsSecret: boolean }>;
  }) => {
    const res = await apiFetch<{ data: { project: ProjectDetail; imported: { files: number; created: number; updated: number } } }>(
      "/api/projects/import-local",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
    toast.success(
      "Project imported",
      `${res.data.project.name}: ${res.data.imported.created} variables imported from ${res.data.imported.files} file(s).`,
    );
    await loadProjects(res.data.project.id);
    setSelectedProjectId(res.data.project.id);
  };

  const handleImportBrowserProject = async (input: {
    name: string;
    description?: string;
    files: Array<{ filename: string; env: "development" | "staging" | "production"; content: string; markAsSecret: boolean }>;
  }) => {
    // Browser flow: create project, then import each selected file via existing import route.
    const created = await apiFetch<{ data: ProjectDetail }>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: input.name, description: input.description }),
    });
    const projectId = created.data.id;

    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    for (const file of input.files) {
      const res = await apiFetch<{ data: { created: number; updated: number; skipped: number } }>(
        `/api/projects/${projectId}/import`,
        {
          method: "POST",
          body: JSON.stringify({
            env: file.env,
            content: file.content,
            overwrite: true,
            markAsSecret: file.markAsSecret,
          }),
        },
      );
      totalCreated += res.data.created;
      totalUpdated += res.data.updated;
      totalSkipped += res.data.skipped;
    }

    toast.success(
      "Project imported",
      `${created.data.name}: ${totalCreated} created, ${totalUpdated} updated from ${input.files.length} file(s).`,
    );
    await loadProjects(projectId);
    setSelectedProjectId(projectId);
  };

  const handleDeleteProject = async (project: ProjectListItem) => {
    await apiFetch(`/api/projects/${project.id}`, { method: "DELETE" });
    toast.success("Project deleted", `${project.name} was removed.`);
    const nextId = selectedProjectId === project.id ? null : selectedProjectId;
    setSelectedProjectId(null);
    await loadProjects(nextId);
  };

  const handleExport = async () => {
    if (!selectedProjectId || !projectDetail) return;
    setExporting(true);
    try {
      const res = await fetch(
        `/api/projects/${selectedProjectId}/export?env=${encodeURIComponent(activeEnv)}`,
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectDetail.slug}.${activeEnv}.env`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Export ready", `${projectDetail.slug}.${activeEnv}.env downloaded.`);
    } catch (err) {
      toast.error("Export failed", err instanceof Error ? err.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  const handleExportExample = async () => {
    if (!selectedProjectId || !projectDetail) return;
    setExportingExample(true);
    try {
      const res = await fetch(
        `/api/projects/${selectedProjectId}/export-example?env=${encodeURIComponent(activeEnv)}`,
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectDetail.slug}.env.example`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(".env.example ready", `${projectDetail.slug}.env.example downloaded.`);
    } catch (err) {
      toast.error("Export failed", err instanceof Error ? err.message : undefined);
    } finally {
      setExportingExample(false);
    }
  };

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const envCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const env of projectDetail?.environments ?? []) {
      map.set(env.name, env.variablesCount);
    }
    return map;
  }, [projectDetail]);

  return (
    <div className="min-h-screen bg-background text-foreground lg:flex lg:h-screen lg:overflow-hidden">
      <div className="min-h-0 border-b border-border lg:h-screen lg:w-[300px] lg:shrink-0 lg:overflow-hidden lg:border-b-0">
        <Sidebar
          projects={projects}
          selectedProjectId={selectedProjectId}
          onSelectProject={(id) => {
            setSelectedProjectId(id);
            setSearch("");
            setRevealAll(false);
            setActiveTab("variables");
          }}
          onCreateProject={handleCreateProject}
          onImportLocalProject={handleImportLocalProject}
          onImportBrowserProject={handleImportBrowserProject}
          onDeleteProject={handleDeleteProject}
          loading={projectsLoading}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </div>

      <main className="min-w-0 flex-1 lg:h-full lg:overflow-y-auto">
        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
            {!selectedProjectId && !projectsLoading ? (
              <div className="flex min-h-[70vh] items-center justify-center">
                <EmptyState
                  icon={<FileKey2 className="h-6 w-6" />}
                  title="Select or create a project"
                  description="EnvVault keeps environment variables organized per project and environment, with secrets encrypted at rest."
                  action={
                    <Button
                      variant="primary"
                      onClick={() => {
                        // Open create modal via sidebar by selecting nothing; simpler: prompt user via toast
                        toast.info("Use “New” in the sidebar", "Create your first project from the sidebar.");
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Get started
                    </Button>
                  }
                />
              </div>
            ) : !projectDetail && projectLoading ? (
              <div className="flex min-h-[60vh] items-center justify-center">
                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
                  <Spinner />
                  Loading project...
                </div>
              </div>
            ) : projectDetail ? (
              <div className="space-y-6">
                <header className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
                  <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                          {projectDetail.name}
                        </h1>
                        <span className="rounded-md border border-border bg-surface-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                          {projectDetail.slug}
                        </span>
                        <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                          {projectDetail.variablesCount} vars
                        </span>
                      </div>
                      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                        {projectDetail.description || "No description. Manage variables, import .env files, and compare environments."}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {projectDetail.environments.map((env) => (
                          <span
                            key={env.id}
                            className={cn("rounded-md border px-2 py-1 font-mono text-[11px]", envBadgeClass(env.name))}
                          >
                            {env.name} · {env.variablesCount}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" onClick={() => setImportOpen(true)}>
                        <Upload className="h-4 w-4" />
                        Import .env
                      </Button>
                      <Button variant="secondary" onClick={() => void handleExport()} disabled={exporting}>
                        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        Export .env
                      </Button>
                      <Button variant="secondary" onClick={() => void handleExportExample()} disabled={exportingExample} title="Download a safe .env.example (secrets replaced with placeholders)">
                        {exportingExample ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCode2 className="h-4 w-4" />}
                        .env.example
                      </Button>
                    </div>
                  </div>
                </header>

                <div className="flex flex-col gap-4 border-b border-border sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex items-end gap-1">
                    <button
                      onClick={() => setActiveTab("variables")}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-t-lg px-4 py-2.5 text-sm font-medium transition-colors",
                        activeTab === "variables"
                          ? "-mb-px border-b-2 border-primary text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Table2 className="h-4 w-4" />
                      Variables
                    </button>
                    <button
                      onClick={() => setActiveTab("diff")}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-t-lg px-4 py-2.5 text-sm font-medium transition-colors",
                        activeTab === "diff"
                          ? "-mb-px border-b-2 border-primary text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <GitCompareArrows className="h-4 w-4" />
                      Compare (Diff)
                    </button>
                  </div>

                  {activeTab === "variables" ? (
                    <div className="flex flex-wrap items-center gap-3 pb-2.5">
                      <div className="flex items-center rounded-lg border border-border bg-surface p-1">
                        {ENV_OPTIONS.map((env) => (
                          <button
                            key={env}
                            onClick={() => {
                              setActiveEnv(env);
                              setRevealAll(false);
                            }}
                            className={cn(
                              "rounded-md px-3 py-1.5 font-mono text-xs transition-colors",
                              activeEnv === env
                                ? "bg-primary/15 text-primary"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {env}
                            <span className="ml-1.5 text-[10px] opacity-70">
                              {envCounts.get(env) ?? 0}
                            </span>
                          </button>
                        ))}
                      </div>
                      <div className="hidden items-center gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground sm:flex">
                        <span className={cn("inline-block h-2 w-2 rounded-full", revealAll ? "bg-accent" : "bg-primary")} />
                        {revealAll ? "Values revealed" : "Secrets masked"}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pb-2.5 text-xs text-muted-foreground">
                      <AlertTriangle className="h-3.5 w-3.5 text-accent" />
                      Diff decrypts on the server to compare values.
                    </div>
                  )}
                </div>

                {activeTab === "variables" ? (
                  <VariablesTable
                    projectId={projectDetail.id}
                    environment={activeEnv}
                    variables={variables}
                    loading={variablesLoading}
                    revealAll={revealAll}
                    onToggleRevealAll={() => setRevealAll((v) => !v)}
                    onRefresh={async () => {
                      await refreshCurrent();
                    }}
                    search={search}
                    onSearchChange={setSearch}
                  />
                ) : (
                  <DiffView projectId={projectDetail.id} />
                )}
              </div>
            ) : (
              <div className="flex min-h-[60vh] items-center justify-center">
                <EmptyState
                  icon={<FileKey2 className="h-6 w-6" />}
                  title="Project not found"
                  description="The selected project could not be loaded."
                  action={<Button variant="secondary" onClick={() => void loadProjects()}>Reload projects</Button>}
                />
              </div>
            )}
          </div>
        </main>

      {projectDetail ? (
        <ImportEnvModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          projectId={projectDetail.id}
          environment={activeEnv}
          onImported={async (result) => {
            toast.success(
              "Import finished",
              `Created ${result.created}, updated ${result.updated}, skipped ${result.skipped}.`,
            );
            await refreshCurrent();
          }}
        />
      ) : null}
    </div>
  );
}

export function EnvVaultApp() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
