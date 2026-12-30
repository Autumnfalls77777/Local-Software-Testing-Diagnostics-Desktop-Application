import { useState, useEffect } from "react";
import { api, type Sample } from "./model";
import { Chart } from "./Chart";
type Disk = { mount: string; free: number; total: number };
export function Resources({
  samples,
}: {
  samples: (Sample & { time: string })[];
}) {
  const [disks, set] = useState<Disk[]>([]),
    [tools, report] = useState<Record<string, string>>({}),
    [error, fail] = useState(""),
    [busy, check] = useState(false);
  useEffect(() => {
    api<Disk[]>("disks")
      .then(set)
      .catch((e) => fail(String(e)));
  }, []);
  const last = samples.at(-1);
  return (
    <>
      <section>
        <div className="row">
          <h2>Network · all local interfaces</h2>
          <span>
            Received {((last?.rx ?? 0) / 1024).toFixed(1)} · Sent{" "}
            {((last?.tx ?? 0) / 1024).toFixed(1)} KiB/s
          </span>
        </div>
        <Chart
          values={samples.map((m) => +((m.rx + m.tx) / 1024).toFixed(2))}
          labels={samples.map((v) => v.time)}
          unit=""
        />
      </section>
      <section>
        <h2>Pulsebench backend</h2>
        {last?.process && (
          <p>
            {(last.process.memory / 2 ** 20).toFixed(1)} MiB resident ·{" "}
            {last.process.cpu.toFixed(1)}% CPU across cores
          </p>
        )}
        <h2>Mounted volumes</h2>
        {disks.map((v, i) => (
          <p key={i}>
            {v.mount} · {(v.free / 2 ** 30).toFixed(1)} of{" "}
            {(v.total / 2 ** 30).toFixed(1)} GiB available
          </p>
        ))}
      </section>
      <section>
        <div className="row">
          <h2>Engine diagnostics</h2>
          <button
            onClick={() => {
              check(true);
              fail("");
              api<Record<string, string>>("check")
                .then(report)
                .catch((e) => fail(String(e)))
                .finally(() => check(false));
            }}
            disabled={busy}
          >
            {busy ? "Checking…" : "Check dependencies"}
          </button>
        </div>
        <p>
          Runs the configured Python interpreter. Chromium headless shell can
          run separately from a full browser. Scanner imports work without
          scanner executables.
        </p>
        {error && <p className="bad">{error}</p>}
        {Object.entries(tools).map(([k, v]) => (
          <div key={k} className="row">
            <code>{k}</code>
            <span>{v}</span>
          </div>
        ))}
      </section>
    </>
  );
}
