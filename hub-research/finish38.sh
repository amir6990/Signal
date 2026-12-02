#!/bin/bash
# directive 38 — one-shot finishing pipeline after h29.js: judge A2, controls, publish, ledger, matrix
set -e
cd /home/claude/signal/hub-research
export DATA_DIR=/home/claude/signal/hub/data
OUT=/home/claude/d38out/h29 TOTAL=378 NOPUB=1 node judge38.js | tail -n 3
OUT=/home/claude/d38out/h29 node final38.js | tail -n 3
OUT=/home/claude/d38out node publish38.js
OUT=/home/claude/d38out OUT2=/home/claude/d38out/h29 node ledger38.js ingest
OUT=/home/claude/d38out node ledger38.js summary
node ledger38.js verify
OUT=/home/claude/d38out node publish38.js
node matrix38.js | head -n 6
