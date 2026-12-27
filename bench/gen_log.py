"""Generate a deterministic synthetic RTARCH slog2 capture of any size.

Used by ``bench/run_bench.py`` and the nightly scale test.  The topology
mirrors ``scenarios/brake_demo.json`` — the flawed single-threaded
``brake_controller`` — so the five rules fire, but every number is generated,
never captured.  Output is byte-identical for the same ``--events`` value:
no clock, no RNG, just arithmetic.
"""

import argparse
import sys
from pathlib import Path

# (src_name, src_pid, dst_name, dst_pid, msg_type, ack_type, prio,
#  queue_ns, service_ns)
REQUESTS = (
    ("sensor_service", 101, "perception_service", 201,
     "SENSOR_FRAME", "SENSOR_ACK", 25, 50_000, 300_000),
    ("perception_service", 201, "brake_controller", 301,
     "BRAKE_CMD", "BRAKE_ACK", 30, 1_200_000, 120_000),
    ("telemetry_client", 401, "brake_controller", 301,
     "TELEMETRY_REQ", "TELEMETRY_ACK", 10, 200_000, 2_400_000),
    ("diagnostics_client", 501, "brake_controller", 301,
     "DIAG_REQ", "DIAG_ACK", 10, 180_000, 1_700_000),
)

NOISE_LINES = (
    "slog2: RTArchitect demo buffer registered (256 pages)",
    "slog2test: KQ-INFO 07:00:00:00 CPU0: idle",
)


def _line(ts_ns: int, phase: str, trace_id: int, src_pid: int, src_name: str,
          dst_pid: int, dst_name: str, msg_type: str, prio: int) -> str:
    return (
        f"RTARCH v=1 ts_ns={ts_ns} phase={phase} trace_id={trace_id} "
        f"msg_id=1 src_pid={src_pid} src_name={src_name} "
        f"dst_pid={dst_pid} dst_name={dst_name} msg_type={msg_type} prio={prio}"
    )


def generate(events: int, out: Path) -> int:
    """Write ~``events`` RTARCH lines to ``out``; return the request count."""
    requests = max(events // 3, 1)
    ts_ns = 1_000_000_000
    with out.open("w", encoding="utf-8") as handle:
        for noise in NOISE_LINES:
            handle.write(noise + "\n")
        for index in range(requests):
            (src_name, src_pid, dst_name, dst_pid,
             msg_type, ack_type, prio, queue_ns, service_ns) = REQUESTS[index % 4]
            ts_ns += 100_000
            trace_id = 1000 + index
            send_ts = ts_ns
            recv_ts = send_ts + queue_ns
            reply_ts = recv_ts + service_ns
            handle.write(_line(send_ts, "SEND", trace_id, src_pid, src_name,
                               dst_pid, dst_name, msg_type, prio) + "\n")
            handle.write(_line(recv_ts, "RECV", trace_id, src_pid, src_name,
                               dst_pid, dst_name, msg_type, prio) + "\n")
            handle.write(_line(reply_ts, "REPLY", trace_id, dst_pid, dst_name,
                               src_pid, src_name, ack_type, prio) + "\n")
            ts_ns = reply_ts
    return requests


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--events", type=int, required=True,
                        help="approximate number of RTARCH event lines")
    parser.add_argument("--out", type=Path, required=True,
                        help="output log path (parent directory must exist)")
    args = parser.parse_args()
    requests = generate(args.events, args.out)
    print(f"wrote {3 * requests} RTARCH events ({requests} requests) to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
