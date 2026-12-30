import { useState } from "react";
import { api, type Run } from "./model";

export function Assistant({ run }: { run: Run }) {
  const [model, set] = useState(""),
    [preview, project] = useState(""),
    [answer, update] = useState(""),
    [busy, wait] = useState(false);
  async function review(approved: boolean) {
    wait(true);
    update("");
    try {
      const msg = await api<string>("review", {
        run: run.id,
        model,
        preview,
        approved,
      });
      if (approved) update(msg);
      else project(msg);
    } catch (e) {
      update(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Optional local model review</summary>
      <p>
        Use your own offline Ollama server at 127.0.0.1:11434. Verify it is
        configured for local inference. No action runs from the answer.
      </p>
      {!preview ? (
        <button disabled={busy} onClick={() => review(false)}>
          Preview prompt
        </button>
      ) : (
        <>
          <pre>{preview}</pre>
          <div className="row">
            <input
              placeholder="Installed Ollama model"
              value={model}
              onChange={(e) => set(e.target.value)}
            />
            <button disabled={!model || busy} onClick={() => review(true)}>
              {busy ? "Waiting…" : "Send to local Ollama"}
            </button>
          </div>
        </>
      )}
      {answer && <pre>{answer}</pre>}
    </details>
  );
}

export function Visual({
  image,
  baseline,
  pin,
}: {
  image: string;
  baseline?: string;
  pin: (v: string) => void;
}) {
  const [delta, set] = useState("");
  async function pixels(src: string) {
    const el = new Image();
    el.src = "data:image/jpeg;base64," + src;
    await el.decode();
    const canvas = document.createElement("canvas");
    canvas.width = el.width;
    canvas.height = el.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(el, 0, 0);
    return ctx.getImageData(0, 0, el.width, el.height);
  }
  async function compare() {
    const a = await pixels(image),
      b = await pixels(baseline!);
    if (a.width !== b.width || a.height !== b.height)
      return set("Viewport dimensions differ.");
    let changed = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if ([0, 1, 2].some((c) => Math.abs(a.data[i + c] - b.data[i + c]) > 20))
        changed++;
    }
    set(
      ((changed * 100) / (a.width * a.height)).toFixed(3) +
        "% of pixels differ by more than 20 levels per color channel in at least one channel.",
    );
  }
  return (
    <>
      <div className="row">
        <h2>Live screenshot · unsaved</h2>
        <button
          onClick={() => {
            pin(image);
            set("Baseline pinned for this project session.");
          }}
        >
          Pin baseline
        </button>
        {baseline && (
          <button onClick={() => compare().catch((e) => set(String(e)))}>
            Compare pixels
          </button>
        )}
      </div>
      <p>{delta}</p>
      <img alt="Browser result" src={"data:image/jpeg;base64," + image} />
    </>
  );
}
