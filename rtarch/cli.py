"""RTArchitect command-line interface (Typer + Rich)."""

import json
import os

import typer
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from .graph import build_graph
from .metrics import compute_edge_metrics, compute_node_metrics
from .parser import parse_log_with_stats
from .report import file_provenance, generate_report, log_generated_at
from .rules import run_rules
from .scenario import load_scenario
from .uncertainty import edge_p95_queue_ci, format_ms_ci

app = typer.Typer(
    help="RTArchitect — deterministic-first QNX IPC architectural analysis.",
    add_completion=False,
)
console = Console()

_SEVERITY_RANK = {"critical": 3, "warning": 2, "info": 1}


def _fail_on_count(findings, level: str) -> int:
    """How many findings are at or above the --fail-on severity."""
    if level == "never":
        return 0
    floor = _SEVERITY_RANK.get(level)
    if floor is None:
        raise ValueError(f"unknown --fail-on level: {level}")
    return sum(1 for f in findings if _SEVERITY_RANK.get(f.severity, 0) >= floor)


def _write_json(path, log_file, scenario, events, skipped, findings, counts, fail_on) -> None:
    payload = {
        "tool": "rtarchitect",
        "scenario": scenario.get("scenario"),
        "log": os.path.abspath(log_file),
        "provenance": file_provenance(log_file),
        "events": len(events),
        "malformed_skipped": skipped,
        "counts": counts,
        "findings": [
            {
                "id": f.finding_id,
                "rule_id": f.rule_id,
                "severity": f.severity,
                "node": f.node,
                "title": f.title,
                "condition": f.condition,
                "observed": f.observed,
                "thresholds": f.thresholds,
            }
            for f in findings
        ],
        "fail_on": fail_on,
        "violations": _fail_on_count(findings, fail_on),
    }
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)


def _write_sarif(path, findings, log_file) -> None:
    """GitHub code-scanning compatible SARIF 2.1.0."""
    rules: dict[str, dict] = {}
    results = []
    for finding in findings:
        rules.setdefault(
            finding.rule_id,
            {"id": finding.rule_id, "name": finding.rule_id,
             "shortDescription": {"text": finding.rule_id}},
        )
        results.append({
            "ruleId": finding.rule_id,
            "level": {"critical": "error", "warning": "warning"}.get(
                finding.severity, "note"),
            "message": {"text": f"{finding.title} — {finding.condition}"},
            "locations": [{
                "physicalLocation": {
                    "artifactLocation": {"uri": os.path.basename(log_file)},
                    "region": {"snippet": {"text": "; ".join(finding.evidence)}},
                }
            }],
        })
    payload = {
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "version": "2.1.0",
        "runs": [{
            "tool": {"driver": {
                "name": "RTArchitect", "version": "0.1.0",
                "informationUri": "https://github.com/hybirdvault-dot/rt-architect",
                "rules": list(rules.values()),
            }},
            "results": results,
        }],
    }
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)


@app.callback()
def _main() -> None:
    """RTArchitect — deterministic-first QNX IPC architectural analysis.

    Commands:
      analyze   analyse one log and write an HTML report
      compare   put two logs side by side (flawed vs fixed)
    """


@app.command()
def analyze(
    log_file: str = typer.Argument(..., help="Path to a raw slog2 log file."),
    scenario_file: str = typer.Option(
        "scenarios/brake_demo.json",
        "--scenario",
        "-s",
        help="Scenario config JSON (thresholds, deadline, critical path).",
    ),
    output: str = typer.Option(
        "report.html",
        "--output",
        "-o",
        help="Output HTML report path.",
    ),
    ai: bool = typer.Option(
        False,
        "--ai",
        help=(
            "Add optional AI explanations. Requires API_BASE_URL and API_KEY. "
            "Falls back to deterministic templates on any failure."
        ),
    ),
    json_out: str = typer.Option(
        "",
        "--json",
        help="Also write a machine-readable JSON verdict to this path.",
    ),
    sarif_out: str = typer.Option(
        "",
        "--sarif",
        help="Also write a SARIF 2.1.0 report (GitHub code scanning) to this path.",
    ),
    otel_out: str = typer.Option(
        "",
        "--export-otel",
        help="Also write an OpenTelemetry OTLP/JSON trace to this path (Jaeger/Tempo).",
    ),
    fail_on: str = typer.Option(
        "never",
        "--fail-on",
        help=(
            "Exit 1 if findings at or above this severity exist: "
            "never | info | warning | critical (default: never)."
        ),
    ),
) -> None:
    """Analyze a QNX IPC log and generate a deterministic HTML report."""
    console.print(
        Panel.fit(
            "[bold orange1]RTArchitect[/bold orange1] — deterministic-first QNX IPC analysis",
            border_style="orange1",
        )
    )

    try:
        scenario = load_scenario(scenario_file)
    except (OSError, ValueError) as exc:
        console.print(f"[red]Failed to load scenario:[/red] {exc}")
        raise typer.Exit(code=1)

    console.print(f"Scenario: [cyan]{scenario['scenario']}[/cyan]")
    console.print(f"Log file: [cyan]{log_file}[/cyan]")

    try:
        events, skipped = parse_log_with_stats(log_file)
    except OSError as exc:
        console.print(f"[red]Failed to read log file:[/red] {exc}")
        raise typer.Exit(code=1)
    except UnicodeDecodeError as exc:
        console.print(f"[red]Log file is not valid text:[/red] {exc}")
        raise typer.Exit(code=1)

    console.print(
        f"Parsed [bold]{len(events)}[/bold] RTARCH events "
        f"([dim]{skipped} malformed skipped[/dim])"
    )

    if not events:
        console.print("[yellow]No RTARCH events found — nothing to analyze.[/yellow]")
        raise typer.Exit(code=0)

    graph = build_graph(events)
    console.print(
        f"Graph: [bold]{graph.number_of_nodes()}[/bold] services, "
        f"[bold]{graph.number_of_edges()}[/bold] IPC edges"
    )

    edge_metrics = compute_edge_metrics(events)
    node_metrics = compute_node_metrics(graph, edge_metrics, events, scenario)

    findings = run_rules(node_metrics, edge_metrics, scenario)

    counts = {"critical": 0, "warning": 0, "info": 0}
    for finding in findings:
        counts[finding.severity] = counts.get(finding.severity, 0) + 1

    console.print(
        f"Findings: [red]{counts['critical']} critical[/red], "
        f"[yellow]{counts['warning']} warning[/yellow], "
        f"[blue]{counts['info']} info[/blue]"
    )

    if findings:
        table = Table(show_header=True, header_style="bold", box=None)
        table.add_column("ID", style="dim")
        table.add_column("Severity")
        table.add_column("Rule")
        table.add_column("Node")
        table.add_column("Title")
        for finding in findings:
            table.add_row(
                finding.finding_id,
                finding.severity,
                finding.rule_id,
                finding.node or "-",
                finding.title,
            )
        console.print(table)
    else:
        console.print("[green]No deterministic findings — architecture is clean.[/green]")

    if ai:
        from .ai import explain_findings

        with console.status("[bold]Requesting AI explanations (5 s bound)...[/bold]"):
            findings = explain_findings(findings, scenario, enabled=True)
        console.print("[green]AI explanations added (deterministic fallback on failure).[/green]")
    else:
        console.print("[dim]AI disabled — deterministic findings only.[/dim]")

    written = generate_report(
        findings, node_metrics, edge_metrics, scenario, output, graph=graph,
        source_path=log_file, generated_at=log_generated_at(events),
        uncertainty={
            key: {"p95_queue": format_ms_ci(lo, hi)}
            for key, (lo, hi) in edge_p95_queue_ci(events).items()
        },
    )
    console.print(f"[bold green]Report written to:[/bold green] {written}")

    if json_out:
        _write_json(json_out, log_file, scenario, events, skipped,
                    findings, counts, fail_on)
        console.print(f"[bold green]JSON verdict:[/bold green] {json_out}")

    if sarif_out:
        _write_sarif(sarif_out, findings, log_file)
        console.print(f"[bold green]SARIF report:[/bold green] {sarif_out}")

    if otel_out:
        from .otel import export_otel

        export_otel(events, findings, otel_out)
        console.print(f"[bold green]OTLP trace:[/bold green] {otel_out}")

    violations = _fail_on_count(findings, fail_on)
    if violations:
        console.print(
            f"[red]--fail-on {fail_on}: {violations} finding(s) at or above "
            f"that severity[/red]"
        )
        raise typer.Exit(code=1)


@app.command()
def compare(
    flawed_log: str = typer.Argument(..., help="Log from the flawed architecture."),
    fixed_log: str = typer.Argument(..., help="Log from the fixed architecture."),
    scenario_file: str = typer.Option(
        "scenarios/brake_demo.json",
        "--scenario",
        "-s",
        help="Scenario config JSON (thresholds, deadline, critical path).",
    ),
    output: str = typer.Option(
        "comparison.html",
        "--output",
        "-o",
        help="Output HTML comparison path.",
    ),
    json_out: str = typer.Option(
        "",
        "--json",
        help="Write a machine-readable regression summary to this path.",
    ),
    fail_on_new_critical: bool = typer.Option(
        False,
        "--fail-on-new-critical",
        help="Exit 1 if the candidate introduces any new critical finding.",
    ),
) -> None:
    """Compare two logs side by side: flawed architecture vs fixed."""
    console.print(
        Panel.fit(
            "[bold orange1]RTArchitect[/bold orange1] — architecture comparison",
            border_style="orange1",
        )
    )

    try:
        scenario = load_scenario(scenario_file)
    except (OSError, ValueError) as exc:
        console.print(f"[red]Failed to load scenario:[/red] {exc}")
        raise typer.Exit(code=1)

    console.print(f"Scenario: [cyan]{scenario['scenario']}[/cyan]")
    console.print(f"Flawed:   [red]{flawed_log}[/red]")
    console.print(f"Fixed:    [green]{fixed_log}[/green]")

    try:
        from .compare import analyze_log, generate_comparison_report, regression_summary

        flawed = analyze_log(flawed_log, scenario)
        fixed = analyze_log(fixed_log, scenario)
    except OSError as exc:
        console.print(f"[red]Failed to read a log file:[/red] {exc}")
        raise typer.Exit(code=1)

    console.print(
        f"Findings: [red]{len(flawed['findings'])} before[/red] "
        f"({flawed['critical']} critical) -> "
        f"[green]{len(fixed['findings'])} after[/green] "
        f"({fixed['critical']} critical)"
    )

    cleared = len(flawed["findings"]) - len(fixed["findings"])
    if cleared > 0:
        console.print(f"[green]{cleared} finding(s) cleared by the fix.[/green]")

    written = generate_comparison_report(flawed_log, fixed_log, scenario, output)
    console.print(f"[bold green]Comparison written to:[/bold green] {written}")

    summary = regression_summary(flawed, fixed)
    if json_out:
        with open(json_out, "w", encoding="utf-8") as handle:
            json.dump(summary, handle, indent=2, sort_keys=True)
        console.print(f"[bold green]Regression summary:[/bold green] {json_out}")
    console.print(
        f"Regression: {summary['cleared']} cleared, {summary['new']} new, "
        f"{summary['new_critical']} new critical"
    )
    if fail_on_new_critical and summary["new_critical"] > 0:
        console.print(
            f"[red]--fail-on-new-critical: {summary['new_critical']} new "
            f"critical finding(s)[/red]"
        )
        raise typer.Exit(code=1)


@app.command()
def repair(
    verdict: str = typer.Argument(..., help="JSON verdict produced by --json."),
    patch: str = typer.Option("repair.patch", "--patch", "-p",
                             help="Where to write the deterministic patch."),
) -> None:
    """Deterministic auto-remediation v1 — a constrained refactoring library.

    No LLM: each finding maps to exactly one known refactoring, emitted as a
    unified diff and checked with `git apply --check`.
    """
    from .repair import repair as run_repair

    report = run_repair(verdict, os.getcwd(), patch)
    console.print_json(data=report)
    if report.get("verify", {}).get("applies") is False:
        raise typer.Exit(code=1)


if __name__ == "__main__":
    app()
