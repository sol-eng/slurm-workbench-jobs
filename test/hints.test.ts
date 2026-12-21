// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { scrapeDirectives } from "../src/directives.ts";
import { directivesToHints, parseGres, parseMemoryMb } from "../src/hints.ts";

const hintsFor = (script: string, options = {}) =>
  directivesToHints(scrapeDirectives(script), options);

describe("parseMemoryMb", () => {
  it("reads Slurm's units, megabytes by default", () => {
    assert.equal(parseMemoryMb("4096"), 4096);
    assert.equal(parseMemoryMb("4096M"), 4096);
    assert.equal(parseMemoryMb("8G"), 8192);
    assert.equal(parseMemoryMb("8g"), 8192);
    assert.equal(parseMemoryMb("1.5G"), 1536);
    assert.equal(parseMemoryMb("2T"), 2 * 1024 * 1024);
    assert.equal(parseMemoryMb("1536K"), 2);
    assert.equal(parseMemoryMb("8GB"), 8192);
  });

  it("has no value for all the memory or for nonsense", () => {
    assert.equal(parseMemoryMb("0"), undefined);
    assert.equal(parseMemoryMb(""), undefined);
    assert.equal(parseMemoryMb("lots"), undefined);
    assert.equal(parseMemoryMb("-1G"), undefined);
  });
});

describe("parseGres", () => {
  it("finds the GPU in a GRES list", () => {
    assert.deepEqual(parseGres("gpu"), { gpu: { count: 1 }, other: "" });
    assert.deepEqual(parseGres("gpu:2"), { gpu: { count: 2 }, other: "" });
    assert.deepEqual(parseGres("gpu:a100"), {
      gpu: { count: 1, type: "a100" },
      other: "",
    });
    assert.deepEqual(parseGres("gpu:a100:2"), {
      gpu: { count: 2, type: "a100" },
      other: "",
    });
    assert.deepEqual(parseGres("gpu:a100:2,shard:4"), {
      gpu: { count: 2, type: "a100" },
      other: "shard:4",
    });
  });

  it("leaves other resources alone", () => {
    assert.deepEqual(parseGres("shard:4,mps:100"), {
      gpu: undefined,
      other: "shard:4,mps:100",
    });
    assert.deepEqual(parseGres("gpu:0"), { gpu: undefined, other: "gpu:0" });
  });
});

describe("directivesToHints", () => {
  it("maps the queue and the job name", () => {
    const { hints } = hintsFor("#SBATCH --partition=gpu\n#SBATCH -J nightly\n");
    assert.deepEqual(hints.queue, { value: "gpu", source: "--partition=gpu" });
    assert.deepEqual(hints.jobName, { value: "nightly", source: "-J nightly" });
  });

  it("maps CPU, memory and GPUs to resources", () => {
    const { hints } = hintsFor(
      "#SBATCH --cpus-per-task=4\n#SBATCH --mem=8G\n#SBATCH --gres=gpu:a100:2\n",
    );
    assert.deepEqual(hints.resources, {
      cpuCount: { value: 4, source: "--cpus-per-task=4" },
      memoryMb: { value: 8192, source: "--mem=8G" },
      gpus: { value: { count: 2, type: "a100" }, source: "--gres=gpu:a100:2" },
    });
  });

  it("takes memory per CPU times the CPUs", () => {
    const { hints } = hintsFor("#SBATCH -c 4\n#SBATCH --mem-per-cpu=2G\n");
    assert.equal(hints.resources?.memoryMb?.value, 8192);
    assert.match(hints.resources?.memoryMb?.source ?? "", /--mem-per-cpu=2G/);
    // --mem wins over --mem-per-cpu, as sbatch would reject both
    assert.equal(
      hintsFor("#SBATCH --mem=1G\n#SBATCH --mem-per-cpu=2G\n").hints.resources
        ?.memoryMb?.value,
      1024,
    );
  });

  it("reads --gpus and --gpus-per-node", () => {
    assert.deepEqual(
      hintsFor("#SBATCH --gpus=2\n").hints.resources?.gpus?.value,
      {
        count: 2,
      },
    );
    assert.deepEqual(
      hintsFor("#SBATCH --gpus-per-node=a100:1\n").hints.resources?.gpus?.value,
      { count: 1, type: "a100" },
    );
    // --gres wins when both are there
    assert.deepEqual(
      hintsFor("#SBATCH --gpus=4\n#SBATCH --gres=gpu:1\n").hints.resources?.gpus
        ?.value,
      { count: 1 },
    );
  });

  it("makes every other option with a value a constraint", () => {
    const { hints } = hintsFor(
      "#SBATCH --time=00:10:00\n#SBATCH -A lab\n#SBATCH --qos=high\n",
    );
    assert.deepEqual(
      hints.constraints?.map((c) => [c.option, c.value]),
      [
        ["time", "00:10:00"],
        ["account", "lab"],
        ["qos", "high"],
      ],
    );
    assert.deepEqual(hints.constraints?.[0].names, [
      "time limit",
      "wall time",
      "walltime",
    ]);
    assert.equal(hints.constraints?.[0].source, "--time=00:10:00");
  });

  it("uses the constraint map for the field names", () => {
    const { hints } = hintsFor("#SBATCH --time=5\n#SBATCH --constraint=ib\n", {
      constraintMap: { time: "Max runtime", constraint: ["Features", "Tags"] },
    });
    assert.deepEqual(hints.constraints?.[0].names, [
      "Max runtime",
      "time limit",
      "wall time",
      "walltime",
    ]);
    assert.deepEqual(hints.constraints?.[1].names, ["Features", "Tags"]);
  });

  it("puts other GRES resources in the GRES constraint", () => {
    const { hints } = hintsFor("#SBATCH --gres=gpu:1,shard:4\n");
    assert.deepEqual(hints.resources?.gpus?.value, { count: 1 });
    assert.deepEqual(
      hints.constraints?.map((c) => [c.option, c.value, c.names]),
      [["gres", "shard:4", ["GRES"]]],
    );
  });

  it("lets the last directive for an option win", () => {
    const { hints } = hintsFor("#SBATCH --time=5\n#SBATCH --time=10\n");
    assert.equal(hints.constraints?.length, 1);
    assert.equal(hints.constraints?.[0].value, "10");
  });

  it("maps --output and --error to the log files, keeping Slurm's patterns", () => {
    const { hints, notes } = hintsFor(
      "#SBATCH --output=logs/job_%j.out\n#SBATCH -e logs/job_%j.err\n",
    );
    assert.deepEqual(hints.outputFile, {
      value: "logs/job_%j.out",
      source: "--output=logs/job_%j.out",
    });
    assert.deepEqual(hints.errorFile, {
      value: "logs/job_%j.err",
      source: "-e logs/job_%j.err",
    });
    assert.deepEqual(notes, []);
  });

  it("sends errors to the output file when only --output is given, as Slurm does", () => {
    const { hints } = hintsFor("#SBATCH -o run.log\n");
    assert.equal(hints.outputFile?.value, "run.log");
    assert.equal(hints.errorFile?.value, "run.log");
    assert.match(hints.errorFile?.source ?? "", /-o run\.log/);
  });

  it("does not invent an error file for --error alone", () => {
    const { hints } = hintsFor("#SBATCH --error=err.log\n");
    assert.equal(hints.errorFile?.value, "err.log");
    assert.equal(hints.outputFile, undefined);
  });

  it("explains what a Workbench Job cannot take", () => {
    const { notes, hints } = hintsFor(
      [
        "#SBATCH --nodes=4",
        "#SBATCH --ntasks=8",
        "#SBATCH --input=in.txt",
        "#SBATCH --array=1-10",
        "#SBATCH --chdir=/tmp",
        "#SBATCH --wrap=hostname",
        "",
      ].join("\n"),
    );
    assert.deepEqual(notes, [
      "--nodes=4 is not applied: a Workbench Job runs on one node.",
      "--input=in.txt is not applied: the Launcher manages the job's input.",
      "--array=1-10 is not applied: Workbench Jobs do not support job arrays.",
      "--chdir=/tmp is not applied: set the working directory in the dialog instead.",
      "--wrap=hostname is not applied: Workbench Jobs run the script itself.",
      "--ntasks=8 is not applied: a Workbench Job runs on one node.",
    ]);
    assert.deepEqual(hints.warnings, notes);
    assert.equal(hints.constraints, undefined);
  });

  it("applies several tasks on one node as CPUs, and says what that means", () => {
    const { hints, notes } = hintsFor("#SBATCH -n 2\n");
    assert.deepEqual(hints.resources?.cpuCount, { value: 2, source: "-n 2" });
    assert.equal(notes.length, 1);
    assert.match(
      notes[0],
      /^-n 2 is applied as 2 CPUs \(2 tasks \u00d7 1 CPU\)/,
    );
    assert.match(notes[0], /runs your script once, as one task/);
    assert.deepEqual(hints.warnings, notes);
  });

  it("multiplies the tasks by the CPUs per task", () => {
    const { hints, notes } = hintsFor(
      "#SBATCH --ntasks=4\n#SBATCH --cpus-per-task=2\n#SBATCH --nodes=1\n",
    );
    assert.equal(hints.resources?.cpuCount?.value, 8);
    assert.match(
      hints.resources?.cpuCount?.source ?? "",
      /--ntasks=4 and --cpus-per-task=2/,
    );
    assert.match(notes[0], /4 tasks \u00d7 2 CPUs/);
  });

  it("reads --ntasks-per-node like --ntasks, and --ntasks wins", () => {
    assert.equal(
      hintsFor("#SBATCH --ntasks-per-node=3\n").hints.resources?.cpuCount
        ?.value,
      3,
    );
    assert.equal(
      hintsFor("#SBATCH --ntasks=2\n#SBATCH --ntasks-per-node=5\n").hints
        .resources?.cpuCount?.value,
      2,
    );
  });

  it("uses the CPUs of several tasks for --mem-per-cpu", () => {
    const { hints } = hintsFor("#SBATCH -n 4\n#SBATCH --mem-per-cpu=1G\n");
    assert.equal(hints.resources?.cpuCount?.value, 4);
    assert.equal(hints.resources?.memoryMb?.value, 4096);
  });

  it("does not apply tasks across several nodes", () => {
    const { hints, notes } = hintsFor("#SBATCH -N 2\n#SBATCH -n 8\n");
    assert.equal(hints.resources, undefined);
    assert.deepEqual(notes, [
      "-N 2 is not applied: a Workbench Job runs on one node.",
      "-n 8 is not applied: a Workbench Job runs on one node.",
    ]);
  });

  it("says nothing about one task, and explains an invalid count", () => {
    assert.deepEqual(hintsFor("#SBATCH -n 1\n").notes, []);
    assert.equal(hintsFor("#SBATCH -n 1\n").hints.resources, undefined);
    assert.deepEqual(hintsFor("#SBATCH -n lots\n").notes, [
      "-n lots is not applied: it is not a whole number of tasks.",
    ]);
  });

  it("accepts the values that a Workbench Job can take", () => {
    const { notes } = hintsFor(
      "#SBATCH --nodes=1\n#SBATCH -n 1\n#SBATCH --ntasks-per-node=1\n",
    );
    assert.deepEqual(notes, []);
  });

  it("explains values it cannot use", () => {
    const { notes } = hintsFor(
      "#SBATCH --mem=0\n#SBATCH --cpus-per-task=many\n#SBATCH --exclusive\n#SBATCH --gpus=lots\n",
    );
    assert.deepEqual(notes, [
      "--mem=0 is not applied: the job dialog needs an amount of memory, not all of it.",
      "--cpus-per-task=many is not applied: it is not a whole number of CPUs.",
      "--exclusive is not applied: the job dialog only takes options that have a value.",
      "--gpus=lots is not applied: it is not a GPU count.",
    ]);
  });

  it("gives no hints for a script without directives", () => {
    const { hints, notes } = hintsFor("#!/bin/bash\necho hi\n");
    assert.deepEqual(hints, {});
    assert.deepEqual(notes, []);
  });
});
