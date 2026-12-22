// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
//
// Lets Posit Workbench Jobs use the `#SBATCH` directives at the top of a script. The Posit Workbench
// extension owns "Run Script in a Workbench Job", its dialog and the Launcher; this reads the script's
// directives and suggests them to the dialog (queue, job name, resources and the placement constraints
// that the Slurm cluster offers), so the job still goes through the Launcher with its resource profiles
// and limits. It also lets shell scripts run as Workbench Jobs.
import * as vscode from "vscode";

import { scrapeDirectives } from "./directives.ts";
import { directivesToHints } from "./hints.ts";
import {
  PositWorkbenchApi,
  WORKBENCH_EXTENSION_ID,
} from "./posit-workbench-api.ts";
import { resolveShellScript } from "./shell.ts";

/** How much of a script is read to find its directives. */
const HEAD_BYTES = 64 * 1024;

/** Members that newer versions of the Workbench extension have (additive, so `apiVersion` stays 1). */
type HintsApi = PositWorkbenchApi & { supports?(feature: string): boolean };

async function readHead(uri: vscode.Uri): Promise<string> {
  const bytes = await vscode.workspace.fs.readFile(uri);
  return Buffer.from(bytes.subarray(0, HEAD_BYTES)).toString("utf8");
}

function settings() {
  const config = vscode.workspace.getConfiguration("slurmJobs");
  return {
    interpreters: config.get<Record<string, string>>("interpreters") ?? {},
    constraintMap:
      config.get<Record<string, string | string[]>>("constraintMap") ?? {},
  };
}

export function activate(context: vscode.ExtensionContext): void {
  // Only Posit Workbench sessions have the Workbench extension.
  const workbench = vscode.extensions.getExtension<HintsApi | undefined>(
    WORKBENCH_EXTENSION_ID,
  );
  if (!workbench) {
    return;
  }
  // Don't wait for it: the Workbench extension can take a while to activate.
  workbench.activate().then(
    (api) => {
      if (api?.apiVersion !== 1) {
        console.log(
          "The Posit Workbench extension does not support other script types; Slurm directives are not used.",
        );
        return;
      }
      const hintsSupported = api.supports?.("launchHints") === true;
      try {
        context.subscriptions.push(
          api.registerScriptType({
            id: "shell",
            label: "Shell script",
            languageIds: ["shellscript"],
            fileExtensions: [".sh", ".bash", ".sbatch", ".slurm"],
            runtimeTag: "shell",
            iconPath: vscode.Uri.joinPath(
              context.extensionUri,
              "icons",
              "slurm.svg",
            ),
            allowCustomExecutable: true,
            resolve: async (script) =>
              resolveShellScript({
                text: await readHead(script),
                fileName: script.path,
                interpreters: settings().interpreters,
                hintsSupported,
              }),
          }),
        );
        if (hintsSupported && api.registerLaunchHintsProvider) {
          context.subscriptions.push(
            api.registerLaunchHintsProvider({
              id: "slurm-directives",
              languageIds: ["shellscript", "r", "python"],
              fileExtensions: [".sh", ".bash", ".sbatch", ".slurm"],
              provide: async (script) => {
                const directives = scrapeDirectives(await readHead(script));
                const { hints } = directivesToHints(directives, {
                  constraintMap: settings().constraintMap,
                  // Slurm sets this in the job that the session runs in; unset for other sessions
                  sessionPartition: process.env.SLURM_JOB_PARTITION,
                });
                return Object.keys(hints).length ? hints : undefined;
              },
            }),
          );
        } else {
          console.log(
            "This version of the Posit Workbench extension does not read launch hints; #SBATCH directives are not used.",
          );
        }
      } catch (error) {
        console.warn("Could not register with Workbench Jobs:", error);
      }
    },
    (error) => {
      console.warn("The Posit Workbench extension did not activate:", error);
    },
  );
}

export function deactivate(): void {}
