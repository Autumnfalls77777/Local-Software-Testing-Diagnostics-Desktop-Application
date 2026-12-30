# Pulsebench

Local desktop diagnostics for services you own. Run an HTTP workflow, measure a small Locust scenario, exercise a browser journey and compare the evidence in SQLite. All core tests work offline once their dependencies are installed. There are no seeded projects, telemetry services or required accounts.

[Native builds](https://github.com/Autumnfalls77777/Local-Software-Testing-Diagnostics-Desktop-Application/actions/workflows/native.yml) · [Capabilities](FEATURES.md) · [Architecture](ARCHITECTURE.md) · [Scope](SECURITY.md) · [Roadmap](ROADMAP.md)

## Start on the prepared Arch desktop

From the repository root run `./launch.sh`. This starts the compiled application with project-local data, cache and Python settings. The launcher expects the release binary built below. Rust is installed for the desktop account. Open a new terminal or run `source "$HOME/.cargo/env"` if the current terminal predates installation.

To exercise a local service, run `python3 tests/fixture.py` in another terminal. Stop it with Ctrl+C when finished. This helper binds only to 127.0.0.1 and serves a form at the root, JSON at /health, a deliberate 503 at /fail and a delayed response at /slow. Starting it does not populate the database.

1. Choose **New project**. Enter a name, the origin `http://127.0.0.1:48761` and an environment label. Confirm permission.
2. Open **API Explorer**. Replace the workflow with the steps below and press **Send**. Select **Overview** or **Run history** to reopen the recorded checks.
3. Try a GET of /fail without a status expectation. Inspect the failed run. Record a finding and link it to that run. Compare the two results in **Compare & export**.
4. Use **System monitor → Check dependencies** before running either lab. In **Performance lab**, try a short load run against /health. In **Browser lab**, try the root path with the actions below. Confirm each run in the desktop dialog.
5. Pin a browser screenshot and run another journey in the same project session to compare pixels. The baseline lives in memory. Use identical viewports for meaningful results.

### HTTP workflow

```json
[
  {"method":"GET","path":"/health","status":200,"pointer":"/service","equals":"fixture","budget":1000},
  {"method":"GET","path":"/fail","status":503}
]
```

Without an explicit status, 2xx passes. A failed step halts the workflow. Other checks include contains, header with header_value, and required for top-level JSON keys. An extract field takes a JSON Pointer to a scalar. Use `{{previous}}` in the next path, header value or body. Substitution is literal. Encode values appropriately for the destination. Headers are an object, body is a string. Query strings go in the path. The request body template is limited to 128 KiB before substitution. Responses are limited to 512 KiB.

OpenAPI 3 and Postman JSON imports select supported methods and paths only. Supply path variables manually. Scripts and remote server declarations are ignored. Saved suites belong to a project. Remove query strings before saving. Only Accept and Content-Type headers can be saved. Avoid secrets in every saved field.

### Browser actions

```json
[
  {"type":"visible","selector":"#q"},
  {"type":"fill","selector":"#q","value":"local test"},
  {"type":"click","selector":"a"}
]
```

The worker permits GET and HEAD only, counts failed requests and console errors, blocks redirects and external assets, and masks common form fields in screenshots. Some applications require additional origins, writes or redirects and cannot complete under this policy. Browser routing is not a network sandbox. Use only trusted local applications.

## Build from a clean checkout

Use current stable Rust with Cargo, Node.js 24 or newer and npm. Install the native build dependencies for your platform.

| Platform | Native dependencies | Build from repository root |
| --- | --- | --- |
| Arch Linux x86_64 | base-devel, webkit2gtk-4.1, libappindicator-gtk3, librsvg | `npm run tauri -- build --no-bundle` |
| Ubuntu 24.04 x86_64 | build-essential, pkg-config, libwebkit2gtk-4.1-dev, libayatana-appindicator3-dev, librsvg2-dev | `npm run tauri -- build --bundles deb` |
| Windows 11 x64 | Visual Studio C++ build tools, Windows SDK, WebView2 and the MSVC Rust toolchain | `npm run tauri -- build --bundles nsis` |
| macOS | Xcode command line tools and a native Rust toolchain | `npm run tauri -- build --bundles app` |

Run `npm ci` before the build. For development use `npm start`. Release executables and packages are under `src-tauri/target/release`. GitHub Actions produces unsigned **debug** artifacts for verification. The macOS app is not notarized. Builds use the architecture of their runner.

### Optional lab dependencies

Use a dedicated Python environment. Run these commands at the repository root on Linux or macOS.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
export PULSEBENCH_PYTHON="$PWD/.venv/bin/python"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/browsers"
python -m playwright install chromium --only-shell
```

On Windows use PowerShell.

```powershell
py -m venv .venv
$env:PULSEBENCH_PYTHON = "$PWD\.venv\Scripts\python.exe"
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.local\browsers"
& $env:PULSEBENCH_PYTHON -m pip install -r requirements.txt
& $env:PULSEBENCH_PYTHON -m playwright install chromium --only-shell
```

Start the app from that environment. Install firefox or webkit explicitly with the same Playwright interpreter if desired. On Arch the Playwright downloader may use a fallback browser build. The dependency panel distinguishes a full Chromium install from a missing full binary. The headless shell alone suffices for the Chromium worker. No browser, scanner or Python package is installed by the running app.

### Local data and reports

The native app uses the platform local application data directory under dev.pulsebench.desktop. The Arch launcher sets this to `.local/data/dev.pulsebench.desktop` inside the project. The file is `pulse.sqlite`. Exports show their absolute file path. HTML and JSON include the latest 200 runs plus project findings. CSV and JUnit XML summarize runs. Print the HTML report to PDF in a browser. Project deletion removes its database rows. Previously exported reports remain on disk.

**Findings** accepts JSON reports already produced by Semgrep, Gitleaks, Trivy or ZAP. It groups by rule title within the project and retains a severity label. Review imported titles before sharing. No scans are launched.

Optional model review is off until explicitly requested. Open a run, preview the exact numeric summary and choose an installed Ollama model. The server must be local on 127.0.0.1 port 11434. Configure the server for offline inference. No tools can be invoked from model output.

## CLI and scheduling

Use an existing authorized project's database and its numeric ID. List projects from the Arch launcher with the following command. The database path must match the desktop workspace.

```sh
db=".local/data/dev.pulsebench.desktop/pulse.sqlite"
echo '{"op":"list","args":{}}' | ./launch.sh --stdio "$db"
```

Run one workflow noninteractively. Change the ID and origin to match the saved project. The fixture must be running for this example.

```sh
echo '{"op":"execute","args":{"id":1,"origin":"http://127.0.0.1:48761","steps":[{"method":"GET","path":"/health","status":200}]}}' | ./launch.sh --run "$db"
```

The binary itself accepts the same arguments. For `--run`, exit codes are 0 for a pass, 1 for failed checks and 2 for invalid input or setup errors. The single-run command omits live response data. Check each `--stdio` response for an `error` field even when the process exits successfully. The newline-delimited `--stdio` interface is intended for trusted local automation and includes live responses. Keep it off the network. Use an OS scheduler or CI step to supply one JSON line via stdin. Avoid overlapping processes. The execution lock is per process.

## Verification

```sh
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --tests -- -D warnings
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo build --locked --manifest-path src-tauri/Cargo.toml
python tests/engines.py
python tests/ui.py
```

The Python tests require the lab environment above. They run isolated loopback servers. The UI test drives the production React bundle through Chromium with an IPC transport to the real Rust CLI and a temporary SQLite database. Native WebView behavior and installer interaction still require platform-specific testing.
