import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { parseOrThrow } from '../lib/validate.js';
import { writeAudit } from '../lib/audit.js';
import { config } from '../config.js';
import { csmSchema } from '../validation/csm.js';
import { z } from 'zod';
import {
  createVisitorSchema,
  closeVisitorSchema,
  idSchema,
  listVisitorsSchema,
  publicVisitorSchema,
  todayISO,
  updateVisitorSchema,
  voidVisitorSchema,
} from '../validation/visitors.js';

const router = Router();

const publicVisitorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Too many visitor submissions. Please try again later.' } },
});

const checkoutStartLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Too many checkout attempts. Please try again later.' } },
});

const checkoutDetailsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  contact_number: z.string().trim().regex(/^(09\d{9}|\+639\d{9})$/),
});
const checkoutTokenSchema = z.object({ token: z.string().min(1).max(2048) });
const checkoutError = 'We could not find an open visit with those details';

router.post(
  '/checkout/start',
  checkoutStartLimiter,
  asyncHandler(async (req, res) => {
    const parsed = checkoutDetailsSchema.safeParse(req.body || {});
    if (!parsed.success) throw new HttpError(404, checkoutError);

    const { rows } = await pool.query(
      `SELECT id
       FROM visitor_logs
       WHERE voided = false
         AND time_out IS NULL
         AND visit_date = $1
         AND lower(btrim(name)) = $2
         AND contact_number = $3
       LIMIT 2`,
      [todayISO(), parsed.data.name.toLowerCase(), parsed.data.contact_number],
    );
    if (rows.length !== 1) throw new HttpError(404, checkoutError);

    const token = jwt.sign(
      { visit_id: rows[0].id, purpose: 'checkout' },
      config.jwtSecret,
      { expiresIn: '15m' },
    );
    res.json({ token });
  }),
);

router.post(
  '/checkout/complete',
  asyncHandler(async (req, res) => {
    const survey = parseOrThrow(csmSchema, req.body || {});
    const { token } = parseOrThrow(checkoutTokenSchema, req.body || {});
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new HttpError(401, 'Checkout session is invalid or expired');
    }
    if (
      typeof payload !== 'object' ||
      payload.purpose !== 'checkout' ||
      !Number.isSafeInteger(payload.visit_id) ||
      payload.visit_id < 1
    ) {
      throw new HttpError(401, 'Checkout session is invalid or expired');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: visits } = await client.query(
        'SELECT id, voided, time_out FROM visitor_logs WHERE id = $1 FOR UPDATE',
        [payload.visit_id],
      );
      const visit = visits[0];
      if (!visit || visit.voided || visit.time_out) {
        throw new HttpError(409, 'This visit has already been closed');
      }

      const { rows: responses } = await client.query(
        `INSERT INTO csm_responses
           (response_date, age_group, age_other, sex, gender, gender_other, region, service_type, office, comment)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          survey.response_date,
          survey.age_group,
          survey.age_group === 'Other' ? survey.age_other : null,
          survey.sex,
          survey.gender,
          survey.gender === 'Other' ? survey.gender_other : null,
          survey.region,
          survey.service_type,
          survey.office,
          survey.comment || null,
        ],
      );
      const { rows: closedRows } = await client.query(
        `UPDATE visitor_logs
         SET time_out = now(), time_out_by = 'visitor', survey_completed = true,
             updated_at = now()
         WHERE id = $1
         RETURNING time_out`,
        [visit.id],
      );
      await writeAudit(client, {
        actorId: null,
        action: 'edit',
        entity: 'visitor_log',
        entityId: visit.id,
        details: { field: 'time_out', by: 'visitor' },
      });
      await client.query('COMMIT');
      res.status(201).json({
        response_id: responses[0].id,
        time_out: closedRows[0].time_out,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }),
);

router.post(
  '/public',
  publicVisitorLimiter,
  asyncHandler(async (req, res) => {
    if (Object.hasOwn(req.body || {}, 'time_in')) {
      throw new HttpError(400, 'time_in is set by the server');
    }
    const data = parseOrThrow(publicVisitorSchema, {
      ...(req.body || {}),
      visit_date: undefined,
    });
    const purposeOther = data.purpose === 'Others' ? data.purpose_other : null;
    await assertPurpose(pool, data.purpose);
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO visitor_logs
           (visit_date, name, gender, purpose, purpose_other, contact_number, created_by, source, time_in)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, 'public', now())
         RETURNING id`,
        [
          todayISO(),
          data.name,
          data.gender,
          data.purpose,
          purposeOther,
          data.contact_number,
        ],
      );

      await writeAudit(client, {
        actorId: null,
        action: 'create',
        entity: 'visitor_log',
        entityId: rows[0].id,
        details: { source: 'public' },
      });

      await client.query('COMMIT');
      res.status(201).json({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }),
);

router.use(requireAuth, requireRole('front_desk', 'administrator'));

const EDITABLE_FIELDS = [
  'visit_date',
  'name',
  'gender',
  'purpose',
  'purpose_other',
  'contact_number',
];

function snapshot(row) {
  return {
    visit_date: row.visit_date,
    name: row.name,
    gender: row.gender,
    purpose: row.purpose,
    purpose_other: row.purpose_other,
  };
}

function diffSnapshots(before, after) {
  const changes = {};
  for (const key of Object.keys(before)) {
    const from = before[key] ?? null;
    const to = after[key] ?? null;
    if (String(from) !== String(to)) {
      changes[key] = { from, to };
    }
  }
  return changes;
}

async function assertPurpose(client, purpose) {
  const { rowCount } = await client.query(
    'SELECT 1 FROM purposes WHERE name = $1 AND active = true',
    [purpose],
  );
  if (rowCount === 0) {
    throw new HttpError(400, 'Validation failed', { purpose: 'Select a valid purpose' });
  }
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    if (Object.hasOwn(req.body || {}, 'time_in')) {
      throw new HttpError(400, 'time_in is set by the server');
    }
    const data = parseOrThrow(createVisitorSchema, req.body || {});
    const visitDate =
      req.user.role === 'administrator' && data.visit_date ? data.visit_date : todayISO();
    const purposeOther = data.purpose === 'Others' ? data.purpose_other : null;

    await assertPurpose(pool, data.purpose);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO visitor_logs
           (visit_date, name, gender, purpose, purpose_other, contact_number, created_by, source, time_in)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'staff', now())
         RETURNING *`,
        [
          visitDate,
          data.name,
          data.gender,
          data.purpose,
          purposeOther,
          data.contact_number,
          req.user.id,
        ],
      );
      const visitor = rows[0];

      await writeAudit(client, {
        actorId: req.user.id,
        action: 'create',
        entity: 'visitor_log',
        entityId: visitor.id,
        details: { after: snapshot(visitor) },
      });

      await client.query('COMMIT');
      res.status(201).json({ visitor });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }),
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = parseOrThrow(listVisitorsSchema, req.query);
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new HttpError(400, 'Validation failed', { to: 'End date must be on or after start date' });
    }

    const conditions = [];
    const values = [];

    if (filters.q) {
      values.push(`%${filters.q}%`);
      conditions.push(`name ILIKE $${values.length}`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`visit_date >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`visit_date <= $${values.length}`);
    }
    if (filters.purpose) {
      values.push(filters.purpose);
      conditions.push(`purpose = $${values.length}`);
    }
    if (!filters.includeVoided) {
      conditions.push('voided = false');
    }
    if (filters.inside) {
      conditions.push('time_in IS NOT NULL AND time_out IS NULL AND voided = false');
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows: countRows } = await pool.query(
      `SELECT count(*)::int AS total FROM visitor_logs ${where}`,
      values,
    );

    values.push(filters.pageSize);
    const limitIndex = values.length;
    values.push((filters.page - 1) * filters.pageSize);
    const offsetIndex = values.length;

    const { rows } = await pool.query(
      `SELECT id, visit_date, name, gender, purpose, purpose_other, contact_number,
              created_by, created_at, updated_at, voided, time_in, time_out,
              time_out_by, survey_completed, close_reason
       FROM visitor_logs
       ${where}
       ORDER BY visit_date DESC, id DESC
       LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
      values,
    );

    const total = countRows[0].total;
    res.json({
      data: rows,
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages: Math.ceil(total / filters.pageSize),
      },
    });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parseOrThrow(idSchema, req.params.id);
    const data = parseOrThrow(updateVisitorSchema, req.body || {});
    if (
      (data.time_in !== undefined || data.time_out !== undefined) &&
      req.user.role !== 'administrator'
    ) {
      throw new HttpError(403, 'Only administrators may correct visit times');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: existingRows } = await client.query(
        'SELECT * FROM visitor_logs WHERE id = $1 FOR UPDATE',
        [id],
      );
      const existing = existingRows[0];

      if (!existing) {
        throw new HttpError(404, 'Visitor log not found');
      }
      if (existing.voided) {
        throw new HttpError(409, 'Voided visitor logs cannot be edited');
      }

      if (data.visit_date) {
        if (req.user.role !== 'administrator' && data.visit_date !== existing.visit_date) {
          throw new HttpError(403, 'Only administrators may change the visit date');
        }
        if (data.visit_date === existing.visit_date) {
          delete data.visit_date;
        }
      }

      if (data.purpose) {
        await assertPurpose(client, data.purpose);
      }

      const nextPurpose = data.purpose ?? existing.purpose;
      let nextPurposeOther =
        data.purpose_other !== undefined ? data.purpose_other : existing.purpose_other;
      if (nextPurpose !== 'Others') nextPurposeOther = null;

      if (nextPurpose === 'Others' && !nextPurposeOther) {
        throw new HttpError(400, 'Validation failed', {
          purpose_other: 'Describe the purpose when Others is selected',
        });
      }

      if ('purpose' in data || 'purpose_other' in data) {
        data.purpose = nextPurpose;
        data.purpose_other = nextPurposeOther;
      }

      const sets = [];
      const values = [];
      for (const field of [...EDITABLE_FIELDS, 'time_in', 'time_out']) {
        if (field in data) {
          values.push(data[field] ?? null);
          sets.push(`${field} = $${values.length}`);
        }
      }

      const timeChanges = {};
      for (const field of ['time_in', 'time_out']) {
        if (field in data) {
          const before = existing[field]?.toISOString() ?? null;
          const after = data[field] ? new Date(data[field]).toISOString() : null;
          if (before !== after) timeChanges[field] = { from: before, to: after };
        }
      }

      if (sets.length === 0) {
        throw new HttpError(400, 'No changes to save');
      }
      const nextTimeIn = data.time_in === undefined
        ? existing.time_in
        : data.time_in === null ? null : new Date(data.time_in);
      const nextTimeOut = data.time_out === undefined
        ? existing.time_out
        : data.time_out === null ? null : new Date(data.time_out);
      if (nextTimeIn && nextTimeOut && nextTimeOut < nextTimeIn) {
        throw new HttpError(400, 'Time out must not be before time in');
      }

      values.push(id);
      const { rows } = await client.query(
        `UPDATE visitor_logs
         SET ${sets.join(', ')}, updated_at = now()
         WHERE id = $${values.length}
         RETURNING *`,
        values,
      );
      const updated = rows[0];

      const changes = diffSnapshots(snapshot(existing), snapshot(updated));
      if (existing.contact_number !== updated.contact_number) {
        changes.contact_number = 'changed';
      }
      if (Object.keys(timeChanges).length) {
        changes.times = timeChanges;
      }

      await writeAudit(client, {
        actorId: req.user.id,
        action: 'edit',
        entity: 'visitor_log',
        entityId: updated.id,
        details: { changes },
      });

      await client.query('COMMIT');
      res.json({ visitor: updated });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }),
);

router.post(
  '/:id/close',
  asyncHandler(async (req, res) => {
    const id = parseOrThrow(idSchema, req.params.id);
    const { reason } = parseOrThrow(closeVisitorSchema, req.body || {});
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: existingRows } = await client.query(
        'SELECT id, voided, time_out FROM visitor_logs WHERE id = $1 FOR UPDATE',
        [id],
      );
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, 'Visitor log not found');
      if (existing.voided) throw new HttpError(409, 'Voided visitor logs cannot be timed out');
      if (existing.time_out) throw new HttpError(409, 'Visitor log is already timed out');

      const { rows } = await client.query(
        `UPDATE visitor_logs
         SET time_out = now(), time_out_by = 'staff', survey_completed = false,
             close_reason = $2, updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [id, reason],
      );
      const visitor = rows[0];
      await writeAudit(client, {
        actorId: req.user.id,
        action: 'edit',
        entity: 'visitor_log',
        entityId: visitor.id,
        details: { field: 'time_out', by: 'staff', reason },
      });
      await client.query('COMMIT');
      res.json({ visitor });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }),
);

router.post(
  '/:id/void',
  asyncHandler(async (req, res) => {
    const id = parseOrThrow(idSchema, req.params.id);
    const { reason } = parseOrThrow(voidVisitorSchema, req.body || {});

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: existingRows } = await client.query(
        'SELECT * FROM visitor_logs WHERE id = $1 FOR UPDATE',
        [id],
      );
      const existing = existingRows[0];

      if (!existing) {
        throw new HttpError(404, 'Visitor log not found');
      }
      if (existing.voided) {
        throw new HttpError(409, 'Visitor log is already voided');
      }

      const { rows } = await client.query(
        `UPDATE visitor_logs
         SET voided = true, updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [id],
      );
      const visitor = rows[0];

      await writeAudit(client, {
        actorId: req.user.id,
        action: 'void',
        entity: 'visitor_log',
        entityId: visitor.id,
        details: { reason: reason ?? null },
      });

      await client.query('COMMIT');
      res.json({ visitor });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }),
);

export default router;
