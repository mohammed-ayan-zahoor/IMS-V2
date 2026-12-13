# School parent login migration

This pilot is locked to Sandip Sec. & Hr. Sec. School, Zhodage (`SVMSZ`). The script rejects every other institute code, and the login path requires both that exact code and the institute's enable flag. Other institutes continue using email login.

## Rollout

1. Deploy the application changes first. The login page and server need to understand the institute-specific username fields before the data migration runs.
2. Take a database backup.
3. Run a dry run from the project directory:

```sh
node scripts/migrate-school-parent-logins.js SVMSZ
```

4. Review the printed student-to-username assignments. The script groups by the selected mobile and assigns A, B, C… by enrollment number, then GR number, creation time, and student ID. Existing assignments are preserved. Students with no valid parent number are skipped and listed in a private CSV report written to the project directory. Send that report to the school to complete their phone records. If father and mother numbers differ and `guardianDetails.phone` is not set, the script still stops because it cannot safely choose. Run with `--apply` only after the school approves the output:

```sh
node scripts/migrate-school-parent-logins.js SVMSZ --apply
```

The script hashes the initial password `123456`; it never writes or prints that password in plain text. Before changing records, it creates a mode-600 rollback snapshot in the project directory. The snapshot contains the old and new password hashes and must be treated as sensitive: do not send it to the school or commit it. The institute feature is enabled only after all eligible student records are updated.

## Rollback

Use the snapshot file created by the apply run. First run a dry run:

```sh
node scripts/rollback-school-parent-logins.js /path/to/SVMSZ-parent-login-rollback-TIMESTAMP.json
```

If the plan is correct, apply the rollback:

```sh
node scripts/rollback-school-parent-logins.js /path/to/SVMSZ-parent-login-rollback-TIMESTAMP.json --apply
```

The rollback disables username login, restores each account's pre-migration password hash and username fields, then restores the prior institute feature setting. It refuses to overwrite an account whose password or login fields changed after migration. If the migration was run multiple times, roll back snapshots newest to oldest. Keep each snapshot secure until verification is complete.

## Safeguards and limits

- The target institute must exist, be active, and have type `SCHOOL`.
- Every migrated account must be a non-deleted student with an active student membership in that institute and login enabled.
- The script reads students through active student memberships in `SVMSZ`; it does not scan or modify other institutes.
- Phone lookup priority is `guardianDetails.phone`, then the general student `profile.phone` field (used by this school's import), then a consistent father/mother number. Each mobile is normalized to 10 digits (optional leading `+91` or `0` is accepted). Students with missing or invalid numbers across those fields are excluded from the migration and included in the generated report.
- Different father and mother numbers without an explicit `guardianDetails.phone`, more than 26 students sharing one mobile, duplicate usernames, or usernames already assigned elsewhere stop the run before writes.
- Students that share a phone are grouped together. If unrelated students share the same number, the script will also group them; review the dry-run assignments with the school before applying.
- This migrates login credentials for every eligible active student in `SVMSZ`, setting a new account's password to `123456`. Existing school-login passwords are not reset when rerunning the script.

## Disabling the feature

The rollback command restores the prior passwords as well as the institute setting. Manually setting `settings.parentMobileLoginEnabled` to `false` only disables username login; it does not restore old passwords.
