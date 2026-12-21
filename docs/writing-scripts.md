# Writing scripts

## The directives

Put `#SBATCH` lines at the top of the script, before the first command. Blank lines and ordinary comments, including the `#!` line, may come before and between them. A `#SBATCH` line after the first command is an ordinary comment, as for `sbatch`. The line must start with `#SBATCH`: `# SBATCH` is a comment.

```bash
#!/bin/bash
#SBATCH --job-name=analysis
#SBATCH --partition=batch
#SBATCH --time=02:00:00
#SBATCH --cpus-per-task=4
#SBATCH --mem=8G

module load R
Rscript analysis.R
```

Long and short options both work (`--time=10`, `--time 10`, `-t 10`, `-t10`), and so do several options on one line. Quote values that contain spaces. See `man sbatch` for all the options, and [How the directives become dialog values](directives.md) for the ones that the dialog uses.

## Shell, R and Python scripts

`#` starts a comment in shell, R and Python, so the same lines work in all three:

```r
#!/usr/bin/env Rscript
#SBATCH --time=00:10:00
#SBATCH --mem=4G

cat("Hello from R\n")
```

```python
#!/usr/bin/env python3
#SBATCH --time=00:10:00
#SBATCH --mem=4G

print("Hello from Python")
```

R and Python scripts still run as R and Python jobs, with the R or Python version that you choose in the dialog. The `#!` line is not used for them.

## How a shell script runs

The extension adds **Shell script** to the types that **Run Script in a Workbench Job** can run: `.sh`, `.bash`, `.sbatch` and `.slurm` files. The job runs the script with the interpreter on its `#!` line, as the system would run it. In the dialog you can choose another executable with **Other...**.

### A shell script without a `#!` line

The extension picks the interpreter by file extension and says so in the dialog:

| File extension | Interpreter |
|---|---|
| `.sh`, `.bash`, `.sbatch`, `.slurm` | `bash` |
| `.r` | `Rscript` |
| `.py` | `python3` |
| anything else, or no extension | `bash`, with a warning |

Add more with the [`slurmJobs.interpreters`](settings.md) setting. The extension does not guess from the content of the file. Add a `#!` line, or choose the executable in the dialog, if the choice is wrong.
