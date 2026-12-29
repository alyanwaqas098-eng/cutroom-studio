# Working on Cutroom Studio

Read README.md for setup. Use the public source tree and disposable fixtures for development. With an existing installation, run `python -B continuity.py --quick` for the project inventory, then add the exact project ID to retrieve the current revision, locks and brief.

For an editing request, check the relevant guidance in brain/. Keep original footage intact. Confirm claims and quotes against timestamped source evidence. When Studio is open use bridge.py to inspect the selected project and validate changes against the current revision. Preserve existing locks and undo history. Avoid sending media to external providers without the owner's approval.

For software changes run `python -B tests/clean_start.py` and, on Windows with Chrome or Edge installed, the same command with `--ui`. Never use real projects for tests. Never print .session, credentials or private user data. Keep media and runtime state out of commits.
