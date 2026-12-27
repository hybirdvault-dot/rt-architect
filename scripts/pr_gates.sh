#!/usr/bin/env bash
# Pull-request evidence and changelog gates (see CONTRIBUTING.md).
#
# Every PR must (a) describe what changed, (b) prove it with the exact
# command and pasted output, and (c) touch CHANGELOG.md.  Maintainers can
# waive either gate with the `skip-evidence` / `skip-changelog` labels.
#
# Required environment: GH_TOKEN (actions), PR (pull-request number).
set -euo pipefail

PR="${PR:?pull-request number required}"

labels=$(gh pr view "$PR" --json labels --jq '[.[].name]')
files=$(gh pr view "$PR" --json files --jq '[.[].path]')
body=$(gh pr view "$PR" --json body --jq '.body')

skip_evidence=$(jq -r 'index("skip-evidence") != null' <<<"$labels")
skip_changelog=$(jq -r 'index("skip-changelog") != null' <<<"$labels")

fail=0

if [ "$skip_evidence" != "true" ]; then
  grep -qi '^## What changed' <<<"$body" || {
    echo "::error::PR body must contain a '## What changed' section"; fail=1; }
  grep -qi '^## Proof' <<<"$body" || {
    echo "::error::PR body must contain a '## Proof' section"; fail=1; }
  grep -q '```' <<<"$body" || {
    echo "::error::PR '## Proof' must paste real command output in a fenced block"; fail=1; }
else
  echo "skip-evidence label present — evidence gate waived"
fi

if [ "$skip_changelog" != "true" ]; then
  grep -q '"CHANGELOG.md"' <<<"$files" || {
    echo "::error::PR must touch CHANGELOG.md (or carry the skip-changelog label)"; fail=1; }
else
  echo "skip-changelog label present — changelog gate waived"
fi

if [ "$fail" -ne 0 ]; then
  echo "::error::PR gates failed — see CONTRIBUTING.md, 'Pull requests carry evidence'"
fi
exit "$fail"
