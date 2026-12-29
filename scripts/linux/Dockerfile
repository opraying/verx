# The Linux that the bindings of bindings/linux are made from and tested on: Ubuntu 24.04 with GTK 4.14,
# GLib 2.80, a screen nobody sees, and Blood. scripts/linux.py builds and runs it.

# Blood is the one for the machine this runs on, also in an image for the other kind: Rosetta cannot start the x86-64 one.
# It brings the libraries it needs, LLVM among them, and builds with --target there.
FROM --platform=$BUILDPLATFORM ubuntu:24.04 AS blood
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libllvm20 && rm -rf /var/lib/apt/lists/*
ARG BLOOD_VERSION=0.0.25
RUN curl -fsSL -o /opt/install.sh https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh \
    && sh /opt/install.sh --version "$BLOOD_VERSION"
RUN set -e; dir=$(uname -m)-linux-gnu; mkdir -p "/out/root" "/out/usr/lib/$dir"; cp -a /root/.blood /out/root/; \
    for l in libdl.so.2 libpthread.so.0 libLLVM.so.20.1 $(ldd "/lib/$dir/libLLVM.so.20.1" | grep -o 'lib[^ ]*\.so[^ ]* =>' | cut -d' ' -f1); do \
      cp -L "/lib/$dir/$l" "/out/usr/lib/$dir/"; done; \
    case $dir in aarch64*) cp -L /lib/ld-linux-aarch64.so.1 /out/usr/lib/ ;; esac

FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential clang lld llvm pkg-config python3 curl ca-certificates git \
      libgtk-4-dev libadwaita-1-dev gir1.2-gtk-4.0 gir1.2-adw-1 libwebkitgtk-6.0-dev gobject-introspection libgirepository1.0-dev \
      xvfb xauth dbus-x11 libgl1-mesa-dri fonts-dejavu-core valgrind \
    && rm -rf /var/lib/apt/lists/*
COPY --from=blood /out/ /
ENV PATH="/root/.blood/bin:${PATH}" BLOOD_CALLS=off
WORKDIR /work
