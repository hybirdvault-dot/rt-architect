"""OpenTelemetry OTLP/JSON export for QNX IPC traces.

Deterministic, dependency-free: writes the OTLP/JSON ``resourceSpans`` shape
directly so the file can be posted to any OTLP collector (Jaeger, Grafana
Tempo, Datadog) or inspected by hand. No OpenTelemetry SDK required — the
analyser stays pure-stdlib + its existing deps.

Concept mapping
---------------
======================  =========================
QNX                     OpenTelemetry
======================  =========================
service (graph node)    Resource (service.name)
one IPC message         Span (SEND .. REPLY)
queue wait              Span attribute + event
finding                 Span event on a root span
======================  =========================
"""

from __future__ import annotations

from rtarch.models import Finding, RTArchEvent

_SERVICE = "rtarch"


def _ns_to_otel(ts_ns: int) -> str:
    """OTLP wants nanosecond timestamps as decimal strings."""
    return str(ts_ns)


def _message_spans(events: list[RTArchEvent]) -> list[dict]:
    """Group events into one span per (trace_id, msg_id) message."""
    by_msg: dict[tuple[int, int], list[RTArchEvent]] = {}
    for event in events:
        by_msg.setdefault((event.trace_id, event.msg_id), []).append(event)

    spans: list[dict] = []
    for (trace_id, msg_id), group in sorted(by_msg.items()):
        group.sort(key=lambda e: (e.ts_ns, e.phase.value))
        first, last = group[0], group[-1]
        phases = {e.phase.value for e in group}

        send = next((e for e in group if e.phase.value == "SEND"), first)
        recv = next((e for e in group if e.phase.value == "RECV"), None)
        reply = next((e for e in group if e.phase.value == "REPLY"), None)

        queue_wait = (recv.ts_ns - send.ts_ns) if (recv and recv.ts_ns >= send.ts_ns) else 0
        processing = (
            (reply.ts_ns - recv.ts_ns)
            if (reply and recv and reply.ts_ns >= recv.ts_ns)
            else 0
        )

        attributes = [
            {"key": "rtarch.trace_id", "value": {"intValue": str(trace_id)}},
            {"key": "rtarch.msg_id", "value": {"intValue": str(msg_id)}},
            {"key": "rtarch.src", "value": {"stringValue": first.src_name}},
            {"key": "rtarch.dst", "value": {"stringValue": first.dst_name}},
            {"key": "rtarch.msg_type", "value": {"stringValue": first.msg_type}},
            {"key": "rtarch.prio", "value": {"intValue": str(first.prio)}},
            {"key": "rtarch.queue_wait_ns", "value": {"intValue": str(queue_wait)}},
            {"key": "rtarch.processing_ns", "value": {"intValue": str(processing)}},
            {"key": "rtarch.phases", "value": {"stringValue": ",".join(sorted(phases))}},
        ]

        span_events = []
        if recv is not None:
            span_events.append(
                {
                    "timeUnixNano": _ns_to_otel(recv.ts_ns),
                    "name": "MsgReceive",
                    "attributes": [
                        {"key": "rtarch.queue_wait_ns", "value": {"intValue": str(queue_wait)}}
                    ],
                }
            )
        if reply is not None:
            span_events.append(
                {
                    "timeUnixNano": _ns_to_otel(reply.ts_ns),
                    "name": "MsgReply",
                    "attributes": [
                        {"key": "rtarch.processing_ns", "value": {"intValue": str(processing)}}
                    ],
                }
            )

        spans.append(
            {
                "traceId": f"{trace_id:032x}",
                "spanId": f"{(trace_id * 1_000_003 + msg_id) & 0xFFFFFFFFFFFFFFFF:016x}",
                "name": f"{first.src_name} -> {first.dst_name} {first.msg_type}",
                "kind": 3,  # SPAN_KIND_SERVER
                "startTimeUnixNano": _ns_to_otel(first.ts_ns),
                "endTimeUnixNano": _ns_to_otel(last.ts_ns),
                "attributes": attributes,
                "events": span_events,
                "status": {"code": 1},
            }
        )
    return spans


def _finding_spans(findings: list[Finding], events: list[RTArchEvent]) -> list[dict]:
    """One span per finding, timestamped at the log end, carrying evidence."""
    end_ts = max((e.ts_ns for e in events), default=0)
    start_ts = min((e.ts_ns for e in events), default=end_ts)
    spans: list[dict] = []
    for finding in findings:
        attributes = [
            {"key": "rtarch.finding_id", "value": {"stringValue": finding.finding_id}},
            {"key": "rtarch.rule_id", "value": {"stringValue": finding.rule_id}},
            {"key": "rtarch.severity", "value": {"stringValue": finding.severity}},
            {"key": "rtarch.node", "value": {"stringValue": finding.node or ""}},
            {"key": "rtarch.condition", "value": {"stringValue": finding.condition}},
        ]
        for key, value in sorted(finding.observed.items()):
            attributes.append(
                {
                    "key": f"rtarch.observed.{key}",
                    "value": {"stringValue": str(value)},
                }
            )
        spans.append(
            {
                "traceId": f"{hash(finding.finding_id) & 0xFFFFFFFFFFFFFFFF:032x}"[:32],
                "spanId": f"{hash(finding.finding_id) & 0xFFFFFFFFFFFFFFFF:016x}",
                "name": f"FINDING {finding.rule_id}",
                "kind": 1,  # SPAN_KIND_INTERNAL
                "startTimeUnixNano": _ns_to_otel(start_ts),
                "endTimeUnixNano": _ns_to_otel(end_ts),
                "attributes": attributes,
                "events": [
                    {
                        "timeUnixNano": _ns_to_otel(end_ts),
                        "name": "rtarch.evidence",
                        "attributes": [
                            {
                                "key": "rtarch.evidence.line",
                                "value": {"stringValue": line},
                            }
                            for line in finding.evidence
                        ],
                    }
                ],
                "status": {
                    "code": 2 if finding.severity == "critical" else 1,
                    "message": finding.title,
                },
            }
        )
    return spans


def export_otel(
    events: list[RTArchEvent],
    findings: list[Finding],
    path: str,
    service_name: str = _SERVICE,
) -> str:
    """Write an OTLP/JSON ``resourceSpans`` document. Returns the path."""
    message_spans = _message_spans(events)
    finding_spans = _finding_spans(findings, events)

    payload = {
        "resourceSpans": [
            {
                "resource": {
                    "attributes": [
                        {"key": "service.name", "value": {"stringValue": service_name}},
                        {
                            "key": "telemetry.sdk.name",
                            "value": {"stringValue": "rtarchitect"},
                        },
                        {"key": "rtarch.event_count", "value": {"intValue": str(len(events))}},
                        {"key": "rtarch.span_count", "value": {"intValue": str(len(message_spans))}},
                    ]
                },
                "scopeSpans": [
                    {
                        "scope": {"name": "rtarch.otel", "version": "0.1.0"},
                        "spans": message_spans + finding_spans,
                    }
                ],
            }
        ]
    }

    import json

    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)
    return path
