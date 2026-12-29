#!/bin/sh
set -eu
# Keep manual runs unique; only PR updates may cancel an older verification.
grep -Fq "group: admin-fe-ci-\${{ github.event_name }}-\${{ github.event.pull_request.number || github.run_id }}" .github/workflows/ci.yml
grep -Fq "cancel-in-progress: \${{ github.event_name == 'pull_request' }}" .github/workflows/ci.yml
# Cancellation re-evaluates the job condition. A failed or empty docs
# classification must still trigger verification on non-cancelled runs.
sed -n '/^  verify:$/,/^    runs-on:/p' .github/workflows/ci.yml |
  grep -Fxq "    if: \${{ !cancelled() && (inputs.force_full || needs.agent_docs.result != 'success' || needs.agent_docs.outputs.docs_only != 'true') }}"
