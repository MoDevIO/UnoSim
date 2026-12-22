# Capacity measurements

Raw results of real capacity measurements, kept so that later runs can be
compared. The evaluation belongs in [CAPACITY_MODEL.md](../CAPACITY_MODEL.md).
There is no entry yet: the raw data of the measurements up to October 2026 was
not kept, only their evaluation.

## Adding a measurement

1. Measure from a clean checkout, so that the recorded commit describes the
   tested code: `npm run capacity:calibrate` (options in
   [CAPACITY_MODEL.md](../CAPACITY_MODEL.md#host-capacity-calibration-workflow)).
2. Copy `capacity-calibration.json` and `capacity-calibration.md` from the
   output folder to `docs/capacity-results/<YYYY-MM-DD>-<host>/`, for example
   `2027-01-15-reference-vm/`. Use a neutral host label, no internal host name
   or address: the repository is public.
3. Check both files for paths, names and addresses before you commit them.

Do not commit partial runs (`"partial": true`) or output of the unit tests.

## Comparing runs

Runs are comparable when architecture, logical CPUs, memory, Docker version and
the policy (expected users, CPU limits) match. The commit may differ: that is
what the comparison shows. All these values are in the JSON file under
`fingerprint` and `policy`.
