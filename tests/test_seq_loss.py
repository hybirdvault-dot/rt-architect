"""Sequence-number loss detection (slog2 ring buffer)."""

import os

from rtarch.parser import parse_log_with_loss

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _line(ts, phase, src, dst, mtype, prio, seq):
    return (f"RTARCH v=1 ts_ns={ts} phase={phase} trace_id={seq} msg_id=1 "
            f"src_pid=1 src_name={src} dst_pid=2 dst_name={dst} "
            f"msg_type={mtype} prio={prio} seq={seq}")


def test_no_loss_when_sequential(tmp_path):
    path = tmp_path / "ok.log"
    path.write_text("\n".join(
        _line(i * 1000, "SEND", "sensor", "brake", "SENSOR_FRAME", 25, i)
        for i in range(1, 6)) + "\n", encoding="utf-8")
    _, _, dropped = parse_log_with_loss(str(path))
    assert dropped == {}


def test_gap_is_reported(tmp_path):
    path = tmp_path / "gap.log"
    # seq 1,2 then jump to 6 -> three events (3,4,5) were overwritten
    path.write_text("\n".join(
        _line(i * 1000, "SEND", "sensor", "brake", "SENSOR_FRAME", 25, i)
        for i in (1, 2, 6, 7)) + "\n", encoding="utf-8")
    _, _, dropped = parse_log_with_loss(str(path))
    assert dropped == {"sensor": 3}


def test_v1_log_without_seq_reports_no_loss(tmp_path):
    """Schema v1.0 captures carry no seq; loss cannot be inferred."""
    path = tmp_path / "v1.log"
    path.write_text(
        "RTARCH v=1 ts_ns=1 phase=SEND trace_id=1 msg_id=1 src_pid=1 "
        "src_name=sensor dst_pid=2 dst_name=brake msg_type=SENSOR_FRAME prio=25\n"
        "RTARCH v=1 ts_ns=2 phase=SEND trace_id=2 msg_id=1 src_pid=1 "
        "src_name=sensor dst_pid=2 dst_name=brake msg_type=SENSOR_FRAME prio=25\n",
        encoding="utf-8")
    _, _, dropped = parse_log_with_loss(str(path))
    assert dropped == {}


def test_committed_capture_has_no_seq_loss():
    path = os.path.join(ROOT, "examples", "logs", "real_qnx_flawed_slog2.txt")
    _, _, dropped = parse_log_with_loss(path)
    assert dropped == {}
