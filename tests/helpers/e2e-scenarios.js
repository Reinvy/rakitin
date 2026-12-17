"use strict";

/**
 * Shared E2E scenario suite (framework-agnostic).
 *
 * Every scenario creates its own sandbox via `withSandbox` and cleans it up in
 * `finally`. Jest (`tests/e2e/real-project.test.js`) and the standalone
 * `tests/scripts/test-real-project.js` execute this exact same array.
 */

const assert = require("assert/strict");
const fs = require("fs");
const path = require("path");

const h = require("./e2e-harness");

const FIXTURE_PLUGIN = path.resolve(__dirname, "../fixtures/plugins/demo-plugin.js");
const REPO_SCHEMA = JSON.parse(
  fs.readFileSync(path.resolve(h.REPO_ROOT, "rakitin.schema.json"), "utf8")
);
const PLAN_OPS = ["create", "overwrite", "mkdir", "install"];

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), "utf8");
}

function exists(dir, rel) {
  return fs.existsSync(path.join(dir, rel));
}

function write(dir, rel, content) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function copyPlugin(dir, name = "demo-plugin.js") {
  const targetDir = path.join(dir, "plugins");
  fs.mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, name);
  fs.copyFileSync(FIXTURE_PLUGIN, target);
  return target;
}

function assertSchemaValidConfig(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.equal(raw.version, 3, "config version must be 3");
  const allowed = new Set(Object.keys(REPO_SCHEMA.properties));
  for (const key of Object.keys(raw)) {
    assert.ok(allowed.has(key), `unknown config key ${key}`);
  }
  if (raw.plugins !== undefined) {
    assert.ok(Array.isArray(raw.plugins));
    for (const entry of raw.plugins) assert.equal(typeof entry, "string");
  }
  return raw;
}

function runDoctorInspect(dir, options = {}) {
  const res = h.runCli(dir, ["doctor", "--json"], options);
  const envelope = h.parseEnvelope(res);
  return { res, envelope };
}

const SCENARIOS = [
  {
    id: "cli-basics",
    name: "CLI basics, catalog, info/doctor and human-mode smoke",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(sandbox, { name: "basic-app" });

        const version = h.runCli(dir, ["--cli-version"]);
        assert.equal(version.status, 0);
        assert.equal(version.stdout.trim(), h.PKG_VERSION);

        const versionJson = h.runJson(dir, ["--cli-version"]);
        assert.equal(versionJson.envelope.data.version, h.PKG_VERSION);
        assert.equal(versionJson.envelope.message, h.PKG_VERSION);

        const bare = h.runCli(dir, []);
        assert.equal(bare.status, 0);
        for (const hint of [
          "rakitin init",
          "rakitin add module",
          "rakitin integrate",
          "rakitin doctor",
        ]) {
          assert.ok(bare.stdout.includes(hint), `bare summary should mention ${hint}`);
        }

        const list = h.runJson(dir, ["list"]);
        const catalog = list.envelope.data.catalog;
        for (const command of [
          "init",
          "config",
          "add module",
          "recipe",
          "integrate",
          "plugin",
          "info",
          "doctor",
          "list",
        ]) {
          assert.ok(
            catalog.some((entry) => entry.command === command),
            `catalog should include ${command}`
          );
        }
        assert.ok(catalog.some((entry) => entry.command === "plugin add"));
        assert.ok(catalog.some((entry) => entry.command === "add middleware"));

        const info = h.runJson(dir, ["info"]);
        assert.equal(info.envelope.data.summary.packageName, "basic-app");
        assert.equal(info.envelope.data.summary.root, dir);

        const doctor = h.runJson(dir, ["doctor"]);
        assert.ok(doctor.envelope.data.checks.length > 0);
        assert.equal(typeof doctor.envelope.data.summary.ok, "number");

        // Human-mode smoke across the core commands.
        const human = [
          [["init", "--orm", "none", "--yes"], "Preset"],
          [["add", "module", "user", "--arch", "simple", "--orm", "none", "--yes", "--no-auto-integrate"], "user"],
          [["add", "middleware", "auth"], "auth"],
          [["add", "config", "jwt"], "jwt"],
          [["add", "util", "custom", "--custom-name", "slug"], "slug"],
          [["config", "list"], "Konfigurasi"],
          [["config", "set", "autoIntegrateRouter", "false"], "Konfigurasi"],
          [["integrate"], "Router"],
          [["info"], "rakitin"],
          [["list"], "add module"],
          [["doctor"], "doctor"],
          [["plugin", "list"], "plugin"],
        ];
        for (const [args, needle] of human) {
          const res = h.runCli(dir, args);
          assert.equal(res.status, 0, `human CLI failed: ${args.join(" ")}\n${res.stderr}`);
          assert.ok(!res.stdout.trim().startsWith("{"), `human output must not be JSON: ${args.join(" ")}`);
          assert.ok(
            `${res.stdout}\n${res.stderr}`.toLowerCase().includes(needle.toLowerCase()),
            `human output for ${args.join(" ")} should contain ${needle}`
          );
        }
      });
    },
  },

  {
    id: "json-strict",
    name: "Strict yargs, JSON env mode and envelope-safe failures",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(sandbox);

        h.runJson(dir, ["init", "--orm", "none", "--yes"]);
        // Second init warns about existing config; env-only JSON must stay pure.
        const envInit = h.runEnvJson(dir, ["init", "--orm", "none", "--yes"]);
        assert.equal(envInit.envelope.data.reused, true);
        assert.ok(envInit.envelope.nextSteps.length > 0);

        const human = h.runCli(dir, ["info"], { env: { RAKITIN_JSON: "0" } });
        assert.equal(human.status, 0);
        assert.throws(() => JSON.parse(human.stdout));
        assert.ok(human.stdout.includes("rakitin"));

        const before = h.snapshotTree(dir);
        const badOrm = h.runJsonError(dir, ["add", "module", "x", "--orm", "mysql", "--yes"]);
        assert.match(badOrm.envelope.error, /ORM tidak dikenal: "mysql"\. Pilihan:/);
        assert.deepEqual(h.snapshotTree(dir), before);

        const missingAdd = h.runJsonError(dir, ["add"]);
        assert.match(missingAdd.envelope.error, /Jenis generator wajib ada\. Contoh:/);
        const missingRecipe = h.runJsonError(dir, ["recipe"]);
        assert.match(missingRecipe.envelope.error, /Nama recipe wajib ada\. Pilihan: auth, swagger, test, docker\./);
        const missingPlugin = h.runJsonError(dir, ["plugin"]);
        assert.match(missingPlugin.envelope.error, /Aksi plugin wajib ada\. Pilihan: list, add, remove, info\./);
        assert.deepEqual(h.snapshotTree(dir), before);

        const badFlag = h.runJsonError(dir, ["add", "module", "user", "--dryrun", "--yes"]);
        assert.match(badFlag.envelope.error, /Unknown argument: dryrun/);
        assert.deepEqual(h.snapshotTree(dir), before);

        const badArch = h.runJsonError(dir, ["add", "module", "user", "--arch", "hexagonal"]);
        assert.match(badArch.envelope.error, /Arsitektur tidak dikenal: "hexagonal"\. Pilihan: simple, modular\./);
        const badPm = h.runJsonError(dir, ["add", "module", "user", "--pm", "cargo"]);
        assert.match(badPm.envelope.error, /Package manager tidak dikenal: "cargo"\. Pilihan: npm, pnpm, yarn, bun\./);
        const badPreset = h.runJsonError(dir, ["add", "module", "user", "--preset", "ultimate"]);
        assert.match(badPreset.envelope.error, /Preset tidak dikenal: "ultimate"\. Pilih salah satu: basic, intermediate, advanced\./);
        assert.deepEqual(h.snapshotTree(dir), before);

        // Env-only JSON on parse/validation failure too.
        const envFailure = h.runCli(dir, ["add"], { env: { RAKITIN_JSON: "1" } });
        assert.equal(envFailure.status, 1);
        const envEnvelope = h.parseEnvelope(envFailure);
        assert.equal(envEnvelope.ok, false);
        assert.match(envEnvelope.error, /Jenis generator wajib ada/);

        // Unknown command still reports a JSON failure.
        const unknown = h.runCli(dir, ["wat", "--json"]);
        assert.equal(unknown.status, 1);
        const unknownEnvelope = h.parseEnvelope(unknown);
        assert.equal(unknownEnvelope.ok, false);
        assert.match(unknownEnvelope.error, /Command tidak dikenal|Unknown argument/);
      });
    },
  },

  {
    id: "init-matrix",
    name: "init presets, ORMs, config reuse/force/overwrite, --cwd and Express flows",
    async run() {
      await h.withSandbox(async (sandbox) => {
        // Presets
        for (const preset of ["basic", "intermediate", "advanced"]) {
          const dir = h.makeProject(path.join(sandbox, `preset-${preset}`));
          const res = h.runJson(dir, ["init", "--preset", preset, "--orm", "none", "--yes"]);
          const config = JSON.parse(read(dir, ".rakitinrc.json"));
          assert.equal(config.version, 3);
          assert.equal(config.$schema, REPO_SCHEMA.$id);
          assert.equal(config.preset, preset);
          assert.equal(config.orm, "none");
          assert.equal(config.generateValidationLayer, preset !== "basic");
          assert.equal(config.generateTestFiles, preset === "advanced");
          assert.equal(res.envelope.data.preset, preset);
          h.assertAllJsSyntax(dir);
        }

        // Every ORM value: artifacts, env markers, syntax, doctor.
        const ormExpectations = {
          none: [],
          prisma: [
            "prisma/schema/base.prisma",
            "prisma.config.js",
            "app/shared/config/db.js",
            ".env.example",
          ],
          sequelize: ["app/shared/config/database.js", ".env.example"],
          mongoose: ["app/shared/config/db.js", ".env.example"],
          typeorm: ["app/shared/config/data-source.js", ".env.example"],
        };
        const envMarkers = {
          prisma: "# PRISMA",
          sequelize: "# SEQUELIZE",
          mongoose: "# MONGOOSE",
          typeorm: "# TYPEORM",
        };
        for (const orm of ["none", "prisma", "sequelize", "mongoose", "typeorm"]) {
          const dir = h.makeProject(path.join(sandbox, `orm-${orm}`));
          const res = h.runJson(dir, ["init", "--orm", orm, "--yes"]);
          assert.equal(res.envelope.data.orm, orm);
          const config = JSON.parse(read(dir, ".rakitinrc.json"));
          assert.equal(config.orm, orm);
          assert.ok(exists(dir, "app/routes/index.js"));
          for (const rel of ormExpectations[orm]) {
            assert.ok(exists(dir, rel), `${orm}: expected ${rel}`);
            assert.ok(
              res.envelope.created.includes(rel) || res.envelope.skipped.includes(rel),
              `${orm}: ${rel} should be reported`
            );
          }
          if (orm !== "none") {
            assert.ok(read(dir, ".env.example").includes(envMarkers[orm]));
          }
          h.assertAllJsSyntax(dir);
          const doctor = h.runJson(dir, ["doctor"]);
          assert.equal(doctor.envelope.ok, true);
        }

        // Config reuse + warning env JSON (already exercised) and force backup preserves plugins.
        const reuseDir = h.makeProject(path.join(sandbox, "reuse"));
        h.runJson(reuseDir, ["init", "--orm", "none", "--yes"]);
        const configPath = path.join(reuseDir, ".rakitinrc.json");
        const configWithPlugins = JSON.parse(fs.readFileSync(configPath, "utf8"));
        configWithPlugins.plugins = ["./plugins/keep.js"];
        fs.writeFileSync(configPath, `${JSON.stringify(configWithPlugins, null, 2)}\n`);
        const configBefore = fs.readFileSync(configPath, "utf8");
        const reused = h.runJson(reuseDir, ["init", "--orm", "none", "--yes"]);
        assert.equal(reused.envelope.data.reused, true);
        assert.ok(reused.envelope.skipped.includes(".rakitinrc.json"));
        assert.equal(fs.readFileSync(configPath, "utf8"), configBefore);

        const forced = h.runJson(reuseDir, ["init", "--orm", "none", "--yes", "--force"]);
        assert.ok(forced.envelope.created.includes(".rakitinrc.json"));
        assert.ok(exists(reuseDir, ".rakitinrc.json.bak"));
        assert.equal(read(reuseDir, ".rakitinrc.json.bak"), configBefore);
        assert.deepEqual(JSON.parse(read(reuseDir, ".rakitinrc.json")).plugins, ["./plugins/keep.js"]);

        // Reuse existing config + --express suggests --force --express.
        const reuseNoExpress = h.makeProject(path.join(sandbox, "reuse-no-express"), {
          express: false,
        });
        h.runJson(reuseNoExpress, ["init", "--orm", "none", "--yes"]);
        const expressReuse = h.runJson(reuseNoExpress, [
          "init",
          "--express",
          "--orm",
          "none",
          "--yes",
        ]);
        assert.equal(expressReuse.envelope.data.reused, true);
        assert.ok(
          expressReuse.envelope.nextSteps.join(" ").includes("init --force --express")
        );
        assert.equal(exists(reuseNoExpress, "app.js"), false);

        // --overwrite rewrites an existing base router with .bak.
        const overwriteDir = h.makeProject(path.join(sandbox, "overwrite-router"));
        write(overwriteDir, "app/routes/index.js", "// custom router\n");
        const overwrite = h.runJson(overwriteDir, [
          "init",
          "--orm",
          "none",
          "--yes",
          "--overwrite",
        ]);
        assert.ok(overwrite.envelope.created.includes("app/routes/index.js"));
        assert.equal(read(overwriteDir, "app/routes/index.js.bak"), "// custom router\n");
        assert.ok(read(overwriteDir, "app/routes/index.js").includes("rakitin:routes:start"));

        // --cwd and --cwd= write only the target project.
        const target = h.makeProject(path.join(sandbox, "cwd-target"));
        const outer = path.join(sandbox, "cwd-outer");
        fs.mkdirSync(outer, { recursive: true });
        const cwdInfo = h.runJson(target, ["info", "--cwd", target], { cwd: outer });
        assert.equal(cwdInfo.envelope.data.summary.root, target);
        const cwdInit = h.runJson(target, [
          "init",
          "--orm",
          "none",
          "--yes",
          "--cwd",
          target,
        ], { cwd: outer });
        assert.ok(cwdInit.envelope.created.includes(".rakitinrc.json"));
        assert.ok(exists(target, ".rakitinrc.json"));
        assert.deepEqual(h.listFiles(outer), []);

        const target2 = h.makeProject(path.join(sandbox, "cwd-target-inline"));
        const cwdInline = h.runJson(target2, [
          "init",
          "--orm",
          "none",
          "--yes",
          `--cwd=${target2}`,
        ], { cwd: outer });
        assert.ok(cwdInline.envelope.created.includes(".rakitinrc.json"));
        assert.ok(exists(target2, "app/routes/index.js"));
        assert.deepEqual(h.listFiles(outer), []);

        // --express --dry-run keeps the tree identical and records an install plan.
        const dryExpress = h.makeProject(path.join(sandbox, "dry-express"), {
          express: false,
        });
        const dryBefore = h.snapshotTree(dryExpress);
        const dryExpressResult = h.runJson(dryExpress, [
          "init",
          "--express",
          "--orm",
          "none",
          "--yes",
          "--dry-run",
        ]);
        assert.deepEqual(h.snapshotTree(dryExpress), dryBefore);
        assert.ok(
          dryExpressResult.envelope.plan.some(
            (entry) =>
              entry.op === "install" &&
              entry.path.includes("express-generator") &&
              entry.path.includes("--no-view")
          ),
          "express-generator install plan expected"
        );

        // Real --express with fake npx/npm shims preserves user files and merges metadata.
        const expressDir = h.makeProject(path.join(sandbox, "real-express"), {
          express: false,
          deps: { "custom-dep": "^1.0.0" },
          scripts: { test: "echo custom-test" },
        });
        write(expressDir, "public/README.txt", "user public file\n");
        const fake = h.createFakePms({
          binDir: path.join(sandbox, "fake-bin-express"),
          scaffold: true,
        });
        const expressResult = h.runJson(
          expressDir,
          ["init", "--express", "--orm", "none", "--yes"],
          { noInstall: false, env: fake.env }
        );
        assert.equal(expressResult.envelope.data.expressGenerated, true);
        assert.ok(exists(expressDir, "app.js"));
        assert.ok(read(expressDir, "app.js").includes("require('./app/routes')"));
        assert.ok(read(expressDir, "app.js").includes("app.use('/api'"));
        assert.equal(read(expressDir, "public/README.txt"), "user public file\n");
        const mergedPkg = JSON.parse(read(expressDir, "package.json"));
        assert.equal(mergedPkg.dependencies["custom-dep"], "^1.0.0");
        assert.equal(mergedPkg.dependencies.express, "~4.16.1");
        assert.equal(mergedPkg.scripts.test, "echo custom-test");
        assert.equal(mergedPkg.scripts.start, "node ./bin/www");
        const expressLog = fake.readLog();
        assert.ok(expressLog.includes("npx --yes express-generator --no-view"));
        assert.ok(expressLog.includes("npm install"));
        h.assertAllJsSyntax(expressDir);

        // Existing Express skips npx and never modifies existing app.js.
        const existingDir = h.makeProject(path.join(sandbox, "existing-express"), {
          deps: { express: "^4.19.2" },
        });
        write(existingDir, "app.js", "module.exports = app;\n");
        const fakeSkip = h.createFakePms({
          binDir: path.join(sandbox, "fake-bin-skip"),
          scaffold: true,
        });
        const existingResult = h.runJson(
          existingDir,
          ["init", "--express", "--orm", "none", "--yes"],
          { noInstall: false, env: fakeSkip.env }
        );
        assert.equal(existingResult.envelope.data.expressGenerated, false);
        assert.equal(read(existingDir, "app.js"), "module.exports = app;\n");
        assert.ok(!fakeSkip.readLog().includes("npx "));

        // Plain init never mutates an existing app.js.
        const plainDir = h.makeProject(path.join(sandbox, "plain-appjs"));
        write(plainDir, "app.js", "module.exports = app;\n");
        h.runJson(plainDir, ["init", "--orm", "none", "--yes"]);
        assert.equal(read(plainDir, "app.js"), "module.exports = app;\n");
      });
    },
  },

  {
    id: "module-matrix",
    name: "add module architectures, ORMs, templates, tests, validation, overwrite and Prisma guards",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(path.join(sandbox, "modules"));
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);

        const modular = h.runJson(dir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        h.assertCreatedExist(dir, modular.envelope.created);
        for (const rel of [
          "app/modules/user/controllers/user.controller.js",
          "app/modules/user/services/user.service.js",
          "app/modules/user/routes/user.router.js",
          "app/modules/user/models/user.model.js",
        ]) {
          assert.ok(modular.envelope.created.includes(rel), `missing created ${rel}`);
        }
        assert.equal(modular.envelope.data.validation, false);
        assert.ok(
          read(dir, "app/routes/index.js").includes(
            "router.use('/user', userRouter);"
          )
        );

        const simple = h.runJson(dir, [
          "add",
          "module",
          "product",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        assert.ok(simple.envelope.created.includes("app/modules/product/product.router.js"));
        assert.ok(!read(dir, "app/routes/index.js").includes("productRouter"));
        assert.ok(simple.envelope.nextSteps.join(" ").includes("rakitin integrate"));
        h.runJson(dir, ["integrate"]);
        assert.ok(read(dir, "app/routes/index.js").includes("router.use('/product'"));
        h.assertAllJsSyntax(dir);

        // ORM module artifact matrix (fresh projects so shared files don't clash).
        const ormChecks = {
          prisma: ["prisma/schema/mod-prisma.prisma", "prisma/schema/base.prisma", ".env.example"],
          sequelize: [
            "app/modules/mod-sequelize/models/mod-sequelize.model.js",
            "app/shared/config/database.js",
            ".env.example",
          ],
          mongoose: [
            "app/modules/mod-mongoose/models/mod-mongoose.model.js",
            "app/shared/config/db.js",
            ".env.example",
          ],
          typeorm: [
            "app/modules/mod-typeorm/entities/mod-typeorm.entity.js",
            "app/shared/config/data-source.js",
            ".env.example",
          ],
        };
        const envMarkers = {
          prisma: "# PRISMA",
          sequelize: "# SEQUELIZE",
          mongoose: "# MONGOOSE",
          typeorm: "# TYPEORM",
        };
        for (const orm of ["prisma", "sequelize", "mongoose", "typeorm"]) {
          const ormDir = h.makeProject(path.join(sandbox, `module-${orm}`));
          const moduleName = `mod-${orm}`;
          const res = h.runJson(ormDir, [
            "add",
            "module",
            moduleName,
            "--arch",
            "modular",
            "--orm",
            orm,
            "--yes",
            "--no-auto-integrate",
          ]);
          for (const rel of ormChecks[orm]) {
            assert.ok(exists(ormDir, rel), `${orm}: expected ${rel}`);
          }
          assert.ok(read(ormDir, ".env.example").includes(envMarkers[orm]));
          h.assertAllJsSyntax(ormDir);
          if (orm === "prisma") {
            assert.ok(res.envelope.data.validation === true);
          }
        }

        // Templates: readonly, graphql, realtime.
        const report = h.runJson(dir, [
          "add",
          "module",
          "report",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "readonly",
          "--with-validation",
          "--yes",
        ]);
        assert.equal(report.envelope.data.validation, false);
        assert.ok(
          !read(dir, "app/modules/report/controllers/report.controller.js").includes(
            "exports.create"
          )
        );
        assert.ok(
          !read(dir, "app/modules/report/routes/report.router.js").includes("validateBody")
        );

        h.runJson(dir, [
          "add",
          "module",
          "gql-mod",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "graphql",
          "--yes",
        ]);
        assert.ok(exists(dir, "app/graphql/schema.graphql"));
        assert.ok(read(dir, "app/graphql/schema.graphql").includes("# rakitin:module:gql-mod"));

        h.runJson(dir, [
          "add",
          "module",
          "chat",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "realtime",
          "--yes",
        ]);
        assert.ok(exists(dir, "app/ws/handlers/chat.handler.js"));
        h.assertAllJsSyntax(dir);

        // --with-tests writes Jest infra + test file.
        const audit = h.runJson(dir, [
          "add",
          "module",
          "audit",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--with-tests",
          "--yes",
          "--no-auto-integrate",
        ]);
        for (const rel of [
          "jest.config.js",
          "tests/setup.js",
          "tests/modules/audit.test.js",
        ]) {
          assert.ok(audit.envelope.created.includes(rel), `with-tests missing ${rel}`);
        }
        const testSource = read(dir, "tests/modules/audit.test.js");
        assert.ok(testSource.includes('process.env.RUN_HTTP_TESTS === "1"'));
        assert.ok(testSource.includes('process.env.SKIP_HTTP_TESTS !== "1"'));

        // --with-validation runtime probe.
        const valDir = h.makeProject(path.join(sandbox, "validation-runtime"));
        h.runJson(valDir, ["init", "--orm", "none", "--yes"]);
        const valModule = h.runJson(valDir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--with-validation",
          "--yes",
        ]);
        assert.equal(valModule.envelope.data.validation, true);
        assert.ok(valModule.envelope.created.includes("app/shared/validators/user.validator.js"));
        const userRouter = read(valDir, "app/modules/user/routes/user.router.js");
        assert.ok(userRouter.includes("validateBody(userCreateSchema), controller.create"));
        assert.ok(userRouter.includes("validateBody(userUpdateSchema), controller.update"));
        const unlinkVal = h.linkRepoNodeModules(valDir);
        try {
          const probe = h.runNodeProbe(
            valDir,
            `
            const express = require("express");
            const request = require("supertest");
            const app = express();
            app.use(express.json());
            app.use("/api", require("./app/routes"));
            (async () => {
              const missing = await request(app).post("/api/user").send({});
              const created = await request(app).post("/api/user").send({ name: "Ada" });
              const id = created.body && created.body.data && created.body.data.id;
              const partial = await request(app).put("/api/user/" + id).send({ name: "Ada Updated" });
              const invalid = await request(app).put("/api/user/" + id).send({ name: { bad: true } });
              process.stdout.write(JSON.stringify({
                missingStatus: missing.status,
                missingMessage: missing.body && missing.body.message,
                createdStatus: created.status,
                createdName: created.body && created.body.data && created.body.data.name,
                partialStatus: partial.status,
                partialName: partial.body && partial.body.data && partial.body.data.name,
                invalidStatus: invalid.status,
                invalidData: invalid.body && invalid.body.data,
              }));
            })().catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(probe.missingStatus, 400);
          assert.ok(probe.missingMessage);
          assert.equal(probe.createdStatus, 201);
          assert.equal(probe.createdName, "Ada");
          assert.equal(probe.partialStatus, 200);
          assert.equal(probe.partialName, "Ada Updated");
          assert.equal(probe.invalidStatus, 400);
          assert.equal(probe.invalidData, null);
        } finally {
          unlinkVal();
        }

        // Invalid Prisma module names fail before writing anything.
        const prismaGuardDir = h.makeProject(path.join(sandbox, "prisma-guard"));
        h.runJson(prismaGuardDir, ["init", "--orm", "none", "--yes"]);
        const beforeGuard = h.snapshotTree(prismaGuardDir);
        for (const badName of ["123abc", "class"]) {
          const failed = h.runJsonError(prismaGuardDir, [
            "add",
            "module",
            badName,
            "--arch",
            "modular",
            "--orm",
            "prisma",
            "--yes",
          ]);
          assert.match(failed.envelope.error, /tidak didukung untuk ORM Prisma/);
        }
        assert.deepEqual(h.snapshotTree(prismaGuardDir), beforeGuard);

        // --overwrite backups and rerun skips.
        const owDir = h.makeProject(path.join(sandbox, "module-overwrite"));
        h.runJson(owDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(owDir, [
          "add",
          "module",
          "item",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
        ]);
        const controllerRel = "app/modules/item/item.controller.js";
        const original = read(owDir, controllerRel);
        write(owDir, controllerRel, "// custom controller\n");
        const rerun = h.runJson(owDir, [
          "add",
          "module",
          "item",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
        ]);
        assert.deepEqual(rerun.envelope.created, []);
        assert.ok(rerun.envelope.skipped.includes(controllerRel));
        assert.equal(read(owDir, controllerRel), "// custom controller\n");
        const overwritten = h.runJson(owDir, [
          "add",
          "module",
          "item",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
          "--overwrite",
        ]);
        assert.ok(overwritten.envelope.created.includes(controllerRel));
        assert.equal(read(owDir, `${controllerRel}.bak`), "// custom controller\n");
        assert.equal(read(owDir, controllerRel), original);
      });
    },
  },

  {
    id: "dry-run-matrix",
    name: "Dry-run matrix leaves every directory/file byte-identical and spawns no installs",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(sandbox, { deps: { sequelize: "^6.0.0" } });
        copyPlugin(dir);
        write(dir, "app.js", "module.exports = app;\n");
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);
        h.runJson(dir, [
          "add",
          "module",
          "item",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        h.runJson(dir, ["add", "middleware", "auth"]);
        h.runJson(dir, ["add", "config", "jwt"]);
        // Pre-list the plugin so `plugin remove --dry-run` plans an edit.
        const configPath = path.join(dir, ".rakitinrc.json");
        const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
        config.plugins = ["./plugins/demo-plugin.js"];
        fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

        const fake = h.createFakePms({ binDir: path.join(sandbox, "fake-bin") });
        const before = h.snapshotTree(dir);
        const commands = [
          ["init", "--orm", "none", "--yes", "--force"],
          [
            "add",
            "module",
            "ghost",
            "--arch",
            "modular",
            "--orm",
            "none",
            "--yes",
            "--with-tests",
            "--with-validation",
          ],
          [
            "add",
            "module",
            "api",
            "--template",
            "graphql",
            "--with-tests",
            "--with-validation",
            "--yes",
          ],
          [
            "add",
            "module",
            "rt",
            "--template",
            "realtime",
            "--with-tests",
            "--with-validation",
            "--yes",
          ],
          ["add", "middleware", "logger"],
          ["add", "config", "redis"],
          ["add", "util", "date"],
          ["add", "endpoint", "item", "--resource", "items", "--fields", "name:string:true"],
          ["add", "validation", "extra", "--fields", "name:string"],
          ["add", "docs", "openapi-json"],
          ["add", "test", "item"],
          ["add", "graphql", "--module", "item"],
          ["add", "websocket", "--module", "item", "--path", "/realtime"],
          ["add", "demo-greeting"],
          ["recipe", "auth", "--orm", "none", "--arch", "modular"],
          ["recipe", "swagger"],
          ["recipe", "test"],
          ["recipe", "docker"],
          ["integrate", "--middleware", "auth"],
          ["config", "set", "autoIntegrateRouter", "false"],
          ["plugin", "remove", "./plugins/demo-plugin.js"],
          ["plugin", "add", "./plugins/demo-plugin.js"],
        ];

        for (const args of commands) {
          const { envelope } = h.runJson(dir, [...args, "--dry-run"], {
            noInstall: false,
            env: fake.env,
          });
          assert.ok(Array.isArray(envelope.plan), `plan missing for ${args.join(" ")}`);
          for (const entry of envelope.plan) {
            assert.ok(PLAN_OPS.includes(entry.op), `unknown plan op ${entry.op}`);
            assert.equal(typeof entry.path, "string");
          }
        }

        // The graphql+advanced dry-run plans validator, tests and router wiring.
        const plannedApi = h.runJson(
          dir,
          [
            "add",
            "module",
            "api",
            "--template",
            "graphql",
            "--with-tests",
            "--with-validation",
            "--yes",
            "--dry-run",
          ],
          { noInstall: false, env: fake.env }
        );
        const planPaths = plannedApi.envelope.plan.map((entry) => entry.path);
        assert.ok(planPaths.some((entry) => entry.endsWith("app/shared/validators/api.validator.js")));
        assert.ok(planPaths.some((entry) => entry.endsWith("app/graphql/schema.graphql")));
        assert.ok(planPaths.some((entry) => entry.endsWith("tests/modules/api.test.js")));
        assert.ok(planPaths.some((entry) => entry.endsWith("app/routes/index.js")));

        assert.deepEqual(h.snapshotTree(dir), before);
        assert.equal(fake.readLog(), "");
        assert.equal(exists(dir, "node_modules"), false);
      });
    },
  },

  {
    id: "integrate-matrix",
    name: "integrate middleware order, idempotency, backups, stale clearing, malformed markers and dry-run",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(sandbox);
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);
        h.runJson(dir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        h.runJson(dir, [
          "add",
          "module",
          "product",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        h.runJson(dir, ["add", "middleware", "auth"]);

        const routerRel = "app/routes/index.js";
        const baseRouter = read(dir, routerRel);

        const integrated = h.runJson(dir, ["integrate", "--middleware", "auth"]);
        const router = read(dir, routerRel);
        assert.ok(router.includes("router.use('/user', authMiddleware, userRouter);"));
        assert.ok(router.includes("router.use('/product', authMiddleware, productRouter);"));
        assert.ok(router.indexOf("authMiddleware, userRouter") > router.indexOf("const authMiddleware"));
        assert.equal(integrated.envelope.data.action, "markers-regenerated");
        h.assertAllJsSyntax(dir);

        // Invalid middleware name is rejected before writing.
        const badMiddleware = h.runJsonError(dir, [
          "integrate",
          "--middleware",
          "../evil",
        ]);
        assert.match(badMiddleware.envelope.error, /Nama middleware tidak valid/);
        assert.equal(read(dir, routerRel), router);

        // Repeat integrate is a full-file no-op and creates no new backup.
        const backupsBefore = fs
          .readdirSync(path.join(dir, "app/routes"))
          .filter((name) => name.startsWith("index.js.bak"))
          .sort();
        const unchanged = h.runJson(dir, ["integrate", "--middleware", "auth"]);
        assert.equal(unchanged.envelope.data.action, "unchanged");
        assert.deepEqual(unchanged.envelope.created, []);
        assert.ok(unchanged.envelope.skipped.includes(routerRel));
        assert.equal(read(dir, routerRel), router);
        assert.deepEqual(
          fs
            .readdirSync(path.join(dir, "app/routes"))
            .filter((name) => name.startsWith("index.js.bak"))
            .sort(),
          backupsBefore
        );

        // Changed wiring creates a new .bak equal to the previous router bytes.
        h.runJson(dir, [
          "add",
          "module",
          "extra",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        const previousRouter = read(dir, routerRel);
        const changed = h.runJson(dir, ["integrate", "--middleware", "auth"]);
        assert.ok(changed.envelope.created.includes(routerRel));
        const backupsAfter = fs
          .readdirSync(path.join(dir, "app/routes"))
          .filter((name) => name.startsWith("index.js.bak"))
          .sort();
        const newestBackup = backupsAfter.find((name) => !backupsBefore.includes(name));
        assert.ok(newestBackup, "expected a new backup after changed wiring");
        assert.equal(read(dir, `app/routes/${newestBackup}`), previousRouter);

        // Deleting a module removes its stale wiring on the next integrate.
        fs.rmSync(path.join(dir, "app/modules/product"), { recursive: true, force: true });
        const pruned = h.runJson(dir, ["integrate", "--middleware", "auth"]);
        assert.equal(pruned.envelope.data.action, "markers-regenerated");
        const prunedRouter = read(dir, routerRel);
        assert.ok(!prunedRouter.includes("productRouter"));
        assert.ok(prunedRouter.includes("userRouter"));
        assert.ok(prunedRouter.includes("rakitin:routes:start"));

        // Removing every module clears the managed region (action cleared).
        fs.rmSync(path.join(dir, "app/modules/user"), { recursive: true, force: true });
        fs.rmSync(path.join(dir, "app/modules/extra"), { recursive: true, force: true });
        const cleared = h.runJson(dir, ["integrate", "--middleware", "auth"]);
        assert.equal(cleared.envelope.data.action, "cleared");
        assert.match(cleared.envelope.message, /wiring modul dibersihkan/);
        const clearedRouter = read(dir, routerRel);
        assert.ok(!clearedRouter.includes("productRouter"));
        assert.ok(!clearedRouter.includes("userRouter"));
        assert.ok(clearedRouter.includes("rakitin:routes:start"));

        // Empty marker-less router remains ok:false and writes nothing.
        write(dir, routerRel, "module.exports = router;\n");
        const noMarkerRes = h.runCli(dir, ["integrate", "--json"]);
        const noMarker = h.parseEnvelope(noMarkerRes);
        assert.equal(noMarker.ok, false);
        assert.match(noMarker.message, /Tidak ada modul valid/);
        assert.equal(read(dir, routerRel), "module.exports = router;\n");

        // Malformed markers make integrate exit 1 without writing or backing up.
        const malformedDir = h.makeProject(path.join(sandbox, "malformed"));
        h.runJson(malformedDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(malformedDir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        const malformedRouter = "/* rakitin:routes:start */\nmodule.exports = router;\n";
        write(malformedDir, routerRel, malformedRouter);
        const malformed = h.runJsonError(malformedDir, ["integrate"]);
        assert.match(malformed.envelope.error, /Marker rakitin tidak valid/);
        assert.equal(read(malformedDir, routerRel), malformedRouter);
        assert.equal(exists(malformedDir, `${routerRel}.bak`), false);

        // Dry-run integrate plans the router overwrite without writing.
        const dryDir = h.makeProject(path.join(sandbox, "integrate-dry"));
        h.runJson(dryDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(dryDir, [
          "add",
          "module",
          "user",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        const dryBefore = h.snapshotTree(dryDir);
        const dry = h.runJson(dryDir, ["integrate", "--dry-run"]);
        assert.ok(
          dry.envelope.plan.some(
            (entry) => entry.op === "overwrite" && entry.path.endsWith(routerRel)
          )
        );
        assert.deepEqual(h.snapshotTree(dryDir), dryBefore);
        assert.equal(baseRouter.includes("userRouter"), false);
      });
    },
  },

  {
    id: "middleware-config-util",
    name: "Every middleware, config and util kind adds idempotently with custom naming",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(sandbox);
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);

        const middlewareKinds = ["custom", "auth", "logger", "error", "request-time"];
        for (const kind of middlewareKinds) {
          const args =
            kind === "custom"
              ? ["add", "middleware", "custom", "guard"]
              : ["add", "middleware", kind];
          const created = h.runJson(dir, args);
          const expected =
            kind === "custom"
              ? "app/shared/middlewares/guard.middleware.js"
              : `app/shared/middlewares/${kind}.middleware.js`;
          assert.ok(created.envelope.created.includes(expected), `expected ${expected}`);
          const rerun = h.runJson(dir, args);
          assert.deepEqual(rerun.envelope.created, []);
          assert.ok(rerun.envelope.skipped.includes(expected));
        }
        const badMw = h.runJsonError(dir, ["add", "middleware", "nope"]);
        assert.match(
          badMw.envelope.error,
          /Jenis middleware tidak dikenal: "nope"\. Pilihan: custom, auth, logger, error, request-time\./
        );

        const configKinds = [
          "app",
          "database",
          "jwt",
          "cors",
          "logger",
          "mailer",
          "cloud",
          "payment",
          "redis",
          "socket",
          "env",
          "custom",
        ];
        for (const kind of configKinds) {
          const args =
            kind === "custom"
              ? ["add", "config", "custom", "stripe"]
              : ["add", "config", kind];
          const created = h.runJson(dir, args);
          const expected =
            kind === "custom"
              ? "app/shared/config/stripe.config.js"
              : `app/shared/config/${kind}.config.js`;
          assert.ok(created.envelope.created.includes(expected), `expected ${expected}`);
          const rerun = h.runJson(dir, args);
          assert.deepEqual(rerun.envelope.created, []);
          assert.ok(rerun.envelope.skipped.includes(expected));
        }
        assert.ok(read(dir, "app/shared/config/database.config.js").includes("DB_PORT || 3306"));
        assert.ok(read(dir, "app/shared/config/database.config.js").includes('"mysql"'));
        assert.ok(read(dir, ".env.example").includes("DB_DIALECT=mysql"));
        assert.ok(read(dir, ".env.example").includes("# CUSTOM:STRIPE CONFIG"));
        const badCfg = h.runJsonError(dir, ["add", "config", "nope"]);
        assert.match(badCfg.envelope.error, /Jenis config tidak dikenal: "nope"/);

        const utilKinds = [
          "custom",
          "date",
          "string",
          "number",
          "array",
          "object",
          "file",
          "crypto",
          "uuid",
          "env",
          "url",
          "color",
          "math",
          "validation",
          "regex",
          "time",
        ];
        const utilRequires = {
          date: ["dayjs"],
          uuid: ["uuid"],
          env: ["dotenv"],
          file: ["node:fs"],
          crypto: ["node:crypto"],
        };
        for (const kind of utilKinds) {
          const args =
            kind === "custom"
              ? ["add", "util", "custom", "price-format"]
              : ["add", "util", kind];
          const created = h.runJson(dir, args);
          const expectedName = kind === "custom" ? "price-format" : kind;
          const expected = `app/shared/utils/${expectedName}.util.js`;
          assert.ok(created.envelope.created.includes(expected), `expected ${expected}`);
          const source = read(dir, expected);
          assert.match(source, /module\.exports\s*=/);
          const requires = [...source.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
          assert.deepEqual(
            requires.sort(),
            [...(utilRequires[kind] || [])].sort(),
            `requires for util ${kind}`
          );
          const rerun = h.runJson(dir, args);
          assert.deepEqual(rerun.envelope.created, []);
          assert.ok(rerun.envelope.skipped.includes(expected));
        }
        const badUtil = h.runJsonError(dir, ["add", "util", "nope"]);
        assert.match(badUtil.envelope.error, /Jenis util tidak dikenal: "nope"/);
        h.assertAllJsSyntax(dir);
      });
    },
  },

  {
    id: "endpoint-validation",
    name: "Endpoint validation/mounting, validation extraction/ORM parsers, Joi runtime",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(path.join(sandbox, "endpoint"));
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);
        h.runJson(dir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);

        const endpoint = h.runJson(dir, [
          "add",
          "endpoint",
          "user",
          "--resource",
          "items",
          "--fields",
          "name:string:true,price:number,active:boolean,email:email,uid:uuid,when:date",
          "--yes",
        ]);
        assert.ok(
          endpoint.envelope.created.includes("app/modules/user/resources/items.resource.js")
        );
        const moduleRouter = read(dir, "app/modules/user/routes/user.router.js");
        assert.ok(
          moduleRouter.indexOf('router.use("/items"') <
            moduleRouter.indexOf('router.get("/:id"'),
          "resource mount must precede module /:id route"
        );
        h.assertAllJsSyntax(dir);

        const unlink = h.linkRepoNodeModules(dir);
        try {
          const probe = h.runNodeProbe(
            dir,
            `
            const express = require("express");
            const request = require("supertest");
            const app = express();
            app.use(express.json());
            app.use("/api", require("./app/routes"));
            (async () => {
              const missing = await request(app).post("/api/user/items").send({});
              const invalidEmail = await request(app)
                .post("/api/user/items")
                .send({ name: "Bad", email: "not-an-email" });
              const valid = await request(app).post("/api/user/items").send({
                name: "Widget",
                price: "10",
                active: "true",
                email: "a@b.com",
                uid: "123e4567-e89b-12d3-a456-426614174000",
                when: "2024-01-01",
              });
              const list = await request(app).get("/api/user/items");
              process.stdout.write(JSON.stringify({
                missingStatus: missing.status,
                invalidStatus: invalidEmail.status,
                validStatus: valid.status,
                price: valid.body && valid.body.data && valid.body.data.price,
                active: valid.body && valid.body.data && valid.body.data.active,
                listStatus: list.status,
                listCount: list.body && list.body.data && list.body.data.items && list.body.data.items.length,
              }));
            })().catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(probe.missingStatus, 400);
          assert.equal(probe.invalidStatus, 400);
          assert.equal(probe.validStatus, 201);
          assert.equal(probe.price, 10);
          assert.equal(probe.active, true);
          assert.equal(probe.listStatus, 200);
          assert.equal(probe.listCount, 1);
        } finally {
          unlink();
        }

        h.runJson(dir, [
          "add",
          "endpoint",
          "user",
          "--resource",
          "plain",
          "--fields",
          "title:string",
          "--no-pagination",
          "--no-filtering",
          "--yes",
        ]);
        const plainSource = read(
          dir,
          "app/modules/user/resources/plain.controller.js"
        );
        assert.ok(!plainSource.includes("req.query.page"));
        assert.ok(!plainSource.includes("applyFilters("));

        const beforeBad = h.snapshotTree(dir);
        const badField = h.runJsonError(dir, [
          "add",
          "endpoint",
          "user",
          "--resource",
          "bad",
          "--fields",
          "__proto__:string",
        ]);
        assert.match(badField.envelope.error, /Nama field tidak valid/);
        assert.deepEqual(h.snapshotTree(dir), beforeBad);

        const missingEndpointModule = h.runJsonError(dir, [
          "add",
          "endpoint",
          "ghost",
          "--resource",
          "x",
          "--fields",
          "name:string",
        ]);
        assert.match(missingEndpointModule.envelope.error, /Modul "ghost" tidak ditemukan/);

        // Validation CLI: fields, common, Joi runtime.
        const validation = h.runJson(dir, [
          "add",
          "validation",
          "product",
          "--fields",
          "name:string:true,price:number",
        ]);
        assert.ok(
          validation.envelope.created.includes("app/shared/validators/product.validator.js")
        );
        assert.ok(read(dir, "app/shared/validators/product.validator.js").includes("min(1)"));

        const common = h.runJson(dir, ["add", "validation", "common"]);
        assert.ok(common.envelope.created.includes("app/shared/validators/common.validator.js"));
        const commonSource = read(dir, "app/shared/validators/common.validator.js");
        assert.ok(commonSource.includes("registerSchema"));
        assert.ok(commonSource.includes("loginSchema"));
        assert.ok(!commonSource.includes('valid("user", "admin")'));

        const missingValidation = h.runJsonError(dir, [
          "add",
          "validation",
          "--from-module",
          "ghost",
        ]);
        assert.match(
          missingValidation.envelope.error,
          /Tidak bisa membaca field dari modul "ghost"/
        );

        const unlinkJoi = h.linkRepoNodeModules(dir);
        try {
          const joiProbe = h.runNodeProbe(
            dir,
            `
            const validator = require("./app/shared/validators/product.validator");
            const missingCreate = validator.productCreateSchema.validate({});
            const okCreate = validator.productCreateSchema.validate({ name: "x" });
            const emptyUpdate = validator.productUpdateSchema.validate({});
            const partialUpdate = validator.productUpdateSchema.validate({ name: "y" });
            process.stdout.write(JSON.stringify({
              missingCreateError: Boolean(missingCreate.error),
              okCreateError: Boolean(okCreate.error),
              emptyUpdateError: Boolean(emptyUpdate.error),
              partialUpdateError: Boolean(partialUpdate.error),
              alias: validator.productSchema === validator.productCreateSchema,
            }));
            `
          );
          assert.equal(joiProbe.missingCreateError, true);
          assert.equal(joiProbe.okCreateError, false);
          assert.equal(joiProbe.emptyUpdateError, true);
          assert.equal(joiProbe.partialUpdateError, false);
          assert.equal(joiProbe.alias, true);
        } finally {
          unlinkJoi();
        }

        // --from-module for each supported ORM.
        for (const orm of ["prisma", "sequelize", "mongoose", "typeorm"]) {
          const ormRoot = h.makeProject(path.join(sandbox, `val-${orm}`));
          h.runJson(ormRoot, ["init", "--orm", "none", "--yes"]);
          const modName = `model-${orm}`;
          h.runJson(ormRoot, [
            "add",
            "module",
            modName,
            "--arch",
            "modular",
            "--orm",
            orm,
            "--yes",
            "--no-auto-integrate",
          ]);
          const extracted = h.runJson(ormRoot, [
            "add",
            "validation",
            "--from-module",
            modName,
          ]);
          assert.ok(
            extracted.envelope.created.includes(
              `app/shared/validators/${modName}.validator.js`
            ),
            `${orm}: validator created`
          );
          assert.ok(
            extracted.envelope.data.fields.some(
              (field) =>
                field.name === "name" &&
                field.type === "string" &&
                field.required === true
            ),
            `${orm}: extracted name field`
          );
        }
      });
    },
  },

  {
    id: "docs-tests",
    name: "OpenAPI docs derivation/overwrite and generated Jest tests with opt-in HTTP smoke",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(path.join(sandbox, "docs"));
        h.runJson(dir, ["init", "--orm", "none", "--yes"]);
        h.runJson(dir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        h.runJson(dir, [
          "add",
          "endpoint",
          "user",
          "--resource",
          "items",
          "--fields",
          "name:string:true",
          "--yes",
        ]);
        h.runJson(dir, [
          "add",
          "module",
          "report",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "readonly",
          "--yes",
        ]);

        const jsonDocs = h.runJson(dir, [
          "add",
          "docs",
          "openapi-json",
          "--title",
          "E2E API",
          "--api-version",
          "2.0.0",
        ]);
        assert.ok(jsonDocs.envelope.created.includes("app/docs/openapi.json"));
        const specPath = path.join(dir, "app/docs/openapi.json");
        const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
        assert.equal(spec.openapi, "3.0.0");
        assert.equal(spec.info.title, "E2E API");
        assert.equal(spec.info.version, "2.0.0");
        assert.ok(spec.paths["/api/user"].get);
        assert.ok(spec.paths["/api/user"].post);
        assert.ok(spec.paths["/api/user/{id}"].get);
        assert.ok(spec.paths["/api/user/{id}"].put);
        assert.ok(spec.paths["/api/user/{id}"].delete);
        assert.ok(spec.paths["/api/user/items"].get);
        assert.ok(spec.paths["/api/user/items"].post);
        assert.ok(spec.paths["/api/user/items/{id}"].put);
        assert.ok(spec.paths["/api/report"].get);
        assert.ok(spec.paths["/api/report/{id}"].get);
        assert.ok(!spec.paths["/api/report"].post);
        assert.ok(!spec.paths["/api/report/{id}"].put);

        const yamlDocs = h.runJson(dir, [
          "add",
          "docs",
          "openapi-yaml",
          "--title",
          "E2E API",
          "--api-version",
          "2.0.0",
        ]);
        assert.ok(yamlDocs.envelope.created.includes("app/docs/openapi.yaml"));
        const yaml = require("yaml");
        const parsedYaml = yaml.parse(read(dir, "app/docs/openapi.yaml"));
        assert.equal(parsedYaml.openapi, "3.0.0");
        assert.ok(parsedYaml.paths["/api/user/items/{id}"].put);

        const complete = h.runJson(dir, ["add", "docs", "complete"]);
        for (const rel of [
          "app/docs/openapi.json",
          "app/docs/openapi.yaml",
          "app/docs/swagger-ui.js",
        ]) {
          assert.ok(
            complete.envelope.created.includes(rel) ||
              complete.envelope.skipped.includes(rel),
            `complete docs should touch/skip ${rel}`
          );
        }
        h.assertAllJsSyntax(dir);

        // --overwrite refreshes existing docs with .bak.
        const specBefore = read(dir, "app/docs/openapi.json");
        const overwritten = h.runJson(dir, [
          "add",
          "docs",
          "openapi-json",
          "--overwrite",
          "--title",
          "E2E API",
          "--api-version",
          "2.0.0",
        ]);
        assert.ok(overwritten.envelope.created.includes("app/docs/openapi.json"));
        assert.equal(read(dir, "app/docs/openapi.json.bak"), specBefore);

        const badDocs = h.runJsonError(dir, ["add", "docs", "bogus"]);
        assert.match(badDocs.envelope.error, /Jenis dokumentasi tidak dikenal: "bogus"/);

        // Auth docs custom routes.
        const authDocs = h.makeProject(path.join(sandbox, "docs-auth"));
        h.runJson(authDocs, ["recipe", "auth", "--orm", "none", "--yes"]);
        h.runJson(authDocs, ["integrate"]);
        h.runJson(authDocs, ["add", "docs", "openapi-json"]);
        const authSpec = JSON.parse(read(authDocs, "app/docs/openapi.json"));
        assert.ok(authSpec.paths["/api/user/register"].post);
        assert.match(
          authSpec.paths["/api/user/register"].post.summary,
          /POST \/api\/user\/register/
        );
        assert.ok(authSpec.paths["/api/user/register"].post.responses["201"]);
        assert.ok(authSpec.paths["/api/user/register"].post.responses["400"]);
        assert.ok(authSpec.paths["/api/user/login"].post);
        assert.ok(authSpec.paths["/api/user/profile"].get);
        assert.ok(authSpec.paths["/api/user/change-password"].put);

        // Generated test infra + execution (structural only, then opt-in HTTP).
        const testDir = h.makeProject(path.join(sandbox, "tests"));
        h.runJson(testDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(testDir, [
          "add",
          "module",
          "user",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
        ]);
        const addedTest = h.runJson(testDir, ["add", "test", "user"]);
        for (const rel of [
          "jest.config.js",
          "tests/setup.js",
          "tests/modules/user.test.js",
        ]) {
          assert.ok(addedTest.envelope.created.includes(rel), `missing ${rel}`);
        }
        const structuralRun = h.runProjectJest(testDir, [], {
          env: { RUN_HTTP_TESTS: undefined, SKIP_HTTP_TESTS: "1" },
        });
        assert.equal(
          structuralRun.status,
          0,
          `structural jest failed:\n${structuralRun.stdout}\n${structuralRun.stderr}`
        );
        const unlink = h.linkRepoNodeModules(testDir);
        try {
          const httpRun = h.runProjectJest(testDir, [], {
            env: { RUN_HTTP_TESTS: "1", SKIP_HTTP_TESTS: undefined },
          });
          assert.equal(
            httpRun.status,
            0,
            `HTTP jest failed:\n${httpRun.stdout}\n${httpRun.stderr}`
          );
          assert.match(`${httpRun.stdout}\n${httpRun.stderr}`, /passed/);
        } finally {
          unlink();
        }
      });
    },
  },

  {
    id: "graphql-websocket",
    name: "GraphQL runtime/readonly/auth/collision and WebSocket runtime/path/readonly/README",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const gqlDir = h.makeProject(path.join(sandbox, "graphql"));
        h.runJson(gqlDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(gqlDir, [
          "add",
          "module",
          "product",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        h.runJson(gqlDir, [
          "add",
          "module",
          "report",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "readonly",
          "--yes",
        ]);
        const gqlWired = h.runJson(gqlDir, ["add", "graphql", "--module", "product"]);
        assert.ok(gqlWired.envelope.created.includes("app/graphql/schema.graphql"));
        h.runJson(gqlDir, ["add", "graphql", "--module", "report"]);
        const schemaSource = read(gqlDir, "app/graphql/schema.graphql");
        const resolverSource = read(gqlDir, "app/graphql/resolvers.js");
        assert.ok(schemaSource.includes("ProductListResult!"));
        assert.ok(schemaSource.includes("type ReportListResult"));
        assert.ok(!schemaSource.includes("createReport"));
        assert.ok(!schemaSource.includes("updateReport"));
        assert.ok(!schemaSource.includes("deleteReport"));
        assert.ok(!resolverSource.includes("createReport:"));
        h.assertAllJsSyntax(gqlDir);

        const unlinkGql = h.linkRepoNodeModules(gqlDir);
        try {
          const probe = h.runNodeProbe(
            gqlDir,
            `
            const gql = require("./app/graphql");
            const resolvers = require("./app/graphql/resolvers");
            (async () => {
              const seen = {};
              resolvers.callService((req) => {
                seen.query = req.query;
                seen.params = req.params;
                seen.body = req.body;
                return null;
              }, { id: "42", name: "x" });
              const health = await gql.graphql({ source: "{ _health }" });
              const list1 = await gql.graphql({ source: "{ productList(page: 1, limit: 10) { items { id name } total } }" });
              const created = await gql.graphql({ source: 'mutation { createProduct(name: "Kopi") { id name } }' });
              const id = created.data.createProduct.id;
              const updated = await gql.graphql({
                source: 'mutation { updateProduct(id: "' + id + '", name: "Teh") { id name } }',
              });
              const list2 = await gql.graphql({ source: "{ productList { items { id } total } }" });
              const deleted = await gql.graphql({
                source: 'mutation { deleteProduct(id: "' + id + '") { id } }',
              });
              const list3 = await gql.graphql({ source: "{ productList { items { id } total } }" });
              const reportList = await gql.graphql({ source: "{ reportList { items { id } total } }" });
              const reportMutation = await gql.graphql({ source: 'mutation { createReport(name: "x") { id } }' });
              process.stdout.write(JSON.stringify({
                health: health.data && health.data._health,
                list1: list1.data && list1.data.productList,
                created: created.data && created.data.createProduct,
                updated: updated.data && updated.data.updateProduct,
                list2Total: list2.data && list2.data.productList && list2.data.productList.total,
                deletedId: deleted.data && deleted.data.deleteProduct && deleted.data.deleteProduct.id,
                list3Total: list3.data && list3.data.productList && list3.data.productList.total,
                reportList: reportList.data && reportList.data.reportList,
                reportMutationErrors: reportMutation.errors ? reportMutation.errors.length : 0,
                seenBody: seen.body,
                seenParamsId: seen.params && seen.params.id,
                seenQueryId: seen.query && seen.query.id,
              }));
            })().catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(probe.health, "ok");
          assert.deepEqual(probe.list1, { items: [], total: 0 });
          assert.equal(probe.created.name, "Kopi");
          assert.equal(probe.updated.name, "Teh");
          assert.equal(probe.list2Total, 1);
          assert.equal(probe.deletedId, probe.created.id);
          assert.equal(probe.list3Total, 0);
          assert.deepEqual(probe.reportList, { items: [], total: 0 });
          assert.ok(probe.reportMutationErrors > 0);
          assert.equal(probe.seenBody.id, undefined);
          assert.equal(probe.seenBody.name, "x");
          assert.equal(probe.seenParamsId, "42");
          assert.equal(probe.seenQueryId, "42");
        } finally {
          unlinkGql();
        }

        // Auth module rejected before modifying GraphQL artifacts.
        h.runJson(gqlDir, ["recipe", "auth", "--orm", "none", "--arch", "simple", "--yes"]);
        const schemaBeforeAuth = read(gqlDir, "app/graphql/schema.graphql");
        const authRejected = h.runJsonError(gqlDir, ["add", "graphql", "--module", "user"]);
        assert.match(
          authRejected.envelope.error,
          /Modul "user" memakai service auth; wiring GraphQL hanya untuk modul CRUD standar\./
        );
        assert.equal(read(gqlDir, "app/graphql/schema.graphql"), schemaBeforeAuth);

        // Root type collision.
        const rootCollisionDir = h.makeProject(path.join(sandbox, "gql-root"));
        h.runJson(rootCollisionDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(rootCollisionDir, [
          "add",
          "module",
          "query",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        const rootFailed = h.runJsonError(rootCollisionDir, ["add", "graphql", "--module", "query"]);
        assert.match(rootFailed.envelope.error, /bentrok dengan tipe root GraphQL/);
        assert.equal(exists(rootCollisionDir, "app/graphql"), false);

        // Existing type collision.
        const typeCollisionDir = h.makeProject(path.join(sandbox, "gql-type"));
        h.runJson(typeCollisionDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(typeCollisionDir, [
          "add",
          "module",
          "taken",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        const customSchema = "type Query { custom: String }\ntype Taken { id: ID }\n";
        write(typeCollisionDir, "app/graphql/schema.graphql", customSchema);
        const typeFailed = h.runJsonError(typeCollisionDir, ["add", "graphql", "--module", "taken"]);
        assert.match(typeFailed.envelope.error, /Tipe GraphQL "Taken" sudah dipakai modul lain/);
        assert.equal(read(typeCollisionDir, "app/graphql/schema.graphql"), customSchema);

        // Sanitized name still builds a valid GraphQL schema.
        const sanitizedDir = h.makeProject(path.join(sandbox, "gql-sanitized"));
        h.runJson(sanitizedDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(sanitizedDir, [
          "add",
          "module",
          "class",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        h.runJson(sanitizedDir, ["add", "graphql", "--module", "class"]);
        assert.ok(read(sanitizedDir, "app/graphql/schema.graphql").includes("type ClassListResult"));
        const unlinkSanitized = h.linkRepoNodeModules(sanitizedDir);
        try {
          const sanitizedProbe = h.runNodeProbe(
            sanitizedDir,
            `
            const gql = require("./app/graphql");
            gql.graphql({ source: "{ _health }" }).then((result) => {
              process.stdout.write(JSON.stringify({ health: result.data && result.data._health }));
            }).catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(sanitizedProbe.health, "ok");
        } finally {
          unlinkSanitized();
        }

        // WebSocket scenario.
        const wsDir = h.makeProject(path.join(sandbox, "ws"));
        h.runJson(wsDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(wsDir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        h.runJson(wsDir, [
          "add",
          "module",
          "report",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--template",
          "readonly",
          "--yes",
        ]);

        const wsBeforeInvalid = h.snapshotTree(wsDir);
        const badWsPath = h.runJsonError(wsDir, [
          "add",
          "websocket",
          "--module",
          "user",
          "--path",
          '/bad"path',
        ]);
        assert.match(badWsPath.envelope.error, /Path WebSocket tidak valid/);
        assert.deepEqual(h.snapshotTree(wsDir), wsBeforeInvalid);
        assert.equal(exists(wsDir, "app/ws"), false);

        const wsUser = h.runJson(wsDir, [
          "add",
          "websocket",
          "--module",
          "user",
          "--path",
          "/realtime",
        ]);
        assert.ok(wsUser.envelope.created.includes("app/ws/handlers/user.handler.js"));
        assert.equal(
          read(wsDir, "app/ws/index.js").includes('const DEFAULT_PATH = "/realtime";'),
          true
        );
        const readmeBefore = read(wsDir, "app/ws/README.md");
        assert.ok(readmeBefore.includes("user.handler.js"));
        assert.ok(!readmeBefore.includes("report.handler.js"));

        h.runJson(wsDir, [
          "add",
          "websocket",
          "--module",
          "report",
          "--path",
          "/realtime",
        ]);
        const readmeAfter = read(wsDir, "app/ws/README.md");
        assert.ok(readmeAfter.includes("report.handler.js"));
        assert.ok(readmeAfter.includes("user.handler.js"));
        assert.ok(exists(wsDir, "app/ws/README.md.bak"));
        assert.equal(read(wsDir, "app/ws/README.md.bak"), readmeBefore);
        h.assertAllJsSyntax(wsDir);

        const unlinkWs = h.linkRepoNodeModules(wsDir);
        try {
          const wsProbe = h.runNodeProbe(
            wsDir,
            `
            const http = require("http");
            const WebSocket = require("ws");
            const { attachWebSocket } = require("./app/ws");
            const registry = require("./app/ws/handlers");
            (async () => {
              const server = http.createServer((req, res) => res.end("ok"));
              attachWebSocket(server);
              await new Promise((resolve) => server.listen(0, resolve));
              const port = server.address().port;
              const client = new WebSocket("ws://127.0.0.1:" + port + "/realtime");
              const events = [];
              const waiters = [];
              client.on("message", (raw) => {
                const msg = JSON.parse(raw.toString());
                events.push(msg);
                for (let i = waiters.length - 1; i >= 0; i -= 1) {
                  if (waiters[i].pred(msg)) {
                    const waiter = waiters.splice(i, 1)[0];
                    waiter.resolve(msg);
                  }
                }
              });
              const waitFor = (pred) => {
                const found = events.find(pred);
                if (found) return Promise.resolve(found);
                return new Promise((resolve, reject) => {
                  waiters.push({ pred, resolve });
                  setTimeout(() => reject(new Error("WS wait timeout")), 5000);
                });
              };
              await new Promise((resolve, reject) => {
                client.once("open", resolve);
                client.once("error", reject);
              });
              const connected = await waitFor((m) => m.event === "connected");
              client.send(JSON.stringify({ event: "user", data: { action: "list" } }));
              const ack = await waitFor((m) => m.event === "user:ack");
              client.send(JSON.stringify({ event: "unknown" }));
              const errorMsg = await waitFor(
                (m) => m.event === "error" && /tidak dikenal/.test(m.data && m.data.message)
              );
              let readonlyError = null;
              try {
                await registry.handlers.report.onMessage(null, { action: "create", body: {} });
              } catch (error) {
                readonlyError = error.message;
              }
              client.close();
              await new Promise((resolve) => server.close(resolve));
              process.stdout.write(JSON.stringify({
                connected: connected.event,
                ack: ack,
                errorMessage: errorMsg.data && errorMsg.data.message,
                readonlyError,
                handlerHasCreate: require("fs").readFileSync("./app/ws/handlers/report.handler.js", "utf8").includes('case "create"'),
              }));
            })().catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(wsProbe.connected, "connected");
          assert.equal(wsProbe.ack.event, "user:ack");
          assert.deepEqual(wsProbe.ack.data, { items: [], total: 0 });
          assert.match(wsProbe.errorMessage, /Event tidak dikenal: unknown/);
          assert.match(wsProbe.readonlyError, /Action "create" tidak didukung untuk modul ini/);
          assert.equal(wsProbe.handlerHasCreate, false);
        } finally {
          unlinkWs();
        }
      });
    },
  },

  {
    id: "recipes",
    name: "Auth runtime/conflict/ORM matrix, swagger, test recipe and PM-aware docker",
    async run() {
      await h.withSandbox(async (sandbox) => {
        // Auth none runtime.
        const authDir = h.makeProject(path.join(sandbox, "auth"));
        const auth = h.runJson(authDir, [
          "recipe",
          "auth",
          "--orm",
          "none",
          "--arch",
          "modular",
          "--yes",
        ]);
        for (const rel of [
          "app/shared/middlewares/auth.middleware.js",
          "app/modules/user/controllers/user.controller.js",
          "app/modules/user/services/user.service.js",
          "app/modules/user/routes/user.router.js",
          "app/shared/validators/user.validator.js",
        ]) {
          assert.ok(auth.envelope.created.includes(rel), `auth missing ${rel}`);
        }
        assert.ok(auth.envelope.data.install);
        h.runJson(authDir, ["integrate"]);
        const authAgain = h.runJson(authDir, [
          "recipe",
          "auth",
          "--orm",
          "none",
          "--arch",
          "modular",
          "--yes",
        ]);
        assert.deepEqual(authAgain.envelope.created, []);
        assert.ok(
          authAgain.envelope.skipped.includes(
            "app/modules/user/controllers/user.controller.js"
          )
        );

        const unlinkAuth = h.linkRepoNodeModules(authDir);
        try {
          const probe = h.runNodeProbe(
            authDir,
            `
            const express = require("express");
            const request = require("supertest");
            const app = express();
            app.use(express.json());
            app.use("/api", require("./app/routes"));
            (async () => {
              const register = await request(app)
                .post("/api/user/register")
                .send({ email: "admin@example.com", password: "password123", name: "Admin" });
              const token = register.body && register.body.data && register.body.data.token;
              const roleAttempt = await request(app)
                .post("/api/user/register")
                .send({ email: "role@example.com", password: "password123", name: "Role", role: "admin" });
              const login = await request(app)
                .post("/api/user/login")
                .send({ email: "admin@example.com", password: "password123" });
              const wrongLogin = await request(app)
                .post("/api/user/login")
                .send({ email: "admin@example.com", password: "wrongpass" });
              const profile = await request(app)
                .get("/api/user/profile")
                .set("Authorization", "Bearer " + token);
              const noToken = await request(app).get("/api/user/profile");
              const badToken = await request(app)
                .get("/api/user/profile")
                .set("Authorization", "Bearer not-a-token");
              const malformed = await request(app)
                .get("/api/user/profile")
                .set("Authorization", "Bearer a.b.c");
              const service = require("./app/modules/user/services/user.service");
              const direct = await service.register({
                email: "direct@example.com",
                password: "password123",
                name: "Direct",
                role: "admin",
              });
              process.stdout.write(JSON.stringify({
                registerStatus: register.status,
                registerRole: register.body && register.body.data && register.body.data.user && register.body.data.user.role,
                roleAttemptStatus: roleAttempt.status,
                loginStatus: login.status,
                wrongLoginStatus: wrongLogin.status,
                profileStatus: profile.status,
                profileEmail: profile.body && profile.body.data && profile.body.data.email,
                noTokenStatus: noToken.status,
                badTokenStatus: badToken.status,
                malformedStatus: malformed.status,
                malformedMessage: malformed.body && malformed.body.message,
                directRole: direct.user && direct.user.role,
              }));
            })().catch((error) => { process.stderr.write(error.stack || String(error)); process.exit(1); });
            `
          );
          assert.equal(probe.registerStatus, 201);
          assert.equal(probe.registerRole, "user");
          assert.equal(probe.roleAttemptStatus, 400);
          assert.equal(probe.loginStatus, 200);
          assert.equal(probe.wrongLoginStatus, 401);
          assert.equal(probe.profileStatus, 200);
          assert.equal(probe.profileEmail, "admin@example.com");
          assert.equal(probe.noTokenStatus, 401);
          assert.equal(probe.badTokenStatus, 401);
          assert.equal(probe.malformedStatus, 401);
          assert.ok(probe.malformedMessage);
          assert.equal(probe.directRole, "user");
        } finally {
          unlinkAuth();
        }

        // Existing generic user module conflicts without writes.
        const conflictDir = h.makeProject(path.join(sandbox, "auth-conflict"));
        h.runJson(conflictDir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        const conflictBefore = h.snapshotTree(conflictDir);
        const conflict = h.runJsonError(conflictDir, [
          "recipe",
          "auth",
          "--orm",
          "none",
          "--arch",
          "modular",
        ]);
        assert.equal(
          conflict.envelope.error,
          'Modul "user" sudah ada dan bukan modul auth. Gunakan --overwrite (backup .bak) atau hapus manual.'
        );
        assert.deepEqual(h.snapshotTree(conflictDir), conflictBefore);

        // Auth ORM matrix.
        const ormDeps = {
          prisma: ["@prisma/client", "prisma", "dotenv"],
          sequelize: ["sequelize", "mysql2"],
          mongoose: ["mongoose"],
          typeorm: ["typeorm", "reflect-metadata", "mysql2"],
        };
        for (const orm of ["prisma", "sequelize", "mongoose", "typeorm"]) {
          const ormDir = h.makeProject(path.join(sandbox, `auth-${orm}`), {
            deps: [...ormDeps[orm], "jsonwebtoken", "joi", "bcryptjs"],
          });
          const res = h.runJson(ormDir, [
            "recipe",
            "auth",
            "--orm",
            orm,
            "--arch",
            "modular",
            "--yes",
          ]);
          assert.equal(res.envelope.ok, true);
          if (orm === "prisma") {
            assert.ok(exists(ormDir, "prisma/schema/user.prisma"));
            assert.ok(exists(ormDir, "app/shared/config/db.js"));
          }
          if (orm === "sequelize") {
            assert.ok(exists(ormDir, "app/modules/user/models/user.model.js"));
            assert.ok(exists(ormDir, "app/shared/config/database.js"));
          }
          if (orm === "mongoose") {
            assert.ok(exists(ormDir, "app/modules/user/models/user.model.js"));
            assert.ok(exists(ormDir, "app/shared/config/db.js"));
          }
          if (orm === "typeorm") {
            assert.ok(exists(ormDir, "app/modules/user/entities/user.entity.js"));
            assert.ok(exists(ormDir, "app/shared/config/data-source.js"));
          }
          const serviceSource = read(ormDir, "app/modules/user/services/user.service.js");
          assert.ok(!serviceSource.includes("({ email, password, name, role })"));
          assert.ok(serviceSource.includes('role: "user"'));
          if (orm === "typeorm") {
            assert.ok(serviceSource.includes("initializeDataSource"));
            assert.ok(!serviceSource.includes("const repo = AppDataSource.getRepository"));
          }
          if (orm === "mongoose") {
            assert.ok(serviceSource.includes("connectDB"));
          }
          h.runJson(ormDir, ["integrate"]);
          h.assertAllJsSyntax(ormDir);
          const doctor = h.runJson(ormDir, ["doctor"]);
          assert.equal(
            doctor.envelope.data.checks.some((check) => check.status === "fail"),
            false,
            `${orm} doctor should have no fail`
          );
        }

        // Swagger recipe.
        const swaggerDir = h.makeProject(path.join(sandbox, "swagger"));
        const swagger = h.runJson(swaggerDir, ["recipe", "swagger", "--yes"]);
        assert.ok(
          swagger.envelope.created.includes("app/shared/config/swagger.config.js")
        );
        assert.ok(swagger.envelope.created.includes("app/docs/index.js"));
        assert.ok(swagger.envelope.data.install);
        const unlinkSwagger = h.linkRepoNodeModules(swaggerDir);
        try {
          const swaggerProbe = h.runNodeProbe(
            swaggerDir,
            `
            const config = require("./app/shared/config/swagger.config");
            const docs = require("./app/docs");
            process.stdout.write(JSON.stringify({
              openapi: config.spec && config.spec.openapi,
              mount: typeof config.mountSwagger,
              docsMount: typeof docs.mountSwagger,
            }));
            `
          );
          assert.equal(swaggerProbe.openapi, "3.0.3");
          assert.equal(swaggerProbe.mount, "function");
          assert.equal(swaggerProbe.docsMount, "function");
        } finally {
          unlinkSwagger();
        }

        // Test recipe: placeholder replacement, idempotency, runs generated tests.
        const testDir = h.makeProject(path.join(sandbox, "recipe-test"), {
          scripts: { test: 'echo "Error: no test specified" && exit 1' },
        });
        h.runJson(testDir, [
          "add",
          "module",
          "user",
          "--arch",
          "simple",
          "--orm",
          "none",
          "--yes",
        ]);
        const testRecipe = h.runJson(testDir, ["recipe", "test", "--yes"]);
        assert.ok(testRecipe.envelope.created.includes("package.json"));
        assert.ok(testRecipe.envelope.created.includes("tests/modules/user.test.js"));
        const pkg = JSON.parse(read(testDir, "package.json"));
        assert.equal(pkg.scripts.test, "jest");
        assert.equal(pkg.scripts["test:watch"], "jest --watch");
        const testRecipeAgain = h.runJson(testDir, ["recipe", "test", "--yes"]);
        assert.ok(testRecipeAgain.envelope.skipped.includes("package.json"));
        const recipeJest = h.runProjectJest(testDir, [], {
          env: { RUN_HTTP_TESTS: undefined, SKIP_HTTP_TESTS: "1" },
        });
        assert.equal(
          recipeJest.status,
          0,
          `recipe test jest failed:\n${recipeJest.stdout}\n${recipeJest.stderr}`
        );

        // Docker recipe matrix.
        const dockerMatrix = [
          [
            "npm",
            "package-lock.json",
            "COPY package.json package-lock.json ./",
            "RUN npm ci --omit=dev || npm install --omit=dev",
          ],
          [
            "pnpm",
            "pnpm-lock.yaml",
            "COPY package.json pnpm-lock.yaml ./",
            "RUN corepack enable && (pnpm install --prod --frozen-lockfile || pnpm install --prod)",
          ],
          [
            "yarn",
            "yarn.lock",
            "COPY package.json yarn.lock ./",
            "RUN corepack enable && (yarn install --production --frozen-lockfile || yarn install --production)",
          ],
          [
            "bun",
            "bun.lock",
            "COPY package.json bun.lock ./",
            "RUN npm install -g bun && (bun install --production --frozen-lockfile || bun install --production)",
          ],
        ];
        for (const [pm, lockfile, copyLine, installLine] of dockerMatrix) {
          const dockerDir = h.makeProject(path.join(sandbox, `docker-${pm}`));
          write(dockerDir, "app/server.js", "// entry\n");
          write(dockerDir, lockfile, "");
          const res = h.runJson(dockerDir, ["recipe", "docker", "--pm", pm]);
          assert.equal(res.envelope.data.packageManager, pm);
          const dockerfile = read(dockerDir, "Dockerfile");
          assert.ok(dockerfile.includes(copyLine));
          assert.ok(dockerfile.includes(installLine));
          assert.ok(dockerfile.includes('CMD ["node", "app/server.js"]'));
        }
        const dockerNoLock = h.makeProject(path.join(sandbox, "docker-no-lock"));
        write(dockerNoLock, "app/server.js", "// entry\n");
        const noLock = h.runJson(dockerNoLock, ["recipe", "docker", "--pm", "npm"]);
        assert.equal(noLock.envelope.data.packageManager, "npm");
        assert.ok(read(dockerNoLock, "Dockerfile").includes("RUN npm install --omit=dev"));
        assert.ok(!read(dockerNoLock, "Dockerfile").includes("npm ci"));

        const dockerDetect = h.makeProject(path.join(sandbox, "docker-detect"));
        write(dockerDetect, "app/server.js", "// entry\n");
        write(dockerDetect, "pnpm-lock.yaml", "");
        const detectedPm = h.runJson(dockerDetect, ["recipe", "docker"]);
        assert.equal(detectedPm.envelope.data.packageManager, "pnpm");

        const dockerEmpty = h.makeProject(path.join(sandbox, "docker-empty"));
        const dockerFailed = h.runJsonError(dockerEmpty, ["recipe", "docker"]);
        assert.match(dockerFailed.envelope.error, /entrypoint/i);
        assert.equal(exists(dockerEmpty, "Dockerfile"), false);
      });
    },
  },

  {
    id: "config-plugins",
    name: "Config CRUD/precedence/active files and plugin add/list/info/remove/dispatch",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(path.join(sandbox, "config"));
        const list = h.runJson(dir, ["config", "list"]);
        assert.equal(list.envelope.data.project.packageName, "e2e-app");
        assert.equal(list.envelope.data.config.version, 3);
        const unset = h.runJsonError(dir, ["config", "get", "orm"]);
        assert.match(unset.envelope.error, /belum diset/);
        const set = h.runJson(dir, ["config", "set", "orm", "sequelize"]);
        assert.ok(set.envelope.created.includes(".rakitinrc.json"));
        const config = assertSchemaValidConfig(path.join(dir, ".rakitinrc.json"));
        assert.equal(config.$schema, REPO_SCHEMA.$id);
        assert.equal(config.orm, "sequelize");
        const get = h.runJson(dir, ["config", "get", "orm"]);
        assert.deepEqual(get.envelope.data, { key: "orm", value: "sequelize" });
        const badValue = h.runJsonError(dir, ["config", "set", "orm", "mysql"]);
        assert.match(badValue.envelope.error, /Nilai orm tidak valid/);
        const badKey = h.runJsonError(dir, ["config", "set", "nope", "1"]);
        assert.match(badKey.envelope.error, /Kunci config tidak dikenal: "nope"/);
        const badAction = h.runJsonError(dir, ["config", "wobble"]);
        assert.match(badAction.envelope.error, /Aksi config tidak dikenal: "wobble"/);
        const beforeDry = h.snapshotTree(dir);
        const dryConfig = h.runJson(dir, ["config", "set", "autoIntegrateRouter", "false"]);
        assert.ok(dryConfig.envelope.created.includes(".rakitinrc.json"));
        const dryPlan = h.runJson(dir, ["config", "set", "orm", "mongoose", "--dry-run"]);
        assert.ok(dryPlan.envelope.plan.some((entry) => entry.op === "overwrite"));
        assert.equal(
          read(dir, ".rakitinrc.json").includes('"orm": "sequelize"'),
          true
        );

        // Precedence: env > config file > package.json#rakitin.
        const precDir = h.makeProject(path.join(sandbox, "precedence"), {
          rakitin: { orm: "mongoose" },
        });
        write(precDir, ".rakitinrc.json", JSON.stringify({ version: 3, orm: "sequelize" }));
        assert.equal(h.runJson(precDir, ["config", "get", "orm"]).envelope.data.value, "sequelize");
        assert.equal(
          h.runJson(precDir, ["config", "get", "orm"], {
            env: { RAKITIN_ORM: "prisma" },
          }).envelope.data.value,
          "prisma"
        );

        // Active config variants are updated without shadowing.
        for (const [filename, orm] of [
          [".rakitinrc", "mongoose"],
          ["rakitin.config.json", "typeorm"],
        ]) {
          const activeDir = h.makeProject(path.join(sandbox, `active-${orm}`));
          write(activeDir, filename, JSON.stringify({ version: 3 }));
          const res = h.runJson(activeDir, ["config", "set", "orm", orm]);
          assert.ok(res.envelope.created.includes(filename));
          assert.equal(JSON.parse(read(activeDir, filename)).orm, orm);
          assert.equal(exists(activeDir, ".rakitinrc.json"), false);
        }

        // .js config is never shadowed or mutated by JSON writers.
        const jsDir = h.makeProject(path.join(sandbox, "js-config"));
        const jsSource = 'module.exports = { version: 3, orm: "none" };\n';
        write(jsDir, "rakitin.config.js", jsSource);
        const jsRefused = h.runJsonError(jsDir, ["config", "set", "orm", "mongoose"]);
        assert.equal(
          jsRefused.envelope.error,
          'Config aktif "rakitin.config.js" bukan JSON; edit file tersebut secara manual.'
        );
        assert.equal(exists(jsDir, ".rakitinrc.json"), false);
        assert.equal(read(jsDir, "rakitin.config.js"), jsSource);
        const initRefused = h.runJsonError(jsDir, ["init", "--force", "--orm", "none", "--yes"]);
        assert.equal(
          initRefused.envelope.error,
          'Config aktif "rakitin.config.js" bukan JSON; edit file tersebut secara manual.'
        );
        copyPlugin(jsDir);
        const pluginRefused = h.runJsonError(jsDir, [
          "plugin",
          "add",
          "./plugins/demo-plugin.js",
        ]);
        assert.equal(
          pluginRefused.envelope.error,
          'Config aktif "rakitin.config.js" bukan JSON; edit file tersebut secara manual.'
        );
        assert.equal(exists(jsDir, ".rakitinrc.json"), false);

        // Plugin flow.
        const plugDir = h.makeProject(path.join(sandbox, "plugins"));
        copyPlugin(plugDir);
        const pluginAdd = h.runJson(plugDir, [
          "plugin",
          "add",
          "./plugins/demo-plugin.js",
        ]);
        assert.ok(pluginAdd.envelope.created.includes(".rakitinrc.json"));
        const pluginConfig = assertSchemaValidConfig(path.join(plugDir, ".rakitinrc.json"));
        assert.deepEqual(pluginConfig.plugins, ["./plugins/demo-plugin.js"]);
        const pluginAgain = h.runJson(plugDir, [
          "plugin",
          "add",
          "./plugins/demo-plugin.js",
        ]);
        assert.ok(pluginAgain.envelope.skipped.includes(".rakitinrc.json"));
        const pluginList = h.runJson(plugDir, ["plugin", "list"]);
        assert.equal(pluginList.envelope.data.plugins.length, 1);
        assert.deepEqual(pluginList.envelope.data.errors, []);
        assert.equal(pluginList.envelope.data.plugins[0].name, "demo");
        const pluginInfo = h.runJson(plugDir, ["plugin", "info", "demo"]);
        assert.equal(pluginInfo.envelope.data.plugin.name, "demo");
        const catalog = h.runJson(plugDir, ["list"]).envelope.data.catalog;
        assert.ok(catalog.some((entry) => entry.command === "demo-hello" && entry.tier === "plugin"));
        assert.ok(catalog.some((entry) => entry.command === "add demo-greeting"));
        const hello = h.runJson(plugDir, ["demo-hello"]);
        assert.match(hello.envelope.message, /halo dari plugin demo/);

        const beforePluginGreeting = h.snapshotTree(plugDir);
        const dryGreeting = h.runJson(plugDir, ["add", "demo-greeting", "--dry-run"]);
        assert.equal(exists(plugDir, "app/plugins/demo-greeting.txt"), false);
        assert.deepEqual(h.snapshotTree(plugDir), beforePluginGreeting);
        assert.ok(
          dryGreeting.envelope.plan.some(
            (entry) =>
              entry.op === "create" &&
              entry.path.endsWith("app/plugins/demo-greeting.txt")
          )
        );
        const greeting = h.runJson(plugDir, ["add", "demo-greeting"]);
        assert.ok(greeting.envelope.created.includes("app/plugins/demo-greeting.txt"));
        assert.equal(greeting.envelope.data.generator, "demo-greeting");
        assert.equal(greeting.envelope.data.plugin, "demo");
        assert.ok(greeting.envelope.data.install);
        assert.ok(read(plugDir, "app/plugins/demo-greeting.txt").includes("dibuat oleh plugin demo"));
        const greetingAgain = h.runJson(plugDir, ["add", "demo-greeting"]);
        assert.ok(greetingAgain.envelope.skipped.includes("app/plugins/demo-greeting.txt"));

        // Broken plugin is non-fatal and reported as data.
        write(plugDir, "plugins/broken.js", 'throw new Error("boom plugin");\n');
        h.runJson(plugDir, ["plugin", "add", "./plugins/broken.js"]);
        const brokenList = h.runJson(plugDir, ["plugin", "list"]);
        assert.ok(brokenList.envelope.data.plugins.some((p) => p.name === "demo"));
        assert.ok(
          brokenList.envelope.data.errors.some(
            (error) =>
              error.entry === "./plugins/broken.js" && /boom plugin/.test(error.message)
          )
        );
        const helloStill = h.runJson(plugDir, ["demo-hello"]);
        assert.equal(helloStill.envelope.ok, true);

        const removeDemo = h.runJson(plugDir, ["plugin", "remove", "demo"]);
        assert.ok(removeDemo.envelope.created.includes(".rakitinrc.json"));
        const afterRemoveDemo = assertSchemaValidConfig(path.join(plugDir, ".rakitinrc.json"));
        assert.deepEqual(afterRemoveDemo.plugins, ["./plugins/broken.js"]);
        const removeBroken = h.runJson(plugDir, ["plugin", "remove", "./plugins/broken.js"]);
        assert.ok(removeBroken.envelope.created.includes(".rakitinrc.json"));
        const afterRemoveAll = assertSchemaValidConfig(path.join(plugDir, ".rakitinrc.json"));
        assert.equal(afterRemoveAll.plugins, undefined);
      });
    },
  },

  {
    id: "doctor",
    name: "Doctor distinguishes package/config/syntax/wiring/ORM failures and valid projects",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const missingDir = path.join(sandbox, "missing-package");
        fs.mkdirSync(missingDir, { recursive: true });
        const missing = runDoctorInspect(missingDir);
        assert.equal(missing.res.status, 1);
        assert.equal(missing.envelope.ok, false);
        const missingPkg = missing.envelope.data.checks.find(
          (check) => check.name === "package.json"
        );
        assert.equal(missingPkg.status, "fail");
        assert.match(missingPkg.detail, /Tidak ada package.json/);

        const corruptDir = path.join(sandbox, "corrupt-package");
        fs.mkdirSync(corruptDir, { recursive: true });
        write(corruptDir, "package.json", "{bad json");
        const corrupt = runDoctorInspect(corruptDir);
        assert.equal(corrupt.res.status, 1);
        const corruptPkg = corrupt.envelope.data.checks.find(
          (check) => check.name === "package.json"
        );
        assert.equal(corruptPkg.status, "fail");
        assert.match(corruptPkg.detail, /gagal di-parse/);
        assert.notEqual(corruptPkg.detail, missingPkg.detail);

        const invalidRcDir = h.makeProject(path.join(sandbox, "invalid-rc"));
        h.runJson(invalidRcDir, ["init", "--orm", "none", "--yes"]);
        write(invalidRcDir, ".rakitinrc.json", "{invalid");
        const invalidRc = runDoctorInspect(invalidRcDir);
        assert.equal(invalidRc.res.status, 1);
        assert.equal(invalidRc.envelope.ok, false);
        const configFail = invalidRc.envelope.data.checks.find(
          (check) => check.name === "Config"
        );
        assert.equal(configFail.status, "fail");
        assert.match(configFail.detail, /\.rakitinrc\.json/);
        assert.equal(
          invalidRc.envelope.data.checks.some(
            (check) =>
              check.name === "plugins" &&
              check.status === "ok" &&
              /tanpa error/.test(check.detail)
          ),
          false
        );

        const unknownRcDir = h.makeProject(path.join(sandbox, "unknown-rc"));
        h.runJson(unknownRcDir, ["init", "--orm", "none", "--yes"]);
        const rc = JSON.parse(read(unknownRcDir, ".rakitinrc.json"));
        rc.legacyKey = true;
        fs.writeFileSync(
          path.join(unknownRcDir, ".rakitinrc.json"),
          `${JSON.stringify(rc, null, 2)}\n`
        );
        const unknownRc = h.runJson(unknownRcDir, ["doctor"]);
        const keysWarning = unknownRc.envelope.data.checks.find(
          (check) => check.name === "Config keys"
        );
        assert.equal(keysWarning.status, "warn");
        assert.match(keysWarning.detail, /legacyKey/);

        const wiringDir = h.makeProject(path.join(sandbox, "wiring"));
        h.runJson(wiringDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(wiringDir, [
          "add",
          "module",
          "orphan",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
          "--no-auto-integrate",
        ]);
        const unwired = h.runJson(wiringDir, ["doctor"]);
        const wiringWarn = unwired.envelope.data.checks.find(
          (check) => check.name === "Wiring modul"
        );
        assert.equal(wiringWarn.status, "warn");
        assert.match(wiringWarn.detail, /orphan/);
        assert.match(wiringWarn.detail, /rakitin integrate/);
        assert.ok(unwired.envelope.nextSteps.join(" ").includes("rakitin integrate"));
        h.runJson(wiringDir, ["integrate"]);
        const wired = h.runJson(wiringDir, ["doctor"]);
        assert.equal(
          wired.envelope.data.checks.some(
            (check) => check.name === "Wiring modul" && check.status === "warn"
          ),
          false
        );

        const syntaxDir = h.makeProject(path.join(sandbox, "syntax"));
        h.runJson(syntaxDir, ["init", "--orm", "none", "--yes"]);
        write(syntaxDir, "app/broken.js", "function {\n");
        const syntax = runDoctorInspect(syntaxDir);
        assert.equal(syntax.res.status, 1);
        const syntaxFail = syntax.envelope.data.checks.find(
          (check) => check.name === "Syntax JS app/"
        );
        assert.equal(syntaxFail.status, "fail");
        assert.match(syntaxFail.detail, /app\/broken\.js/);

        const ormDir = h.makeProject(path.join(sandbox, "orm-doctor"), {
          deps: { sequelize: "^6.0.0" },
        });
        const ormDoc = h.runJson(ormDir, ["doctor"]);
        const ormWarn = ormDoc.envelope.data.checks.find(
          (check) => check.name === "dependency ORM Sequelize"
        );
        assert.ok(ormWarn);
        assert.equal(ormWarn.status, "warn");
        assert.match(ormWarn.detail, /mysql2/);

        const validDir = h.makeProject(path.join(sandbox, "valid"));
        h.runJson(validDir, ["init", "--orm", "none", "--yes"]);
        h.runJson(validDir, [
          "add",
          "module",
          "user",
          "--arch",
          "modular",
          "--orm",
          "none",
          "--yes",
        ]);
        const validDoc = h.runJson(validDir, ["doctor"]);
        assert.equal(validDoc.envelope.ok, true);
        assert.deepEqual(
          validDoc.envelope.data.checks.filter((check) => check.status !== "ok"),
          []
        );
      });
    },
  },

  {
    id: "installer-flags",
    name: "Installer PM shims, --no-install/dry-run suppression, failure surfacing, --cwd and traversal",
    async run() {
      await h.withSandbox(async (sandbox) => {
        const dir = h.makeProject(path.join(sandbox, "pm-project"));
        const fake = h.createFakePms({
          binDir: path.join(sandbox, "fake-bin"),
        });
        const pmExpectations = {
          npm: "npm install",
          pnpm: "pnpm add",
          yarn: "yarn add",
          bun: "bun add",
        };
        const utilKinds = ["uuid", "date", "uuid", "uuid"];
        const pms = ["npm", "pnpm", "yarn", "bun"];
        for (let index = 0; index < pms.length; index += 1) {
          const pm = pms[index];
          fake.clearLog();
          h.runJson(
            dir,
            ["add", "util", utilKinds[index], "--pm", pm, "--yes"],
            { noInstall: false, env: fake.env }
          );
          const log = fake.readLog();
          assert.ok(
            log.startsWith(pmExpectations[pm]),
            `${pm} shim must be invoked, got: ${log}`
          );
          assert.ok(log.includes(index === 1 ? "dayjs" : "uuid"));
        }

        fake.clearLog();
        const noInstall = h.runJson(dir, ["add", "util", "date", "--no-install", "--yes"], {
          env: fake.env,
        });
        assert.equal(fake.readLog(), "");
        assert.equal(noInstall.envelope.data.install.success, true);
        assert.deepEqual(noInstall.envelope.data.install.failed, []);
        assert.ok(noInstall.envelope.data.install.skipped.includes("dayjs"));

        fake.clearLog();
        const dryInstall = h.runJson(
          dir,
          [
            "add",
            "module",
            "drymod",
            "--arch",
            "simple",
            "--orm",
            "sequelize",
            "--yes",
            "--dry-run",
          ],
          { noInstall: false, env: fake.env }
        );
        assert.equal(fake.readLog(), "");
        assert.equal(exists(dir, "node_modules"), false);
        assert.ok(Array.isArray(dryInstall.envelope.plan));

        const failDir = h.makeProject(path.join(sandbox, "fail-install"));
        const fakeFail = h.createFakePms({
          binDir: path.join(sandbox, "fake-fail-bin"),
          logPath: path.join(sandbox, "fake-fail.log"),
          fail: true,
        });
        const failedAdd = h.runJson(
          failDir,
          [
            "add",
            "module",
            "order",
            "--arch",
            "simple",
            "--orm",
            "sequelize",
            "--yes",
          ],
          { noInstall: false, env: fakeFail.env }
        );
        assert.equal(failedAdd.envelope.ok, true);
        assert.ok(failedAdd.envelope.created.includes("app/modules/order/order.controller.js"));
        assert.match(failedAdd.envelope.nextSteps.join(" "), /Instalasi gagal untuk:/);
        assert.equal(failedAdd.envelope.data.install.success, false);
        assert.ok(failedAdd.envelope.data.install.failed.includes("sequelize"));
        assert.ok(failedAdd.envelope.data.install.failed.includes("mysql2"));
        assert.ok(fakeFail.readLog().length > 0);

        const failAuthDir = h.makeProject(path.join(sandbox, "fail-auth"));
        const failedAuth = h.runJson(
          failAuthDir,
          ["recipe", "auth", "--orm", "none", "--yes"],
          { noInstall: false, env: fakeFail.env }
        );
        assert.equal(failedAuth.envelope.ok, true);
        assert.ok(failedAuth.envelope.created.includes("app/modules/user/services/user.service.js"));
        assert.match(failedAuth.envelope.nextSteps.join(" "), /Instalasi gagal untuk:/);
        assert.ok(failedAuth.envelope.data.install.failed.includes("jsonwebtoken"));

        const target = h.makeProject(path.join(sandbox, "cwd-write-target"));
        const outer = path.join(sandbox, "cwd-write-outer");
        fs.mkdirSync(outer, { recursive: true });
        const cwdAdd = h.runJson(
          target,
          [
            "add",
            "module",
            "cwdmod",
            "--arch",
            "simple",
            "--orm",
            "none",
            "--yes",
            "--cwd",
            target,
          ],
          { cwd: outer }
        );
        assert.ok(cwdAdd.envelope.created.includes("app/modules/cwdmod/cwdmod.controller.js"));
        assert.equal(exists(target, "app/modules/cwdmod/cwdmod.controller.js"), true);
        assert.deepEqual(h.listFiles(outer), []);

        const travRoot = path.join(sandbox, "trav");
        const travProject = h.makeProject(path.join(travRoot, "proj"));
        for (const badName of ["../evil", "..", "a/b"]) {
          const res = h.runJsonError(travProject, [
            "add",
            "module",
            badName,
            "--arch",
            "simple",
            "--orm",
            "none",
            "--yes",
          ]);
          assert.match(res.envelope.error, /Nama module tidak valid/);
        }
        assert.equal(fs.existsSync(path.join(sandbox, "evil")), false);
        assert.equal(fs.existsSync(path.join(travRoot, "evil")), false);
        assert.equal(fs.existsSync(path.join(travRoot, "a")), false);
        assert.deepEqual(
          h.listFiles(travRoot).filter((entry) => !entry.startsWith("proj/")),
          []
        );
      });
    },
  },
];

module.exports = { SCENARIOS };
