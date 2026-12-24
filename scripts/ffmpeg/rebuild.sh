#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
docker info >/dev/null
work=$(mktemp -d "${TMPDIR:-/tmp}/videocrop-ffmpeg.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work"/{builder,upstream,official,package}
cp scripts/ffmpeg/Dockerfile "$work/builder/"

while read -r hash name url; do
    archive="$work/builder/$name.tar.gz"
    curl --retry 3 -fsSL "$url" -o "$archive"
    printf '%s  %s\n' "$hash" "$archive" | shasum -a 256 -c -
done < scripts/ffmpeg/sources.lock

tar -xzf "$work/builder/upstream.tar.gz" --strip-components=1 -C "$work/upstream"
cp -R "$work"/upstream/{build,src,patches} "$work/builder/"
version=$(node -p 'require(process.argv[1]).version' "$work/upstream/packages/core-mt/package.json")
# Compare against the official release without adding it to the app dependencies.
npm pack "@ffmpeg/core-mt@$version" --ignore-scripts --pack-destination "$work" --silent
tar -xzf "$work/ffmpeg-core-mt-$version.tgz" -C "$work/official" --strip-components=3 package/dist/esm

docker buildx build --build-arg "EXTRA_CFLAGS=-O3 -msimd128" \
    --build-arg FFMPEG_EXCEPTIONS=-fwasm-exceptions --build-arg FFMPEG_MT=yes \
    -o "$work/candidate" "$work/builder"
node scripts/ffmpeg/verify.mjs "$work/official" "$work/candidate"
# The CLI doesn't list parsers. Check against the declarations in this release.
prefix=$(awk '$2 == "ffmpeg" {n=split($3,a,"/"); print "FFmpeg-" a[n]}' scripts/ffmpeg/sources.lock)
parsers=$(tar -xOf "$work/builder/ffmpeg.tar.gz" "$prefix/libavcodec/parsers.c" | grep -c 'extern const FFCodecParser')
enabled=$(grep -c '^#define CONFIG_.*_PARSER 1' "$work/candidate/config_components.h")
if [[ "$parsers" -ne "$enabled" ]]; then
    echo "Expected $parsers parsers but the custom build enabled $enabled." >&2
    exit 1
fi

cp "$work"/candidate/ffmpeg-core.{js,wasm} "$work/package/"
cp "$work/upstream/LICENSE" "$work/package/ffmpeg-wasm-LICENSE"
tar -xOf "$work/builder/ffmpeg.tar.gz" "$prefix/COPYING.GPLv2" > "$work/package/FFmpeg-COPYING.GPLv2"
node scripts/ffmpeg/package.mjs "$work/package" "$version"
