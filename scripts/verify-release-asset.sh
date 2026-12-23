#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <local-zip> <remote-zip>" >&2
  exit 2
fi

local_zip="$1"
remote_zip="$2"

for archive in "$local_zip" "$remote_zip"; do
  if [ ! -s "$archive" ]; then
    echo "Missing or empty archive: $archive" >&2
    exit 1
  fi
done

hash_stream() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

zip_content_digest() {
  local archive="$1"
  local entry
  while IFS= read -r entry; do
    if [ -z "$entry" ]; then
      continue
    fi
    case "$entry" in
      */) continue ;;
    esac
    printf '%s\0' "$entry"
    unzip -p "$archive" "$entry" | hash_stream
  done < <(unzip -Z1 "$archive" | LC_ALL=C sort)
}

local_digest=$(zip_content_digest "$local_zip" | hash_stream)
remote_digest=$(zip_content_digest "$remote_zip" | hash_stream)

if [ "$local_digest" != "$remote_digest" ]; then
  echo "Release asset content mismatch: local=$local_digest remote=$remote_digest" >&2
  exit 1
fi
