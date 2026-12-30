import { Settings, preferences, type Preferences } from "./Settings";
import { PageHelp, Output, type HttpOutput } from "./Output";
import { Assistant, Visual } from "./Evidence";
import { Resources } from "./Resources";
import { approval } from "./model";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ShieldCheck,
  FileChartColumn,
  Gauge,
  MonitorPlay,
  ArrowRight,
  Box,
  ChevronRight,
  CircleCheck,
  Command,
  Cpu,
  Settings2,
  FolderKanban,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  Plus,
  Save,
  Search,
  Square,
  Sun,
  X,
} from "lucide-react";
import {
  api,
  empty,
  endpoints,
  methods,
  pretty,
  type Data,
  type Project,
  type Run,
  type Sample,
  type Step,
} from "./model";
import { Chart } from "./Chart";
import "./style.css";
import { Findings, Review } from "./Review";
import { Lab, Throughput } from "./Lab";
const pages = [
  "Overview",
  "Projects",
  "API Requests",
  "Run history",
  "System monitor",
  "Performance lab",
  "Browser lab",
  "Findings",
  "Compare & export",
  "Settings",
];
const icons = [
  LayoutDashboard,
  FolderKanban,
  Globe,
  History,
  Cpu,
  Gauge,
  MonitorPlay,
  ShieldCheck,
  FileChartColumn,
  Settings2,
];
const now = (r: Run) => new Date(r.started * 1000).toLocaleString();
function App() {
  const [prefs, setPrefs] = useState(preferences);
  const { light: mode, compact: mini, newest: latest } = prefs;
  function savePrefs(value: Preferences) {
    localStorage.setItem("preferences", JSON.stringify(value));
    setPrefs(value);
  }
  const initial = pretty([
    { method: "GET", path: "/", budget: prefs.requestBudget || undefined },
  ]);
  const [baseline, pin] = useState<string>();
  const [suiteName, rename] = useState("");
  const [page, go] = useState(0),
    [id, choose] = useState(0),
    [data, set] = useState<Data>({
      projects: [],
      runs: [],
      suites: [],
      findings: [],
    }),
    [error, fail] = useState(""),
    [active, setActive] = useState<string>(),
    [http, setHttp] = useState<HttpOutput>(),
    [loadRun, setLoadRun] = useState<Run>();
  const busy = !!active;
  const [editing, edit] = useState<Project>(),
    [samples, sample] = useState<(Sample & { time: string })[]>([]),
    [raw, write] = useState(initial),
    [result, inspect] = useState<Run>(),
    [live, detail] = useState<string>(),
    [query, search] = useState(""),
    [palette, open] = useState(false),
    [filter, filterBy] = useState(""),
    [paths, imported] = useState<Step[]>([]);
  const { projects, runs, suites } = data,
    p = projects.find((v) => v.id === id),
    machine = samples.at(-1);
  useEffect(() => {
    if (http)
      document
        .querySelector("article .output[aria-label='Output']")
        ?.scrollIntoView({ block: "nearest" });
  }, [http]);
  useEffect(() => {
    if (loadRun)
      document
        .querySelector("article .output[aria-label='Performance results']")
        ?.scrollIntoView({ block: "nearest" });
  }, [loadRun]);
  function attempt(fn: () => Promise<unknown>) {
    fail("");
    fn().catch((e) => fail(String(e)));
  }
  async function refresh(selected = id) {
    const next = await api<Data>("list", { id: selected });
    set(next);
    if (!selected && next.projects.length) choose(next.projects[0].id);
  }
  useEffect(() => {
    attempt(() => refresh());
    inspect(undefined);
    detail(undefined);
    setHttp(undefined);
    setLoadRun(undefined);
    write(initial);
    rename("");
    pin(undefined);
    imported([]);
    search("");
  }, [id]);
  useEffect(() => {
    const tick = () =>
      api<Sample>("machine")
        .then((m) =>
          sample((prev) => [
            ...prev.slice(-59),
            { ...m, time: new Date().toLocaleTimeString() },
          ]),
        )
        .catch((e) => fail(String(e)));
    const timer = setInterval(tick, prefs.interval);
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        open((v) => !v);
      }
      if (e.key === "Escape") {
        open(false);
        edit(undefined);
        inspect(undefined);
      }
    }
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
    };
  }, [prefs.interval]);
  function navigate(i: number) {
    go(i);
    document.querySelector("main")?.scrollTo(0, 0);
    search("");
    open(false);
    inspect(undefined);
    fail("");
  }
  function show(r: Run, d?: string) {
    inspect(r);
    detail(d);
  }
  function run() {
    attempt(async () => {
      const steps: Step[] = JSON.parse(raw);
      const write = steps.some((s) => !["GET", "HEAD"].includes(s.method));
      if (
        write &&
        !(await approval(
          "This workflow may change data at " + p?.origin + ". Continue?",
        ))
      )
        return;
      setHttp(undefined);
      setActive("HTTP");
      try {
        const r = await api<HttpOutput>("execute", {
          id,
          origin: p?.origin,
          steps,
          write,
        });
        setHttp(r);
        await refresh();
      } finally {
        setActive(undefined);
      }
    });
  }
  let first: Step | undefined;
  try {
    first = JSON.parse(raw)?.[0];
  } catch {}
  function update(values: Partial<Step>) {
    const steps = JSON.parse(raw);
    steps[0] = { ...steps[0], ...values };
    write(pretty(steps));
  }
  const match = (v: string) => v.toLowerCase().includes(query.toLowerCase());
  const filtered = runs.filter(
    (r) =>
      match([r.path, r.kind, r.environment, r.id].join(" ")) &&
      (!filter || (r.passed ? "Pass" : "Fail") === filter),
  );
  const history = (
    <section>
      <div className="row">
        <h2>{page === 0 ? "Recent runs" : "Test executions"}</h2>
        {page === 0 ? (
          <button onClick={() => navigate(3)}>
            View all <ArrowRight />
          </button>
        ) : (
          <>
            <input
              placeholder="Search runs"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select onChange={(e) => filterBy(e.target.value)} value={filter}>
              <option value="">All results</option>
              <option>Pass</option>
              <option>Fail</option>
            </select>
            <button onClick={() => savePrefs({ ...prefs, newest: !latest })}>
              {latest ? "Newest" : "Oldest"}
            </button>
          </>
        )}
      </div>
      {!runs.length ? (
        <p>Run a test to capture timing and assertion results.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {[
                "Outcome",
                "Target path",
                "Engine",
                "Duration",
                "Started",
                "",
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(page === 0
              ? runs.slice(0, 5)
              : latest
                ? filtered
                : filtered.reverse()
            ).map((r) => (
              <tr key={r.id} onClick={() => show(r)}>
                <td>
                  <b className={r.passed ? "ok" : "bad"}>
                    {r.passed ? "Passed" : "Failed"}
                  </b>
                </td>
                <td>
                  <code>{r.path}</code>
                </td>
                <td>{r.kind}</td>
                <td>{r.elapsed} ms</td>
                <td>{now(r)}</td>
                <td>
                  <button aria-label={"Inspect " + r.id}>
                    <ChevronRight />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
  const monitor = (
    <section>
      <div className="row">
        <h2>Local CPU usage</h2>
        <span className="ok">
          {machine?.os} {machine?.cores} logical cores
        </span>
      </div>
      {machine ? (
        <Chart
          values={samples.map((v) => +v.cpu.toFixed(1))}
          labels={samples.map((v) => v.time)}
          unit="%"
        />
      ) : (
        <p>Sampling this computer…</p>
      )}
    </section>
  );
  return (
    <div className={"app " + (mini ? "mini " : "") + (mode ? "light" : "")}>
      <aside>
        <div className="brand">
          <img width="35" alt="" src="/pulse.svg" />
          <strong>Pulsebench</strong>
        </div>
        <small>Workspace</small>
        {pages.map((v, i) => {
          const Icon = icons[i];
          return (
            <button
              key={v}
              aria-label={v}
              title={v}
              className={
                (page === i ? "active " : "") + (i === 9 ? "settings-link" : "")
              }
              onClick={() => navigate(i)}
            >
              <Icon />
              <span>{v}</span>
            </button>
          );
        })}
      </aside>
      <main>
        <header>
          <button
            title="Toggle sidebar"
            onClick={() => savePrefs({ ...prefs, compact: !mini })}
          >
            <Menu />
          </button>
          <select
            aria-label="Current project"
            disabled={busy}
            value={id}
            onChange={(e) => choose(+e.target.value)}
          >
            {!projects.length && <option>No projects</option>}
            {projects.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
                {v.archived ? " (archived)" : ""}
              </option>
            ))}
          </select>
          <span>{p?.environment}</span>
          <button className="ml-auto" onClick={() => open(true)}>
            <Search /> Search <kbd>Ctrl K</kbd>
          </button>
          <button
            title="Change appearance"
            onClick={() => {
              savePrefs({ ...prefs, light: !mode });
            }}
          >
            {mode ? <Moon /> : <Sun />}
          </button>
          {busy && (
            <button
              className="danger"
              onClick={() => attempt(() => api("stop"))}
            >
              <Square />
              Stop
            </button>
          )}
        </header>
        <article>
          <div className="row heading">
            <div>
              <div className="page-title">
                <h1>{pages[page]}</h1>
                <PageHelp key={page} name={pages[page]} />
              </div>
              <p>
                {page === 9
                  ? "Preferences for this device"
                  : (p?.origin ?? "Local software diagnostics")}
              </p>
            </div>
            {page === 9 ? null : page === 1 || !p ? (
              <button className="primary" onClick={() => edit(empty)}>
                <Plus />
                New project
              </button>
            ) : (
              page !== 2 && (
                <div className="row">
                  {page === 5 && (
                    <button
                      className="stop-test"
                      disabled={active !== "Locust"}
                      onClick={() => attempt(() => api("stop"))}
                    >
                      <Square />
                      Stop
                    </button>
                  )}
                  <button className="primary" onClick={() => navigate(2)}>
                    <Play />
                    New request
                  </button>
                </div>
              )
            )}
          </div>
          {error && (
            <div role="alert">
              {error}
              <button onClick={() => fail("")}>
                <X />
              </button>
            </div>
          )}
          {page === 0 && (
            <>
              <div className="grid grid-cols-3 gap-4">
                {[
                  ["Executions", runs.length, Activity],
                  [
                    "Pass rate",
                    runs.length
                      ? Math.round(
                          (100 * runs.filter((r) => r.passed).length) /
                            runs.length,
                        ) + "%"
                      : "—",
                    CircleCheck,
                  ],
                  [
                    "Latest duration",
                    runs.length ? runs[0].elapsed + " ms" : "—",
                    History,
                  ],
                ].map(([name, value, Icon]: any) => (
                  <section key={name}>
                    <div className="row muted">
                      {name}
                      <Icon />
                    </div>
                    <strong className="metric">{value}</strong>
                  </section>
                ))}
              </div>
              {!p && (
                <section className="welcome">
                  <Box />
                  <h2>Connect your first local service</h2>
                  <p>
                    Register a loopback URL to start measuring requests and
                    tracking results.
                  </p>
                  <button onClick={() => edit(empty)}>
                    <Plus />
                    Create project
                  </button>
                </section>
              )}
              {runs.length ? (
                <section>
                  <h2>
                    Execution duration · last {Math.min(30, runs.length)} runs
                  </h2>
                  <Chart
                    values={runs
                      .slice(0, 30)
                      .reverse()
                      .map((r) => r.elapsed)}
                    labels={runs
                      .slice(0, 30)
                      .reverse()
                      .map((r) => "#" + r.id)}
                    unit="ms"
                  />
                </section>
              ) : (
                monitor
              )}
              {history}
            </>
          )}
          {page === 1 &&
            projects.map((v) => (
              <section key={v.id}>
                <div className="row">
                  <div>
                    <h2>
                      {v.name} {v.archived ? "· Archived" : ""}
                    </h2>
                    <p>
                      {v.environment} · {v.origin}
                    </p>
                  </div>
                  <button onClick={() => edit(v)}>Edit</button>
                  <button
                    onClick={() => {
                      choose(v.id);
                      navigate(0);
                    }}
                  >
                    Open <ArrowRight />
                  </button>
                </div>
              </section>
            ))}
          {page === 2 &&
            (p && !p.archived ? (
              <>
                <section>
                  <div className="row">
                    <h2>Request builder</h2>
                    <label className="file">
                      Import API
                      <input
                        type="file"
                        accept=".json"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f)
                            attempt(async () =>
                              imported(endpoints(await f.text())),
                            );
                        }}
                      />
                    </label>
                    <button
                      onClick={() => {
                        write(initial);
                        setHttp(undefined);
                      }}
                    >
                      Reset
                    </button>
                  </div>
                  {paths.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => write(pretty([paths[+e.target.value]]))}
                    >
                      <option value="">
                        Choose from {paths.length} endpoints
                      </option>
                      {paths.map((v, i) => (
                        <option value={i} key={i}>
                          {v.method} {v.path}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="row my-4">
                    <select
                      aria-label="Method"
                      disabled={!first}
                      value={first?.method ?? ""}
                      onChange={(e) => update({ method: e.target.value })}
                    >
                      {methods.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                    <input
                      className="grow"
                      aria-label="Path"
                      disabled={!first}
                      value={first?.path ?? ""}
                      onChange={(e) => update({ path: e.target.value })}
                    />
                    <button className="primary" disabled={busy} onClick={run}>
                      <Play />
                      {active === "HTTP" ? "Running…" : "Send"}
                    </button>
                  </div>
                  <h2>Workflow</h2>
                  <p>
                    Steps run in order until a check fails. Default success is
                    HTTP 2xx.
                  </p>
                  <textarea
                    aria-label="Workflow"
                    rows={10}
                    spellCheck={false}
                    value={raw}
                    onChange={(e) => write(e.target.value)}
                  />
                  <details>
                    <summary>Assertion and request fields</summary>
                    <p>
                      Use status, budget (ms), contains, header + header_value,
                      required (array of JSON keys), pointer + equals, headers
                      (object), body (string). Set extract to a JSON Pointer and
                      use {"{{previous}}"} in the next step.
                    </p>
                  </details>
                </section>
                <Output
                  output={http?.run.project === id ? http : undefined}
                  pending={active === "HTTP"}
                />
                <section>
                  <div className="row">
                    <h2>Saved suites</h2>
                    <input
                      placeholder="Suite name"
                      value={suiteName}
                      onChange={(e) => rename(e.target.value)}
                    />
                    <button
                      disabled={!suiteName.trim()}
                      onClick={() =>
                        attempt(async () => {
                          const name = suiteName.trim();
                          if (
                            suites.some(([v]) => name === v) &&
                            !(await approval(
                              "Replace saved suite " + name + "?",
                            ))
                          )
                            return;
                          if (name) {
                            await api("suite", {
                              id,
                              name,
                              config: JSON.parse(raw),
                            });
                            await refresh();
                          }
                        })
                      }
                    >
                      <Save />
                      Save suite
                    </button>
                  </div>
                  <p>
                    A suite saves your workflow under a name. Select it to load
                    the steps, then press Send to run them again. Request bodies
                    are saved in plain text. Use test data only.
                  </p>
                  {suites.map(([name, config]) => (
                    <div key={name} className="row">
                      <button onClick={() => write(pretty(JSON.parse(config)))}>
                        {name}
                      </button>
                      <button
                        title="Remove suite"
                        onClick={() =>
                          attempt(async () => {
                            await api("remove", { id, name });
                            await refresh();
                          })
                        }
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </section>
              </>
            ) : (
              <p>Select an active project to run tests.</p>
            ))}
          {page === 3 && history}
          {(page === 5 || page === 6) &&
            (p && !p.archived ? (
              <Lab
                key={id + "-" + page}
                project={p}
                load={page === 5}
                busy={busy}
                result={
                  page === 5 && loadRun?.project === id ? loadRun : undefined
                }
                inspect={show}
                working={(v) => {
                  if (v && page === 5) setLoadRun(undefined);
                  setActive(
                    v ? (page === 5 ? "Locust" : "Playwright") : undefined,
                  );
                }}
                fail={fail}
                complete={(r, image) => {
                  if (r.kind === "Locust") setLoadRun(r);
                  else show(r, image);
                  attempt(() => refresh());
                }}
              />
            ) : (
              <p>Select an active project to run tests.</p>
            ))}
          {page === 4 && (
            <>
              {monitor}
              {machine && (
                <section>
                  <h2>
                    Local memory · {(machine.used / 2 ** 30).toFixed(1)} of{" "}
                    {(machine.total / 2 ** 30).toFixed(1)} GiB
                  </h2>
                  <Chart
                    values={samples.map((m) => +(m.used / 2 ** 30).toFixed(2))}
                    labels={samples.map((v) => v.time)}
                    unit=""
                  />
                </section>
              )}
              {machine && <Resources samples={samples} />}{" "}
            </>
          )}
          {(page === 7 || page === 8) &&
            (!p ? (
              <p>Choose a project first.</p>
            ) : page === 7 ? (
              <Findings key={id} {...{ data, id, refresh, attempt }} />
            ) : (
              <Review key={id} {...{ data, id, refresh, attempt }} />
            ))}
          {page === 9 && <Settings value={prefs} save={savePrefs} />}
        </article>
      </main>
      {editing && (
        <div className="overlay">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              attempt(async () => {
                const next = await api<number>("save", {
                  project: editing,
                  approved: true,
                });
                edit(undefined);
                choose(next);
                navigate(2);
                await refresh(next);
              });
            }}
          >
            <div className="row">
              <h2>{editing.id ? "Edit project" : "New project"}</h2>
              <button type="button" onClick={() => edit(undefined)}>
                <X />
              </button>
            </div>
            {(["name", "origin", "environment"] as const).map((k) => (
              <label key={k}>
                {k === "origin" ? "Loopback URL" : k}
                <input
                  required
                  autoFocus={k === "name"}
                  value={editing[k]}
                  onChange={(e) => edit({ ...editing, [k]: e.target.value })}
                />
              </label>
            ))}
            {!!editing.id && (
              <label>
                <input
                  type="checkbox"
                  checked={editing.archived}
                  onChange={(e) =>
                    edit({ ...editing, archived: e.target.checked })
                  }
                />
                Archive project
              </label>
            )}
            <label>
              <input type="checkbox" required />
              I’m authorized to test this local target.
            </label>
            <div className="row">
              {!!editing.id && (
                <button
                  type="button"
                  className="danger"
                  onClick={() =>
                    attempt(async () => {
                      if (
                        await approval(
                          "Delete this project and all its evidence?",
                        )
                      ) {
                        await api("delete", { id: editing.id });
                        choose(0);
                        edit(undefined);
                        await refresh(0);
                      }
                    })
                  }
                >
                  Delete
                </button>
              )}
              <button className="primary">Save project</button>
            </div>
            {error && <p className="bad">{error}</p>}
          </form>
        </div>
      )}
      {result && (
        <div className="overlay">
          <section className="dialog">
            <div className="row">
              <h2>
                Run #{result.id} · {result.kind}
              </h2>
              <button onClick={() => inspect(undefined)}>
                <X />
              </button>
            </div>
            <p>
              {result.origin}
              {result.path} · {result.elapsed} ms · {now(result)}
            </p>
            {JSON.parse(result.evidence).samples && (
              <Throughput rows={JSON.parse(result.evidence).samples} />
            )}
            <Assistant run={result} />
            <pre>{pretty(JSON.parse(result.evidence))}</pre>
            {live && <Visual image={live} baseline={baseline} pin={pin} />}
          </section>
        </div>
      )}
      {palette && (
        <div className="overlay">
          <section className="dialog">
            <div className="row">
              <Command />
              <input
                autoFocus
                placeholder="Find a page, project or run"
                className="grow"
                onChange={(e) => search(e.target.value)}
              />
              <button
                onClick={() => {
                  open(false);
                  search("");
                }}
              >
                <X />
              </button>
            </div>
            {pages.map(
              (v, i) =>
                match(v) && (
                  <button key={v} onClick={() => navigate(i)}>
                    {v}
                  </button>
                ),
            )}
            {projects.map(
              (v) =>
                match(v.name) && (
                  <button
                    key={v.id}
                    onClick={() => {
                      choose(v.id);
                      navigate(0);
                    }}
                  >
                    {v.name}
                  </button>
                ),
            )}
            {filtered.slice(0, 8).map((v) => (
              <button
                key={"r" + v.id}
                onClick={() => {
                  navigate(3);
                  show(v);
                }}
              >
                #{v.id} {v.path}
              </button>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
