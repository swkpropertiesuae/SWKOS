#!/bin/bash
# renders everything in queue.txt, four at a time; finished films are skipped, so it can be started again at any time
cd "$(dirname "$0")"; export LAUNCH_DIR="$(dirname "$PWD")" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
xargs -a queue.txt -P "${1:-4}" -I{} sh -c 'nice -n 8 om/bin/python build.py all {} >> t/run.log 2>> t/run.err || echo "FAILED {}" >> t/run.err'
