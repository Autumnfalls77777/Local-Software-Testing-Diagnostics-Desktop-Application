import { invoke } from "@tauri-apps/api/core";
export type Project = {
  id: number;
  name: string;
  origin: string;
  environment: string;
  archived: boolean;
};
export type Run = {
  id: number;
  project: number;
  started: number;
  origin: string;
  environment: string;
  kind: string;
  path: string;
  passed: boolean;
  elapsed: number;
  evidence: string;
};
export type Data = {
  findings: {
    id: number;
    run: number;
    title: string;
    severity: string;
    status: string;
    notes: string;
  }[];
  projects: Project[];
  runs: Run[];
  suites: [string, string][];
};
export type Sample = {
  rx: number;
  tx: number;
  process?: { memory: number; cpu: number };
  cpu: number;
  used: number;
  total: number;
  os: string;
  cores: number;
};
export type Step = {
  method: string;
  path: string;
  status?: number;
  budget?: number;
  body?: string;
  headers?: Record<string, string>;
  contains?: string;
  pointer?: string;
  equals?: unknown;
  required?: string[];
  extract?: string;
  header?: string;
  header_value?: string;
};
export const api = <T = unknown>(op: string, args: object = {}) =>
  invoke<T>("dispatch", { op, args });
export const pretty = (v: unknown) => JSON.stringify(v, null, 2);
export const empty: Project = {
  id: 0,
  name: "",
  origin: "http://127.0.0.1:",
  environment: "Local",
  archived: false,
};
export const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
export function endpoints(text: string): Step[] {
  const spec = JSON.parse(text),
    out: Step[] = [];
  if (spec.openapi?.startsWith("3.")) {
    for (const [path, ops] of Object.entries(spec.paths ?? {}))
      for (const key of Object.keys(ops as object)) {
        const method = key.toUpperCase();
        if (methods.includes(method)) out.push({ method, path });
      }
  } else {
    function walk(items: any[]) {
      for (const item of items) {
        if (item.item) walk(item.item);
        const r = item.request;
        if (r && methods.includes(r.method)) {
          const path = Array.isArray(r.url?.path)
            ? "/" + r.url.path.join("/")
            : new URL(r.url?.raw ?? r.url).pathname;
          out.push({ method: r.method, path });
        }
      }
    }
    walk(spec.item ?? []);
  }
  if (!out.length)
    throw Error(
      "Select an OpenAPI 3 or Postman JSON file with supported paths.",
    );
  return out;
}

export function approval(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    const text = document.createElement("p");
    text.textContent = message;
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.onclick = () => dialog.close();
    const allow = document.createElement("button");
    allow.textContent = "Confirm";
    allow.className = "primary";
    allow.onclick = () => dialog.close("yes");
    dialog.onclose = () => {
      resolve(dialog.returnValue === "yes");
      dialog.remove();
    };
    dialog.append(text, cancel, allow);
    document.querySelector(".app")!.append(dialog);
    dialog.showModal();
  });
}
