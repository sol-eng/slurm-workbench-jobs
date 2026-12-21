/*
 * api.ts
 *
 * Copyright (C) 2026 by Posit Software, PBC
 *
 * The public API of the Posit Workbench extension, returned from `activate()`.
 *
 * This file contains types only. Extensions that use the API copy it verbatim into their own
 * source tree. Additive, optional members never change `apiVersion`; a breaking change bumps it.
 *
 * Usage:
 *
 *   const ext = vscode.extensions.getExtension<PositWorkbenchApi | undefined>(WORKBENCH_EXTENSION_ID)
 *   // Don't await activation from your own activate(): the Workbench extension can take a while
 *   // to activate, or fail to outside of Workbench.
 *   ext?.activate().then((api) => {
 *     if (api?.apiVersion === 1) {
 *       context.subscriptions.push(api.registerScriptType({ ... }))
 *     }
 *   })
 */

import type * as vscode from "vscode";

export const WORKBENCH_EXTENSION_ID = "rstudio.rstudio-workbench";

export interface PositWorkbenchApi {
  readonly apiVersion: 1;

  /**
   * Adds a script type that can be run as a Workbench Job with "Run Script as Workbench Job".
   *
   * Throws if the definition is invalid, or if its id, a file extension or a language id is
   * already registered (R and Python are built in). Dispose the result to remove the type.
   */
  registerScriptType(definition: ScriptTypeDefinition): vscode.Disposable;

  /**
   * Adds a provider of launch hints: values that the job dialog fills in for a script, such as the
   * queue and placement constraints that the script asks for in a header comment. The dialog applies
   * a hint only where the cluster offers the matching field, only if the user has not edited that
   * field, and never over a value that the selected resource profile fixes, so the cluster's
   * resource profiles and limits still apply. Hints that cannot be applied are reported in the
   * dialog.
   *
   * Throws if the definition is invalid or its id is already registered. Dispose the result to
   * remove the provider.
   */
  registerLaunchHintsProvider(
    definition: LaunchHintsProviderDefinition,
  ): vscode.Disposable;

  /**
   * Whether this version of the extension supports a feature added after `apiVersion` 1 was
   * introduced. Older versions of the extension do not have this method.
   */
  supports?(feature: "launchHints"): boolean;
}

export interface ScriptTypeDefinition {
  /** Lower case identifier, `/^[a-z][a-z0-9-]{0,31}$/`. `r` and `py` are reserved. */
  id: string;
  /** Display name, e.g. `"SAS"`. */
  label: string;
  /** Language ids for which the run menus are shown, e.g. `["sas"]`. */
  languageIds: readonly string[];
  /** File extensions including the leading dot, matched case-insensitively, e.g. `[".sas"]`. */
  fileExtensions: readonly string[];
  /** Jobs are tagged `job-runtime-env:<runtimeTag>`. Defaults to `id`. `/^[A-Za-z0-9_.-]{1,32}$/` */
  runtimeTag?: string;
  /** An SVG or PNG shown next to the script in the job dialog. */
  iconPath?: vscode.Uri;
  /**
   * Shows an "<label> executable" selector in the job dialog that offers the resolved executable
   * and "Other..." for a custom path. Without it, the resolved executable is always used.
   */
  allowCustomExecutable?: boolean;
  /**
   * Called when the job dialog selects a script of this type, and again when the cluster or image
   * changes. Must settle within 10 seconds.
   */
  resolve(
    script: vscode.Uri,
    context: ScriptResolveContext,
  ): Promise<ResolvedScriptType>;
}

export interface ScriptResolveContext {
  /** The cluster selected in the job dialog, and its image or queue (if any). */
  readonly cluster?: {
    readonly name: string;
    readonly resourceId: string | null;
  };
}

/**
 * How to run a script. The job runs, as separate arguments:
 *
 *   executable ...leadingArgs ...(arguments from the dialog, initially defaultArgs) [scriptFlag] script
 *
 * The script path is always the last argument.
 */
export interface ResolvedScriptType {
  /** A command on the job's PATH, e.g. `"sasjob"`, or an absolute path. */
  executable: string;
  /** Arguments placed before the user's arguments, which the user can't change, e.g. `["run"]`. */
  leadingArgs?: readonly string[];
  /**
   * The initial arguments in the dialog's Arguments editor. Each entry is one argument, so pass
   * an option and its value as two entries. Arguments are trimmed and empty ones are dropped.
   */
  defaultArgs?: readonly string[];
  /** Placed immediately before the script path, e.g. R's `"-f"`. */
  scriptFlag?: string;
  /** Shown in the job dialog below the arguments. */
  warnings?: readonly string[];
}

export interface LaunchHintsProviderDefinition {
  /** Lower case identifier, `/^[a-z][a-z0-9-]{0,31}$/`. */
  id: string;
  /** The provider is asked about scripts whose script type has one of these language ids, e.g. `["r", "python"]`. */
  languageIds?: readonly string[];
  /** The provider is also asked about scripts with one of these file extensions, e.g. `[".sh"]`. Case-insensitive. */
  fileExtensions?: readonly string[];
  /**
   * Called when the job dialog selects a script that the provider is registered for, and again when
   * the cluster changes. Must settle within 10 seconds. Return `undefined` for a script without hints.
   */
  provide(
    script: vscode.Uri,
    context: LaunchHintsContext,
  ): Promise<LaunchHints | undefined>;
}

export interface LaunchHintsContext {
  /** The cluster selected in the job dialog. */
  readonly cluster?: {
    readonly name: string;
    readonly resourceId: string | null;
  };
  /** The id of the script's type: `"r"`, `"py"`, or one registered with `registerScriptType`. */
  readonly scriptType: string;
}

/** A suggested value. */
export interface Hint<T> {
  value: T;
  /** How the hint is named in the dialog's messages, e.g. `"--time=00:10:00"`. */
  source?: string;
}

/** What a script asks of the job dialog. Every member is optional. */
export interface LaunchHints {
  /** The job's name. */
  jobName?: Hint<string>;
  /** The queue (for Slurm: the partition). */
  queue?: Hint<string>;
  /**
   * Placement constraints that the cluster exposes as fields, such as Slurm options an administrator
   * lists in `constraints`. A hint fills the field whose name matches `option` or one of `names`,
   * ignoring case and treating `-`, `_` and space as the same.
   */
  constraints?: readonly (Hint<string> & {
    option: string;
    names?: readonly string[];
    /**
     * What to do instead when the constraint cannot be applied: the cluster has no matching field, the selected
     * resource profile fixes it, or a choice field does not offer the value. The dialog then applies the fallback
     * and shows its `warnings`, without its usual "not applied" message for the constraint. A field that the user
     * edited counts as handled: the fallback is not used.
     */
    fallback?: ConstraintFallback;
  })[];
  /**
   * Where the job's standard output is written (for Slurm: `--output`). A relative path is relative to the job's
   * working directory. File name patterns of the scheduler, such as Slurm's `%j` (the job id), are kept as they
   * are. The directory must exist: Slurm does not create it.
   */
  outputFile?: Hint<string>;
  /** Where the job's standard error is written (for Slurm: `--error`). Same rules as `outputFile`. */
  errorFile?: Hint<string>;
  /**
   * Resources for the job. The dialog applies them with the cluster's `custom` resource profile, and
   * only if that profile is available to the user and the user has not picked a profile themselves;
   * the limits the administrator set for the user still apply.
   */
  resources?: LaunchResourceHints;
  /**
   * Things to tell the user about the script's header that no hint can express, for example
   * `"--nodes=4 is not applied: a Workbench Job runs on one node."`. Shown in the dialog with the
   * script type's warnings, on the clusters that the hints are applied to (Slurm).
   */
  warnings?: readonly string[];
}

export interface LaunchResourceHints {
  /** CPUs. */
  cpuCount?: Hint<number>;
  /** Memory in megabytes (MiB). */
  memoryMb?: Hint<number>;
  /** GPUs. `type` is the GPU type name that the cluster lists, when the script asks for a particular one. */
  gpus?: Hint<{ count: number; type?: string }>;
}

/** Used instead of a constraint hint that cannot be applied. */
export interface ConstraintFallback {
  /** Resources to use instead. They replace the same members of the hints' own `resources`. */
  resources?: LaunchResourceHints;
  /** Shown instead of the "not applied" message, for example how the request was understood. */
  warnings?: readonly string[];
}
