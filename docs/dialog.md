# What the dialog does with the directives

The extension only suggests values. The dialog applies a value when it can, and otherwise tells you. The rules protect your administrator's settings and your own edits.

## The session's partition

If a script has no `--partition` (`-p`) directive, the **Queue** is set to the partition that your current session runs in, instead of the cluster's default. This also applies to scripts without any `#SBATCH` lines. If the session does not run in a Slurm job, the queue is left alone. The rules below apply to it as to a directive.

## Your edits win

If you change a field, the dialog does not replace it. That includes the job name, the queue, the resource fields and the resource profile. If you open another script, the fields that the first script's directives filled in go back to their defaults (unless you changed them), and the new script's directives are applied.

## Resource profiles stay in charge

Your administrator may have set up **resource profiles**, which fix the CPUs, memory, GPUs, and sometimes the queue and other fields.

- **Queue and Slurm options.** A field that your selected profile fixes is greyed out in the dialog. A directive for it is not applied, and the dialog says so ("the selected resource profile sets the queue").
- **CPUs, memory and GPUs.** A profile fixes these. To apply the directives, the dialog switches to the **Custom** profile, which lets you set them yourself, but only if your administrator allows the Custom profile for you, and only if you did not pick a profile yourself. The dialog tells you that it switched. If Custom is not available to you, the directives are not applied and the dialog says so. In both cases you can still choose a profile, or change a value, by hand.
- When you open a script without resource directives, the dialog goes back to the profile it had.

## Your limits still apply

Administrators can cap what you may request, such as a maximum number of CPUs, memory or GPUs of a type. If a directive asks for more, the dialog still enters the value, shows the limit, and keeps **Start** disabled until you lower it. The job is never submitted with more than your limit.

## Log files

The **Log Files** section shows the script's `--output` and `--error` paths. It is the one place where the extension does not follow the "fixed by the profile" rule, because log files are not part of a resource profile. You can edit the paths, or empty them to get the Launcher's default files. See [Log files](directives.md#log-files).

## Messages

Under the script's arguments the dialog lists what it did not apply, one line each, for example:

- `--qos=urgent was not applied: "urgent" is not one of the allowed values of "QOS".`
- `--account=lab was not applied: Slurm has no "account" field.`
- `--partition=gpu was not applied: the selected resource profile sets the queue.`
- `--mem=64G is more than the memory that you can request (at most 16 GB).`
- `--nodes=4 is not applied: a Workbench Job runs on one node.`
- `Switched to the custom resource profile to apply --cpus-per-task=4, --mem=8G.`
