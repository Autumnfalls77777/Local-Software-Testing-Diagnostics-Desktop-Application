import { Button } from "./ui/Button";
import { useState } from "react";
import { api, pretty, type Run, type Data } from "./model";
import { Download } from "lucide-react";

function normalize(doc: any) {
  const issues: { title: string; severity: string }[] = [];
  function add(engine: string, rule: unknown, level: unknown) {
    if (typeof rule !== "string" || !rule) return;
    const severity = String(level ?? "unknown").toLowerCase();
    issues.push({
      title: engine + " · " + rule.slice(0, 140),
      severity:
        (
          {
            error: "high",
            warning: "medium",
            info: "low",
            "3": "high",
            "2": "medium",
            "1": "low",
            "0": "info",
          } as Record<string, string>
        )[severity] ?? severity,
    });
  }
  for (const item of doc.results ?? [])
    add("Semgrep", item.check_id, item.extra?.severity);
  for (const target of doc.Results ?? [])
    for (const v of target.Vulnerabilities ?? [])
      add("Trivy", [v.VulnerabilityID, v.PkgName].join(" / "), v.Severity);
  for (const site of doc.site ?? [])
    for (const alert of site.alerts ?? [])
      add("ZAP", alert.name, alert.riskcode);
  if (Array.isArray(doc))
    for (const item of doc) add("Gitleaks", item.RuleID, "unknown");
  if (!issues.length)
    throw Error("No supported findings found in this JSON report.");
  return issues;
}
type Props = {
  data: Data;
  id: number;
  refresh: () => Promise<void>;
  attempt: (fn: () => Promise<unknown>) => void;
};
export function Findings({ data, id, refresh, attempt }: Props) {
  const [title, name] = useState(""),
    [severity, rate] = useState("medium"),
    [run, link] = useState(0);
  function submit(issues: unknown[], run: number) {
    attempt(async () => {
      await api("issues", { id, issues, run });
      name("");
      await refresh();
    });
  }
  return (
    <>
      <section>
        <h2>Capture a finding</h2>
        <div className="row my-4">
          <input
            placeholder="Issue title"
            className="grow"
            value={title}
            onChange={(e) => name(e.target.value)}
          />
          <select value={severity} onChange={(e) => rate(e.target.value)}>
            {["low", "medium", "high", "critical"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select onChange={(e) => link(+e.target.value)}>
            <option value="0">Project wide</option>
            {data.runs.map((r) => (
              <option value={r.id} key={r.id}>
                Run #{r.id}
              </option>
            ))}
          </select>
          <Button
            className="primary"
            disabled={!title.trim()}
            onClick={() => submit([{ title, severity }], run)}
          >
            Add finding
          </Button>
        </div>
        <h2>Import security findings</h2>
        <p>
          Choose a Semgrep, Trivy, Gitleaks or ZAP JSON report. Only rule titles
          and severity are retained. Identical titles are grouped within a
          project.
        </p>
        <input
          aria-label="Scanner report"
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              attempt(async () => {
                if (f.size > 10000000) throw Error("Report exceeds 10 MB");
                submit(normalize(JSON.parse(await f.text())), 0);
              });
          }}
        />
      </section>
      {data.findings.map((f) => (
        <section key={f.id}>
          <div className="row">
            <h2>{f.title}</h2>
            <span>
              {f.severity} · {f.run ? "Run #" + f.run : "Project"}
            </span>
            <select
              value={f.status}
              onChange={(e) => {
                const status = e.target.value;
                attempt(async () => {
                  await api("triage", {
                    id,
                    finding: f.id,
                    status,
                    notes: f.notes,
                  });
                  await refresh();
                });
              }}
            >
              {[
                "Open",
                "Investigating",
                "Fixed",
                "Accepted risk",
                "False positive",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            placeholder="Reproduction, expected and actual behavior, remediation. Exclude secrets."
            defaultValue={f.notes}
            onBlur={(e) => {
              const notes = e.target.value;
              if (f.notes !== notes)
                attempt(async () => {
                  await api("triage", {
                    id,
                    finding: f.id,
                    status: f.status,
                    notes,
                  });
                  await refresh();
                });
            }}
          />
        </section>
      ))}
    </>
  );
}
export function Review({ data, id, attempt }: Props) {
  const { runs } = data;
  const [base, baseline] = useState(runs[1]?.id),
    [current, compare] = useState(runs[0]?.id),
    [path, saved] = useState("");
  const a = runs.find((v) => v.id === base),
    b = runs.find((v) => v.id === current);
  function column(r: Run, set: (v: number) => void) {
    return (
      <div className="min-w-0">
        <select value={r.id} onChange={(e) => set(+e.target.value)}>
          {runs.map((v) => (
            <option value={v.id} key={v.id}>
              #{v.id} · {v.kind} {v.path}
            </option>
          ))}
        </select>
        <p>
          {r.origin} · {r.elapsed} ms
        </p>
        <pre>{pretty(JSON.parse(r.evidence))}</pre>
      </div>
    );
  }
  return (
    <>
      <section>
        <h2>Export project report</h2>
        <p>
          Most recent 200 runs. JSON and HTML include findings. Print the HTML
          report to PDF from a browser.
        </p>
        <div className="flex gap-3">
          {["html", "json", "csv", "xml"].map((format) => (
            <Button
              key={format}
              onClick={() =>
                attempt(async () =>
                  saved(await api<string>("report", { id, format })),
                )
              }
            >
              <Download />
              {format === "xml" ? "JUnit XML" : format.toUpperCase()}
            </Button>
          ))}
        </div>
        <code className="break-all">{path}</code>
      </section>
      <section>
        <h2>Regression comparison</h2>
        {a && b ? (
          <>
            <p>
              {a.kind === b.kind && a.origin === b.origin && a.path === b.path
                ? "Duration change " + (b.elapsed - a.elapsed) + " ms"
                : "Different targets or engines. Compare with care."}
            </p>
            <div className="grid grid-cols-2 gap-5">
              {column(a, baseline)}
              {column(b, compare)}
            </div>
          </>
        ) : (
          <p>Complete two tests to compare results.</p>
        )}
      </section>
    </>
  );
}
