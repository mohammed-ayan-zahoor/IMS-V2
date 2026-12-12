# School parent login migration

This pilot is locked to Sandip Sec. & Hr. Sec. School, Zhodage (`SVMSZ`). The script rejects every other institute code, and the login path requires both that exact code and the institute's enable flag. Other institutes continue using email login.

## Rollout

1. Deploy the application changes first. The login page and server need to understand the institute-specific username fields before the data migration runs.
2. Take a database backup.
3. Run a dry run from the project directory:

```sh
node scripts/migrate-school-parent-logins.js SVMSZ
```

5. Review the printed student-to-username assignments. The script groups by the selected mobile and assigns A, B, C… by enrollment number, then GR number, creation time, and student ID. Existing assignments are preserved. Students with no valid parent number are skipped and listed in a private CSV report written to the project directory. Send that report to the school to complete their phone records. If father and mother numbers differ and `guardianDetails.phone` is not set, the script still stops because it cannot safely choose. Run with `--apply` only after the school approves the output:

```sh
node scripts/migrate-school-parent-logins.js SVMSZ --apply
```

The script hashes the initial password `123456`; it never writes or prints that password in plain text. It enables the institute feature only after all mapped student records are updated. If the process stops partway through, login stays disabled for that institute; inspect the database and rerun the same mapping after resolving the cause.

## Safeguards and limits

- The target institute must exist, be active, and have type `SCHOOL`.
- Every mapped ID must identify a non-deleted student with an active student membership in that institute and login enabled.
- The script reads students through active student memberships in `SVMSZ`; it does not scan or modify other institutes.
- Each mobile is normalized to 10 digits (optional leading `+91` or `0` is accepted). Students with missing or invalid numbers are excluded from the migration and included in the generated report.
- Different father and mother numbers without an explicit `guardianDetails.phone`, more than 26 students sharing one mobile, duplicate usernames, or usernames already assigned elsewhere stop the run before writes.
- Students that share a phone are grouped together. If unrelated students share the same number, the script will also group them; review the dry-run assignments with the school before applying.
- This migrates login credentials for every eligible active student in `SVMSZ`, setting a new account's password to `123456`. Existing school-login passwords are not reset when rerunning the script.

## Disabling the feature

To stop phone+letter username login for the school, set `settings.parentMobileLoginEnabled` to `false` on that institute. This does not restore previous student passwords. Restore account data from the pre-migration backup only if a full credential rollback is required.
