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
  it("uses the session's partition unless the script names one", () => {
    const options = { sessionPartition: "interactive" };
    for (const script of ["echo hello\n", "#SBATCH -J nightly\n"]) {
      assert.equal(hintsFor(script, options).hints.queue?.value, "interactive");
    }
    for (const script of [
      "#SBATCH -p gpu\n",
      "#SBATCH --partition=gpu\n",
    ]) {
      assert.equal(hintsFor(script, options).hints.queue?.value, "gpu");
    }
    assert.equal(hintsFor("echo hello\n").hints.queue, undefined);
  });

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
        "#SBATCH --input=in.txt",
        "#SBATCH --array=1-10",
        "#SBATCH --chdir=/tmp",
        "#SBATCH --wrap=hostname",
        "",
      ].join("\n"),
    );
    assert.deepEqual(notes, [
      "--input=in.txt is not applied: the Launcher manages the job's input.",
      "--array=1-10 is not applied: Workbench Jobs do not support job arrays.",
      "--chdir=/tmp is not applied: set the working directory in the dialog instead.",
      "--wrap=hostname is not applied: Workbench Jobs run the script itself.",
    ]);
    assert.deepEqual(hints.warnings, notes);
    assert.equal(hints.constraints, undefined);
  });

  it("offers several tasks on one node as a Tasks field, falling back to CPUs", () => {
    const { hints, notes } = hintsFor("#SBATCH -n 2\n");
    assert.equal(hints.resources, undefined);
    assert.equal(hints.constraints?.length, 1);
    const [tasks] = hints.constraints ?? [];
    assert.equal(tasks.option, "ntasks");
    assert.equal(tasks.value, "2");
    assert.equal(tasks.source, "-n 2");
    assert.deepEqual(tasks.names, ["tasks", "number of tasks"]);
    assert.deepEqual(tasks.fallback?.resources, {
      cpuCount: { value: 2, source: "--cpus-per-task 2 (from -n 2)" },
    });
    assert.match(
      tasks.fallback?.warnings?.[0] ?? "",
      /^-n 2 is applied as 2 CPUs \(2 tasks \u00d7 1 CPU\), because the cluster has no Tasks field\./,
    );
    assert.match(
      tasks.fallback?.warnings?.[0] ?? "",
      /runs your script once, as one task/,
    );
    // nothing to say yet: the dialog says it only when the fallback is used
    assert.deepEqual(notes, []);
    assert.equal(hints.warnings, undefined);
  });

  it("keeps the CPUs per task as written, and multiplies them only in the fallback", () => {
    const { hints } = hintsFor(
      "#SBATCH --ntasks=4\n#SBATCH --cpus-per-task=2\n#SBATCH --nodes=1\n",
    );
    assert.equal(hints.resources?.cpuCount?.value, 2);
    const [tasks] = hints.constraints ?? [];
    assert.equal(tasks.value, "4");
    assert.equal(tasks.fallback?.resources?.cpuCount?.value, 8);
    assert.match(
      tasks.fallback?.resources?.cpuCount?.source ?? "",
      /^--cpus-per-task 8 \(from --ntasks=4 and --cpus-per-task=2\)$/,
    );
    assert.match(tasks.fallback?.warnings?.[0] ?? "", /4 tasks \u00d7 2 CPUs/);
  });

  it("reads --ntasks-per-node like --ntasks, and --ntasks wins", () => {
    const perNode = hintsFor("#SBATCH --ntasks-per-node=3\n").hints
      .constraints?.[0];
    assert.equal(perNode?.option, "ntasks-per-node");
    assert.equal(perNode?.value, "3");
    assert.deepEqual(perNode?.names, ["tasks per node"]);
    assert.equal(perNode?.fallback?.resources?.cpuCount?.value, 3);
    const both = hintsFor(
      "#SBATCH --ntasks=2\n#SBATCH --ntasks-per-node=5\n",
    ).hints;
    assert.equal(both.constraints?.length, 1);
    assert.equal(both.constraints?.[0].option, "ntasks");
  });

  it("takes the CPUs of several tasks into account for --mem-per-cpu", () => {
    const { hints } = hintsFor("#SBATCH -n 4\n#SBATCH --mem-per-cpu=1G\n");
    assert.equal(hints.resources?.memoryMb?.value, 4096);
    assert.equal(hints.resources?.cpuCount, undefined);
  });

  it("offers several nodes as a Nodes field, otherwise explains", () => {
    const { hints } = hintsFor("#SBATCH -N 2\n#SBATCH -n 8\n");
    assert.equal(hints.resources, undefined);
    assert.deepEqual(
      hints.constraints?.map((c) => [c.option, c.value]),
      [
        ["nodes", "2"],
        ["ntasks", "8"],
      ],
    );
    assert.deepEqual(hints.constraints?.[0].names, ["number of nodes"]);
    assert.deepEqual(hints.constraints?.[0].fallback, {
      warnings: [
        "-N 2 is not applied: a Workbench Job runs on one node, unless your administrator offers a Nodes field.",
      ],
    });
    // several tasks on several nodes cannot be CPUs
    assert.deepEqual(hints.constraints?.[1].fallback, {
      warnings: [
        "-n 8 is not applied: a Workbench Job runs on one node, unless your administrator offers a Tasks field.",
      ],
    });
  });

  it("says nothing about one task or one node, and explains an invalid count", () => {
    const one = hintsFor("#SBATCH -n 1\n#SBATCH -N 1\n");
    assert.deepEqual(one.hints, {});
    assert.deepEqual(one.notes, []);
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
