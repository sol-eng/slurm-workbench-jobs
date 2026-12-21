# Settings

| Setting | Default | Description |
|---|---|---|
| `slurmJobs.constraintMap` | `{}` | The names of the dialog fields that take a Slurm option, for an option that your administrator exposes with a different name. The value is a field name or a list of names. Without an entry, a field is found by the option's own name. |
| `slurmJobs.interpreters` | `{}` | The interpreter for a shell script without a `#!` line, by file extension. The value is a command name, found with `env`, or an absolute path. Entries are added to the defaults (`.r` is `Rscript`, `.py` is `python3`, `.sh`, `.bash`, `.sbatch` and `.slurm` are `bash`) and replace a default with the same extension. |

Example `settings.json`:

```json
{
  "slurmJobs.constraintMap": {
    "time": "Max runtime",
    "constraint": ["Features", "Node tags"]
  },
  "slurmJobs.interpreters": {
    ".jl": "julia"
  }
}
```

Names in `slurmJobs.constraintMap` are compared ignoring case, and treating `-`, `_` and spaces as the same. Both settings apply to the machine that the session runs on, so set them in the **Remote** or **Machine** settings.

## Known names

These dialog field names are tried for the option even without an entry in `slurmJobs.constraintMap`, next to the option's own name:

| Option | Also finds |
|---|---|
| `time` | `Time limit`, `Wall time`, `Walltime` |
| `account` | `Slurm account` |
| `qos` | `Quality of service` |
| `mail-user` | `Email`, `E-mail` |
| `ntasks` | `Tasks`, `Number of tasks` |
| `ntasks-per-node` | `Tasks per node` |
| `nodes` | `Number of nodes` |
