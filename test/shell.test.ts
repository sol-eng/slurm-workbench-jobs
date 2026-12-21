// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { commandFromShebang, resolveShellScript } from "../src/shell.ts";

const resolve = (text: string, fileName = "job.sh", hintsSupported = true) =>
  resolveShellScript({ text, fileName, hintsSupported });

describe("commandFromShebang", () => {
  it("runs a program with no arguments", () => {
    assert.deepEqual(commandFromShebang("/bin/bash"), {
      executable: "/bin/bash",
      args: [],
    });
  });

  it("passes everything after the program as one argument, like the kernel", () => {
    assert.deepEqual(commandFromShebang("/bin/bash -e"), {
      executable: "/bin/bash",
      args: ["-e"],
    });
    assert.deepEqual(commandFromShebang("/usr/bin/python3 -u -O"), {
      executable: "/usr/bin/python3",
      args: ["-u -O"],
    });
  });

  it("looks the command up for env", () => {
    assert.deepEqual(commandFromShebang("/usr/bin/env Rscript"), {
      executable: "Rscript",
      args: [],
    });
    assert.deepEqual(commandFromShebang("/usr/bin/env bash"), {
      executable: "bash",
      args: [],
    });
  });

  it("splits what env -S takes", () => {
    assert.deepEqual(commandFromShebang("/usr/bin/env -S python3 -u -O"), {
      executable: "python3",
      args: ["-u", "-O"],
    });
    assert.deepEqual(commandFromShebang(`/usr/bin/env -S bash -c "echo hi"`), {
      executable: "bash",
      args: ["-c", "echo hi"],
    });
  });
});

describe("resolveShellScript", () => {
  it("runs a script with its own #! line", () => {
    const r = resolve("#!/bin/zsh\n#SBATCH -n 1\n");
    assert.equal(r.executable, "/bin/zsh");
    assert.deepEqual(r.leadingArgs, []);
    assert.deepEqual(r.warnings, []);
  });

  it("chooses an interpreter by file extension, and says so", () => {
    const r = resolve("#SBATCH -n 1\nprint(1)\n", "analysis.R");
    assert.equal(r.executable, "Rscript");
    assert.match(r.warnings?.[0] ?? "", /no #! line/);
  });

  it("falls back to bash with a warning", () => {
    const r = resolve("echo hi\n", "job");
    assert.equal(r.executable, "bash");
    assert.match(r.warnings?.[0] ?? "", /runs with bash/);
  });

  it("uses the interpreters setting", () => {
    const r = resolveShellScript({
      text: "x\n",
      fileName: "run.jl",
      interpreters: { ".jl": "/opt/julia/bin/julia" },
      hintsSupported: true,
    });
    assert.equal(r.executable, "/opt/julia/bin/julia");
  });

  it("warns that directives are ignored by an older Workbench extension", () => {
    const text = "#!/bin/bash\n#SBATCH -n 1\n";
    assert.match(
      resolve(text, "a.sh", false).warnings?.[0] ?? "",
      /does not read them/,
    );
    assert.deepEqual(resolve(text, "a.sh", true).warnings, []);
    assert.deepEqual(resolve("#!/bin/bash\n", "a.sh", false).warnings, []);
  });
});
