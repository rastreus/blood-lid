#!/bin/sh
exec "$WASM_LD" "$@" --strip-all
