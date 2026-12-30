# Responsible testing

Use only isolated local services you control. A loopback address can still forward to a production service. Never point this tool at a proxy or privileged control plane.
Treat local evidence as confidential. Use disposable test identities and synthetic inputs.
Report defects privately to the repository owner with sanitized steps. Do not attach credentials, traces or private responses.

## Execution bounds

- Origins must be HTTP(S) localhost or 127.0.0.1. Localhost is normalized to IPv4 loopback. No public or LAN target mode.
- HTTP suites have 1–12 steps, 250 ms between steps, no redirects or proxy, and a five-second per-request timeout. Writes require confirmation.
- Locust uses one GET path, at most five users, four starts per second, 120 starts and 30 seconds. The measurements use streamed response headers. Short soak and capacity shapes do not establish sustained production capacity.
- Playwright uses up to 12 actions and a 100-request limit with 100 ms spacing. Workers time out at 45 seconds. Stop cancels the active desktop execution. It cannot undo requests already received.
- External tools run under the current account. Keep Python, browser binaries and the configured PATH trusted. Do not open untrusted local sites. Each process enforces its own limits.

## Evidence handling

Suite definitions, project names, notes, path segments and imported finding titles are plain text. Never put sensitive data in them. Query strings are stripped from history. Saved HTTP suites include request bodies and assertion values. Run history omits response bodies, browser form values and screenshots. The live UI and `--stdio` output can expose this evidence. A visible page can contain secrets outside masked fields. Review evidence before exporting. Protect the entire workspace and its backups using OS access controls. Do not share a database with an untrusted writer.

## Optional AI reviews

Pulsebench starts with Ollama selected. If you choose OpenAI, the desktop process holds your API key in memory until you remove it or exit. Never paste a key into the model field, project settings or a test. Model names and preferences are saved locally. Removing a key does not revoke it at the provider.

Review the prompt before sending. Cloud reviews send the selected model ID and the previewed summary to api.openai.com over HTTPS. The client disables redirects, requests no response storage and never runs commands from model output. The provider's retention and billing policies still apply.
