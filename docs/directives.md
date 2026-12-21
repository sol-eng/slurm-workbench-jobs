# How the directives become dialog values

Only the `#SBATCH` lines at the top of the script count, as for `sbatch`: lines before the first command. See [Writing scripts](writing-scripts.md). If an option appears more than once, the last one wins, as in `sbatch`.

| Directive | In the dialog |
|---|---|
| `--partition`, `-p` | **Queue** |
| `--job-name`, `-J` | **Job name** (the first 30 characters) |
| `--output`, `-o`, `--error`, `-e` | **Output file** and **Error file** in the **Log Files** section of the dialog. See [Log files](#log-files). |
| `--cpus-per-task`, `-c` | **CPUs** |
| `--ntasks`, `-n`, `--ntasks-per-node`, `--nodes`, `-N` | A **Tasks** or **Nodes** field, if your administrator made one available. Without one, several tasks on one node become **CPUs**. See [Tasks and nodes](#tasks-and-nodes). |
| `--mem` | **Memory**. `K`, `M`, `G` and `T` units are understood; a bare number is megabytes, as in Slurm. `--mem=0` (all the memory) is not applied. |
| `--mem-per-cpu` | **Memory**, multiplied by the CPUs. Ignored when `--mem` is there as well. |
| `--gres=gpu:<n>`, `--gres=gpu:<type>:<n>` | **GPUs**, or the **GPUs (type)** field of that type. |
| `--gpus`, `--gpus-per-node` | The same, as `<n>` or `<type>:<n>`. |
| Other `--gres` values, such as `shard:4` | The **GRES** field, if your administrator turned on `enable-gres`. |
| Any other option with a value: `--time`, `--account`, `--qos`, `--constraint`, `--mail-user`, and so on | The field that your administrator made available for that option, found by name. See below. |

## Finding the field for an option

Your administrator decides which Slurm options appear in the dialog as fields, and what to call them (see [For administrators](administrators.md)). The extension looks for a field whose name is the option's name, ignoring case and treating `-`, `_` and spaces as the same: `--time` fills a field called **Time**, `--mail-user` fills **Mail user**.

A few common names are known as well: `--time` also finds **Time limit**, **Wall time** and **Walltime**; `--account` finds **Slurm account**; `--qos` finds **Quality of service**; `--mail-user` finds **Email**. If your administrator used another name, set `slurmJobs.constraintMap` (see [Settings](settings.md)), for example `{ "time": "Max runtime" }`.

Where a field offers a fixed list of values, the directive's value must be one of them.

## Tasks and nodes

The Launcher starts every job as **one task on one node** (`sbatch --ntasks=1 --nodes=1`), and a Workbench Job runs your script once. That is enough for most scripts, but a script that starts several tasks itself, for example with `srun` or MPI, needs Slurm to allocate several tasks.

- **If your administrator made Tasks and Nodes available as fields** (see [For administrators](administrators.md#tasks-and-nodes)), the extension fills them with `--ntasks` / `-n` and `--nodes` / `-N`, and Slurm allocates exactly what the script asks for, so `srun` starts the tasks. The CPUs field then holds `--cpus-per-task` only, as in the script.
- **If there is no Tasks field** and the job is on one node, `--ntasks=N` (also `-n N` and `--ntasks-per-node=N`) is applied as **CPUs**: N times `--cpus-per-task`. The dialog tells you, for example:

  > `-n 2` is applied as 2 CPUs (2 tasks × 1 CPU), because the cluster has no Tasks field. A Workbench Job runs your script once, as one task, so srun starts a single process: use threads, mpirun or similar to use the CPUs.

  You then have the CPUs, but the job is not N Slurm tasks. Code that uses several cores itself (threads, `parallel`, `multiprocessing`, `mpirun -np N`) works as in a normal Slurm job with N CPUs. A script that calls `srun` to start N copies of a program starts one.
- **If there is no Nodes field** and the script asks for more than one node, `--nodes` (and the tasks with it) are not applied, and the dialog says so.

The CPUs from the second case are a request for the `custom` resource profile, so the usual rules apply: [your administrator's limits and profiles decide](dialog.md#resource-profiles-stay-in-charge).

## Log files

`--output` and `--error` choose the files that the job's standard output and standard error are written to. They appear in a **Log Files** section of the dialog, with the value from the script, so that you can review and change them. The section only shows when the script sets them (or you type in it).

```bash
#SBATCH --output=logs/confFilter_%j.out
#SBATCH --error=logs/confFilter_%j.err
```

- A relative path is relative to the job's **working directory**, as in Slurm. Change the working directory in the dialog and the log files move with it.
- Slurm's file name patterns, such as `%j` (the job id), `%x` (the job name) and `%u` (your user name), are kept: Slurm fills them in when the job starts.
- With only `--output`, Slurm writes errors to the same file, and so does the dialog: it shows the same path in both fields. With only `--error`, the output goes to the Launcher's default file.
- Leave a field empty to use the Launcher's default file.
- **The folder must exist.** Slurm does not create it, and a job whose log folder is missing fails. When you start the job, the extension checks the folders and warns you if one is missing. Create it (for example `mkdir -p logs`) and run the job again.
- The Workbench Jobs view still shows the job's output: the Launcher reads it from the files that you chose. A job's own log files are not deleted when you remove the job from the view.

## What is not applied

A Workbench Job runs one task on one node, and the Launcher looks after its files and environment. So these are not applied, and the dialog tells you:

| Directive | Why |
|---|---|
| `--nodes` above 1 (and `--ntasks` with it), when there is no **Nodes** or **Tasks** field | A Workbench Job runs on one node. |
| `--input` | The Launcher manages the job's input. |
| `--chdir` | Set the working directory in the dialog. |
| `--export`, `--export-file`, `--get-user-env`, `--uid`, `--gid` | The Launcher sets up the job's environment and user. |
| `--array`, `--dependency`, `--wrap`, `--wait`, `--parsable`, `--test-only` | Not supported by Workbench Jobs. |
| Options without a value, such as `--exclusive` | The dialog only takes options that have a value. |

`--nodes=1`, `--ntasks=1` and `--ntasks-per-node=1` are fine and say nothing.

Directives are only applied on a Slurm cluster. On another cluster, such as **Local** or **Kubernetes**, the dialog ignores them and says nothing.
