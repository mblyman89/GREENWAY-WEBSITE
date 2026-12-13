#!/bin/bash
# usage: mk_tsc.sh file1 file2 ... ; writes /tmp/tsc_s.log
cd /workspace/GREENWAY-WEBSITE
python3 - "$@" <<'PY'
import json,sys
inc=["next-env.d.ts","src/types/**/*.d.ts"]+sys.argv[1:]
json.dump({"extends":"./tsconfig.json","compilerOptions":{"incremental":False,"noEmit":True},"include":inc},open("tsconfig.scoped.json","w"))
PY
NODE_OPTIONS=--max-old-space-size=2800 timeout 600 npx tsc -p tsconfig.scoped.json > /tmp/tsc_s.log 2>&1; echo "EXIT $?" >> /tmp/tsc_s.log
rm -f tsconfig.scoped.json
