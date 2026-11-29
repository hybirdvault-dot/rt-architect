"""Parse RTARCH structured events out of a raw slog2 capture.

Threat-4 shield: only lines carrying the ``RTARCH`` marker are considered.
The filter is implemented in pure Python (no shell ``grep`` dependency) so the
tool stays portable and unit-testable, while behaving identically to the
documented ``grep "RTARCH"`` pre-filter.
"""

import re

from .models import Phase, RTArchEvent

RTARCH_MARKER = "RTARCH"

# The marker is searched anywhere in the line so that real slog2 headers
# (timestamp / cpu / tid prefixes) do not defeat the parser.
_RTARCH_LINE_RE = re.compile(r"RTARCH\s+(.+)$")
_KEY_VALUE_RE = re.compile(r"(\w+)=(\S+)")

_REQUIRED_FIELDS = (
    "v",
    "ts_ns",
    "phase",
    "trace_id",
    "msg_id",
    "src_pid",
    "src_name",
    "dst_pid",
    "dst_name",
    "msg_type",
    "prio",
)

# The locked RTARCH v1 vocabulary.  Validating against it rejects a truncated
# final field (e.g. a cut-off "BRAKE_CMD" that would otherwise be silently
# accepted as "BRAKE").  Adding a message type is a deliberate schema change:
# extend this set, do not remove the check.
KNOWN_MSG_TYPES = frozenset({
    "SENSOR_FRAME", "BRAKE_CMD", "TELEMETRY_REQ", "DIAG_REQ",
    "SENSOR_ACK", "BRAKE_ACK", "TELEMETRY_ACK", "DIAG_ACK",
    "CALIB_REQ", "CALIB_ACK", "CONFIG_REQ", "CONFIG_ACK",
    "DOSE_CMD", "DOSE_ACK", "FLOW_READING", "FLOW_ACK",
    "JOINT_FRAME", "JOINT_ACK", "LOG_REQ", "LOG_ACK",
    "MAINT_REQ", "MAINT_ACK", "TORQUE_CMD", "TORQUE_ACK",
})


def filter_rtarch_lines(raw_log_path: str) -> list[str]:
    """Return only the lines that carry RTARCH events, stripped of whitespace.

    Raises ``UnicodeDecodeError`` with a clear message when the file is not valid
    UTF-8, rather than silently replacing bytes.
    """
    matched: list[str] = []
    with open(raw_log_path, "rb") as handle:
        raw = handle.read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise UnicodeDecodeError(
            exc.encoding, exc.object, exc.start, exc.end,
            f"{raw_log_path} is not valid UTF-8 (byte {exc.start}); "
            "a slog2 capture should be text",
        ) from exc
    for line in text.splitlines():
        if RTARCH_MARKER in line:
            matched.append(line.strip())
    return matched


def parse_event(line: str) -> RTArchEvent | None:
    """Parse one RTARCH line, returning ``None`` when it is malformed."""
    match = _RTARCH_LINE_RE.search(line.strip())
    if not match:
        return None

    pairs = dict(_KEY_VALUE_RE.findall(match.group(1)))
    if any(field not in pairs for field in _REQUIRED_FIELDS):
        return None

    try:
        event = RTArchEvent(
            v=int(pairs["v"]),
            ts_ns=int(pairs["ts_ns"]),
            phase=Phase(pairs["phase"]),
            trace_id=int(pairs["trace_id"]),
            msg_id=int(pairs["msg_id"]),
            src_pid=int(pairs["src_pid"]),
            src_name=pairs["src_name"],
            dst_pid=int(pairs["dst_pid"]),
            dst_name=pairs["dst_name"],
            msg_type=pairs["msg_type"],
            prio=int(pairs["prio"]),
        )
    except (ValueError, KeyError):
        return None

    if event.msg_type not in KNOWN_MSG_TYPES:
        return None

    if pairs.get("seq") is not None:
        try:
            event.seq = int(pairs["seq"])
        except ValueError:
            return None

    return event


def parse_log_with_stats(raw_log_path: str) -> tuple[list[RTArchEvent], int]:
    """Parse a raw log file.

    Returns ``(events, skipped)`` where ``skipped`` counts RTARCH-marked lines
    that could not be parsed (malformed / missing fields).
    """
    events: list[RTArchEvent] = []
    skipped = 0

    for line in filter_rtarch_lines(raw_log_path):
        event = parse_event(line)
        if event is None:
            skipped += 1
        else:
            events.append(event)

    return events, skipped


def parse_log_with_loss(raw_log_path: str) -> tuple[list[RTArchEvent], int, dict[str, int]]:
    """Parse a log and report ring-buffer loss.

    Returns ``(events, skipped, dropped)``. ``dropped`` counts, per source
    service, how many sequence numbers were missed between consecutive events
    that carry a ``seq`` field (schema v1.1). slog2 is a ring buffer: under load
    it overwrites, so a gap is loss, not absence — and it must be reported
    rather than silently averaged away. Logs without ``seq`` report ``{}``.
    """
    events, skipped = parse_log_with_stats(raw_log_path)
    last: dict[str, int] = {}
    dropped: dict[str, int] = {}
    for event in events:
        if event.seq is None:
            continue
        previous = last.get(event.src_name)
        last[event.src_name] = event.seq
        if previous is not None and event.seq > previous + 1:
            dropped[event.src_name] = dropped.get(event.src_name, 0) + (event.seq - previous - 1)
    return events, skipped, dropped


def parse_log(raw_log_path: str) -> list[RTArchEvent]:
    """Parse a raw log file and return only the successfully parsed events."""
    events, _ = parse_log_with_stats(raw_log_path)
    return events
