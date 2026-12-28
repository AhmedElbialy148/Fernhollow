"use client";

import React, { useState } from "react";
import { Database, Upload } from "lucide-react";
import PrimaryButton from "@/components/design/primary-button";
import { cn } from "@/lib/utils";

type ImportMode = "bundled" | "upload";

function formatImportDetail(data: Record<string, unknown>): string {
  const summary = typeof data.missingDataSummary === "string" ? data.missingDataSummary.trim() : "";
  const debugLog = data.debugLog;
  const parts: string[] = [];
  if (summary) parts.push(summary);
  if (Array.isArray(debugLog) && debugLog.length > 0) {
    parts.push(
      `--- Job Board debug log (also in server terminal: [csv-import:job-board]) ---\n${debugLog.join("\n")}`,
    );
  }
  const { missingDataSummary: _, debugLog: __, ...rest } = data;
  const json = JSON.stringify(rest, null, 2);
  if (parts.length > 0) {
    return `${parts.join("\n\n")}\n\n--- Response JSON ---\n${json}`;
  }
  return json;
}

const FILE_FIELDS: { key: string; label: string; required: boolean }[] = [
  { key: "investing_entities", label: "Investing_Entities (File 1)", required: true },
  { key: "active_investments", label: "Active_Investments (File 2)", required: true },
  { key: "positions", label: "Positions (File 3)", required: true },
  { key: "job_board", label: "Job_Board (File 4)", required: true },
  { key: "distributions", label: "Distributions (File 5, optional — not imported)", required: false },
  { key: "contacts", label: "Contacts (File 6)", required: true },
];

export default function CsvImportPageContent() {
  const [mode, setMode] = useState<ImportMode>("bundled");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  async function runBundled() {
    setBusy(true);
    setMessage(null);
    setDetail(null);
    try {
      const res = await fetch("/api/admin/csv-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "bundled" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Import failed");
        setDetail(formatImportDetail(data));
        return;
      }
      setMessage("Import completed.");
      setDetail(formatImportDetail(data));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Network error");
    } finally {
      setBusy(false);
    }
  }

  async function runUpload(form: HTMLFormElement) {
    setBusy(true);
    setMessage(null);
    setDetail(null);
    try {
      const fd = new FormData(form);
      const res = await fetch("/api/admin/csv-import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Import failed");
        setDetail(formatImportDetail(data));
        return;
      }
      setMessage("Import completed.");
      setDetail(formatImportDetail(data));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={cn(
        "relative max-h-none w-full max-w-lg overflow-y-auto rounded-xl border border-border",
        "bg-background p-6 shadow-lg",
      )}
    >
      <h1 id="csv-import-title" className="text-lg font-semibold">
        CSV database import
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This operation <strong>deletes</strong> transactions, allocations, projects, most orgs and org memberships,
        companies, title companies, and most users — then rebuilds from CSVs. Preserved:{" "}
        <code className="text-xs">app_modules</code>, <code className="text-xs">roles</code>,{" "}
        <code className="text-xs">role_module_permissions</code>, <code className="text-xs">project_statuses</code>
        , <code className="text-xs">tokens</code>, one internal org and its <code className="text-xs">org_members</code>
        , and three configured user accounts (plus Auth). New portal
        users receive a random password; use password reset to sign in.
      </p>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm",
            mode === "bundled" ? "border-primary bg-primary/10" : "border-border",
          )}
          onClick={() => setMode("bundled")}
        >
          <Database size={16} />
          Use repo CSV files
        </button>
        <button
          type="button"
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm",
            mode === "upload" ? "border-primary bg-primary/10" : "border-border",
          )}
          onClick={() => setMode("upload")}
        >
          <Upload size={16} />
          Upload CSVs
        </button>
      </div>

      {mode === "bundled" ? (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-muted-foreground">
            Reads the CSV files from the newest{" "}
            <code className="text-xs">CSVs/YYYY-MM-DD/</code> snapshot folder on the server, matching
            filenames by prefix (<code className="text-xs">Positions*.csv</code> and so on). The folder
            actually used is reported back as <code className="text-xs">source</code>.
          </p>
          <PrimaryButton
            type="button"
            disabled={busy}
            onClick={runBundled}
            variant="danger"
          >
            {busy ? "Running…" : "Wipe & import from repo files"}
          </PrimaryButton>
        </div>
      ) : (
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            runUpload(e.currentTarget);
          }}
        >
          {FILE_FIELDS.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="text-foreground/80">{f.label}</span>
              <input
                name={f.key}
                type="file"
                accept=".csv,text/csv"
                required={f.required}
                className="mt-1 block w-full text-xs file:mr-2 file:rounded file:border file:bg-muted"
              />
            </label>
          ))}
          <PrimaryButton
            type="submit"
            disabled={busy}
            variant="danger" buttonClassName="mt-2"
          >
            {busy ? "Running…" : "Wipe & upload import"}
          </PrimaryButton>
        </form>
      )}

      {message && (
        <div className="mt-4 rounded-md border border-border bg-muted/30 p-3 text-sm">
          <p className="font-medium">{message}</p>
          {detail && (
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs opacity-80">
              {detail}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
