import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { PDFParse } from 'pdf-parse';
import jwt from 'jsonwebtoken';
import app from '../backend/src/app.js';
import { pool } from '../backend/src/db/pool.js';
import { config } from '../backend/src/config.js';
import { todayISO } from '../backend/src/validation/visitors.js';
import { parseLegacyDate } from '../backend/src/import/legacy.js';

const password = 'Demo#2026';
const roles = ['anonymous', 'front_desk', 'administrator'];
const users = {};

async function login(username) {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username, password });
  expect(response.status, `${username}: ${JSON.stringify(response.body)}`).toBe(200);
  return response.headers['set-cookie'][0];
}

function withCookie(agent, role) {
  return role === 'anonymous' ? agent : agent.set('Cookie', users[role]);
}

async function createOpenVisit(name, contactNumber) {
  await request(app)
    .post('/api/visitors/public')
    .send({
      name,
      gender: 'Female',
      purpose: 'PSA Appointment',
      contact_number: contactNumber,
      website: '',
    })
    .expect(201);
  const { rows } = await pool.query(
    'SELECT id FROM visitor_logs WHERE name = $1 AND contact_number = $2 ORDER BY id DESC LIMIT 1',
    [name, contactNumber],
  );
  return rows[0].id;
}

function validSurvey(overrides = {}) {
  return {
    response_date: todayISO(),
    age_group: '26-35',
    sex: 'Female',
    gender: 'Feminine',
    region: 'Bicol Region (Region V)',
    service_type: 'External/Serbisyong Panlabas',
    office: 'Cybersecurity Bureau',
    ...overrides,
  };
}

function startCheckout(name, contactNumber, ip = '198.51.100.25') {
  return request(app)
    .post('/api/checkout/start')
    .set('X-Forwarded-For', ip)
    .send({ name, contact_number: contactNumber });
}

it('seeds at least one anonymous CSM response per visitor log by count', async () => {
  const { rows } = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM visitor_logs) AS visitors,
       (SELECT count(*)::int FROM csm_responses) AS surveys`,
  );
  expect(rows[0].surveys).toBeGreaterThanOrEqual(rows[0].visitors);
});

beforeAll(async () => {
  for (const role of ['front_desk', 'administrator']) {
    const username = role === 'front_desk' ? 'frontdesk' : 'admin';
    users[role] = await login(username);
  }
});

afterAll(async () => {
  await pool.end();
});

describe('validation', () => {
  it.each([
    ['/api/visitors/public', { name: 'Bad Phone', gender: 'Male', purpose: 'PSA Appointment', contact_number: '123', website: '' }],
    ['/api/csm', { response_date: '2026-11-18', age_group: '18-25', sex: 'Female', gender: 'Feminine', region: 'Bicol Region (Region V)', service_type: 'External/Serbisyong Panlabas', office: 'Cybersecurity Bureau', website: 'filled' }],
    ['/api/visitors/public', { name: 'Bad Purpose', gender: 'Male', purpose: 'Unknown', contact_number: '09171234567', website: '' }],
    ['/api/csm', { response_date: '2026-11-18', age_group: '18-25', sex: 'Female', gender: 'Feminine', region: 'Bicol Region (Region V)', service_type: 'External/Serbisyong Panlabas', office: 'Finance Service' }],
    ['/api/visitors', { visit_date: '2999-01-01', name: 'Future', gender: 'Male', purpose: 'PSA Appointment', contact_number: '09171234567' }],
    ['/api/visitors/public', { name: 'Bot', gender: 'Male', purpose: 'PSA Appointment', contact_number: '09171234567', website: 'filled' }],
  ])('%s rejects invalid input', async (path, body) => {
    let req = request(app).post(path).send(body);
    if (path === '/api/visitors') req = req.set('Cookie', users.front_desk);
    const response = await req;
    expect(response.status).toBe(400);
  });

  it('rejects missing required CSM fields', async () => {
    const response = await request(app).post('/api/csm').send({
      response_date: '2026-11-18',
      age_group: '',
      sex: '',
      gender: '',
      region: '',
      service_type: '',
      office: '',
    });
    expect(response.status).toBe(400);
  });

  it('requires text for Other age and gender choices', async () => {
    const response = await request(app).post('/api/csm').send({
      response_date: '2026-11-18',
      age_group: 'Other',
      age_other: '',
      sex: 'Female',
      gender: 'Other',
      gender_other: '',
      region: 'Bicol Region (Region V)',
      service_type: 'External/Serbisyong Panlabas',
      office: 'Cybersecurity Bureau',
    });
    expect(response.status).toBe(400);
  });

  it('rejects comments over 1000 characters', async () => {
    const response = await request(app).post('/api/csm').send({
      response_date: '2026-11-18',
      age_group: '18-25',
      sex: 'Female',
      gender: 'Feminine',
      region: 'Bicol Region (Region V)',
      service_type: 'External/Serbisyong Panlabas',
      office: 'Cybersecurity Bureau',
      comment: 'x'.repeat(1001),
    });
    expect(response.status).toBe(400);
  });

  it('stores an HTML-looking comment as plain text', async () => {
    const comment = '<script>EXPORT-COMMENT-SECRET</script>';
    const created = await request(app).post('/api/csm').send({
      response_date: '2026-11-18',
      age_group: '18-25',
      sex: 'Prefer not to say',
      gender: 'Prefer Not to Say',
      region: 'Bicol Region (Region V)',
      service_type: 'External/Serbisyong Panlabas',
      office: 'Cybersecurity Bureau',
      comment,
    }).expect(201);
    const listed = await request(app)
      .get('/api/csm/comments?page=1&pageSize=50')
      .set('Cookie', users.administrator)
      .expect(200);
    expect(listed.body.data.some((item) => item.comment === comment)).toBe(true);
  });

  it('has no csm email column and ignores an email key in POST bodies', async () => {
    const columns = await pool.query(
      `SELECT count(*)::int AS count
       FROM information_schema.columns
       WHERE table_name='csm_responses' AND column_name='email'`,
    );
    expect(columns.rows[0].count).toBe(0);

    await request(app).post('/api/csm').send({
      response_date: '2026-11-18',
      email: 'ignored@example.com',
      age_group: '18-25',
      sex: 'Female',
      gender: 'Feminine',
      region: 'Bicol Region (Region V)',
      service_type: 'External/Serbisyong Panlabas',
      office: 'Cybersecurity Bureau',
    }).expect(201);
    const stored = await pool.query(
      `SELECT * FROM csm_responses
       WHERE response_date='2026-11-18'
         AND age_group='18-25' AND sex='Female'
         AND gender='Feminine'
         AND region='Bicol Region (Region V)'
         AND service_type='External/Serbisyong Panlabas'
         AND office='Cybersecurity Bureau'
       ORDER BY id DESC LIMIT 1`,
    );
    expect(stored.rows[0]).not.toHaveProperty('email');
  });

  it('sets server time in for public and staff entries and rejects client time_in', async () => {
    await request(app).post('/api/visitors/public').send({
      name: 'Public Time In Test',
      gender: 'Male',
      purpose: 'PSA Appointment',
      contact_number: '09170000011',
      website: '',
    }).expect(201);
    await request(app).post('/api/visitors/public').send({
      name: 'Client Time In Test',
      gender: 'Male',
      purpose: 'PSA Appointment',
      contact_number: '09170000012',
      time_in: '2026-11-01T10:00:00+08:00',
      website: '',
    }).expect(400);
    await request(app).post('/api/visitors').set('Cookie', users.front_desk).send({
      name: 'Staff Time In Test',
      gender: 'Female',
      purpose: 'PSA Appointment',
      contact_number: '09170000013',
    }).expect(201);

    const { rows } = await pool.query(
      `SELECT name, time_in, time_out
       FROM visitor_logs
       WHERE name IN ('Public Time In Test', 'Staff Time In Test')`,
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.time_in instanceof Date && row.time_out === null)).toBe(true);
  });
});

describe('role matrix', () => {
  const cases = [
    ['dashboard summary', 'get', '/api/dashboard/summary?month=2026-11', [401, 403, 200]],
    ['dashboard analytics', 'get', '/api/dashboard/analytics?from=2026-11-01&to=2026-11-30', [401, 403, 200]],
    ['forecast', 'get', '/api/forecast?granularity=week', [401, 403, 200]],
    ['csm summary', 'get', '/api/csm/summary?from=2026-11-01&to=2026-11-30', [401, 403, 200]],
    ['csm comments', 'get', '/api/csm/comments?page=1&pageSize=10', [401, 403, 200]],
    ['csv export', 'get', '/api/export/summary.csv?from=2026-11-01&to=2026-11-30', [401, 403, 200]],
    ['admin users', 'get', '/api/admin/users', [401, 403, 200]],
    ['admin regions', 'get', '/api/admin/lookups/regions', [401, 403, 200]],
    ['admin audit', 'get', '/api/admin/audit', [401, 403, 200]],
    ['visitor list', 'get', '/api/visitors', [401, 200, 200]],
  ];

  it.each(cases)('%s follows anonymous/front_desk/administrator statuses', async (_name, method, path, expected) => {
    const actual = [];
    for (const role of roles) {
      const response = withCookie(request(app)[method](path), role);
      actual.push((await response).status);
    }
    expect(actual).toEqual(expected);
  });

  it('protects multipart import', async () => {
    const actual = [];
    for (const role of roles) {
      let req = request(app).post('/api/import/visitors').attach('file', Buffer.from('name,gender,purpose,contact_number\nA,Male,PSA Appointment,09171234567'), 'x.csv');
      if (role !== 'anonymous') req = req.set('Cookie', users[role]);
      actual.push((await req).status);
    }
    expect(actual).toEqual([401, 403, 200]);
    await request(app).get('/api/import/status').set('Cookie', users.front_desk).expect(403);
    await request(app).post('/api/import/visitors/confirm').set('Cookie', users.front_desk).expect(403);
  });

  it('allows checkout start and completion for anonymous, front_desk, and administrator', async () => {
    for (const [index, role] of roles.entries()) {
      const name = `Role Checkout ${role}`;
      const contactNumber = `0917000010${index}`;
      await createOpenVisit(name, contactNumber);
      const start = withCookie(
        request(app)
          .post('/api/checkout/start')
          .set('X-Forwarded-For', `198.51.100.${30 + index}`)
          .send({ name, contact_number: contactNumber }),
        role,
      );
      const { body } = await start.expect(200);
      const completion = withCookie(
        request(app)
          .post('/api/checkout/complete')
          .send({ ...validSurvey(), token: body.token }),
        role,
      );
      await completion.expect(201);
    }
  });

  it('requires a valid checkout token but allows token holders without login', async () => {
    const name = 'Anonymous Checkout';
    const phone = '09170000029';
    await createOpenVisit(name, phone);
    const { body } = await startCheckout(name, phone, '198.51.100.70').expect(200);
    await request(app).post('/api/checkout/complete').send(validSurvey()).expect(401);
    await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey(), token: 'not-a-token' })
      .expect(401);
    await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey(), token: body.token })
      .expect(201);
  });
});

describe('visitor checkout', () => {
  it('returns the same generic 404 for wrong and ambiguous details', async () => {
    const name = 'Ambiguous Checkout';
    const phone = '09170000021';
    await createOpenVisit(name, phone);
    await createOpenVisit(name, phone);

    const wrong = await startCheckout(name, '09170000022', '198.51.100.60');
    const ambiguous = await startCheckout(name, phone, '198.51.100.61');
    const expected = { error: { message: 'We could not find an open visit with those details' } };
    expect(wrong.status).toBe(404);
    expect(wrong.body).toEqual(expected);
    expect(ambiguous.status).toBe(404);
    expect(ambiguous.body).toEqual(expected);
  });

  it('rejects expired tokens and never sets time out without a completed survey', async () => {
    const id = await createOpenVisit('Expired Checkout', '09170000023');
    const expiredToken = jwt.sign(
      { visit_id: Number(id), purpose: 'checkout' },
      config.jwtSecret,
      { expiresIn: -1 },
    );
    await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey(), token: expiredToken })
      .expect(401);
    await request(app).post(`/api/visitors/${id}/close`).send({ reason: 'Public close' }).expect(401);
    await request(app).patch(`/api/visitors/${id}`).send({ time_out: new Date().toISOString() }).expect(401);
    const open = await pool.query('SELECT time_out FROM visitor_logs WHERE id = $1', [id]);
    expect(open.rows[0].time_out).toBeNull();
  });

  it('validates the survey before closing, then closes once with a date-only response', async () => {
    const name = 'Complete Checkout';
    const phone = '09170000024';
    const id = await createOpenVisit(name, phone);
    const { body: started } = await startCheckout(name, phone, '198.51.100.62').expect(200);
    const decoded = jwt.decode(started.token);
    expect(decoded).toMatchObject({ visit_id: Number(id), purpose: 'checkout' });
    expect(Object.keys(decoded).sort()).toEqual(['exp', 'iat', 'purpose', 'visit_id']);

    await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey({ office: 'Finance Service' }), token: started.token })
      .expect(400);
    let visit = await pool.query(
      'SELECT time_out, survey_completed FROM visitor_logs WHERE id = $1',
      [id],
    );
    expect(visit.rows[0]).toMatchObject({ time_out: null, survey_completed: false });

    const completed = await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey(), token: started.token })
      .expect(201);
    expect(completed.body.time_out).toBeTruthy();
    visit = await pool.query(
      'SELECT time_out, time_out_by, survey_completed FROM visitor_logs WHERE id = $1',
      [id],
    );
    expect(visit.rows[0].time_out_by).toBe('visitor');
    expect(visit.rows[0].survey_completed).toBe(true);
    expect(visit.rows[0].time_out).toBeInstanceOf(Date);
    await request(app).post('/api/checkout/complete')
      .send({ ...validSurvey(), token: started.token })
      .expect(409);
    const closedLookup = await startCheckout(name, phone, '198.51.100.63');
    expect(closedLookup.status).toBe(404);
    expect(closedLookup.body).toEqual({
      error: { message: 'We could not find an open visit with those details' },
    });

    const response = await pool.query(
      `SELECT data_type
       FROM information_schema.columns
       WHERE table_name = 'csm_responses' AND column_name = 'response_date'`,
    );
    expect(response.rows[0].data_type).toBe('date');
    const links = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'csm_responses'
         AND (column_name ILIKE '%visit%' OR column_name ILIKE '%visitor%')`,
    );
    expect(links.rows).toHaveLength(0);

    const audit = await pool.query(
      `SELECT details FROM audit_log
       WHERE entity = 'visitor_log' AND entity_id = $1 AND action = 'edit'
       ORDER BY id DESC LIMIT 1`,
      [String(id)],
    );
    expect(audit.rows[0].details).toEqual({ field: 'time_out', by: 'visitor' });
    expect(JSON.stringify(audit.rows[0].details)).not.toMatch(/Complete Checkout|09170000024/);
  });

  it('requires a reason for staff close and audits the closure', async () => {
    const name = 'Staff Close Test';
    const phone = '09170000026';
    const id = await createOpenVisit(name, phone);

    await request(app).post(`/api/visitors/${id}/close`)
      .set('Cookie', users.front_desk)
      .send({ reason: '   ' })
      .expect(400);
    const stillOpen = await pool.query('SELECT time_out FROM visitor_logs WHERE id = $1', [id]);
    expect(stillOpen.rows[0].time_out).toBeNull();

    const closed = await request(app).post(`/api/visitors/${id}/close`)
      .set('Cookie', users.front_desk)
      .send({ reason: 'Visitor left early' })
      .expect(200);
    expect(closed.body.visitor.time_out_by).toBe('staff');
    expect(closed.body.visitor.survey_completed).toBe(false);
    expect(closed.body.visitor.close_reason).toBe('Visitor left early');

    const audit = await pool.query(
      `SELECT details FROM audit_log
       WHERE entity = 'visitor_log' AND entity_id = $1 AND action = 'edit'
       ORDER BY id DESC LIMIT 1`,
      [String(id)],
    );
    expect(audit.rows[0].details).toEqual({
      field: 'time_out',
      by: 'staff',
      reason: 'Visitor left early',
    });

    const voidedId = await createOpenVisit('Voided Close Test', '09170000027');
    await request(app).post(`/api/visitors/${voidedId}/void`)
      .set('Cookie', users.front_desk)
      .send({ reason: 'test' })
      .expect(200);
    await request(app).post(`/api/visitors/${voidedId}/close`)
      .set('Cookie', users.front_desk)
      .send({ reason: 'Must not close' })
      .expect(409);
  });

  it('restricts time corrections to administrators and audits them', async () => {
    const name = 'Time Correction Test';
    const id = await createOpenVisit(name, '09170000028');
    const correctedTime = new Date(Date.now() - 60_000).toISOString();
    await request(app).patch(`/api/visitors/${id}`)
      .set('Cookie', users.front_desk)
      .send({ time_in: correctedTime })
      .expect(403);
    await request(app).patch(`/api/visitors/${id}`)
      .set('Cookie', users.administrator)
      .send({ time_in: correctedTime })
      .expect(200);
    const audit = await pool.query(
      `SELECT details FROM audit_log
       WHERE entity = 'visitor_log' AND entity_id = $1 AND action = 'edit'
       ORDER BY id DESC LIMIT 1`,
      [String(id)],
    );
    expect(audit.rows[0].details.changes.times.time_in).toMatchObject({
      to: correctedTime,
    });
    expect(JSON.stringify(audit.rows[0].details)).not.toMatch(/Time Correction Test|09170000028/);
  });

  it('limits checkout start to ten requests per fifteen minutes per IP', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await startCheckout(
        'No Such Visit',
        '09170000025',
        '198.51.100.101',
      );
      expect(response.status).toBe(404);
    }
    await startCheckout('No Such Visit', '09170000025', '198.51.100.101').expect(429);
  });
});

describe('legacy CSV imports', () => {
  it.each([
    ['11/6/2026', '2026-11-06'],
    ['11/06/2026', '2026-11-06'],
    ['2026-11-06', '2026-11-06'],
    ['Nov 6, 2026', '2026-11-06'],
    ['2/30/2026', null],
  ])('parses legacy date %s', (input, expected) => {
    expect(parseLegacyDate(input)).toBe(expected);
  });

  function mdy(date = todayISO()) {
    const [year, month, day] = date.split('-');
    return `${Number(month)}/${Number(day)}/${year}`;
  }

  it('dry-runs tolerant visitor exports, normalizes values, and confirms with duplicates protected', async () => {
    const csv = [
      'Date,Name,Gender,Purpose,Contact number,Timestamp,',
      `${mdy()},Synthetic Visitor,female,Library help,917 123-4567,11/26/2026 9:00 AM,`,
      '2/30/2026,Bad Date,Male,PSA Appointment,9181234567,11/26/2026 9:00 AM,',
    ].join('\n');
    const before = await pool.query('SELECT count(*)::int AS count FROM visitor_logs');
    const dryRun = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(csv), 'synthetic-visitors.csv')
      .expect(200);
    expect(dryRun.body).toMatchObject({ accepted: 1, rejected: 1, duplicates: 0, mapped: 1 });
    expect(dryRun.body.preview[0].data).toMatchObject({
      visit_date: todayISO(),
      gender: 'Female',
      purpose: 'Others',
      purpose_other: 'Library help',
      contact_number: '09171234567',
    });
    const unchanged = await pool.query('SELECT count(*)::int AS count FROM visitor_logs');
    expect(unchanged.rows[0].count).toBe(before.rows[0].count);

    await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('confirmPreviousImport', 'true')
      .attach('file', Buffer.from(csv), 'synthetic-visitors.csv')
      .expect(200);
    const importStatus = await request(app)
      .get('/api/import/status')
      .set('Cookie', users.administrator)
      .expect(200);
    expect(importStatus.body.importedAt).toBeTruthy();
    const stored = await pool.query(
      `SELECT visit_date, contact_number, source, time_in, time_out, purpose, purpose_other
       FROM visitor_logs WHERE name='Synthetic Visitor'`,
    );
    expect(stored.rows[0]).toMatchObject({
      visit_date: todayISO(),
      contact_number: '09171234567',
      source: 'import',
      time_in: null,
      time_out: null,
      purpose: 'Others',
      purpose_other: 'Library help',
    });
    const batch = await pool.query(
      `SELECT row_count, success_count, error_count, duplicate_count
       FROM import_batches WHERE filename='synthetic-visitors.csv' ORDER BY id DESC LIMIT 1`,
    );
    expect(batch.rows[0]).toEqual({
      row_count: 2,
      success_count: 1,
      error_count: 1,
      duplicate_count: 0,
    });

    const duplicateRun = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(csv), 'synthetic-visitors.csv')
      .expect(200);
    expect(duplicateRun.body).toMatchObject({ accepted: 0, rejected: 1, duplicates: 1 });

    const secondCsv = `Date,Name,Gender,Purpose,Contact number\n${mdy()},Second Legacy,Male,PSA Appointment,9181234567`;
    await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(secondCsv), 'second-visitors.csv')
      .expect(400);
    await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('confirmPreviousImport', 'true')
      .attach('file', Buffer.from(secondCsv), 'second-visitors.csv')
      .expect(200);
  });

  it('matches visitor choices case-insensitively and normalizes +639 numbers', async () => {
    const csv = `Visit Date,Name,Gender,Purpose,Phone\n${todayISO()},Phone Format Test,fEmAlE,pSa appointment,+63 917-000-0033`;
    const result = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(csv), 'phone-format.csv')
      .expect(200);
    expect(result.body.preview[0].data).toMatchObject({
      gender: 'Female',
      purpose: 'PSA Appointment',
      contact_number: '+639170000033',
    });
  });

  it('merges survey office columns, drops email, and rejects ambiguous offices', async () => {
    const email = 'synthetic-survey@example.invalid';
    const csv = [
      'Timestamp,Email Address,Date,Age,Sex,Gender,Region of residence,Type of availed service,Office visited/concerned (external),Office visited/concerned (internal)',
      `11/26/2026 9:00 AM,${email},${mdy()},60 and above (60 pataas),Prefer not to say,Prefer Not to Say,Bicol Region (Region V),External/Serbisyong Panlabas,Cybersecurity Bureau,,`,
      `11/26/2026 9:01 AM,,${mdy()},26-35,Female,Feminine,Bicol Region (Region V),External/Serbisyong Panlabas,Cybersecurity Bureau,Finance Service`,
      `11/26/2026 9:02 AM,,${mdy()},26-35,Female,Feminine,Bicol Region (Region V),External/Serbisyong Panlabas,,`,
    ].join('\n');
    const before = await pool.query('SELECT count(*)::int AS count FROM csm_responses');
    const dryRun = await request(app)
      .post('/api/import/csm')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(csv), 'synthetic-survey.csv')
      .expect(200);
    expect(dryRun.body).toMatchObject({ accepted: 1, rejected: 2, duplicates: 0 });
    expect(dryRun.body.preview[1].reason).toContain('Fill exactly one');
    expect(dryRun.body.preview[2].reason).toContain('Fill exactly one');
    expect(dryRun.body.preview[0].data).toMatchObject({
      age_group: '60 and above (60 pataas)',
      sex: 'Prefer not to say',
      office: 'Cybersecurity Bureau',
    });
    const unchanged = await pool.query('SELECT count(*)::int AS count FROM csm_responses');
    expect(unchanged.rows[0].count).toBe(before.rows[0].count);

    await request(app)
      .post('/api/import/csm/confirm')
      .set('Cookie', users.administrator)
      .attach('file', Buffer.from(csv), 'synthetic-survey.csv')
      .expect(200);
    const stored = await pool.query(
      `SELECT age_group, sex, office, to_jsonb(csm_responses)::text AS response_text
       FROM csm_responses WHERE age_group='60 and above (60 pataas)' ORDER BY id DESC LIMIT 1`,
    );
    expect(stored.rows[0].sex).toBe('Prefer not to say');
    expect(stored.rows[0].office).toBe('Cybersecurity Bureau');
    expect(stored.rows[0].response_text).not.toContain(email);
  });

  it('supports manual column mapping for renamed visitor headers', async () => {
    const csv = await readFile(new URL('./fixtures/sample-data/renamed-visitor-export-sample.csv', import.meta.url));
    const mapping = { name: 1, gender: 2, purpose: 3 };
    const unmapped = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', csv, 'renamed-visitors.csv')
      .expect(200);
    expect(unmapped.body.missingFields).toEqual(['name', 'gender', 'purpose']);
    const blocked = await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .attach('file', csv, 'renamed-visitors.csv')
      .expect(400);
    expect(blocked.body.error.message).toContain('Map required CSV columns');
    const dryRun = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .field('mapping', JSON.stringify(mapping))
      .attach('file', Buffer.from(csv), 'renamed-visitors.csv')
      .expect(200);
    expect(dryRun.body.missingFields).toEqual([]);
    expect(dryRun.body.accepted).toBe(2);
    expect(dryRun.body.preview[0].data.contact_number).toBe('09170000031');

    await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('mapping', JSON.stringify(mapping))
      .field('confirmPreviousImport', 'true')
      .attach('file', Buffer.from(csv), 'renamed-visitors.csv')
      .expect(200);
    const imported = await pool.query(
      `SELECT count(*)::int AS count FROM visitor_logs
       WHERE source='import' AND name IN ('Synthetic Uma Reyes', 'Synthetic Vic Santos')`,
    );
    expect(imported.rows[0].count).toBe(2);
  });

  it('matches the 25-row synthetic exports without writing during dry run', async () => {
    const visitorCsv = await readFile(new URL('./fixtures/sample-data/google-sheet-export-sample.csv', import.meta.url));
    const surveyCsv = await readFile(new URL('./fixtures/sample-data/google-form-export-sample.csv', import.meta.url));
    const before = await pool.query(
      `SELECT (SELECT count(*)::int FROM visitor_logs) AS visitors,
              (SELECT count(*)::int FROM csm_responses) AS surveys`,
    );
    const visitors = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', visitorCsv, 'google-sheet-export-sample.csv')
      .expect(200);
    expect(visitors.body).toMatchObject({ accepted: 20, rejected: 5, duplicates: 0, mapped: 1 });
    expect(visitors.body.headers.map((header) => header.name)).not.toContain('Timestamp');
    const survey = await request(app)
      .post('/api/import/csm')
      .set('Cookie', users.administrator)
      .attach('file', surveyCsv, 'google-form-export-sample.csv')
      .expect(200);
    expect(survey.body).toMatchObject({ accepted: 20, rejected: 5, duplicates: 0, mapped: 0 });
    expect(survey.body.headers.map((header) => header.name)).not.toContain('Timestamp');
    expect(survey.body.headers.map((header) => header.name)).not.toContain('Email Address');
    const after = await pool.query(
      `SELECT (SELECT count(*)::int FROM visitor_logs) AS visitors,
              (SELECT count(*)::int FROM csm_responses) AS surveys`,
    );
    expect(after.rows[0]).toEqual(before.rows[0]);

    const visitorImport = await request(app)
      .post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('confirmPreviousImport', 'true')
      .attach('file', visitorCsv, 'google-sheet-export-sample.csv')
      .expect(200);
    expect(visitorImport.body).toMatchObject({ accepted: 20, rejected: 5, mapped: 1 });
    const surveyImport = await request(app)
      .post('/api/import/csm/confirm')
      .set('Cookie', users.administrator)
      .attach('file', surveyCsv, 'google-form-export-sample.csv')
      .expect(200);
    expect(surveyImport.body).toMatchObject({ accepted: 20, rejected: 5 });
    const visitorDuplicates = await request(app)
      .post('/api/import/visitors')
      .set('Cookie', users.administrator)
      .attach('file', visitorCsv, 'google-sheet-export-sample.csv')
      .expect(200);
    const surveyDuplicates = await request(app)
      .post('/api/import/csm')
      .set('Cookie', users.administrator)
      .attach('file', surveyCsv, 'google-form-export-sample.csv')
      .expect(200);
    expect(visitorDuplicates.body).toMatchObject({ accepted: 0, duplicates: 20, rejected: 5 });
    expect(surveyDuplicates.body).toMatchObject({ accepted: 0, duplicates: 20, rejected: 5 });

    const email = 'synthetic-respondent@example.invalid';
    const emailSearch = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM visitor_logs WHERE to_jsonb(visitor_logs)::text LIKE $1)
         + (SELECT count(*)::int FROM csm_responses WHERE to_jsonb(csm_responses)::text LIKE $1)
         + (SELECT count(*)::int FROM import_batches WHERE to_jsonb(import_batches)::text LIKE $1)
         + (SELECT count(*)::int FROM audit_log WHERE to_jsonb(audit_log)::text LIKE $1) AS count`,
      [`%${email}%`],
    );
    expect(emailSearch.rows[0].count).toBe(0);
  });
});

describe('audit and data integrity', () => {
  it('supports audit action, user, date, and pagination filters', async () => {
    const response = await request(app)
      .get('/api/admin/audit?action=create&user=admin&from=2026-01-01&to=2026-12-31&page=1&pageSize=10')
      .set('Cookie', users.administrator)
      .expect(200);
    expect(response.body).toHaveProperty('data');
    expect(response.body).toHaveProperty('pagination');
    expect(response.body.pagination.page).toBe(1);
  });

  it('writes sanitized audit rows for create, edit, void, import, and export', async () => {
    const before = await pool.query(`SELECT action, count(*)::int AS count FROM audit_log GROUP BY action`);
    await request(app).post('/api/visitors').set('Cookie', users.front_desk).send({
      name: 'Audit Test', gender: 'Male', purpose: 'PSA Appointment', contact_number: '09170000009',
    }).expect(201);
    const created = await pool.query(`SELECT id FROM visitor_logs WHERE name='Audit Test' ORDER BY id DESC LIMIT 1`);
    await request(app).patch(`/api/visitors/${created.rows[0].id}`).set('Cookie', users.front_desk).send({ name: 'Audit Edited' }).expect(200);
    await request(app).post(`/api/visitors/${created.rows[0].id}/void`).set('Cookie', users.front_desk).send({ reason: 'test' }).expect(200);
    await request(app).post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('confirmPreviousImport', 'true')
      .attach('file', Buffer.from('visit_date,name,gender,purpose,contact_number\n2026-11-17,Audit Import,Male,PSA Appointment,09170000008'), 'x.csv')
      .expect(200);
    await request(app).get('/api/export/summary.csv?from=2026-11-01&to=2026-11-30').set('Cookie', users.administrator).expect(200);
    const after = await pool.query(`SELECT action, details::text AS details FROM audit_log WHERE action IN ('create','edit','void','import','export')`);
    for (const row of after.rows) {
      expect(row.details).not.toMatch(/09170000009|09170000008|@|password/i);
    }
    expect(after.rows.length).toBeGreaterThan(before.rows.reduce((sum, row) => sum + row.count, 0));
  });

  it('matches dashboard summary to an independent SQL query including month end', async () => {
    await pool.query(`INSERT INTO visitor_logs (visit_date,name,gender,purpose,contact_number,created_by,source) VALUES ('2026-10-31','Boundary Test','Female','PSA Appointment','09170000007',2,'staff')`);
    const independent = await pool.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE gender='Male')::int AS male, count(*) FILTER (WHERE gender='Female')::int AS female FROM visitor_logs WHERE voided=false AND visit_date BETWEEN '2026-10-01' AND '2026-10-31'`);
    const response = await request(app).get('/api/dashboard/summary?month=2026-10').set('Cookie', users.administrator).expect(200);
    expect(response.body).toMatchObject(independent.rows[0]);
  });

  it('skips import duplicates and rejects a deactivated user cookie', async () => {
    const csv = 'visit_date,name,gender,purpose,contact_number\n2026-11-17,Unique Import,Male,PSA Appointment,09170000006\n2026-11-17,Unique Import,Male,PSA Appointment,09170000006';
    const first = await request(app).post('/api/import/visitors/confirm')
      .set('Cookie', users.administrator)
      .field('confirmPreviousImport', 'true')
      .attach('file', Buffer.from(csv), 'dupes.csv')
      .expect(200);
    expect(first.body.accepted).toBe(1);
    expect(first.body.duplicates).toBe(1);
    const admin = await pool.query(`SELECT id FROM users WHERE username='admin'`);
    try {
      await pool.query('UPDATE users SET is_active=false WHERE id=$1', [admin.rows[0].id]);
      await request(app).get('/api/admin/users').set('Cookie', users.administrator).expect(401);
    } finally {
      await pool.query('UPDATE users SET is_active=true WHERE id=$1', [admin.rows[0].id]);
    }
  });
});

describe('export privacy', () => {
  it('excludes CSM comment text from CSV and PDF exports', async () => {
    const comment = 'EXPORT-COMMENT-SECRET-TEST';
    await pool.query(
      `INSERT INTO csm_responses
       (response_date,age_group,sex,gender,region,service_type,office,comment)
       VALUES ('2026-11-18','18-25','Female','Feminine',
               'Bicol Region (Region V)','External/Serbisyong Panlabas','Cybersecurity Bureau',$1)`,
      [comment],
    );
    const csv = await request(app)
      .get('/api/export/summary.csv?from=2026-11-01&to=2026-11-30')
      .set('Cookie', users.administrator)
      .expect(200);
    const pdf = await request(app)
      .get('/api/export/summary.pdf?from=2026-11-01&to=2026-11-30')
      .set('Cookie', users.administrator)
      .expect(200);
    const parser = new PDFParse({ data: Buffer.from(pdf.body) });
    const parsed = await parser.getText();
    await parser.destroy();
    expect(csv.text).not.toContain(comment);
    expect(parsed.text).not.toContain(comment);
    expect(csv.text).toContain('DICT Camarines Norte - Visitor Summary Report');
    expect(parsed.text).toContain('DICT Camarines Norte - Visitor Summary Report');
  });

  it('has a positive control and no personal data', async () => {
    await pool.query(`INSERT INTO purposes (name, is_other) VALUES ('=HYPERLINK("https://example.com")', false)`);
    await pool.query(`INSERT INTO visitor_logs (visit_date,name,gender,purpose,contact_number,created_by,source) VALUES ('2026-11-18','Formula Label','Male','=HYPERLINK("https://example.com")','09170000005',2,'staff')`);
    const csv = await request(app).get('/api/export/summary.csv?from=2026-11-01&to=2026-11-30').set('Cookie', users.administrator).expect(200);
    expect(csv.text).toContain('Visitor totals');
    expect(csv.text).toContain('DICT Camarines Norte - Visitor Summary Report');
    expect(csv.text).toContain('Period,2026-11-01 to 2026-11-30');
    expect(csv.text).toContain("'=HYPERLINK");
    expect(csv.text).not.toMatch(/Maria Dela Cruz|0917\d{7}|@/);
    expect(csv.text).not.toMatch(/^[=+\-@]/m);
  });

  it('includes one row for every date in the period', async () => {
    const csv = await request(app).get('/api/export/summary.csv?from=2026-11-01&to=2026-11-30').set('Cookie', users.administrator).expect(200);
    const lines = csv.text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const headerIndex = lines.indexOf('Date,Weekday,Count');
    expect(headerIndex).toBeGreaterThan(-1);
    const dailyRows = lines.slice(headerIndex + 1).filter((line) => /^\d{4}-\d{2}-\d{2},/.test(line));
    expect(dailyRows).toHaveLength(30);
    expect(dailyRows[0]).toMatch(/^2026-11-01,Sunday,/);
    expect(dailyRows[29]).toMatch(/^2026-11-30,Monday,/);
  });

  it('matches CSM export counts to independent SQL counts', async () => {
    const independent = await pool.query(
      `SELECT count(*)::int AS total
       FROM csm_responses
       WHERE response_date BETWEEN '2026-11-01' AND '2026-11-30'`,
    );
    const csv = await request(app).get('/api/export/summary.csv?from=2026-11-01&to=2026-11-30').set('Cookie', users.administrator).expect(200);
    expect(csv.text).toContain(`Responses in period,${independent.rows[0].total}`);
  });

  it('matches CSM dashboard counts to the same date range', async () => {
    const independent = await pool.query(
      `SELECT count(*)::int AS total
       FROM csm_responses
       WHERE response_date BETWEEN '2026-11-01' AND '2026-11-30'`,
    );
    const response = await request(app).get('/api/csm/summary?from=2026-11-01&to=2026-11-30').set('Cookie', users.administrator).expect(200);
    expect(response.body.total).toBe(independent.rows[0].total);
  });

  it('prints the no-responses message for a period without CSM records', async () => {
    const csv = await request(app).get('/api/export/summary.csv?from=1999-01-01&to=1999-01-31').set('Cookie', users.administrator).expect(200);
    expect(csv.text).toContain('Responses in period,0');
    expect(csv.text).toContain('No survey responses in this period');
  });
});
