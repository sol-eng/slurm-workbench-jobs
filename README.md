# Slurm Directives for Posit Workbench Jobs

A VS Code / Positron extension that reads the `#SBATCH` directives at the top of a script and fills in the Posit Workbench **Run Workbench Job** dialog with them: queue, job name, output and error files, CPUs, memory, GPUs and the Slurm options that your administrator makes available. The job still goes through the Posit Launcher, so your resource profiles and limits apply.

- [Overview and a first job](docs/index.md)
- [Demo video](docs/demo.md)
- [How the directives become dialog values](docs/directives.md)
- [What the dialog does with the directives](docs/dialog.md)
- [Writing scripts](docs/writing-scripts.md)
- [Settings](docs/settings.md)
- [For administrators](docs/administrators.md)
- [The `constraints` option](docs/constraints.md)
- [Troubleshooting](docs/troubleshooting.md)

It needs a Posit Workbench extension that supports launch hints (`registerLaunchHintsProvider`).

## Install

Download the `.vsix` from the [latest release](https://github.com/sol-eng/slurm-workbench-jobs/releases/latest) and run **Extensions: Install from VSIX** in your session.

The documentation is also published as a [site](https://upgraded-journey-jk4ze28.pages.github.io/), for people who can read this repository.

## Development

```sh
npm install
npm run check      # type-check and run the tests
npm run build      # bundle to dist/
npm run package    # build a .vsix
```

The tests need Node.js 22 or later. `src/posit-workbench-api.ts` is copied from `rstudio-workbench-vscode-ext`'s `src/api.ts`.

## Releasing

Set the version in `package.json` (`npm version <version> --no-git-tag-version`), commit, then push a matching tag:

```sh
git tag v<version> && git push origin v<version>
```

The Release workflow checks the tag against the version, runs the tests and publishes the `.vsix`.

## License

Apache-2.0
