// Copyright © 2026, Posit Software, PBC. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0
//
// Keeps the documentation in step with the code.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

import { DEFAULT_CONSTRAINT_NAMES } from "../src/hints.ts";
import { DEFAULT_INTERPRETERS } from "../src/directives.ts";

const root = join(import.meta.dirname, "..");
const docsDir = join(root, "docs");
const docs = (name: string) => readFileSync(join(docsDir, name), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

describe("documentation", () => {
  it("documents every setting", () => {
    const settings = docs("settings.md");
    for (const key of Object.keys(pkg.contributes.configuration.properties)) {
      assert.ok(
        settings.includes(`\`${key}\``),
        `${key} is not in settings.md`,
      );
    }
  });

  it("documents every command", () => {
    const all = readdirSync(docsDir)
      .map((f) => docs(f))
      .join("\n");
    for (const command of pkg.contributes.commands ?? []) {
      assert.ok(
        all.includes(command.title),
        `${command.title} is not documented`,
      );
    }
  });

  it("lists the known field names in settings.md", () => {
    const settings = docs("settings.md").toLowerCase();
    for (const [option, names] of Object.entries(DEFAULT_CONSTRAINT_NAMES)) {
      assert.ok(settings.includes(`\`${option}\``), `${option} is not listed`);
      for (const name of names) {
        assert.ok(
          settings.includes(name),
          `"${name}" is not listed for ${option}`,
        );
      }
    }
  });

  it("lists the default interpreters in writing-scripts.md", () => {
    const text = docs("writing-scripts.md");
    for (const [ext, command] of Object.entries(DEFAULT_INTERPRETERS)) {
      assert.ok(text.includes(`\`${ext}\``), `${ext} is not listed`);
      assert.ok(text.includes(`\`${command}\``), `${command} is not listed`);
    }
  });

  it("says that the Launcher's profiles and limits apply", () => {
    for (const text of [
      docs("index.md"),
      readFileSync(join(root, "README.md"), "utf8"),
    ]) {
      assert.match(text, /resource profiles and limits/i);
    }
    assert.match(docs("administrators.md"), /resource profiles/);
  });

  it("has no broken links between pages", () => {
    const files = [
      ...readdirSync(docsDir).map((f) => join(docsDir, f)),
      join(root, "README.md"),
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
        const target = join(dirname(file), match[1]);
        assert.ok(
          existsSync(target),
          `${file} links to ${match[1]}, which does not exist`,
        );
      }
    }
  });
});
