# Slurm Directives for Posit Workbench Jobs

When you run a script as a Posit Workbench Job on a Slurm cluster, this extension reads the `#SBATCH` lines at the top of the script and fills in the **Run Workbench Job** dialog with them: the queue, the job name, the output and error files, CPUs, memory, GPUs, and the Slurm options that your administrator makes available, such as the time limit or the account.

You still start the job from the dialog, and the job still goes through the Posit Launcher. So the resource profiles and limits that your administrator set for you **do apply**: the extension suggests values, it does not bypass anything. See [What the dialog does with the directives](dialog.md).

```bash
#!/bin/bash
#SBATCH --partition=gpu
#SBATCH --time=02:00:00
#SBATCH --cpus-per-task=4
#SBATCH --mem=16G
#SBATCH --gres=gpu:1

python train.py
```

Open this file, select **Run Script in a Workbench Job**, and the dialog already shows the `gpu` queue, 4 CPUs, 16 GB of memory, one GPU and a two-hour time limit, where your cluster offers those fields.

## What you need

- Posit Workbench with the Slurm Launcher plugin, and a Positron Pro or VS Code session with the Posit Workbench extension. The Posit Workbench extension must be a version that supports launch hints (see its release notes). With an older one, shell scripts still run as Workbench Jobs, but the directives are ignored, and the dialog says so.
- For the Slurm options (time limit, account, QOS and so on): your administrator has to make them available in the dialog. See [For administrators](administrators.md).

## What it does

- Reads the `#SBATCH` directives of shell, R and Python scripts, as you run them from the editor or the Explorer.
- Lets shell scripts (`.sh`, `.bash`, `.sbatch`, `.slurm`) run as Workbench Jobs, with the interpreter on their `#!` line. R and Python scripts keep running as R and Python jobs, with their usual version selectors.
- Tells you in the dialog about every directive that it could not apply, and why.

## What it does not do

- It does not submit anything to Slurm itself. The Launcher submits the job, as it does for any Workbench Job.
- It does not change the dialog's fields behind your back: a field that you edited, or that your resource profile fixes, is left alone.
- It does not help you write the directives. For highlighting and completion of `#SBATCH` lines, and for a view of your Slurm jobs, the [slurm--](https://open-vsx.org/extension/xy-sss/slurm--extension) extension works well next to this one.

## More

- [Demo video](demo.md)
- [How the directives become dialog values](directives.md)
- [What the dialog does with the directives](dialog.md)
- [Writing scripts](writing-scripts.md)
- [Settings](settings.md)
- [For administrators](administrators.md)
- [The `constraints` option](constraints.md): making Slurm options available in the dialog
- [Troubleshooting](troubleshooting.md)
