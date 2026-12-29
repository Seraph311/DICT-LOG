import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { config } from '../config.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { parseOrThrow } from '../lib/validate.js';
import { writeAudit } from '../lib/audit.js';
import { csmSchema } from '../validation/csm.js';
import { todayISO } from '../validation/visitors.js';

const router = Router();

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
const invalidTokenError = 'Checkout session is invalid or expired';

// Checkout lookup deliberately returns the same 404 for missing details, bad
// formats, and ambiguous matches to avoid revealing whether a visitor exists.
// A successful lookup issues a short-lived token bound only to the visit id.
router.post(
  '/start',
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

    const visitId = Number(rows[0].id);
    if (!Number.isSafeInteger(visitId) || visitId < 1) {
      throw new HttpError(404, checkoutError);
    }

    const token = jwt.sign(
      { visit_id: visitId, purpose: 'checkout' },
      config.jwtSecret,
      { expiresIn: '15m' },
    );
    res.json({ token });
  }),
);

// Time Out is only recorded together with a valid CSM response in one
// transaction, so the public flow cannot close a visit without the survey.
router.post(
  '/complete',
  asyncHandler(async (req, res) => {
    const tokenResult = checkoutTokenSchema.safeParse(req.body || {});
    if (!tokenResult.success) throw new HttpError(401, invalidTokenError);

    let payload;
    try {
      payload = jwt.verify(tokenResult.data.token, config.jwtSecret);
    } catch {
      throw new HttpError(401, invalidTokenError);
    }
    if (
      typeof payload !== 'object' ||
      payload.purpose !== 'checkout' ||
      !Number.isSafeInteger(payload.visit_id) ||
      payload.visit_id < 1
    ) {
      throw new HttpError(401, invalidTokenError);
    }

    const survey = parseOrThrow(csmSchema, req.body || {});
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



export default router;
