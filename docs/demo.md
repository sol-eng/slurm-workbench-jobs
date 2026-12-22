# Demo

[Watch the demo video](https://github.com/sol-eng/slurm-workbench-jobs/raw/main/demo/slurm-workbench-jobs-demo.mov) (2:25, no sound, 6 MB, for people who can read this repository).

It was recorded in Positron Pro on a Slurm cluster, and runs an R script and a shell script that carry the same directives:

```bash
#SBATCH --job-name=edge-r
#SBATCH --cpus-per-task=1
#SBATCH --nodes 1
#SBATCH -n 3
#SBATCH --mem 256
#SBATCH --output run/out.log
```

## What to look for

| From | What happens |
| --- | --- |
| 0:00 | The two scripts, and the R script run in the console |
| 0:25 | **Run Script in a Workbench Job** on the R script: the dialog is already filled in with the job name, CPUs, memory, tasks and log files, and says that it switched to the custom resource profile |
| 0:45 | The job's output, and `scontrol show job` to see what Slurm was asked for: 3 tasks, 3 CPUs, 256 MB |
| 1:00 | The same with the shell script, which has no `#!` line and therefore runs with bash |
| 1:30 | A longer-running version of the shell script, and its output while it runs |
| 1:55 | The session is quit. The job keeps running, and the Workbench home page shows its details and output |

See [What the dialog does with the directives](dialog.md).
