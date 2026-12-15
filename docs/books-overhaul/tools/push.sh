#!/bin/bash
# books-overhaul protection: commit everything under src/ tests/ docs/books-overhaul and push the branch. NO PR, NO merge.
# Recovery after a sandbox reset:
#   cd /workspace && rm -rf GREENWAY-WEBSITE && git clone --depth 3 --branch books-overhaul https://x-access-token:$GITHUB_TOKEN@github.com/mblyman89/GREENWAY-WEBSITE.git GREENWAY-WEBSITE
#   cd GREENWAY-WEBSITE && npm ci --no-audit --no-fund --ignore-scripts
set -e
cd /workspace/GREENWAY-WEBSITE
[ "$(git rev-parse --abbrev-ref HEAD)" = "books-overhaul" ] || { echo "NOT ON books-overhaul"; exit 1; }
git add -A src tests docs/books-overhaul
git -c user.name="Greenway Dev" -c user.email="dev@greenwaymarijuana.com" commit -qm "${1:-books-overhaul: wip}" || echo "(nothing to commit)"
git push -q https://x-access-token:$GITHUB_TOKEN@github.com/mblyman89/GREENWAY-WEBSITE.git books-overhaul 2>&1 | tail -2
git log --oneline -1
