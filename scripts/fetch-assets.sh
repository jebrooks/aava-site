#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."
repo_directory=$(pwd)
asset_source_directory=$(mktemp -d)
trap 'rm -rf "$asset_source_directory"' EXIT HUP INT TERM

mkdir -p public/images
# Download originals outside public/ so optimization always starts from source.
(cd "$asset_source_directory" && curl --config "$repo_directory/scripts/assets.curl")
cp "$asset_source_directory"/public/images/* public/images/
cp "$asset_source_directory"/public/favicon.webp public/favicon.webp
node scripts/optimize-static-images.mjs "$asset_source_directory/public/images"

printf 'Downloaded %s site assets.\n' "$(find public/images -type f | wc -l | tr -d ' ')"
