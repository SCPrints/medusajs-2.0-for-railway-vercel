# Built in stages. The image that runs holds only what the server needs: the
# compiled app, its production packages, the database certificate and fonts.
# No compilers and no dev packages (the old single-stage image carried both,
# ~1.9 GB more on disk). The production packages are their own layer, cached
# until package.json, the lockfile or a patch changes, so a deploy that only
# changes our code pushes and pulls a few MB instead of 1.3 GB.

FROM node:24-slim AS base
# Must match packageManager in package.json
RUN npm install -g pnpm@10.34.10

# Production packages, installed where they run: pnpm's .bin launchers hold
# absolute paths (NODE_PATH), and the medusa CLI fails without them, so they
# can't be installed elsewhere and moved. medusa build copies package.json
# unchanged, so this is the install postBuild.js used to run after every build.
FROM base AS prod-deps
WORKDIR /app/.medusa/server
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --prod --frozen-lockfile

# Every package, then the build.
FROM base AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --frozen-lockfile
COPY . .

# medusa build requires these env vars to be set; placeholders are fine
# (no DB connection or real auth happens during build).
# BACKEND_PUBLIC_URL is baked into the admin SPA — it must be the real public URL,
# otherwise the admin tries to call http://localhost:9000 from the browser.
# A build arg so staging (fly.staging.toml) can bake in its own URL; the default
# is production, so `fly deploy` with fly.toml builds exactly as before.
ARG BACKEND_PUBLIC_URL=https://api.scprints.com.au
ENV DATABASE_URL=postgresql://x:x@localhost:5432/x \
    JWT_SECRET=build-placeholder \
    COOKIE_SECRET=build-placeholder \
    BACKEND_PUBLIC_URL=${BACKEND_PUBLIC_URL}

# The admin (Vite) build sits right at Node's default ~2 GB heap and OOMs
# intermittently; build-step only, the runtime is unaffected.
# SKIP_SERVER_INSTALL: the packages come from the prod-deps stage instead.
# Not `medusa build --bundle`: tried 6 Dec 2026, it boots in 1.6 s instead of
# 6.3 s, but building it can use all 8 GB of Fly's builder (admin build and
# backend bundling run side by side), which froze the builder twice. See
# Docs/reference/medusa-upgrade.md before trying it again.
RUN NODE_OPTIONS=--max-old-space-size=4096 SKIP_SERVER_INSTALL=1 pnpm build

# The image that runs.
FROM node:24-slim
# sharp ships its own libvips. These are the fonts the old image had (they came
# in with libvips-dev), kept so anything sharp draws text with looks the same.
RUN apt-get update && apt-get install -y --no-install-recommends \
    fontconfig \
    fonts-dejavu-core \
    fonts-droid-fallback \
    fonts-noto-mono \
    fonts-urw-base35 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# The Studio's text fonts. Customer text reaches the render service as live SVG
# text naming its font, and a font fontconfig can't find is silently drawn in
# DejaVu Sans: order #171's "Pacifico" printed as plain sans. Keep in step with
# the Studio's font picker (pnpm check-sync checks it).
COPY fonts/studio/ /usr/share/fonts/truetype/sc-studio/
COPY fonts/check-studio-fonts.cjs /usr/local/lib/check-studio-fonts.cjs
RUN fc-cache -f
# NODE_EXTRA_CA_CERTS in fly.toml points here.
COPY certs/ ./certs/
COPY --from=prod-deps /app/.medusa/server/node_modules ./.medusa/server/node_modules
COPY --from=build /app/.medusa/server ./.medusa/server

# Smoke test of the image as it will run, so a broken image fails the build
# instead of the deploy: every native module finds its system libraries (there
# are no compilers or libvips-dev here), no server file imports through the
# tsconfig "src" alias (lib/..., utils/...: nothing resolves it here, there is
# no ts-node or tsconfig-paths), the config loads, sharp loads, and the medusa
# launcher finds Medusa, and sharp draws every Studio font as itself. Musl
# (Alpine) builds are skipped: pnpm installs them beside the glibc ones, and
# Node never loads them on this Debian image.
RUN cd .medusa/server \
    && ! find node_modules -name '*.node' ! -path '*musl*' -exec ldd {} + | grep 'not found' \
    && for d in $(ls src); do ! grep -rqE "require\(\"$d/" src medusa-config.js || { echo "src alias import \"$d/...\": use a relative path"; exit 1; }; done \
    && DATABASE_URL=postgresql://x:x@localhost:5432/x JWT_SECRET=x COOKIE_SECRET=x NODE_PATH=node_modules/.pnpm/node_modules node -e "require('./medusa-config.js')" \
    && node -e "require('sharp')({create:{width:8,height:8,channels:3,background:'#000'}}).png().toBuffer().then(b=>console.log('sharp ok', b.length))" \
    && node /usr/local/lib/check-studio-fonts.cjs /usr/share/fonts/truetype/sc-studio \
    && node_modules/.bin/medusa --version

EXPOSE 9000

# `pnpm start` without the wrappers: the launcher execs node, so one process
# (pnpm + npx held ~100 MB) and Fly's stop signal reaches Medusa directly.
# WORKDIR stays /app: fly.toml's release_command does `cd .medusa/server`.
CMD ["sh", "-c", "cd .medusa/server && exec node_modules/.bin/medusa start"]
