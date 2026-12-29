import { Router } from 'express';
import multer from 'multer';
import { pool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { writeAudit } from '../lib/audit.js';
import { parseCsv, rejectionCsv } from '../import/csv.js';
import { prepareLegacyRows } from '../import/legacy.js';

const router = Router();
router.use(requireAuth, requireRole('administrator'));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    if (file.originalname.toLowerCase().endsWith('.csv') || file.mimetype === 'text/csv') {
      callback(null, true);
    } else {
      callback(new HttpError(400, 'Only CSV files are accepted'));
    }
  },
});

function validateFile(file) {
  if (!file) throw new HttpError(400, 'CSV file is required');
  const parsed = parseCsv(file.buffer.toString('utf8'));
  if (!parsed.rows.length) throw new HttpError(400, 'CSV file has no data rows');
  return parsed;
}

function parseMapping(value) {
  if (!value) return {};
  try {
    const mapping = JSON.parse(value);
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
      throw new Error('Expected an object');
    }
    return mapping;
  } catch {
    throw new HttpError(400, 'Column mapping must be a JSON object');
  }
}

function visitorDuplicateKey(data) {
  return [
    data.visit_date,
    data.name.trim().toLowerCase(),
    data.contact_number,
    data.purpose,
  ].join('|');
}

function csmDuplicateKey(data) {
  return [
    data.response_date,
    data.age_group.trim().toLowerCase(),
    (data.age_other || '').trim().toLowerCase(),
    data.sex.trim().toLowerCase(),
    data.gender.trim().toLowerCase(),
    (data.gender_other || '').trim().toLowerCase(),
    data.region.trim().toLowerCase(),
    data.service_type,
    data.office,
    (data.comment || '').trim().toLowerCase(),
  ].join('|');
}

async function existsInDatabase(type, data, db) {
  if (type === 'visitors') {
    const result = await db.query(
      `SELECT 1 FROM visitor_logs
       WHERE voided = false AND visit_date = $1 AND lower(name) = $2
         AND contact_number = $3 AND purpose = $4
       LIMIT 1`,
      [data.visit_date, data.name.trim().toLowerCase(), data.contact_number, data.purpose],
    );
    return result.rowCount > 0;
  }
  const result = await db.query(
    `SELECT 1 FROM csm_responses
     WHERE response_date = $1
       AND lower(btrim(age_group)) = lower(btrim($2))
       AND lower(btrim(COALESCE(age_other, ''))) = lower(btrim(COALESCE($3, '')))
       AND lower(btrim(sex)) = lower(btrim($4))
       AND lower(btrim(gender)) = lower(btrim($5))
       AND lower(btrim(COALESCE(gender_other, ''))) = lower(btrim(COALESCE($6, '')))
       AND lower(btrim(region)) = lower(btrim($7))
       AND lower(btrim(service_type)) = lower(btrim($8))
       AND lower(btrim(office)) = lower(btrim($9))
       AND lower(btrim(COALESCE(comment, ''))) = lower(btrim(COALESCE($10, '')))
     LIMIT 1`,
    [
      data.response_date,
      data.age_group,
      data.age_other,
      data.sex,
      data.gender,
      data.gender_other,
      data.region,
      data.service_type,
      data.office,
      data.comment,
    ],
  );
  return result.rowCount > 0;
}

// Dry run parses and validates every row without writing. Duplicate keys compare
// normalized fields against both earlier rows in the same file and existing
// non-voided database rows; accepted rows are only inserted on /confirm.
async function dryRun(type, parsed, mapping, db) {
  const purposes = type === 'visitors'
    ? (await db.query('SELECT name FROM purposes WHERE active = true')).rows.map((row) => row.name)
    : [];
  const prepared = prepareLegacyRows(type, parsed, mapping, purposes);
  const rows = [];
  const seen = new Set();
  let duplicateCount = 0;
  let mappedCount = 0;

  for (const item of prepared.rows) {
    if (item.mappedPurpose) mappedCount += 1;
    if (!item.data) {
      rows.push({ rowNumber: item.rowNumber, status: 'rejected', reason: item.reason });
      continue;
    }
    if (type === 'visitors' && !purposes.includes(item.data.purpose)) {
      rows.push({
        rowNumber: item.rowNumber,
        status: 'rejected',
        reason: 'purpose: Select a valid active purpose',
      });
      continue;
    }
    const key = type === 'visitors' ? visitorDuplicateKey(item.data) : csmDuplicateKey(item.data);
    if (seen.has(key) || await existsInDatabase(type, item.data, db)) {
      duplicateCount += 1;
      rows.push({ rowNumber: item.rowNumber, status: 'duplicate', reason: 'duplicate' });
      continue;
    }
    seen.add(key);
    rows.push({ rowNumber: item.rowNumber, status: item.mappedPurpose ? 'mapped' : 'accepted', data: item.data });
  }

  const rejected = rows.filter((row) => row.status === 'rejected');
  const acceptedRows = rows.filter((row) => ['accepted', 'mapped'].includes(row.status));
  const rejectedRows = rejected.map(({ rowNumber, reason }) => ({ rowNumber, reason }));
  return {
    accepted: acceptedRows.length,
    rejected: rejected.length,
    duplicates: duplicateCount,
    mapped: mappedCount,
    headers: prepared.headers,
    missingFields: prepared.missing,
    importedAt: await latestVisitorImport(db),
    preview: rows.slice(0, 10),
    rejectedRows,
    rejectedCsv: rejectionCsv(rejectedRows),
    acceptedRows,
    rowCount: rows.length,
  };
}

async function latestVisitorImport(db) {
  const result = await db.query(
    `SELECT max(created_at) AS imported_at
     FROM audit_log
     WHERE action = 'import' AND entity = 'visitor_logs'`,
  );
  return result.rows[0].imported_at;
}

function publicReport(report) {
  const { acceptedRows, rejectedRows, ...summary } = report;
  return summary;
}

async function insertVisitor(db, item, actorId) {
  await db.query(
    `INSERT INTO visitor_logs
       (visit_date, name, gender, purpose, purpose_other, contact_number, created_by, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'import')`,
    [
      item.data.visit_date,
      item.data.name,
      item.data.gender,
      item.data.purpose,
      item.data.purpose === 'Others' ? item.data.purpose_other : null,
      item.data.contact_number,
      actorId,
    ],
  );
}

async function insertCsm(db, item) {
  await db.query(
    `INSERT INTO csm_responses
       (response_date, age_group, age_other, sex, gender, gender_other, region, service_type, office, comment)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      item.data.response_date,
      item.data.age_group,
      item.data.age_group === 'Other' ? item.data.age_other : null,
      item.data.sex,
      item.data.gender,
      item.data.gender === 'Other' ? item.data.gender_other : null,
      item.data.region,
      item.data.service_type,
      item.data.office,
      item.data.comment || null,
    ],
  );
}

router.get('/status', asyncHandler(async (req, res) => {
  res.json({ importedAt: await latestVisitorImport(pool) });
}));

for (const type of ['visitors', 'csm']) {
  router.post(`/${type}`, upload.single('file'), asyncHandler(async (req, res) => {
    const parsed = validateFile(req.file);
    const report = await dryRun(type, parsed, parseMapping(req.body.mapping), pool);
    res.json(publicReport(report));
  }));

  router.post(`/${type}/confirm`, upload.single('file'), asyncHandler(async (req, res) => {
    const parsed = validateFile(req.file);
    const mapping = parseMapping(req.body.mapping);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const report = await dryRun(type, parsed, mapping, client);
      if (report.missingFields.length) {
        throw new HttpError(400, `Map required CSV columns: ${report.missingFields.join(', ')}`);
      }
      if (type === 'visitors' && report.importedAt && req.body.confirmPreviousImport !== 'true') {
        throw new HttpError(400, 'A previous legacy visitor import exists. Confirm that you want to continue.');
      }

      for (const item of report.acceptedRows) {
        if (type === 'visitors') await insertVisitor(client, item, req.user.id);
        else await insertCsm(client, item);
      }

      const batch = await client.query(
        `INSERT INTO import_batches
           (filename, uploaded_by, row_count, success_count, error_count, duplicate_count, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'completed')
         RETURNING id`,
        [
          req.file.originalname,
          req.user.id,
          report.rowCount,
          report.acceptedRows.length,
          report.rejected,
          report.duplicates,
        ],
      );
      await writeAudit(client, {
        actorId: req.user.id,
        action: 'import',
        entity: type === 'visitors' ? 'visitor_logs' : 'csm_responses',
        entityId: batch.rows[0].id,
        details: {
          type,
          filename: req.file.originalname,
          row_count: report.rowCount,
          success_count: report.acceptedRows.length,
          error_count: report.rejected,
          duplicate_count: report.duplicates,
        },
      });
      report.importedAt = await latestVisitorImport(client);
      await client.query('COMMIT');

      res.json({
        ...publicReport(report),
        accepted: report.acceptedRows.length,
        rejectedCsv: rejectionCsv(report.rejectedRows),
        batchId: batch.rows[0].id,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }));
}

export default router;
