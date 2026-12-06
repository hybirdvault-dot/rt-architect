# Tier-1 external validity — third-party QNX example

## Why this exists

The first objection a QNX judge raises is: *"it only analyzes a demo you wrote
yourself."* This directory answers it with **code we did not write**.

## Upstream (third-party, unmodified logic)

| | |
|---|---|
| Repository | https://github.com/ApratimPhadke/QNX-IPC-Benchmark-Message-Passing-Demo |
| Files | `msg_server.c`, `msg_client.c`, `LICENSE` (repo root) |
| License | **MIT** (see `original/LICENSE`) |
| Retrieved | 2026-11-29 via `raw.githubusercontent.com` |
| Verbatim copies | `original/msg_server.c`, `original/msg_client.c` |
| What it is | A QNX Neutrino message-passing benchmark: `name_attach` / `name_open` / `MsgSend` / `MsgReceive` / `MsgReply`. A server waits on a channel; a client sends a synchronous request and blocks until the reply. |
| Written by us? | **No.** The QNX IPC logic is byte-for-byte upstream. |

## The change contract

The instrumented copies (`msg_server.c`, `msg_client.c`) differ from upstream
**only** in `#include "rtarch_ipc.h"` and the `rtarch_*` logging calls, each
marked `/* RTARCH INSTRUMENTATION */` in the source.

### Exact line count

| File | Upstream lines | Instrumentation lines added |
|---|---|---|
| `msg_server.c` | 33 | **6** — include, `g_seq` counter, `rtarch_init`, `rtarch_log_recv`, `rtarch_log_reply`, `g_seq++` |
| `msg_client.c` | 37 | **5** — include, `g_seq` counter, `rtarch_init`, `rtarch_log_send`, `g_seq++` |
| **Total** | 70 | **11 lines** |

Time to instrument: **under 10 minutes.** No upstream line was modified or deleted.

Verify it yourself:

```sh
diff -u original/msg_server.c msg_server.c
diff -u original/msg_client.c msg_client.c
```

## What the analyzer returned (reproduced by `run_tier1.sh`)

Both runs use the same third-party code. Only the number of client requests changes.

| Load | Events parsed | Graph | Findings |
|---|---|---|---|
| 8 requests (healthy) | 24 | 2 services, 1 edge | **0 — architecture is clean** |
| 200 requests (load) | 232 | 2 services, 1 edge | **1 warning: `QUEUE-WAIT-001` on `ipc_client -> ipc_server`** |

This is exactly the discriminative behaviour the labeled benchmark claims:

- **No false positives** on a healthy single-edge app (the negative class).
- A **real queue-wait finding** under load, because upstream's server processes
  one request at a time — a genuine structural property of *their* code, not ours.

## How to reproduce

```sh
cd examples/third_party/qnx_ipc_bench
./run_tier1.sh
```

The script builds against the RTArchitect Linux shim (`-DRTARCH_SIM`), runs 8
and 200 client requests, and writes two reports. On real QNX the same two
upstream files build as separate `qcc` binaries and run as two processes; the
Linux shim only exists so the pipeline is verifiable without a QNX licence.

## Limits (honest)

- This is a **two-service** app. It proves the analyzer works on code we did not
  write and does not invent findings; it is not a large industrial codebase.
- The `msg_type` label (`LOG_REQ`) is ours, not upstream's — the parser's locked
  vocabulary rejected the first label we tried (`IPC_REQUEST`), correctly, and
  we selected an existing schema slot. The upstream IPC logic is untouched.
- The Linux shim gained `name_close()` because upstream calls it; that is a fix
  to *our* shim, not a change to their code.
