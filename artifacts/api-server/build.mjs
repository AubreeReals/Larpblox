import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { readFile, rm } from "node:fs/promises";

// Plugins (e.g. 'esbuild-plugin-pino') may use `require` to resolve dependencies
globalThis.require = createRequire(import.meta.url);

const artifactDir = path.dirname(fileURLToPath(import.meta.url));

async function buildAll() {
  const distDir = path.resolve(artifactDir, "dist");
  await rm(distDir, { recursive: true, force: true });

  await esbuild({
    entryPoints: [path.resolve(artifactDir, "src/index.ts")],
    platform: "node",
    bundle: true,
    format: "esm",
    outdir: distDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    external: [
      "*.node", "sharp", "better-sqlite3", "sqlite3", "canvas",
      "bcrypt", "argon2", "fsevents", "re2", "farmhash",
      "xxhash-addon", "bufferutil", "utf-8-validate", "ssh2",
      "cpu-features", "dtrace-provider", "isolated-vm", "lightningcss",
      "pg-native", "oracledb", "mongodb-client-encryption",
      "nodemailer", "handlebars", "knex", "typeorm", "protobufjs",
      "onnxruntime-node", "@tensorflow/*", "@prisma/client",
      "@mikro-orm/*", "@grpc/*", "@swc/*", "@aws-sdk/*",
      "@azure/*", "@opentelemetry/*", "@google-cloud/*", "@google/*",
      "googleapis", "firebase-admin", "@parcel/watcher",
      "@sentry/profiling-node", "@tree-sitter/*", "aws-sdk",
      "classic-level", "dd-trace", "ffi-napi", "grpc", "hiredis",
      "kerberos", "leveldown", "miniflare", "mysql2", "newrelic",
      "odbc", "piscina", "realm", "ref-napi", "rocksdb",
      "sass-embedded", "sequelize", "serialport", "snappy",
      "tinypool", "usb", "workerd", "wrangler", "zeromq",
      "zeromq-prebuilt", "playwright", "puppeteer", "puppeteer-core",
      "electron",
    ],
    sourcemap: "linked",
    plugins: [
      esbuildPluginPino({ transports: ["pino-pretty"] }),
    ],
    banner: {
      js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
`,
    },
  });

  // Check that the current catalog source and compiled API agree.
  const bundlePath = path.resolve(distDir, "index.mjs");
  const bundle = await readFile(bundlePath, "utf8");
  const catalogSourcePath = path.resolve(
    artifactDir,
    "../../lib/catalog/src/items.ts"
  );
  const catalogSource = await readFile(catalogSourcePath, "utf8");
  const catalogItemIds = [
    ...catalogSource.matchAll(/item\(\s*"([^"]+)"/g),
  ].map((match) => match[1]);

  const requiredUpdate16Ids = [
    "head-pill", "head-sphere", "headless-head", "head-big",
    "head-peabrain", "head-rhombid", "hat-nurse", "hat-cat-ears",
    "hat-apple", "hat-hunter-snow-cap", "hat-chessboard",
    "hat-winter-cap", "hat-propeller", "hat-teapot",
    "back-angel-wings", "back-flandre-wings",
    "back-double-shotgun", "back-royal-cape", "back-skateboard",
    "back-grey-block", "back-mini-me", "death-ragdoll",
    "death-fade-out", "death-explosion", "death-solidification",
    "death-ascension", "death-minecraft",
  ];

  const sourceMissingUpdateIds = requiredUpdate16Ids.filter(
    (id) => !catalogSource.includes(`"${id}"`)
  );

  if (sourceMissingUpdateIds.length > 0) {
    throw new Error(
      `The installed catalog source is missing Update 1.6 items: ${sourceMissingUpdateIds.join(", ")}. ` +
      "Copy the latest lib/catalog/src/items.ts before starting the API."
    );
  }

  const missingCatalogIds = [
    ...new Set([...catalogItemIds, ...requiredUpdate16Ids]),
  ].filter((id) => !bundle.includes(id));

  if (missingCatalogIds.length > 0) {
    throw new Error(
      `Catalog IDs are missing from the API bundle: ${missingCatalogIds.join(", ")}. ` +
      "Rebuild the API from the current lib/catalog/src/items.ts before starting it."
    );
  }

  const requiredRoutes = [
    "/catalog/state",
    "/catalog/purchase",
    "/catalog/equip",
    "/presence/heartbeat",
    "/friends/presence",
  ];

  const missingRoutes = requiredRoutes.filter(
    (route) => !bundle.includes(route)
  );

  if (missingRoutes.length > 0) {
    throw new Error(
      `Required API routes are missing from the API bundle: ${missingRoutes.join(", ")}. Check route registration and workspace dependencies.`
    );
  }

  console.info(
    `[build] Verified ${catalogItemIds.length} catalog IDs plus required Update 1.6 IDs, Catalog purchase/equip, and friends-presence routes.`
  );
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});