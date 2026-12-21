// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  chooseInterpreter,
  describeDirectives,
  isSlurmScript,
  parseShebang,
  scrapeDirectives,
  shebangCommand,
  splitArguments,
} from "../src/directives.ts";

const summary = (text: string) =>
  scrapeDirectives(text).map((d) => [d.option, d.value]);

describe("splitArguments", () => {
  it("splits on whitespace and groups quotes", () => {
    assert.deepEqual(splitArguments(`--a=1  --comment="two words" 'x y'`), [
      "--a=1",
      "--comment=two words",
      "x y",
    ]);
  });

  it("starts a comment at an unquoted #", () => {
    assert.deepEqual(splitArguments("--time=10 # ten minutes"), ["--time=10"]);
    assert.deepEqual(splitArguments(`--comment="a # b"`), ["--comment=a # b"]);
  });

  it("keeps escaped characters", () => {
    assert.deepEqual(splitArguments(`a\\ b "c\\"d"`), ["a b", 'c"d']);
  });
});

describe("scrapeDirectives", () => {
  it("reads long options with = and with a space", () => {
    assert.deepEqual(
      summary("#!/bin/bash\n#SBATCH --time=00:10:00\n#SBATCH --mem 4G\n"),
      [
        ["time", "00:10:00"],
        ["mem", "4G"],
      ],
    );
  });

  it("maps short options to long ones", () => {
    assert.deepEqual(
      summary("#SBATCH -t 10\n#SBATCH -N2\n#SBATCH -p=gpu\n#SBATCH -J job\n"),
      [
        ["time", "10"],
        ["nodes", "2"],
        ["partition", "gpu"],
        ["job-name", "job"],
      ],
    );
  });

  it("reads several options on one line", () => {
    assert.deepEqual(summary("#SBATCH --nodes=1 --ntasks=4 --exclusive\n"), [
      ["nodes", "1"],
      ["ntasks", "4"],
      ["exclusive", undefined],
    ]);
  });

  it("does not take the next word as the value of a flag", () => {
    assert.deepEqual(summary("#SBATCH --exclusive extra\n"), [
      ["exclusive", undefined],
    ]);
  });

  it("keeps quoted values together", () => {
    assert.deepEqual(summary(`#SBATCH --comment="two words"\n`), [
      ["comment", "two words"],
    ]);
  });

  it("allows blank lines and comments between directives", () => {
    assert.deepEqual(
      summary(
        "#!/bin/bash\n\n# resources\n#SBATCH --time=5\n\n# more\n#SBATCH --mem=1G\n",
      ),
      [
        ["time", "5"],
        ["mem", "1G"],
      ],
    );
  });

  it("stops at the first command", () => {
    assert.deepEqual(
      summary("#!/bin/bash\n#SBATCH --time=5\necho hi\n#SBATCH --mem=1G\n"),
      [["time", "5"]],
    );
  });

  it("works with R and Python comments, CRLF and no final newline", () => {
    assert.deepEqual(
      summary("#!/usr/bin/env Rscript\r\n#SBATCH --time=5\r\nprint(1)"),
      [["time", "5"]],
    );
    assert.deepEqual(summary("#SBATCH --time=5"), [["time", "5"]]);
  });

  it("ignores a byte order mark", () => {
    assert.deepEqual(summary("\uFEFF#!/bin/bash\n#SBATCH -n 2\n"), [
      ["ntasks", "2"],
    ]);
  });

  it("records the line and the original text", () => {
    const [d] = scrapeDirectives("#!/bin/bash\n#SBATCH -t 10\n");
    assert.equal(d.line, 2);
    assert.equal(d.raw, "-t 10");
  });

  it("ignores lines that only look like directives", () => {
    assert.deepEqual(summary("# SBATCH --time=5\n#SBATCHX --time=5\n"), []);
  });

  it("describes the directives as written", () => {
    assert.equal(
      describeDirectives(scrapeDirectives("#SBATCH -t 10 --mem=1G\n")),
      "-t 10  --mem=1G",
    );
  });
});

describe("isSlurmScript", () => {
  it("needs at least one directive", () => {
    assert.equal(isSlurmScript("#!/bin/bash\n#SBATCH -n 1\n"), true);
    assert.equal(isSlurmScript("#!/bin/bash\necho hi\n"), false);
    assert.equal(isSlurmScript("echo hi\n#SBATCH -n 1\n"), false);
  });
});

describe("parseShebang", () => {
  it("returns the command after #!", () => {
    assert.deepEqual(parseShebang("#!/usr/bin/env -S python3 -u\nx"), {
      command: "/usr/bin/env -S python3 -u",
    });
    assert.deepEqual(parseShebang("#! /bin/bash\r\n"), {
      command: "/bin/bash",
    });
  });

  it("is undefined without one", () => {
    assert.equal(parseShebang("#SBATCH -n 1\n"), undefined);
    assert.equal(parseShebang("\n#!/bin/bash\n"), undefined);
    assert.equal(parseShebang("#!\n"), undefined);
    assert.equal(parseShebang(""), undefined);
  });
});

describe("chooseInterpreter", () => {
  it("uses the script's own #! line", () => {
    assert.deepEqual(chooseInterpreter("#!/bin/zsh\n", "a.sh"), {
      source: "shebang",
    });
  });

  it("falls back to the file extension", () => {
    const r = chooseInterpreter("#SBATCH -n 1\n", "analysis.R");
    assert.equal(r.source, "extension");
    assert.equal(r.command, "/usr/bin/env Rscript");
    assert.match(r.warning ?? "", /no #! line/);
    assert.equal(
      chooseInterpreter("x", "a.py").command,
      "/usr/bin/env python3",
    );
    assert.equal(chooseInterpreter("x", "a.SH").command, "/usr/bin/env bash");
  });

  it("falls back to bash, with a warning, for unknown files", () => {
    for (const name of ["job", "job.txt", ".hidden"]) {
      const r = chooseInterpreter("#SBATCH -n 1\n", name);
      assert.equal(r.source, "default");
      assert.equal(r.command, "/usr/bin/env bash");
      assert.match(r.warning ?? "", /--interpreter/);
    }
  });

  it("takes settings over the defaults", () => {
    assert.equal(
      chooseInterpreter("x", "a.py", { ".py": "/opt/py/bin/python" }).command,
      "/opt/py/bin/python",
    );
    assert.equal(
      chooseInterpreter("x", "a.jl", { ".JL": "julia" }).command,
      "/usr/bin/env julia",
    );
  });
});

describe("shebangCommand", () => {
  it("keeps absolute paths and uses env for names", () => {
    assert.equal(shebangCommand("/usr/bin/python3"), "/usr/bin/python3");
    assert.equal(shebangCommand(" Rscript "), "/usr/bin/env Rscript");
  });
});
