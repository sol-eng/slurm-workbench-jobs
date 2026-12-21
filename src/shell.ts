// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
//
// How a script runs as a Workbench Job: with the interpreter on its `#!` line, or one chosen by its
// file extension. This module does not use the vscode API, so it can be unit tested without a VS Code host.
import {
  chooseInterpreter,
  DEFAULT_INTERPRETERS,
  parseShebang,
  scrapeDirectives,
  splitArguments,
} from "./directives.ts";
import type { ResolvedScriptType } from "./posit-workbench-api.ts";

export interface ShellJobInput {
  /** The start of the script. */
  text: string;
  /** The script's file name, for choosing an interpreter when it has no #! line. */
  fileName: string;
  /** The slurmJobs.interpreters setting. */
  interpreters?: Readonly<Record<string, string>>;
  /** Whether the Workbench extension reads `#SBATCH` directives into the dialog. */
  hintsSupported: boolean;
}

/** The program and arguments that a `#!` line stands for, the way Linux runs it. */
export function commandFromShebang(command: string): {
  executable: string;
  args: string[];
} {
  const trimmed = command.trim();
  const space = trimmed.search(/\s/);
  const program = space < 0 ? trimmed : trimmed.slice(0, space);
  const rest = space < 0 ? "" : trimmed.slice(space).trim();
  const isEnv = /(^|\/)env$/.test(program);

  if (isEnv && rest) {
    // `env -S "cmd arg ..."` splits its argument itself; plain `env cmd` takes the first word as the command.
    const split = rest.startsWith("-S")
      ? splitArguments(rest.slice(2).trim())
      : splitArguments(rest);
    const [executable, ...args] = split;
    if (executable) {
      return { executable, args: rest.startsWith("-S") ? args : [] };
    }
  }
  // The kernel passes everything after the program as one argument.
  return { executable: program, args: rest ? [rest] : [] };
}

export function resolveShellScript(input: ShellJobInput): ResolvedScriptType {
  const shebang = parseShebang(input.text);
  const choice = chooseInterpreter(
    input.text,
    input.fileName,
    input.interpreters ?? DEFAULT_INTERPRETERS,
  );
  const warnings: string[] = [];
  if (choice.warning) {
    warnings.push(choice.warning);
  }
  if (!input.hintsSupported && scrapeDirectives(input.text).length) {
    warnings.push(
      "This script has #SBATCH directives, but this version of the Posit Workbench extension does not read them. " +
        "Set the queue and the resources in this dialog.",
    );
  }
  const command = shebang?.command ?? choice.command ?? "/usr/bin/env bash";
  const { executable, args } = commandFromShebang(command);
  return { executable, leadingArgs: args, warnings };
}
