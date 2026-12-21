# Troubleshooting

**The dialog does not fill in anything.**
- Check that the dialog's cluster is a **Slurm** cluster. Directives are ignored on other clusters.
- Check that the directives are at the top of the script, before the first command, and written as `#SBATCH` (no space). See [Writing scripts](writing-scripts.md).
- Your Posit Workbench extension may be older than the version that supports launch hints. Shell scripts then run as Workbench Jobs, and the dialog warns that it does not read their directives. Update the Posit Workbench extension.
- Open the extension's output in the **Developer Tools** console: it logs `This version of the Posit Workbench extension does not read launch hints` when that is the case.

**`--time=... was not applied: Slurm has no "time" field.`**
Your administrator has not made that Slurm option available in the dialog, or has given it another name. In the second case, set `slurmJobs.constraintMap` (see [Settings](settings.md)); in the first, see [For administrators](administrators.md).

**`was not applied: the selected resource profile sets ...`**
Your resource profile fixes that field. Choose the **Custom** profile, if you may use it, or another profile.

**`... the custom profile is not available to you`**
Your administrator does not allow the Custom profile for you. Your job runs with a profile's resources: choose the profile that fits your script best.

**`is more than the ... that you can request`**
The directive asks for more than your administrator allows. Lower the value in the script or the dialog.

**My R or Python script ran as an ordinary R or Python job.**
That is as designed. It still gets the dialog values from its `#SBATCH` lines, but is not run with `sbatch` or by its `#!` line.

**A shell script ran with the wrong interpreter.**
Check its `#!` line. Without one, the interpreter comes from the file extension (see [Writing scripts](writing-scripts.md)). You can also choose **Other...** in the dialog.

**`sbatch` options such as `--nodes=4` do nothing.**
A Workbench Job runs on one node. See [How the directives become dialog values](directives.md).

**`-n 2` became "2 CPUs", but `srun` starts one process.**
The cluster has no **Tasks** field, so the tasks were applied as CPUs, as described in [Tasks and nodes](directives.md#tasks-and-nodes): you get the CPUs, but your script runs once, as one Slurm task. Start the parallel work from inside the script (threads, `mpirun`, and so on), or ask your administrator to make Tasks and Nodes available (see [For administrators](administrators.md#tasks-and-nodes)).

**"The folder for the job's log file does not exist"**
The script's `--output` or `--error` points into a folder that is not there, and Slurm does not create folders. Create it (`mkdir -p logs`, relative to the job's working directory) and run the job again. Check the working directory in the dialog: a relative path starts there.

**The log file is not where I expected.**
A relative `--output` path starts in the job's working directory, which the dialog sets (by default the folder of the script or the open project), not in the folder where you started Positron. Look at the **Output file** field in the **Log Files** section, which shows the path as it is submitted, and at `scontrol show job <id>` (`StdOut=`) for the file that Slurm uses.
