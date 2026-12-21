// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
//
// Reading Slurm batch scripts: the `#SBATCH` directives at the top of a script, its `#!` line, and
// the interpreter to use when a script has none. This module does not use the vscode API, so it can
// be unit tested without a VS Code host.

/** One `#SBATCH` option, e.g. `--time=00:10:00`. */
export interface Directive {
  /** The long option name without dashes (`time`); short options are mapped (`-t` becomes `time`). */
  option: string;
  /** The option's value, if it has one. Flags such as `--exclusive` have none. */
  value?: string;
  /** The option as it was written, for display (`-t 10`). */
  raw: string;
  /** The 1-based line of the script. */
  line: number;
}

/** Short sbatch options and the long options they stand for. */
export const SHORT_OPTIONS: Readonly<Record<string, string>> = {
  A: "account",
  a: "array",
  C: "constraint",
  c: "cpus-per-task",
  D: "chdir",
  d: "dependency",
  e: "error",
  G: "gpus",
  H: "hold",
  J: "job-name",
  L: "licenses",
  M: "clusters",
  N: "nodes",
  n: "ntasks",
  o: "output",
  p: "partition",
  q: "qos",
  S: "core-spec",
  t: "time",
  w: "nodelist",
  x: "exclude",
};

/** Splits a string like a shell would: whitespace separates, quotes group, an unquoted `#` starts a comment. */
export function splitArguments(text: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inToken = false;
  let quote: '"' | "'" | undefined;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) {
        quote = undefined;
      } else if (ch === "\\" && quote === '"' && i + 1 < text.length) {
        const next = text[i + 1];
        if (next === '"' || next === "\\" || next === "$" || next === "`") {
          current += next;
          i++;
        } else {
          current += ch;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
    } else if (ch === "\\" && i + 1 < text.length) {
      current += text[++i];
      inToken = true;
    } else if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current);
        current = "";
        inToken = false;
      }
    } else if (ch === "#" && !inToken) {
      break;
    } else {
      current += ch;
      inToken = true;
    }
  }
  if (inToken) {
    tokens.push(current);
  }
  return tokens;
}

/** Turns the arguments after `#SBATCH` into options. */
function parseOptions(tokens: string[], line: number): Directive[] {
  const directives: Directive[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.startsWith("--") && token.length > 2) {
      const body = token.slice(2);
      const eq = body.indexOf("=");
      if (eq >= 0) {
        directives.push({
          option: body.slice(0, eq),
          value: body.slice(eq + 1),
          raw: token,
          line,
        });
      } else if (
        i + 1 < tokens.length &&
        !tokens[i + 1].startsWith("-") &&
        !NO_VALUE_OPTIONS.has(body)
      ) {
        directives.push({
          option: body,
          value: tokens[i + 1],
          raw: `${token} ${tokens[i + 1]}`,
          line,
        });
        i++;
      } else {
        directives.push({ option: body, raw: token, line });
      }
    } else if (token.startsWith("-") && token.length > 1) {
      const letter = token[1];
      const option = SHORT_OPTIONS[letter] ?? letter;
      if (token.length > 2) {
        // -t10 or -t=10
        const rest = token.slice(2);
        directives.push({
          option,
          value: rest.startsWith("=") ? rest.slice(1) : rest,
          raw: token,
          line,
        });
      } else if (
        i + 1 < tokens.length &&
        !tokens[i + 1].startsWith("-") &&
        !NO_VALUE_OPTIONS.has(option)
      ) {
        directives.push({
          option,
          value: tokens[i + 1],
          raw: `${token} ${tokens[i + 1]}`,
          line,
        });
        i++;
      } else {
        directives.push({ option, raw: token, line });
      }
    }
    // A bare word is not an option; sbatch would reject it, so it is ignored here.
  }
  return directives;
}

/** Options that never take a value, so the next word is not theirs. */
const NO_VALUE_OPTIONS = new Set([
  "exclusive",
  "hold",
  "H",
  "no-requeue",
  "requeue",
  "oversubscribe",
  "overcommit",
  "contiguous",
  "parsable",
  "reboot",
  "spread-job",
  "test-only",
  "use-min-nodes",
  "verbose",
  "wait",
  "wait-all-nodes",
]);

/**
 * The `#SBATCH` directives of a script. Like sbatch, this reads only the lines before the first
 * command: blank lines and comments (including the `#!` line) may come before and between
 * directives, but the first other line ends the directives.
 */
export function scrapeDirectives(text: string): Directive[] {
  const directives: Directive[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "") {
      continue;
    }
    const match = /^#SBATCH(?:\s+(.*))?$/.exec(line);
    if (match) {
      directives.push(...parseOptions(splitArguments(match[1] ?? ""), i + 1));
    } else if (!line.startsWith("#")) {
      break;
    }
  }
  return directives;
}

/** True if the script has at least one `#SBATCH` directive, which is how a Slurm batch script is recognised. */
export function isSlurmScript(text: string): boolean {
  return scrapeDirectives(text).length > 0;
}

/** The directives as the user wrote them, for display in the job dialog. */
export function describeDirectives(directives: Directive[]): string {
  return directives.map((d) => d.raw).join("  ");
}

export interface Shebang {
  /** Everything after `#!`, trimmed, e.g. `/usr/bin/env -S python3 -u`. */
  command: string;
}

/** The `#!` line of a script, if its first line is one. */
export function parseShebang(text: string): Shebang | undefined {
  const first = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  if (!first.startsWith("#!")) {
    return undefined;
  }
  const command = first.slice(2).trim();
  return command ? { command } : undefined;
}

/**
 * The interpreters to use for a script without a `#!` line, by file extension (lower case, with the
 * dot). A value is a command name, looked up with `env`, or an absolute path.
 */
export const DEFAULT_INTERPRETERS: Readonly<Record<string, string>> = {
  ".r": "Rscript",
  ".py": "python3",
  ".sh": "bash",
  ".bash": "bash",
  ".sbatch": "bash",
  ".slurm": "bash",
};

/** What runs the script. */
export interface InterpreterChoice {
  /** Where the choice came from. */
  source: "shebang" | "extension" | "default";
  /** The `#!` command to put on a script that has none; undefined when the script has its own. */
  command?: string;
  /** Something to tell the user about the choice. */
  warning?: string;
}

/** The file extension of a path, lower case with the dot, or "". */
export function fileExtension(fileName: string): string {
  const name = fileName.split(/[\\/]/).at(-1) ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

/**
 * Decides how a script runs: with its own `#!` line if it has one (that is what sbatch does), else
 * by its file extension, else with bash and a warning.
 */
export function chooseInterpreter(
  text: string,
  fileName: string,
  interpreters: Readonly<Record<string, string>> = DEFAULT_INTERPRETERS,
): InterpreterChoice {
  if (parseShebang(text)) {
    return { source: "shebang" };
  }
  const table: Record<string, string> = {};
  for (const [ext, command] of Object.entries({
    ...DEFAULT_INTERPRETERS,
    ...interpreters,
  })) {
    table[ext.toLowerCase()] = command;
  }
  const ext = fileExtension(fileName);
  const command = ext ? table[ext]?.trim() : undefined;
  if (command) {
    return {
      source: "extension",
      command: shebangCommand(command),
      warning: `The script has no #! line. It runs with ${command}, chosen from its ${ext} file extension.`,
    };
  }
  return {
    source: "default",
    command: shebangCommand("bash"),
    warning:
      "The script has no #! line and its file extension is not known. It runs with bash. " +
      "Add a #! line to the script, or change the --interpreter argument.",
  };
}

/** A command as the text after `#!`: absolute paths as they are, names through env. */
export function shebangCommand(command: string): string {
  const trimmed = command.trim();
  return trimmed.startsWith("/") ? trimmed : `/usr/bin/env ${trimmed}`;
}
