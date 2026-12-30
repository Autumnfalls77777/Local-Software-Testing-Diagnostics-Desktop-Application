import { approval } from "./model";
import { Button } from "./ui/Button";
import { useState } from "react";
import { Play } from "lucide-react";
import { api, pretty, type Project, type Run } from "./model";
import { Chart } from "./Chart";
import { type Row, LoadResults } from "./Output";
export function Throughput({ rows }: { rows: Row[] }) {
  const last = rows.at(-1);
  if (!last) return null;
  return (
    <section>
      <h2>Requests per second</h2>
      <p>
        {last.users} users · {last.requests} requests · {last.failures} failures
        · P95 {last.p95?.toFixed(1) ?? "—"} ms
      </p>
      <Chart
        values={rows.map((v) => v.rps)}
        labels={rows.map((v) => v.second + "s")}
        unit=""
      />
    </section>
  );
}
export function Lab({
  project,
  load,
  busy,
  working,
  complete,
  result,
  inspect,
  fail,
}: {
  project: Project;
  load: boolean;
  busy: boolean;
  working: (v: boolean) => void;
  result?: Run;
  inspect: (run: Run) => void;
  complete: (r: Run, image?: string) => void;
  fail: (e: string) => void;
}) {
  const [path, setPath] = useState("/"),
    [profile, select] = useState("Load"),
    [browser, engine] = useState("chromium"),
    [mobile, viewport] = useState(false),
    [actions, edit] = useState("[]"),
    [limits, configure] = useState<Record<string, number>>({
      duration: 10,
      users: 2,
      spawn: 1,
      think: 500,
      budget: 1000,
    }),
    [rows, append] = useState<Row[]>([]);
  const finalRows = result ? JSON.parse(result.evidence).samples : undefined;
  async function start() {
    let timer;
    try {
      const config = {
        origin: project.origin,
        path,
        ...(load
          ? { profile, ...limits }
          : { browser, mobile, actions: JSON.parse(actions) }),
      };
      if (
        !(await approval(
          "Run against " +
            project.origin +
            "? Only use a disposable local service you control.",
        ))
      )
        return;
      fail("");
      working(true);
      append([]);
      if (load)
        timer = setInterval(
          () =>
            api<Row | null>("progress")
              .then((v) => {
                if (v)
                  append((prev) =>
                    (prev.at(-1)?.second ?? 0) < v.second ? [...prev, v] : prev,
                  );
              })
              .catch((e) => fail(String(e))),
          550,
        );
      const { run, image } = await api<{ run: Run; image?: string }>("worker", {
        id: project.id,
        kind: load ? "Locust" : "Playwright",
        config,
        confirmed: true,
      });
      complete(run, image);
    } catch (e) {
      fail(String(e));
    } finally {
      clearInterval(timer);
      working(false);
    }
  }
  return (
    <>
      <section>
        <h2>{load ? "Locust scenario" : "Playwright journey"}</h2>
        <p>
          {load
            ? "GET only · Up to 5 users, 4 requests/s, 30 seconds and 120 requests. Latency measures response headers."
            : "Same-origin GET and HEAD only. Redirects, writes and external assets are blocked. Use synthetic inputs."}
        </p>
        <fieldset disabled={busy}>
          <div className="row my-4">
            <input
              aria-label="Target path"
              className="grow"
              value={path}
              onChange={(e) => setPath(e.target.value)}
            />
            <Button className="primary" onClick={start}>
              <Play />
              Run test
            </Button>
          </div>
          {load ? (
            <div className="grid grid-cols-3 gap-4">
              <label>
                Profile
                <select
                  value={profile}
                  onChange={(e) => select(e.target.value)}
                >
                  {["Load", "Stress", "Spike", "Soak", "Capacity"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {Object.entries(limits).map(([k, v], i) => (
                <label key={k}>
                  {
                    [
                      "Duration (s)",
                      "Peak users",
                      "Spawn rate (/s)",
                      "Think time (ms)",
                      "P95 budget (ms)",
                    ][i]
                  }
                  <input
                    type="number"
                    min={[2, 1, 1, 100, 1][i]}
                    max={[30, 5, 5, 5000, 30000][i]}
                    value={v}
                    onChange={(e) =>
                      configure({ ...limits, [k]: +e.target.value })
                    }
                  />
                </label>
              ))}
            </div>
          ) : (
            <>
              <div className="row">
                <select
                  aria-label="Browser"
                  value={browser}
                  onChange={(e) => engine(e.target.value)}
                >
                  {["chromium", "firefox", "webkit"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={mobile}
                    onChange={(e) => viewport(e.target.checked)}
                  />
                  Mobile viewport
                </label>
              </div>
              <h2 className="mt-5">Actions</h2>
              <p>
                Use click, fill or visible with a CSS selector. Fill requires a
                value.
              </p>
              <textarea
                rows={8}
                value={actions}
                onChange={(e) => edit(e.target.value)}
              />
              <Button
                onClick={() => {
                  try {
                    edit(
                      pretty([
                        ...JSON.parse(actions),
                        { type: "visible", selector: "body" },
                      ]),
                    );
                  } catch (e) {
                    fail(String(e));
                  }
                }}
              >
                Add visibility check
              </Button>
            </>
          )}
        </fieldset>
      </section>
      {load && <Throughput rows={finalRows ?? rows} />}
      {result && <LoadResults run={result} inspect={() => inspect(result)} />}
    </>
  );
}
