<div align="center">
  <img src="public/pulse.svg" alt="" width="76">
  <h1>Pulsebench</h1>
  <p><strong>Test a local service, spot a regression, and share the evidence.</strong></p>
  <p>
    <a href="https://github.com/Autumnfalls77777/Local-Software-Testing-Diagnostics-Desktop-Application/actions/workflows/native.yml"><img alt="Native checks" src="https://github.com/Autumnfalls77777/Local-Software-Testing-Diagnostics-Desktop-Application/actions/workflows/native.yml/badge.svg?branch=main"></a>
  </p>
  <p><a href="#install">Install</a> · <a href="#your-first-test">First test</a> · <a href="docs/guide.md#cli-and-scheduling">CLI</a> · <a href="docs/guide.md#packaging-for-debian-and-ubuntu">Packaging</a> · <a href="SECURITY.md">Responsible use</a></p>
</div>

Pulsebench is a desktop app and command-line tool for developers testing services on their own machine. Check an API response, repeat a browser interaction, or measure how a small burst of traffic affects latency. Each project keeps its run history in local SQLite, so you can compare results before and after a code change.

![Pulsebench showing eight local HTTP runs, two latency spikes and a failed request](docs/overview.png)

*The sample service deliberately delays two requests and returns two errors. Open any row to see which check failed.*

## Install

Build from source for now. The [native checks](https://github.com/Autumnfalls77777/Local-Software-Testing-Diagnostics-Desktop-Application/actions/workflows/native.yml) produce unsigned debug builds. There is no published package feed yet.

Install Git, Node.js 24 or newer, npm, stable Rust and the [native prerequisites for your OS](docs/guide.md#build-from-a-clean-checkout). Then run the following in a terminal.

```sh
git clone https://github.com/Autumnfalls77777/Local-Software-Testing-Diagnostics-Desktop-Application.git pulsebench
cd pulsebench
npm ci
```

| Platform | Build | Launch or install |
| --- | --- | --- |
| Arch Linux | `npm run tauri -- build --no-bundle` | `./launch.sh` |
| Ubuntu 24.04 x86_64 | `npm run bundle:deb` | `sudo apt install ./src-tauri/target/release/bundle/deb/Pulsebench_0.1.0_amd64.deb` then `pulsebench` |
| Windows x64 | `npm run tauri -- build --bundles nsis` | Run the installer in `src-tauri/target/release/bundle/nsis` |
| macOS | `npm run tauri -- build --bundles app` | Open `src-tauri/target/release/bundle/macos/Pulsebench.app` |

For development, run `npm start` after `npm ci`. The API walkthrough needs only the app and Python 3 for the sample service. Install the [optional Python workers](docs/guide.md#optional-lab-dependencies) for the performance and browser labs.

## Settings and AI review

Choose **Settings** at the bottom of the sidebar. Change the theme, sidebar size, history order and monitor refresh rate. Set the default API time budget, performance scenario, browser and viewport, then choose **Save settings**.

![Pulsebench settings with provider, workspace and test defaults](docs/settings.png)

AI review is optional. Choose **Ollama** for a local model, or **OpenAI** to enter your own model ID and API key. The key lasts for this app session. To remove it sooner, choose **Remove key**. Open a result, expand the review panel, and choose **Preview prompt**. Sending to OpenAI uses your account and may incur charges. The preview contains selected timings, counts and check outcomes. Paths, bodies, screenshots and headers stay out of the prompt.

## Your first test

From the repository root, start the included sample service in a second terminal.

```sh
python3 tests/fixture.py
```

On Windows use `py tests/fixture.py`. Leave it running until you finish the walkthrough.

1. **Create a project.** Choose **New project**, name it `Local demo`, enter `http://127.0.0.1:48761` as the loopback URL, and choose a local environment. Confirm permission and save.
2. **Check a response.** In **API Requests**, replace the **Workflow** contents with the JSON below and click **Send**.

   ```json
   [
     {
       "method": "GET",
       "path": "/health",
       "status": 200,
       "pointer": "/service",
       "equals": "fixture",
       "budget": 1000
     }
   ]
   ```

3. **Read the result.** A pass means the service returned HTTP 200, the JSON field `service` contained `fixture`, and the response arrived within one second.
4. **Reproduce a failure.** Change **Path** to `/fail` and send again. The sample returns HTTP 503. Open **Overview** to see both runs, then inspect the failed row.
5. **Share what changed.** Link a finding to the failed run. In **Compare & export**, compare both runs and export HTML for a teammate or JUnit XML for CI.

Stop the sample service with **Ctrl+C**. The results remain in your project.

## Explore the workspace

| Question | Where to look | What to try |
| --- | --- | --- |
| Did the API contract change? | **API Requests** | Import OpenAPI or Postman JSON, add assertions and save a [workflow](docs/guide.md#http-workflow). |
| Did a change slow things down? | **Performance lab** | Run a short Locust profile against `/slow`. Compare the 95th percentile latency with your budget. |
| Did the page layout change? | **Browser lab** | Run the [sample journey](docs/guide.md#browser-actions) at `/`, pin the screenshot and compare a second run at the same viewport. |
| Was the workstation busy? | **System monitor** | Review CPU, memory, disk and network readings. Use **Check dependencies** before opening a lab. |
| Which issues still need attention? | **Findings** | Import existing Semgrep, Gitleaks, Trivy or ZAP JSON reports and track their status. |

> [!IMPORTANT]
> Pulsebench accepts only HTTP(S) origins on `localhost` or `127.0.0.1`. Use isolated services you control. Saved suites can contain request bodies. Keep secrets out of them and review exports before sharing. Read the [execution limits](SECURITY.md).

## Automate a check

The same executable runs a workflow from stdin with `--run`. It exits with **0** for a pass, **1** for a failed check and **2** for invalid input or setup errors. See [CLI examples and database paths](docs/guide.md#cli-and-scheduling) to run against an existing project.

## Project resources

[Features](FEATURES.md) · [Architecture](ARCHITECTURE.md) · [Data and reports](docs/guide.md#local-data-and-reports) · [Tests](docs/guide.md#verification) · [Roadmap](ROADMAP.md)
