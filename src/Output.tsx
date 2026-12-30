import { Info } from "lucide-react";
import { useState } from "react";
import { Assistant } from "./Evidence";
import { pretty, type Run } from "./model";

const tips: Record<string, string> = {
  Settings:
    "Choose how the app looks, set defaults for tests and select an AI provider. Choose Save settings to apply your changes.",
  "API Requests":
    "Ask your app for data. Choose a method, enter a path like /health and press Send. Read the reply under Workflow. Save the steps as a suite to run them again.",
  "Run history":
    "Look up earlier tests. Search for a path or filter by result, then select a row to see what happened.",
  "System monitor":
    "See how busy your computer is while you test. Watch CPU and memory use, or choose Check dependencies to see which test tools are installed.",
  "Performance lab":
    "See how quickly your app responds to several users. Enter a path, set the time and number of users, then choose Run test. Use Stop to end it early.",
  "Browser lab":
    "Let a browser try your page for you. Enter a path, add steps like clicking a link, then run the test. Pin a screenshot to compare it with the next run.",
  Findings:
    "Keep track of problems. Give an issue a title, link it to a test if useful, and update its status as you fix it. You can also import an existing report.",
  "Compare & export":
    "Choose two runs to see what changed. To save a report of your project’s latest runs, choose a file format. HTML is easy to read in a browser.",
};

export function PageHelp({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  if (!tips[name]) return null;
  return (
    <span
      className="page-help"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        aria-label={"About " + name}
        aria-expanded={open}
        aria-describedby={open ? "page-tip" : undefined}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
      >
        <Info />
      </button>
      {open && (
        <span role="tooltip" id="page-tip">
          {tips[name]}
        </span>
      )}
    </span>
  );
}

export type HttpOutput = {
  run: Run;
  detail: { body: string; headers: Record<string, string> }[] | null;
};
type StepResult = {
  method: string;
  status?: number;
  ms: number;
  bytes: number;
  checks: Record<string, boolean>;
  error?: string;
  passed: boolean;
};
function formatBody(body: string) {
  try {
    return pretty(JSON.parse(body));
  } catch {
    return body;
  }
}
function Status({ run }: { run: Run }) {
  return (
    <b className={run.passed ? "ok" : "bad"}>
      {run.passed
        ? "Passed"
        : JSON.parse(run.evidence).error === "Cancelled"
          ? "Stopped"
          : "Failed"}
    </b>
  );
}
export function Output({
  output,
  pending,
}: {
  output?: HttpOutput;
  pending: boolean;
}) {
  const evidence: { steps?: StepResult[]; error?: string } = output
    ? JSON.parse(output.run.evidence)
    : {};
  return (
    <section aria-label="Output" className="output">
      <div className="row" aria-live="polite">
        <h2>Output</h2>
        {output && (
          <>
            <span className="muted">
              Run #{output.run.id} · {output.run.elapsed} ms
            </span>
            <Status run={output.run} />
          </>
        )}
      </div>
      {!output ? (
        <p>
          {pending
            ? "Waiting for the server…"
            : "Press Send to see the response here."}
        </p>
      ) : (
        <>
          <p>
            {output.run.origin}
            {output.run.path}
          </p>
          {evidence.error && <p className="bad">{evidence.error}</p>}
          {evidence.steps?.map((step, i) => {
            const response = output.detail?.[i];
            return (
              <div key={i} className="response">
                <div className="row">
                  <h2>
                    Step {i + 1} · {step.method}
                  </h2>
                  {step.status && (
                    <>
                      <b className={step.passed ? "ok" : "bad"}>
                        HTTP {step.status}
                      </b>
                      <span>
                        {step.ms} ms · {step.bytes} bytes
                      </span>
                    </>
                  )}
                </div>
                {step.error && <p className="bad">{step.error}</p>}
                <div className="checks">
                  {Object.entries(step.checks ?? {}).map(([key, ok]) => (
                    <span key={key} className={ok ? "ok" : "bad"}>
                      {key} · {ok ? "Passed" : "Failed"}
                    </span>
                  ))}
                </div>
                {response && (
                  <>
                    <p>Live response · unsaved</p>
                    <pre>
                      {response.body
                        ? formatBody(response.body)
                        : "Empty response body"}
                    </pre>
                    <details>
                      <summary>Response headers</summary>
                      <pre>{pretty(response.headers)}</pre>
                    </details>
                  </>
                )}
              </div>
            );
          })}
          <Assistant key={output.run.id} run={output.run} />
        </>
      )}
    </section>
  );
}

export type Row = {
  second: number;
  users: number;
  requests: number;
  rps: number;
  p95: number | null;
  failures: number;
};
export function LoadResults({
  run,
  inspect,
}: {
  run: Run;
  inspect: () => void;
}) {
  const data = JSON.parse(run.evidence);
  const rows: Row[] = data.samples ?? [];
  return (
    <section className="output" aria-label="Performance results">
      <div className="row">
        <h2>Test results</h2>
        <Status run={run} />
        <button
          aria-label="View result JSON"
          title="View result JSON"
          onClick={inspect}
        >
          <Info />
          JSON
        </button>
      </div>
      <p>
        Run #{run.id} · {run.origin}
        {run.path} · {run.elapsed} ms {data.profile && "· " + data.profile}
      </p>
      {data.error ? (
        <p className="bad">{data.error}</p>
      ) : (
        <>
          <table aria-label="Run totals">
            <thead>
              <tr>
                <th>Requests</th>
                <th>Failures</th>
                <th>Error rate</th>
                <th>Avg req/s</th>
                <th>Median</th>
                <th>P95</th>
                <th>P99</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{data.requests}</td>
                <td>{data.failures}</td>
                <td>
                  {data.errorPercent == null ? "—" : data.errorPercent + "%"}
                </td>
                <td>{data.rps}</td>
                {["p50", "p95", "p99"].map((key) => (
                  <td key={key}>
                    {data[key] == null ? "—" : data[key].toFixed(1) + " ms"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p>
            P95 means 95% of requests received response headers within this
            time.
          </p>
          {rows.length > 0 && (
            <div className="sample-scroll" tabIndex={0}>
              <table aria-label="Progress by second">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Users</th>
                    <th>Req/s</th>
                    <th>Total requests</th>
                    <th>Total failures</th>
                    <th>P95</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.second}>
                      <td>{r.second}s</td>
                      <td>{r.users}</td>
                      <td>{r.rps}</td>
                      <td>{r.requests}</td>
                      <td>{r.failures}</td>
                      <td>{r.p95 == null ? "—" : r.p95.toFixed(1) + " ms"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <Assistant key={run.id} run={run} />
    </section>
  );
}
