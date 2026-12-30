# Responsible testing

Use only isolated local services you control. A loopback address can still forward to a production service. Never point this tool at a proxy or privileged control plane.
Treat local evidence as confidential. Use disposable test identities and synthetic inputs.
Report defects privately to the repository owner with sanitized steps. Do not attach credentials, traces or private responses.
