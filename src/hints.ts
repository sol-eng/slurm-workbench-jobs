// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
//
// From `#SBATCH` directives to launch hints for the Posit Workbench job dialog. This module does not
// use the vscode API, so it can be unit tested without a VS Code host.
import type { Directive } from "./directives.ts";
import type { LaunchHints } from "./posit-workbench-api.ts";

/** Candidate names of the dialog fields that administrators expose for common options. */
export const DEFAULT_CONSTRAINT_NAMES: Readonly<
  Record<string, readonly string[]>
> = {
  time: ["time limit", "wall time", "walltime"],
  account: ["slurm account"],
  qos: ["quality of service"],
  "mail-user": ["email", "e-mail"],
  ntasks: ["tasks", "number of tasks"],
  "ntasks-per-node": ["tasks per node"],
  nodes: ["number of nodes"],
};

export interface HintsOptions {
  /**
   * The slurmJobs.constraintMap setting: for an option, the names of the dialog fields that take it.
   * Without an entry, a field is found by the option's own name.
   */
  constraintMap?: Readonly<Record<string, string | readonly string[]>>;
  /** The partition that the current session runs in, for a script that does not name one. */
  sessionPartition?: string;
}

export interface DirectiveHints {
  hints: LaunchHints;
  /** Directives that no hint can express, as messages for the user. */
  notes: string[];
}

/** `--mem` and similar values in megabytes. A bare number is megabytes, like in Slurm. `0` means all the memory. */
export function parseMemoryMb(value: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*([KMGT])?B?$/i.exec(value.trim());
  if (!match) {
    return undefined;
  }
  const amount = parseFloat(match[1]);
  const factor =
    { K: 1 / 1024, M: 1, G: 1024, T: 1024 * 1024 }[
      (match[2] ?? "M").toUpperCase() as "K" | "M" | "G" | "T"
    ] ?? 1;
  const mb = Math.ceil(amount * factor);
  return mb > 0 ? mb : undefined;
}

export interface GpuRequest {
  count: number;
  type?: string;
}

/** `gpu`, `gpu:2`, `gpu:a100`, `gpu:a100:2`, or (for --gpus) `2`, `a100:2`. */
function parseGpu(parts: string[]): GpuRequest | undefined {
  const isCount = (s: string) => /^\d+$/.test(s);
  if (parts.length === 0) {
    return { count: 1 };
  }
  if (parts.length === 1) {
    return isCount(parts[0])
      ? positive({ count: parseInt(parts[0], 10) })
      : { count: 1, type: parts[0] };
  }
  if (parts.length === 2 && isCount(parts[1])) {
    return positive({ count: parseInt(parts[1], 10), type: parts[0] });
  }
  return undefined;
}

function positive(gpu: GpuRequest): GpuRequest | undefined {
  return gpu.count > 0 ? gpu : undefined;
}

/**
 * Splits a `--gres` value into the GPU request and the other resources. `gpu:a100:2,shard:4` is a GPU
 * request of two A100s and `shard:4`.
 */
export function parseGres(value: string): { gpu?: GpuRequest; other: string } {
  let gpu: GpuRequest | undefined;
  const other: string[] = [];
  for (const entry of value.split(",").map((e) => e.trim())) {
    if (!entry) {
      continue;
    }
    const [name, ...rest] = entry.split(":");
    const parsed = name.toLowerCase() === "gpu" ? parseGpu(rest) : undefined;
    if (parsed && !gpu) {
      gpu = parsed;
    } else {
      other.push(entry);
    }
  }
  return { gpu, other: other.join(",") };
}

const ONE = /^1(?:-1)?$/;

/** Options that a Workbench Job cannot take, and why. */
const NOT_APPLIED: Record<string, (d: Directive) => string | undefined> = {
  input: () => "the Launcher manages the job's input",
  chdir: () => "set the working directory in the dialog instead",
  export: () => "the Launcher sets up the job's environment",
  "export-file": () => "the Launcher sets up the job's environment",
  "get-user-env": () => "the Launcher sets up the job's environment",
  uid: () => "the job always runs as you",
  gid: () => "the job always runs as you",
  array: () => "Workbench Jobs do not support job arrays",
  dependency: () => "Workbench Jobs do not support job dependencies",
  wrap: () => "Workbench Jobs run the script itself",
  wait: () => "Workbench Jobs are not waited for",
  parsable: () => "it only changes what sbatch prints",
  "test-only": () => "it only validates a submission",
};

/** The names that a dialog field for an option can have. */
function candidateNames(
  option: string,
  map: HintsOptions["constraintMap"],
): string[] {
  const mapped = map?.[option];
  const configured =
    mapped === undefined
      ? []
      : typeof mapped === "string"
        ? [mapped]
        : [...mapped];
  return [...configured, ...(DEFAULT_CONSTRAINT_NAMES[option] ?? [])];
}

/** Turns the directives of a script into hints for the dialog. */
export function directivesToHints(
  directives: Directive[],
  options: HintsOptions = {},
): DirectiveHints {
  // Like sbatch, the last directive for an option wins.
  const byOption = new Map<string, Directive>();
  for (const d of directives) {
    byOption.set(d.option, d);
  }

  const hints: LaunchHints = {};
  const notes: string[] = [];
  const resources: NonNullable<LaunchHints["resources"]> = {};
  const constraints: NonNullable<LaunchHints["constraints"]>[number][] = [];
  const skip = (d: Directive, why: string) =>
    notes.push(`${d.raw} is not applied: ${why}.`);

  const number = (d: Directive) =>
    d.value !== undefined && /^\d+$/.test(d.value) && parseInt(d.value, 10) > 0
      ? parseInt(d.value, 10)
      : undefined;

  let gresOther: { d: Directive; value: string } | undefined;

  for (const d of byOption.values()) {
    const source = d.raw;
    switch (d.option) {
      case "partition":
        if (d.value) {
          hints.queue = { value: d.value, source };
        } else {
          skip(d, "it has no value");
        }
        break;
      case "output":
      case "error":
        if (d.value) {
          // Slurm file name patterns such as %j are kept: the Launcher passes the path on to sbatch
          hints[d.option === "output" ? "outputFile" : "errorFile"] = {
            value: d.value,
            source,
          };
        } else {
          skip(d, "it has no file name");
        }
        break;
      case "job-name":
        if (d.value) {
          hints.jobName = { value: d.value, source };
        }
        break;
      case "cpus-per-task": {
        const cpus = number(d);
        if (cpus) {
          resources.cpuCount = { value: cpus, source };
        } else {
          skip(d, "it is not a whole number of CPUs");
        }
        break;
      }
      case "mem": {
        const mb = parseMemoryMb(d.value ?? "");
        if (mb) {
          resources.memoryMb = { value: mb, source };
        } else {
          skip(d, "the job dialog needs an amount of memory, not all of it");
        }
        break;
      }
      case "mem-per-cpu":
      case "nodes":
      case "ntasks":
      case "ntasks-per-node":
        // handled below, once the number of CPUs and nodes is known
        break;
      case "gres": {
        const { gpu, other } = parseGres(d.value ?? "");
        if (gpu) {
          resources.gpus = { value: gpu, source };
        }
        if (other) {
          gresOther = { d, value: other };
        }
        break;
      }
      case "gpus":
      case "gpus-per-node": {
        // [type:]count, unlike --gres where a single word after "gpu:" is the type
        const parts = (d.value ?? "").split(":").filter(Boolean);
        const gpu = /^\d+$/.test(parts.at(-1) ?? "")
          ? parseGpu(parts)
          : undefined;
        if (gpu) {
          resources.gpus ??= { value: gpu, source };
        } else {
          skip(d, "it is not a GPU count");
        }
        break;
      }
      default: {
        const reason = NOT_APPLIED[d.option]?.(d);
        if (reason) {
          skip(d, reason);
        } else if (d.option in NOT_APPLIED) {
          // an allowed value, such as --nodes=1: nothing to do
        } else if (d.value === undefined || d.value === "") {
          skip(d, "the job dialog only takes options that have a value");
        } else {
          constraints.push({
            option: d.option,
            value: d.value,
            names: candidateNames(d.option, options.constraintMap),
            source,
          });
        }
      }
    }
  }

  // Without --partition, the job goes where the session runs, not to the cluster's default partition
  if (!hints.queue && options.sessionPartition) {
    hints.queue = {
      value: options.sessionPartition,
      source: `The session's partition (${options.sessionPartition})`,
    };
  }

  if (hints.outputFile && !hints.errorFile && !byOption.has("error")) {
    // Without --error, Slurm writes standard error to the --output file as well
    hints.errorFile = {
      value: hints.outputFile.value,
      source: `${hints.outputFile.source ?? "--output"} (also for errors)`,
    };
  }

  // Nodes and tasks. The Launcher starts every job with --ntasks=1 --nodes=1, and a Workbench Job runs the script
  // once, as one task. An administrator can make `nodes` and `ntasks` fields of the dialog (constraints=), and a
  // field's value comes later on the sbatch command line, so it wins. Without such a field, several tasks on one
  // node become CPUs (tasks times CPUs per task), which suits threads and mpirun but not srun, and the user is told.
  let cpusForMemory: number | undefined;
  const nodesDirective = byOption.get("nodes");
  const multiNode = !!nodesDirective && !ONE.test(nodesDirective.value ?? "");
  const oneNodeOnly = "a Workbench Job runs on one node";
  if (nodesDirective && multiNode) {
    constraints.push({
      option: "nodes",
      value: nodesDirective.value ?? "",
      names: candidateNames("nodes", options.constraintMap),
      source: nodesDirective.raw,
      fallback: {
        warnings: [
          `${nodesDirective.raw} is not applied: ${oneNodeOnly}, unless your administrator offers a Nodes field.`,
        ],
      },
    });
  }

  const tasksDirective =
    byOption.get("ntasks") ?? byOption.get("ntasks-per-node");
  if (tasksDirective) {
    const tasks = /^\d+$/.test(tasksDirective.value ?? "")
      ? parseInt(tasksDirective.value ?? "", 10)
      : 0;
    if (tasks < 1) {
      skip(tasksDirective, "it is not a whole number of tasks");
    } else if (tasks > 1) {
      const base = {
        option: tasksDirective.option,
        value: String(tasks),
        names: candidateNames(tasksDirective.option, options.constraintMap),
        source: tasksDirective.raw,
      };
      if (multiNode) {
        constraints.push({
          ...base,
          fallback: {
            warnings: [
              `${tasksDirective.raw} is not applied: ${oneNodeOnly}, unless your administrator offers a Tasks field.`,
            ],
          },
        });
      } else {
        const perTask = resources.cpuCount?.value ?? 1;
        const total = tasks * perTask;
        cpusForMemory = total;
        constraints.push({
          ...base,
          fallback: {
            resources: {
              cpuCount: {
                value: total,
                // Name what is applied (the job runs as one task with this many CPUs), and where it comes from
                source: resources.cpuCount
                  ? `--cpus-per-task ${total} (from ${tasksDirective.raw} and ${resources.cpuCount.source ?? "--cpus-per-task"})`
                  : `--cpus-per-task ${total} (from ${tasksDirective.raw})`,
              },
            },
            warnings: [
              `${tasksDirective.raw} is applied as ${total} CPUs (${tasks} tasks \u00d7 ${perTask} CPU${perTask === 1 ? "" : "s"}), ` +
                "because the cluster has no Tasks field. A Workbench Job runs your script once, as one task, " +
                "so srun starts a single process: use threads, mpirun or similar to use the CPUs.",
            ],
          },
        });
      }
    }
  }

  const perCpu = byOption.get("mem-per-cpu");
  if (perCpu && !byOption.has("mem")) {
    const mb = parseMemoryMb(perCpu.value ?? "");
    if (mb) {
      const cpus = cpusForMemory ?? resources.cpuCount?.value ?? 1;
      resources.memoryMb = {
        value: mb * cpus,
        source: cpus > 1 ? `${perCpu.raw} (for ${cpus} CPUs)` : perCpu.raw,
      };
    } else {
      skip(perCpu, "it is not an amount of memory");
    }
  }

  if (gresOther) {
    constraints.push({
      option: "gres",
      value: gresOther.value,
      names: ["GRES"],
      source: gresOther.d.raw,
    });
  }

  if (constraints.length) {
    hints.constraints = constraints.map((c) => ({
      ...c,
      names: c.names?.length ? c.names : undefined,
    }));
  }
  if (Object.keys(resources).length) {
    hints.resources = resources;
  }
  if (notes.length) {
    hints.warnings = notes;
  }
  return { hints, notes };
}
