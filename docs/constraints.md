# Making Slurm options available: the `constraints` option

> **About this page.** The `constraints` option of the Posit Job Launcher's Slurm plugin is not in the Posit Workbench administration guide at the time of writing. This page describes it from the plugin's source code and tests, and from using it. Check it against your Launcher version.

`constraints` in `/etc/rstudio/launcher.slurm.conf` turns Slurm options into fields of the job dialog. This extension needs it for everything that is not a built-in field of the dialog: the time limit, the account, the QOS, features, reservations, and so on. Without an entry for an option, a `#SBATCH` directive for it cannot be applied, and the dialog says so.

## What it does

For each entry, the dialog gets a text field. Whatever a user types is passed to `sbatch` as `--<option>=<value>`. The Launcher calls these fields *placement constraints*, which is why the option has that name, whatever the Slurm option actually does.

The fields appear wherever the dialog shows the cluster's options, for Workbench Jobs and for sessions, and they belong to the cluster, not to a user or a group.

## Syntax

```ini
constraints=Name=option[:default][,Name=option[:default]...]
```

A comma-separated list of entries. Example:

```ini
constraints=Time=time:1:30:00,Account=account,QOS=qos:normal,Features=constraint,Mail-user=mail-user
```

| Part | Meaning |
|---|---|
| `Name` | What the user sees as the field's label. It cannot be empty, and cannot contain spaces, `=` or `,`. Write a hyphen for a space: `Time-limit` is shown as **Time limit**. |
| `option` | The Slurm option, as its long name without the dashes: `time`, `account`, `qos`, `constraint`, `mail-user`. The plugin passes `--option=value`. It cannot be empty. Short options (`-t`) and options that take no value (`--exclusive`) cannot be used. |
| `default` | Optional. Everything after the first `:` is the default, so it may itself contain colons (`time:1:30:00`). It cannot contain a comma. The field starts with it, and an empty field sends it. |

The Slurm plugin refuses to start, and logs `Invalid Slurm constraint '...'` with the reason, if an entry has no `=`, more than one `=`, an empty name or an empty option.

Defaults need a Launcher version that supports them. On an older one an entry with a default is not understood, so check your version before you use one.

## How a value reaches Slurm

- A field that is empty and has no default sends nothing.
- The plugin does not check the value. Slurm does, when the job is submitted, and a value that it rejects makes the submission fail with Slurm's error message.
- The plugin always starts `sbatch` with `--ntasks=1 --nodes=1`. Options from `constraints` come after those and after the CPU, memory and GPU options, and before the partition, working directory, output and error that the plugin adds last. `sbatch` uses the last of a repeated option, so a `Tasks=ntasks` field can override the fixed `--ntasks=1` (see [Tasks and nodes](administrators.md#tasks-and-nodes)), while a field for `partition`, `chdir`, `output` or `error` would be overridden by the plugin. Both overrides have been checked on a live cluster.
- A resource profile can fix a field. The dialog then shows the profile's value and disables the field.

## Choose carefully what to expose

Every user of the cluster can set every field to anything. So:

- **Do not expose options that the Launcher or your profiles already control.** The dialog has fields for the partition (queue), `--cpus-per-task` and `--mem` (CPU and memory), GPUs (`enable-gpus`, `gpu-types`), `--gres` (`enable-gres`, the reserved name `GRES`), and the Launcher sets the job name, output, error and working directory itself. A second field for one of them could override the limits that your profiles enforce.
- **Think about limits.** `account`, `qos` and `reservation` let users pick what Slurm accounts the job against. Slurm still enforces who may use them.
- **`ntasks` and `nodes` can exceed the CPU limit.** The plugin's CPU limits count `--cpus-per-task` only.

## Common entries

| Entry | Lets users set | Notes |
|---|---|---|
| `Time=time:1:30:00` | `--time`: the job's time limit | A default avoids the cluster's short default limit. |
| `Account=account` | `--account` | |
| `QOS=qos:normal` | `--qos` | |
| `Features=constraint` | `--constraint`: node features | |
| `Reservation=reservation` | `--reservation` | |
| `Mail-type=mail-type`, `Mail-user=mail-user` | `--mail-type`, `--mail-user` | |
| `Licenses=licenses` | `--licenses` | |
| `Comment=comment` | `--comment` | |
| `Tasks=ntasks`, `Nodes=nodes` | `--ntasks`, `--nodes` | See [Tasks and nodes](administrators.md#tasks-and-nodes) before you use these. |

A site-specific option that a Slurm plugin adds (a SPANK plugin) works the same way, as long as it is a long option that takes a value.

## Make the change

1. Edit `/etc/rstudio/launcher.slurm.conf` on the Workbench host.
2. Restart the Launcher (`sudo systemctl restart rstudio-launcher`, or `sudo rstudio-server restart`).
3. Open the job dialog on the Slurm cluster. The new fields appear under **Cluster Options**.
4. If the Launcher does not start, read its log (`/var/log/rstudio/launcher/rstudio-slurm-launcher.log`) for `Invalid Slurm constraint`.

## How this extension uses them

The extension fills a field from the directive for its option, found by the field's name: `--time` fills a field named **Time**, `--mail-user` fills **Mail user**. A few other names are known as well, and the [`slurmJobs.constraintMap`](settings.md) setting adds more. See [How the directives become dialog values](directives.md#finding-the-field-for-an-option).

Use names that match the option (`Time`, `Account`, `QOS`) and you need no setting at all.
