#!/usr/bin/env node
// Unit tests for the check tools, no browser. Run: npm run unit
// Uses node:test. Under `npm run coverage` (c8) every line, branch and function must be hit.
const assert = require("assert"),
  httpServer = require("http"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process"),
  boot = require("./bootstrap.js"),
  { test: t } = require("node:test");

// --- tools/run_group.js and tools/changed_groups.js: the list the local command and CI share ---
const runGroup = require("./run_group.js");
const changed = require("./changed_groups.js");

/** @param {string} body @returns {string} a directory holding a stand-in mise */
function fakeMise(body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-m-"));
  fs.writeFileSync(path.join(dir, "mise"), "#!/bin/sh\n" + body + "\n");
  fs.chmodSync(path.join(dir, "mise"), 0o755);
  return dir;
}

/**
 * @param {string} file
 * @param {string[]} args
 * @returns {{ status: number | null, stdout: string, stderr: string }}
 */
function runScript(file, args) {
  const shim = fakeMise('echo "ran mise $*"');
  return spawnSync(process.execPath, [path.join(__dirname, file), ...args], {
    env: Object.assign({}, process.env, {
      PATH: shim + ":" + String(process.env.PATH),
    }),
    encoding: "utf8",
  });
}

t("run_group reads the group list from one file, in order", () =>
  assert.deepStrictEqual(Object.keys(runGroup.config().groups), [
    "js",
    "docs",
    "yaml",
    "secrets",
  ]),
);
t(
  "run_group expands all to every group, and rejects a group it does not have",
  () => {
    const cfg = { groups: { a: ["x"], b: ["y", "z"] } };
    assert.deepStrictEqual(runGroup.stepsFor(cfg, "all"), ["x", "y", "z"]);
    assert.deepStrictEqual(runGroup.stepsFor(cfg, "b"), ["y", "z"]);
    assert.throws(() => runGroup.stepsFor(cfg, "nope"), /no group named nope/);
  },
);
t("run_group runs each step and stops at the first failure", () => {
  const log = console.log;
  console.log = () => {};
  const cfg = { groups: { a: ["one", "two"] } };
  /** @type {string[]} */
  const ran = [];
  assert.strictEqual(
    runGroup.main("a", {
      cfg,
      run: (step) => {
        ran.push(step);
        return 0;
      },
    }),
    0,
  );
  assert.deepStrictEqual(ran, ["one", "two"]);
  /** @type {string[]} */
  const stopped = [];
  assert.strictEqual(
    runGroup.main("a", {
      cfg,
      run: (step) => {
        stopped.push(step);
        return step === "one" ? 3 : 0;
      },
    }),
    3,
  );
  assert.deepStrictEqual(stopped, ["one"]);
  console.log = log;
});
t("run_group runs one group as a script", () => {
  const r = runScript("run_group.js", ["js"]);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /== lint/);
});
t("run_group runs every group as a script when given no argument", () => {
  const r = runScript("run_group.js", []);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /all checks passed/);
});
t("run_group fails when a step cannot run at all", () => {
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "run_group.js"), "yaml"],
    { env: Object.assign({}, process.env, { PATH: "" }), encoding: "utf8" },
  );
  assert.strictEqual(r.status, 1);
});

t("changed_groups runs nothing for a file another workflow owns", () => {
  assert.deepStrictEqual(
    changed.groupsFor(["app/src/main/java/com/vanipy/dinding/MainActivity.kt"]),
    [],
  );
  assert.deepStrictEqual(changed.groupsFor(["gradle/libs.versions.toml"]), []);
  assert.deepStrictEqual(changed.groupsFor(["settings.gradle.kts"]), []);
});
t(
  "changed_groups runs every group when the machinery changed, or the file is new",
  () => {
    assert.deepStrictEqual(
      changed.groupsFor([".github/workflows/code-checks.yml"]),
      changed.GROUPS,
    );
    assert.deepStrictEqual(
      changed.groupsFor(["tools/run_group.js"]),
      changed.GROUPS,
    );
    assert.deepStrictEqual(
      changed.groupsFor(["a-file-nobody-knows"]),
      changed.GROUPS,
    );
    assert.deepStrictEqual(changed.groupsFor([]), changed.GROUPS);
  },
);
t(
  "changed_groups keeps the groups a file touches, and always the secret scan",
  () => {
    assert.deepStrictEqual(changed.groupsFor(["README.md"]), [
      "docs",
      "secrets",
    ]);
    assert.deepStrictEqual(changed.groupsFor(["package.json"]), [
      "js",
      "secrets",
    ]);
    assert.deepStrictEqual(changed.groupsFor(["tools/check_links.js"]), [
      "js",
      "docs",
      "secrets",
    ]);
    assert.deepStrictEqual(changed.groupsFor([".yamllint.yml"]), [
      "yaml",
      "secrets",
    ]);
    assert.deepStrictEqual(changed.groupsFor(["tools/unit_tests.js"]), [
      "js",
      "secrets",
    ]);
  },
);
t("changed_groups says plainly when it will run nothing", () => {
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "changed_groups.js")],
    {
      input: "app/src/main/java/com/vanipy/dinding/MainActivity.kt\n",
      encoding: "utf8",
    },
  );
  assert.strictEqual(r.status, 0);
  assert.match(r.stderr, /running nothing/);
  assert.match(r.stdout, /secrets=false/);
});
t("changed_groups prints one line per group for the workflow", () =>
  assert.strictEqual(
    changed.lines(["js"]),
    "js=true\ndocs=false\nyaml=false\nsecrets=false",
  ),
);
t("changed_groups runs as a script on stdin", () => {
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "changed_groups.js")],
    { input: "README.md\n", encoding: "utf8" },
  );
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /docs=true/);
  assert.match(r.stderr, /1 changed file\(s\), running docs, secrets/);
});

// --- tools/check_links.js: the link check that fails when it checked nothing ---
const links = require("./check_links.js");
/** @param {number} total @param {number} successful @param {number} excludes @param {number} errors */
const report = (total, successful, excludes, errors) => ({
  total,
  successful,
  excludes,
  errors,
});
t("check_links.judge passes a run that checked links", () => {
  const r = links.judge(report(3, 2, 1, 0), "", false);
  assert.strictEqual(r.code, 0);
  assert.match(r.message, /2 link\(s\) checked, 1 excluded/);
  assert.match(r.message, /local only/);
});
t("check_links.judge says when external hosts were included", () =>
  assert.match(
    links.judge(report(1, 1, 0, 0), "", true).message,
    /external hosts included/,
  ),
);
t("check_links.judge fails a run that checked nothing", () => {
  const r = links.judge(report(5, 0, 5, 0), "", false);
  assert.strictEqual(r.code, 1);
  assert.match(r.message, /looked at nothing/);
  assert.match(r.message, /5 link\(s\) found, all 5 excluded/);
});
t("check_links.judge names broken links and fails", () => {
  const r = links.judge(
    Object.assign(report(2, 1, 0, 1), {
      error_map: { "README.md": [{ url: "https://example.invalid/x" }] },
    }),
    "",
    false,
  );
  assert.strictEqual(r.code, 1);
  assert.match(r.message, /broken: https:\/\/example.invalid\/x in README.md/);
  assert.match(r.message, /1 broken link/);
});
t("check_links.judge copes with a report that has no error map", () =>
  assert.match(
    links.judge(report(1, 0, 0, 1), "", false).message,
    /1 broken link/,
  ),
);
t("check_links.judge reports lychee that returned no JSON", () => {
  const r = links.judge(undefined, "lychee: command not found\n", false);
  assert.strictEqual(r.code, 1);
  assert.match(r.message, /command not found/);
});
t("check_links.argsFor leaves --offline out only for the web run", () => {
  assert.ok(links.argsFor(["a.md"], false).includes("--offline"));
  assert.ok(!links.argsFor(["a.md"], true).includes("--offline"));
  assert.deepStrictEqual(links.argsFor(["a.md"], true).slice(-1), ["a.md"]);
});
/** @param {string} body a shell script standing in for lychee @returns {string} its directory */
function fakeLychee(body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-l-"));
  fs.writeFileSync(path.join(dir, "lychee"), "#!/bin/sh\n" + body + "\n");
  fs.chmodSync(path.join(dir, "lychee"), 0o755);
  return dir;
}
/** @returns {string} a git repository holding one Markdown file */
function linksRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-g-"));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "a.md"), "[x](#y)\n");
  spawnSync("git", ["add", "a.md"], { cwd: dir });
  return dir;
}
/** @type {string[]} What the last linksIn() call wrote to stderr. */
let linksSaid = [];

/**
 * Runs check_links.main in a repository with a stand-in lychee.
 * @param {string} body the stand-in's shell script
 * @param {string[]} argv
 * @param {string} [dir]
 * @returns {number}
 */
function linksIn(body, argv = [], dir) {
  const repo = dir || linksRepo(),
    shim = fakeLychee(body),
    cwd = process.cwd(),
    env = String(process.env.PATH),
    log = console.error;
  process.chdir(repo);
  process.env.PATH = shim + ":" + env;
  linksSaid = [];
  console.error = (/** @type {unknown} */ line) => {
    linksSaid.push(String(line));
  };
  try {
    return links.main(argv);
  } finally {
    process.chdir(cwd);
    process.env.PATH = env;
    console.error = log;
  }
}
t("check_links.main passes when a link was checked", () =>
  assert.strictEqual(
    linksIn('echo \'{"total":1,"successful":1,"excludes":0,"errors":0}\''),
    0,
  ),
);
t("check_links.main fails when every link was excluded", () =>
  assert.strictEqual(
    linksIn('echo \'{"total":5,"successful":0,"excludes":5,"errors":0}\''),
    1,
  ),
);
t("check_links.main fails on a broken link", () =>
  assert.strictEqual(
    linksIn(
      'echo \'{"total":1,"successful":0,"excludes":0,"errors":1,"error_map":{"a.md":[{"url":"https://example.invalid"}]}}\'',
    ),
    1,
  ),
);
t("check_links.main fails when lychee printed no JSON", () =>
  assert.strictEqual(linksIn("echo not-json"), 1),
);
t("check_links.main fails with the reason when lychee itself fails", () => {
  // The policy, as a test: a check that cannot run fails the run and says what broke. A catch
  // that turned this into a pass, or dropped lychee's words, fails here.
  const code = linksIn('echo "lychee: could not read lychee.toml" >&2; exit 3');
  assert.strictEqual(code, 1);
  assert.match(linksSaid.join("\n"), /lychee did not return a report/);
  assert.match(linksSaid.join("\n"), /could not read lychee\.toml/);
});
t("check_links.main fails when the repository tracks no pages", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-e-"));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  assert.strictEqual(linksIn("echo '{}'", [], dir), 1);
});
t("check_links.main hands --web through to lychee", () => {
  const repo = linksRepo();
  assert.strictEqual(
    linksIn(
      'echo "$@" > argv.txt\necho \'{"total":1,"successful":1,"excludes":0,"errors":0}\'',
      ["--web"],
      repo,
    ),
    0,
  );
  const argv = fs.readFileSync(path.join(repo, "argv.txt"), "utf8");
  assert.ok(!argv.includes("--offline"));
  assert.match(argv, /a\.md/);
});
t("check_links runs as a script on this repository", () => {
  const shim = fakeLychee(
    'echo \'{"total":1,"successful":1,"excludes":0,"errors":0}\'',
  );
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "check_links.js")],
    {
      cwd: path.join(__dirname, ".."),
      env: Object.assign({}, process.env, {
        PATH: shim + ":" + String(process.env.PATH),
      }),
      encoding: "utf8",
    },
  );
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /1 link\(s\) checked/);
});

// --- tools/bootstrap.js: the fetch of gitleaks and lychee ---
/** @param {string} member */
const fakeTool = (member) => ({
  name: "fake",
  version: "1.0.0",
  url: "https://example.invalid/fake.tgz",
  sha256: boot.sha256(Buffer.from("payload")),
  member: member,
});

/** @param {string[]} log */
function fakeRun(log) {
  return (/** @type {string} */ cmd, /** @type {string[]} */ args) => {
    log.push([cmd, ...args].join(" "));
    if (cmd === "tar") {
      const i = args.indexOf("-C");
      const member = args[args.length - 1];
      const file = path.join(args[i + 1], member);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "binary");
    }
    if (cmd === "python3")
      fs.mkdirSync(args[args.length - 1], { recursive: true });
    if (path.basename(cmd) === "pip")
      fs.mkdirSync(path.dirname(cmd), { recursive: true });
  };
}

/** @param {string} dir */
function tmpOpts(dir) {
  return {
    root: dir,
    tools: path.join(dir, ".tools"),
    bin: path.join(dir, ".tools", "bin"),
    platform: "linux",
    arch: "x64",
    say: () => {},
  };
}

t("bootstrap sha256 matches the known digest", () =>
  assert.strictEqual(
    boot.sha256(Buffer.alloc(0)),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ),
);

t(
  "bootstrap get reads a body, follows a redirect and rejects a bad status",
  async () => {
    const server = httpServer.createServer((req, res) => {
      if (req.url === "/redirect") {
        res.writeHead(302, { location: "/body" });
        return res.end();
      }
      if (req.url === "/body") return res.end("hello");
      res.writeHead(404);
      res.end("no");
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", () => r(undefined)));
    const port = /** @type {any} */ (server.address()).port;
    try {
      assert.strictEqual(
        (await boot.get("http://127.0.0.1:" + port + "/body")).toString(),
        "hello",
      );
      assert.strictEqual(
        (await boot.get("http://127.0.0.1:" + port + "/redirect")).toString(),
        "hello",
      );
      await assert.rejects(
        boot.get("http://127.0.0.1:" + port + "/missing"),
        /404/,
      );
    } finally {
      server.closeAllConnections();
      server.close();
    }
    await assert.rejects(boot.get("http://127.0.0.1:1/none"), /./);
    await assert.rejects(boot.get("https://127.0.0.1:1/none"), /./);
  },
);

t("bootstrap fetches a pinned binary once", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-b-"));
  /** @type {string[]} */
  const log = [];
  const o = Object.assign(tmpOpts(dir), {
    get: () => Promise.resolve(Buffer.from("payload")),
    run: fakeRun(log),
  });
  await boot.ensureBinary(fakeTool("pkg/bin"), o);
  assert.ok(fs.existsSync(path.join(o.bin, "fake")));
  assert.ok(log[0].startsWith("tar xzf "));
  const before = log.length;
  await boot.ensureBinary(fakeTool("pkg/bin"), o);
  assert.strictEqual(log.length, before);
});

t("bootstrap refuses a wrong checksum and a foreign platform", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-b-"));
  const o = Object.assign(tmpOpts(dir), {
    get: () => Promise.resolve(Buffer.from("tampered")),
    run: fakeRun([]),
  });
  await assert.rejects(boot.ensureBinary(fakeTool("pkg/bin"), o), /checksum/);
  const other = Object.assign(tmpOpts(dir), { platform: "darwin" });
  await assert.rejects(
    boot.ensureBinary(fakeTool("pkg/bin"), other),
    /linux-x64/,
  );
});

t(
  "bootstrap main prepares everything, and the cli reports a failure",
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-b-"));
    /** @type {string[]} */
    const log = [];
    fs.mkdirSync(path.join(dir, ".tools", "bin"), { recursive: true });
    for (const tool of boot.BINARIES)
      fs.writeFileSync(path.join(dir, ".tools", "bin", tool.name), "");
    await boot.main(Object.assign(tmpOpts(dir), { run: fakeRun(log) }));
    // every pinned binary is already there, so nothing was fetched again
    assert.deepStrictEqual(log, []);
    const oldCode = process.exitCode;
    const oldError = console.error;
    console.error = () => {};
    const blocker = path.join(dir, "blocker");
    fs.writeFileSync(blocker, "not a directory");
    try {
      await boot.cli(["--quiet"], {
        root: dir,
        tools: path.join(dir, "nope"),
        bin: path.join(blocker, "bin"),
        run: fakeRun([]),
      });
      assert.strictEqual(process.exitCode, 1);
      await boot.cli([], {
        root: dir,
        tools: dir,
        bin: path.join(blocker, "b2"),
      });
      assert.strictEqual(process.exitCode, 1);
    } finally {
      console.error = oldError;
      process.exitCode = oldCode;
    }
  },
);

t("bootstrap runs as a script", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dinding-b-"));
  fs.mkdirSync(path.join(dir, ".tools", "bin"), { recursive: true });
  for (const tool of boot.BINARIES)
    fs.writeFileSync(path.join(dir, ".tools", "bin", tool.name), "");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "bootstrap.js"), "--quiet"],
    {
      env: Object.assign({}, process.env, { CETAKAN_TOOLS_ROOT: dir }),
      encoding: "utf8",
    },
  );
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, "");
});
