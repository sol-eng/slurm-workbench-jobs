# For administrators

## What this extension does to your Slurm setup

Nothing outside the Launcher. The extension only suggests values for the dialog. The user starts the job from the dialog, and the Launcher Slurm plugin submits it, so your **resource profiles**, **per-user and per-group profile limits**, `allowed-partitions` and the other Launcher settings apply as for any Workbench Job:

- A field that the user's profile fixes is not changed.
- CPUs, memory and GPUs are only set with the `custom` profile, so only for users who may use it (`allow-custom-resources`), and the values are checked against the user's maximums (`max-cpus`, `max-mem-mb`, `max-gpus-<type>`).
- A queue that the user may not use is not accepted.

The only way to give a user more than before is to allow the `custom` profile.

## Make Slurm options available in the dialog

Slurm options such as the time limit, the account or the QOS appear in the dialog only if you list them with the `constraints` option in `launcher.slurm.conf`:

```ini
constraints=Time=time:1:30:00,Account=account,QOS=qos,Features=constraint
```

[Making Slurm options available: the `constraints` option](constraints.md) describes the syntax, defaults, what to expose and what not to, and how a value reaches Slurm. With names that match the options, the extension finds the fields without any setting.

### Other things the dialog needs

| Directive | Needs |
|---|---|
| `--partition` | The queue field is shown, and the partition is one the user may use (`allowed-partitions`). |
| `--cpus-per-task`, `--mem` | The cluster's CPU and memory limits (shown by default), and the `custom` profile if you use resource profiles. |
| `--gres=gpu:<n>`, `--gpus` | `enable-gpus=1`. For a type (`gpu:a100:2`), list the type in `gpu-types`. Without `gpu-types`, only plain counts work, and a request for a type is reported as not applied. |
| `--gres` for other resources | `enable-gres=1`. They go to the **GRES** field. |
| `--output`, `--error` | Nothing: they have their own fields, as a **Log Files** section in the dialog. |

## Tasks and nodes

The Slurm plugin starts every job with `sbatch --ntasks=1 --nodes=1`, so a Workbench Job is one task on one node. Scripts that run `srun` or MPI with several tasks need more. You can allow it by making `ntasks` and `nodes` fields of the dialog:

```ini
constraints=Tasks=ntasks,Nodes=nodes
```

Options from `constraints` follow the fixed `--ntasks=1 --nodes=1` on the `sbatch` command line, and for a repeated option `sbatch` uses the last one, so a value in these fields replaces the fixed one. (This has been checked on a live cluster for both options. To check yours, run `scontrol show job <id>` and look at `NumNodes`, `NumTasks` and `SubmitLine`.) The extension then fills the fields from `--ntasks`/`-n` and `--nodes`/`-N`, and falls back to CPUs where there is no field. See [Tasks and nodes](directives.md#tasks-and-nodes).

**Think about the limits before you do this.** The plugin's CPU limits (`max-cpus` and the resource profiles) count `--cpus-per-task` only. With a Tasks field, a user can request tasks × CPUs, which can be more than `max-cpus`. Slurm's own limits still apply (QOS, `MaxTRESPerUser`, accounting limits), so set those if you want a cap, or do not expose the fields. The same is true for any option that you expose with `constraints`. A first-class tasks and nodes setting in the plugin, counted against the limits, would be the better answer, and is not available yet.

## Resource profiles

If the cluster has resource profiles, a script's CPU, memory and GPU directives need the `custom` profile (see `allow-custom-resources` in `launcher.slurm.profiles.conf`). Without it, the dialog does not apply them, and tells the user. To let users run scripts with resource directives only up to a limit, allow the `custom` profile and set the maximums in the profiles file:

```ini
[*]
allow-custom-resources=0

[@data-science]
allow-custom-resources=1
max-cpus=16
max-mem-mb=65536
max-gpus-a100=2
```

## The extension and the Workbench extension

The extension needs a Posit Workbench extension that supports launch hints in your sessions. Install it with your session image or as a user extension. It does nothing outside Posit Workbench sessions.

## Turning it off

Do not install the extension, or remove it from the sessions' extensions. The dialog goes back to what it was.
