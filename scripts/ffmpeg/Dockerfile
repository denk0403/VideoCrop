FROM emscripten/emsdk:6.0.10@sha256:e077d54e2b8970575ebc4f185ac1de0b95c05f2b266134d4ba27449af7aebf65 AS emsdk-base
ARG EXTRA_CFLAGS
ARG EXTRA_LDFLAGS
# FFMPEG_ST=yes: single-threaded core; FFMPEG_MT=yes: multi-threaded core.
ARG FFMPEG_ST
ARG FFMPEG_MT
ENV FFMPEG_ST=$FFMPEG_ST
ENV FFMPEG_MT=$FFMPEG_MT
ENV INSTALL_DIR=/opt
ARG FFMPEG_EXCEPTIONS
ENV CFLAGS="-I$INSTALL_DIR/include ${FFMPEG_MT:+-pthread} $FFMPEG_EXCEPTIONS $EXTRA_CFLAGS"
ENV CXXFLAGS="$CFLAGS"
ENV LDFLAGS="-L$INSTALL_DIR/lib $CFLAGS $EXTRA_LDFLAGS"
ENV EM_PKG_CONFIG_PATH=$INSTALL_DIR/lib/pkgconfig:/emsdk/upstream/emscripten/system/lib/pkgconfig
ENV EM_TOOLCHAIN_FILE=$EMSDK/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake
ENV PKG_CONFIG_PATH=$EM_PKG_CONFIG_PATH
RUN apt-get -o Acquire::Retries=3 update && \
      apt-get install -y pkg-config autoconf automake libtool meson ninja-build


FROM emsdk-base AS x264-builder
COPY x264.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/x264.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS libvpx-builder
COPY libvpx.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/libvpx.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS ogg-builder
COPY ogg.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/ogg.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS opus-builder
COPY opus.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/opus.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS vorbis-builder
COPY --from=ogg-builder $INSTALL_DIR $INSTALL_DIR
COPY vorbis.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/vorbis.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS zlib-builder
COPY zlib.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/zlib.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS dav1d-builder
COPY build/meson-cross.ini /meson-cross.ini
COPY dav1d.tar.gz /tmp/source.tar.gz
WORKDIR /src
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY build/dav1d.sh /src/build.sh
RUN sed -i "s/ -j$/ -j4/" build.sh && bash -x /src/build.sh

FROM emsdk-base AS ffmpeg-builder
WORKDIR /src
COPY ffmpeg.tar.gz /tmp/source.tar.gz
RUN tar xzf /tmp/source.tar.gz --strip-components=1
COPY --from=x264-builder $INSTALL_DIR $INSTALL_DIR
COPY --from=libvpx-builder $INSTALL_DIR $INSTALL_DIR
COPY --from=opus-builder $INSTALL_DIR $INSTALL_DIR
COPY --from=vorbis-builder $INSTALL_DIR $INSTALL_DIR
COPY --from=zlib-builder $INSTALL_DIR $INSTALL_DIR
COPY --from=dav1d-builder $INSTALL_DIR $INSTALL_DIR
COPY build/ffmpeg.sh /src/build.sh
# Leave all input components enabled. Limit only the output and filter lists.
RUN bash -x /src/build.sh \
    --enable-gpl --enable-libx264 --enable-libvpx --enable-libvorbis \
    --enable-libopus --enable-zlib --enable-libdav1d \
    --disable-encoders --enable-encoder=libx264,aac \
    --disable-muxers --enable-muxer=mp4 \
    --disable-filters \
    --enable-filter=abuffer,abuffersink,buffer,buffersink,anull,null,format,aformat,noformat,aresample,scale,crop,setsar,trim,atrim,atempo,reverse,areverse,setpts,asetpts,transpose,hflip,vflip,rotate,autorotate,volume,apad,pad,fps
COPY patches/ffmpeg /patches
RUN git apply /patches/*.patch
COPY src/green /src/src/green
COPY src/bind /src/src/bind
COPY build/ffmpeg-wasm.sh build.sh
# Binaryen in emsdk 6.0.10 asserts during the final -O3 link of this configuration.
# Keep -O3 and SIMD for library compilation and use -O2 only here.
RUN mkdir -p dist/esm \
    && bash -x /src/build.sh -lx264 -lvpx -logg -lvorbis -lvorbisenc -lvorbisfile -lopus -lz -ldav1d \
    -O2 -sEXPORT_ES6 -o dist/esm/ffmpeg-core.js \
    && echo '{"type":"module"}' > dist/esm/package.json

FROM scratch AS core
COPY --from=ffmpeg-builder /src/dist/esm /
COPY --from=ffmpeg-builder /src/config_components.h /config_components.h
