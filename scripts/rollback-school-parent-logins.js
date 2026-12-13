#!/usr/bin/env node

// Dry-run by default. Restores the exact account fields captured by the forward migration.
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config({ path: '.env.local' });
dotenv.config();

const ALLOWED_INSTITUTE_CODES = ['SVMSZ', 'SVZ2', 'SVMZ'];
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const positional = args.filter((arg) => arg !== '--apply');
const [snapshotArg] = positional;

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exitCode = 1;
}

function nullable(value) {
  return value == null || value === '' ? null : String(value);
}

async function main() {
  if (!snapshotArg || positional.length !== 1) {
    throw new Error(`Usage: node scripts/rollback-school-parent-logins.js <rollback-snapshot.json> [--apply]`);
  }
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGODB_URI is not set');

  const snapshotPath = path.resolve(snapshotArg);
  const stat = fs.lstatSync(snapshotPath);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) {
    throw new Error('Rollback snapshot must be a regular file with permissions 600 or stricter. Run chmod 600 on it first.');
  }
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  if (snapshot.version !== 1 || !ALLOWED_INSTITUTE_CODES.includes(snapshot.instituteCode) || !Array.isArray(snapshot.accounts) || !snapshot.accounts.length) {
    throw new Error(`Invalid or unsupported rollback snapshot. Allowed institutes: ${ALLOWED_INSTITUTE_CODES.join(', ')}`);
  }
  if (new Set(snapshot.accounts.map((account) => account.studentId)).size !== snapshot.accounts.length) {
    throw new Error('Snapshot contains duplicate student IDs; no records changed');
  }
  for (const account of snapshot.accounts) {
    if (!mongoose.isValidObjectId(account.studentId)
      || (account.previousPasswordHash != null && typeof account.previousPasswordHash !== 'string')
      || !account.appliedPasswordHash
      || !/^\d{10}[A-Z]$/.test(account.appliedUsername || '')) {
      throw new Error('Snapshot has incomplete account state; no records changed');
    }
  }

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  const Institute = mongoose.models.Institute || mongoose.model('Institute', new mongoose.Schema({
    code: String, name: String, type: String, settings: mongoose.Schema.Types.Mixed
  }, { strict: false }));
  const User = mongoose.models.User || mongoose.model('User', new mongoose.Schema({
    role: String, deletedAt: Date, passwordHash: String,
    schoolLoginInstitute: mongoose.Schema.Types.ObjectId, schoolLoginUsername: String
  }, { strict: false }));

  try {
    const instituteCode = snapshot.instituteCode;
    const institute = await Institute.findOne({ code: instituteCode, type: 'SCHOOL' }).lean();
    if (!institute || String(institute._id) !== String(snapshot.instituteId)) {
      throw new Error(`Snapshot institute does not match the active ${instituteCode} school record; no records changed`);
    }
    const ids = snapshot.accounts.map((account) => new mongoose.Types.ObjectId(account.studentId));
    const users = await User.find({ _id: { $in: ids } })
      .select('_id role deletedAt +passwordHash schoolLoginInstitute schoolLoginUsername')
      .lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));
    if (users.length !== snapshot.accounts.length) throw new Error('One or more snapshot accounts no longer exist; no records changed');

    const restore = [];
    for (const account of snapshot.accounts) {
      const user = byId.get(account.studentId);
      if (user.role !== 'student' || user.deletedAt) throw new Error(`Account ${account.studentId} is no longer an active student; no records changed`);
      const currentInstitute = nullable(user.schoolLoginInstitute);
      const previousInstitute = nullable(account.previousSchoolLoginInstitute);
      const currentUsername = nullable(user.schoolLoginUsername);
      const previousUsername = nullable(account.previousSchoolLoginUsername);
      const currentPasswordHash = user.passwordHash || null;
      const previousPasswordHash = account.previousPasswordHash || null;
      const alreadyRestored = currentPasswordHash === previousPasswordHash
        && currentInstitute === previousInstitute
        && currentUsername === previousUsername;
      if (alreadyRestored) continue;

      const stillMigrated = currentInstitute === String(institute._id)
        && currentUsername === account.appliedUsername
        && user.passwordHash === account.appliedPasswordHash;
      if (!stillMigrated) {
        throw new Error(`Account ${account.studentId} changed after migration. Refusing to overwrite it; no records changed.`);
      }
      restore.push(account);
    }

    console.log(`${apply ? 'APPLY' : 'DRY RUN'}: rollback for ${institute.name} (${instituteCode})`);
    console.log(`Accounts in snapshot: ${snapshot.accounts.length}; accounts to restore: ${restore.length}; already restored: ${snapshot.accounts.length - restore.length}`);
    if (!apply) {
      console.log('No data changed. Review this result, then rerun with --apply to restore.');
      return;
    }

    // Turn off this institute's username login before restoring any accounts.
    await Institute.updateOne({ _id: institute._id, code: instituteCode }, {
      $set: { 'settings.parentMobileLoginEnabled': false }
    });

    if (restore.length) {
      const operations = restore.map((account) => {
        const set = {};
        const unset = {};
        if (account.previousPasswordHash) set.passwordHash = account.previousPasswordHash;
        else unset.passwordHash = '';
        if (account.previousSchoolLoginUsername) set.schoolLoginUsername = account.previousSchoolLoginUsername;
        else unset.schoolLoginUsername = '';
        if (account.previousSchoolLoginInstitute) set.schoolLoginInstitute = new mongoose.Types.ObjectId(account.previousSchoolLoginInstitute);
        else unset.schoolLoginInstitute = '';
        const update = {};
        if (Object.keys(set).length) update.$set = set;
        if (Object.keys(unset).length) update.$unset = unset;
        return { updateOne: { filter: { _id: new mongoose.Types.ObjectId(account.studentId), role: 'student', deletedAt: null }, update } };
      });
      const result = await User.bulkWrite(operations, { ordered: true });
      if (result.matchedCount !== restore.length) {
        throw new Error(`Only ${result.matchedCount}/${restore.length} accounts restored. Username login remains disabled; rerun after inspecting the snapshot and records.`);
      }
    }

    if (snapshot.previousFeatureEnabled === true) {
      await Institute.updateOne({ _id: institute._id, code: instituteCode }, {
        $set: { 'settings.parentMobileLoginEnabled': true }
      });
    }
    console.log(`Rollback complete. Restored account state from ${path.basename(snapshotPath)}.`);
    console.log('The rollback snapshot was retained. Keep it secure until the restored accounts are verified.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  fail(error.message || String(error));
  mongoose.disconnect().finally(() => process.exit(1));
});
