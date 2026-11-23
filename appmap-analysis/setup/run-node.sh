#!/bin/sh
# run-node.sh <project dir> <command...>
# Runs a command in the Node image with the project mounted at /src.
set -e
d="$(cd "$1" && pwd)"; shift
exec docker run --rm --network host -e APPMAP -v "$d":/src -w /src appmap-lab-node22 sh -c "$*"
