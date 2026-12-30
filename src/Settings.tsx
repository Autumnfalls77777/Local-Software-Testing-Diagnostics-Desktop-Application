import { useState, useEffect } from "react";
import { api } from "./model";
import { KeyRound, SlidersHorizontal, PanelsTopLeft, Save } from "lucide-react";

export const limits = [
  ["duration", "Duration (s)", 2, 30],
  ["users", "Peak users", 1, 5],
  ["spawn", "Spawn rate (/s)", 1, 5],
  ["think", "Think time (ms)", 100, 5000],
  ["budget", "P95 budget (ms)", 1, 30000],
] as const;
export const profiles = ["Load", "Stress", "Spike", "Soak", "Capacity"];
export const browsers = ["chromium", "firefox", "webkit"];
export const defaults = {
  light: false,
  compact: false,
  interval: 1500,
  newest: true,
  provider: "Ollama",
  localModel: "",
  cloudModel: "",
  browser: "chromium",
  mobile: false,
  profile: "Load",
  limits: { duration: 10, users: 2, spawn: 1, think: 500, budget: 1000 },
  requestBudget: 0,
};
export type Preferences = typeof defaults;
export function preferences(): Preferences {
  try {
    const stored = JSON.parse(localStorage.getItem("preferences") || "{}");
    return {
      ...defaults,
      light: localStorage.theme === "light",
      ...stored,
      limits: { ...defaults.limits, ...stored.limits },
    };
  } catch {
    return defaults;
  }
}
export function Settings({
  value,
  save,
}: {
  value: Preferences;
  save: (v: Preferences) => void;
}) {
  const [draft, set] = useState(value),
    [key, setKey] = useState(""),
    [connected, connect] = useState(false),
    [message, notify] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    api<boolean>("review_key")
      .then(connect)
      .catch((e) => notify(String(e)));
  }, []);
  useEffect(() => {
    set((current) => ({
      ...current,
      light: value.light,
      compact: value.compact,
    }));
  }, [value.light, value.compact]);
  const cloud = draft.provider === "OpenAI";
  function change(patch: Partial<Preferences>) {
    set({ ...draft, ...patch });
    notify("");
  }
  async function submit(clear = false) {
    wait(true);
    try {
      if (clear || (cloud && key.trim())) {
        connect(
          await api<boolean>("review_key", { key: clear ? null : key.trim() }),
        );
        setKey("");
      }
      if (!clear) save(draft);
      notify(clear ? "Session key removed." : "Settings saved.");
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className="preferences"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section>
        <div className="row">
          <KeyRound />
          <h2>AI review</h2>
          <span className="muted">
            {cloud ? "Cloud · OpenAI" : "Local · Ollama"}
          </span>
        </div>
        <p>
          Review a test from its results or Run history. Preview the metrics
          before choosing Send.
        </p>
        <div className="fields">
          <label>
            AI provider
            <select
              value={draft.provider}
              onChange={(e) => {
                change({ provider: e.target.value });
                setKey("");
              }}
            >
              <option>Ollama</option>
              <option>OpenAI</option>
            </select>
          </label>
          <label>
            Model ID
            <input
              maxLength={99}
              placeholder={
                cloud
                  ? "Model ID from your OpenAI account"
                  : "Installed Ollama model"
              }
              value={cloud ? draft.cloudModel : draft.localModel}
              onChange={(e) =>
                change(
                  cloud
                    ? { cloudModel: e.target.value }
                    : { localModel: e.target.value },
                )
              }
            />
          </label>
        </div>
        {cloud ? (
          <>
            <label>
              OpenAI API key
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                maxLength={1024}
                placeholder={
                  connected
                    ? "Key set for this session · enter to replace"
                    : "Enter your API key"
                }
                onChange={(e) => {
                  setKey(e.target.value);
                  notify("");
                }}
              />
            </label>
            <p>
              Keys stay in memory until Pulsebench closes. OpenAI receives the
              preview and model ID only when you send a review. API charges may
              apply.
            </p>
          </>
        ) : (
          <p>
            Ollama runs on this computer at 127.0.0.1:11434. Use an installed
            offline model. No key is required.
          </p>
        )}
        {connected && (
          <div className="row">
            <span className="ok">OpenAI key set for this session</span>
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => submit(true)}
            >
              Remove key
            </button>
          </div>
        )}
      </section>
      <section>
        <div className="row">
          <PanelsTopLeft />
          <h2>Workspace</h2>
        </div>
        <div className="fields">
          <label>
            Appearance
            <select
              value={draft.light ? "Light" : "Dark"}
              onChange={(e) => change({ light: e.target.value === "Light" })}
            >
              <option>Dark</option>
              <option>Light</option>
            </select>
          </label>
          <label>
            Sidebar
            <select
              value={draft.compact ? "Icons only" : "Full labels"}
              onChange={(e) =>
                change({ compact: e.target.value === "Icons only" })
              }
            >
              <option>Full labels</option>
              <option>Icons only</option>
            </select>
          </label>
          <label>
            Monitor refresh
            <select
              value={draft.interval}
              onChange={(e) => change({ interval: +e.target.value })}
            >
              {[1000, 1500, 3000, 5000].map((v) => (
                <option key={v} value={v}>
                  {v / 1000} seconds
                </option>
              ))}
            </select>
          </label>
          <label>
            History order
            <select
              value={draft.newest ? "Newest first" : "Oldest first"}
              onChange={(e) =>
                change({ newest: e.target.value === "Newest first" })
              }
            >
              <option>Newest first</option>
              <option>Oldest first</option>
            </select>
          </label>
        </div>
      </section>
      <section>
        <div className="row">
          <SlidersHorizontal />
          <h2>Test defaults</h2>
        </div>
        <p>
          Lab defaults apply when you reopen a lab. Reset the API workflow to
          use a new time limit. Saved suites stay unchanged.
        </p>
        <div className="fields">
          <label>
            API budget (ms, 0 disables)
            <input
              required
              type="number"
              min="0"
              max="300000"
              value={draft.requestBudget}
              onChange={(e) => change({ requestBudget: +e.target.value })}
            />
          </label>
          <label>
            Performance profile
            <select
              value={draft.profile}
              onChange={(e) => change({ profile: e.target.value })}
            >
              {profiles.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {limits.map(([k, name, min, max]) => (
            <label key={k}>
              {name}
              <input
                required
                type="number"
                min={min}
                max={max}
                value={draft.limits[k]}
                onChange={(e) =>
                  change({ limits: { ...draft.limits, [k]: +e.target.value } })
                }
              />
            </label>
          ))}
          <label>
            Browser
            <select
              value={draft.browser}
              onChange={(e) => change({ browser: e.target.value })}
            >
              {browsers.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Viewport
            <select
              value={draft.mobile ? "Mobile" : "Desktop"}
              onChange={(e) => change({ mobile: e.target.value === "Mobile" })}
            >
              <option>Desktop</option>
              <option>Mobile</option>
            </select>
          </label>
        </div>
        <p>
          Full packages include headless Chromium. Firefox and WebKit require
          separate browser downloads.
        </p>
      </section>
      <section className="row settings-actions">
        <button
          type="button"
          onClick={() => {
            set(defaults);
            setKey("");
            notify("Save to restore defaults.");
          }}
        >
          Restore defaults
        </button>
        <span role="status">{message}</span>
        <button className="primary" disabled={busy}>
          <Save />
          Save settings
        </button>
      </section>
    </form>
  );
}
