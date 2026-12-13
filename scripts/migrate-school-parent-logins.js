#!/usr/bin/env node

// Safe, institute-scoped migration. Dry run by default; pass --apply to write.
// Reads active student accounts directly from the database. Child letters are
// assigned by a stable ordering and printed for review before any writes.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');
const ALLOWED_INSTITUTE_CODES = ['SVMSZ', 'SVZ2', 'SVMZ'];

dotenv.config({ path: '.env.local' });
dotenv.config();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const positional = args.filter((arg) => arg !== '--apply');
const [rawCode] = positional;

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exitCode = 1;
}

function normalizeMobile(input) {
  let digits = String(input || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^\d{10}$/.test(digits)) return null;
  return digits;
}

function chooseStudentMobile(student) {
  const guardianPhone = normalizeMobile(student.guardianDetails?.phone);
  const profilePhone = normalizeMobile(student.profile?.phone);
  const fatherPhone = normalizeMobile(student.fatherPhone);
  const motherPhone = normalizeMobile(student.motherPhone);
  if (guardianPhone) return guardianPhone;
  // Some school imports store the parent's contact in the student's general phone field.
  if (profilePhone) return profilePhone;
  if (fatherPhone && motherPhone && fatherPhone !== motherPhone) {
    throw new Error(`Student ${student._id} has different father and mother numbers but no guardianDetails.phone to identify the login number`);
  }
  return fatherPhone || motherPhone;
}

function csvCell(value) {
  let safeValue = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(safeValue)) safeValue = `'${safeValue}`;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

function writeSkippedReport(skipped, instituteCode) {
  if (!skipped.length) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.resolve(process.cwd(), `${instituteCode}-students-missing-parent-phone-${stamp}.csv`);
  const rows = [
    ['studentId', 'studentName', 'enrollmentNumber', 'grNumber', 'reason'].map(csvCell).join(','),
    ...skipped.map((row) => [row.id, row.name, row.enrollmentNumber, row.grNumber, row.reason].map(csvCell).join(','))
  ];
  fs.writeFileSync(filePath, `${rows.join('\n')}\n`, { flag: 'wx', mode: 0o600 });
  return filePath;
}

function writeRollbackSnapshot(institute, mappings, newPasswordHashes) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.resolve(process.cwd(), `${institute.code}-parent-login-rollback-${stamp}.json`);
  const snapshot = {
    version: 1,
    instituteCode: institute.code,
    instituteId: String(institute._id),
    createdAt: new Date().toISOString(),
    previousFeatureEnabled: institute.settings?.parentMobileLoginEnabled === true,
    accounts: mappings.map(({ student, username }) => ({
      studentId: String(student._id),
      appliedUsername: username,
      appliedPasswordHash: newPasswordHashes.get(String(student._id)) || student.passwordHash,
      previousPasswordHash: student.passwordHash,
      previousSchoolLoginUsername: student.schoolLoginUsername || null,
      previousSchoolLoginInstitute: student.schoolLoginInstitute ? String(student.schoolLoginInstitute) : null
    }))
  };
  if (snapshot.accounts.some((account) => !account.previousPasswordHash)) {
    throw new Error('Cannot create rollback snapshot because a student account has no existing password hash; no records changed');
  }
  fs.writeFileSync(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return filePath;
}

async function main() {
  if (!rawCode || positional.length !== 1) {
    throw new Error(`Usage: node scripts/migrate-school-parent-logins.js <${ALLOWED_INSTITUTE_CODES.join('|')}> [--apply]`);
  }
  const code = rawCode.toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(code)) throw new Error('Invalid institute code');
  if (!ALLOWED_INSTITUTE_CODES.includes(code)) throw new Error(`This migration is locked to institute codes ${ALLOWED_INSTITUTE_CODES.join(', ')}; no records changed`);
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  const Institute = mongoose.models.Institute || mongoose.model('Institute', new mongoose.Schema({
    code: String, name: String, type: String, isActive: Boolean, status: String,
    settings: mongoose.Schema.Types.Mixed
  }, { strict: false }));
  const User = mongoose.models.User || mongoose.model('User', new mongoose.Schema({
    institute: mongoose.Schema.Types.ObjectId, email: String, role: String, allowLogin: Boolean,
    deletedAt: Date, profile: mongoose.Schema.Types.Mixed, guardianDetails: mongoose.Schema.Types.Mixed,
    enrollmentNumber: String, grNumber: String, createdAt: Date,
    fatherPhone: String, motherPhone: String, passwordHash: String,
    schoolLoginInstitute: mongoose.Schema.Types.ObjectId, schoolLoginUsername: String
  }, { strict: false }));
  const Membership = mongoose.models.Membership || mongoose.model('Membership', new mongoose.Schema({
    user: mongoose.Schema.Types.ObjectId, institute: mongoose.Schema.Types.ObjectId,
    role: String, isActive: Boolean
  }, { strict: false }));

  try {
    const institute = await Institute.findOne({ code }).lean();
    if (!institute) throw new Error(`Institute code ${code} does not exist; no records changed`);
    if (institute.type !== 'SCHOOL') throw new Error(`Institute ${code} is type ${institute.type}; this migration only permits SCHOOL institutes`);
    if (!institute.isActive || institute.status !== 'active') throw new Error(`Institute ${code} is not active; no records changed`);

    const memberships = await Membership.find({ institute: institute._id, role: 'student', isActive: true }).select('user').lean();
    const ids = memberships.map((membership) => membership.user);
    const students = await User.find({ _id: { $in: ids }, role: 'student', deletedAt: null })
      .select('+passwordHash _id enrollmentNumber grNumber createdAt allowLogin profile.firstName profile.lastName profile.phone guardianDetails.phone fatherPhone motherPhone schoolLoginInstitute schoolLoginUsername')
      .lean();
    if (!students.length) throw new Error(`No active student accounts found for ${code}; no records changed`);

    const groups = new Map();
    const skipped = [];
    for (const student of students) {
      if (student.allowLogin === false) throw new Error(`Student ${student._id} has login disabled; resolve this account before migration`);
      if (student.schoolLoginInstitute && String(student.schoolLoginInstitute) !== String(institute._id)) {
        throw new Error(`Student ${student._id} already has school login assigned to another institute; no records changed`);
      }
      const mobile = chooseStudentMobile(student);
      if (!mobile) {
        skipped.push({
          id: String(student._id),
          name: [student.profile?.firstName, student.profile?.lastName].filter(Boolean).join(' '),
          enrollmentNumber: student.enrollmentNumber || '',
          grNumber: student.grNumber || '',
          reason: 'No valid phone in guardianDetails.phone, profile.phone, fatherPhone, or motherPhone'
        });
        continue;
      }
      if (!groups.has(mobile)) groups.set(mobile, []);
      groups.get(mobile).push({ student, mobile });
    }
    const skippedReportPath = writeSkippedReport(skipped, code);
    if (!groups.size) throw new Error(`No students have valid parent mobile numbers; nothing to migrate. ${skipped.length} students were skipped. Report: ${skippedReportPath}`);

    const mappings = [];
    for (const [mobile, group] of groups) {
      group.sort((a, b) => {
        const aOrder = String(a.student.enrollmentNumber || a.student.grNumber || '');
        const bOrder = String(b.student.enrollmentNumber || b.student.grNumber || '');
        return aOrder.localeCompare(bOrder, undefined, { numeric: true })
          || String(a.student.createdAt || '').localeCompare(String(b.student.createdAt || ''))
          || String(a.student._id).localeCompare(String(b.student._id));
      });
      const usedLetters = new Set();
      for (const entry of group) {
        const currentMatch = String(entry.student.schoolLoginUsername || '').match(new RegExp(`^${mobile}([A-Z])$`));
        if (entry.student.schoolLoginInstitute && !currentMatch) {
          throw new Error(`Existing username for student ${entry.student._id} no longer matches stored mobile ${mobile}; no records changed`);
        }
        if (currentMatch) {
          if (usedLetters.has(currentMatch[1])) throw new Error(`Existing usernames collide for mobile ${mobile}; no records changed`);
          usedLetters.add(currentMatch[1]);
        }
      }
      let nextLetter = 0;
      for (const entry of group) {
        let childLetter = String(entry.student.schoolLoginUsername || '').match(new RegExp(`^${mobile}([A-Z])$`))?.[1];
        if (!childLetter) {
          while (usedLetters.has(String.fromCharCode(65 + nextLetter)) && nextLetter < 26) nextLetter += 1;
          if (nextLetter >= 26) throw new Error(`More than 26 children share mobile ${mobile}; no records changed`);
          childLetter = String.fromCharCode(65 + nextLetter);
          usedLetters.add(childLetter);
          nextLetter += 1;
        }
        mappings.push({ student: entry.student, mobile, childLetter, username: `${mobile}${childLetter}` });
      }
    }

    if (new Set(mappings.map((row) => row.username)).size !== mappings.length) throw new Error('Database records produce duplicate usernames; no records changed');
    const targetIds = mappings.map((row) => row.student._id);
    const usernames = new Set(mappings.map((row) => row.username));
    const conflicts = await User.find({
      schoolLoginInstitute: institute._id,
      schoolLoginUsername: { $in: [...usernames] },
      _id: { $nin: targetIds }
    }).select('_id schoolLoginUsername').lean();
    if (conflicts.length) throw new Error(`Username already belongs to another account (${conflicts[0].schoolLoginUsername}); no records changed`);

    console.log(`${apply ? 'APPLY' : 'DRY RUN'}: institute ${institute.name} (${code}), ${mappings.length} student accounts`);
    console.log('Child letters are assigned by enrollment number (then GR number, creation time, and student ID). Existing assignments are preserved.');
    for (const row of mappings) console.log(`  ${row.student._id} ${row.student.profile?.firstName || ''} ${row.student.profile?.lastName || ''} -> ${row.username}`);
    if (skipped.length) {
      console.log(`Skipped ${skipped.length} student(s) with no valid parent mobile. Report: ${skippedReportPath}`);
    } else {
      console.log('Skipped 0 students for missing parent phones.');
    }
    if (!apply) {
      console.log('No data changed. Review the mapping, back up the database, then rerun with --apply.');
      return;
    }

    // Preserve the exact pre-migration credential hashes and login fields before any write.
    const newPasswordHashes = new Map();
    for (const row of mappings) {
      if (!row.student.schoolLoginUsername) {
        newPasswordHashes.set(String(row.student._id), await bcrypt.hash('123456', 12));
      }
    }
    const rollbackSnapshotPath = writeRollbackSnapshot(institute, mappings, newPasswordHashes);
    console.log(`Rollback snapshot created with restricted permissions: ${rollbackSnapshotPath}`);

    const operations = mappings.map((row) => ({
      updateOne: {
        filter: { _id: row.student._id, role: 'student', deletedAt: null },
        update: { $set: {
          schoolLoginInstitute: institute._id,
          schoolLoginUsername: row.username,
          ...(row.student.schoolLoginUsername ? {} : { passwordHash: newPasswordHashes.get(String(row.student._id)) })
        } }
      }
    }));
    const result = await User.bulkWrite(operations, { ordered: true });
    if (result.matchedCount !== mappings.length) throw new Error(`Only ${result.matchedCount}/${mappings.length} accounts updated. Feature remains disabled; inspect and rerun after resolving.`);

    // Enable login last. If an earlier write fails, the institute stays on email login.
    await Institute.updateOne({ _id: institute._id, code, type: 'SCHOOL' }, { $set: { 'settings.parentMobileLoginEnabled': true } });
    console.log(`Migration complete for ${code}. Username login enabled for this institute only.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  fail(error.message || String(error));
  mongoose.disconnect().finally(() => process.exit(1));
});
