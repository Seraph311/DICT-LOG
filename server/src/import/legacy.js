import { createVisitorSchema } from '../validation/visitors.js';
import { csmSchema } from '../validation/csm.js';

const VISITOR_FIELDS = ['visit_date', 'name', 'gender', 'purpose', 'contact_number'];
const CSM_FIELDS = ['response_date', 'age_group', 'sex', 'gender', 'region', 'service_type', 'office'];

const ALIASES = {
  visit_date: ['date', 'visit date', 'visit_date'],
  response_date: ['date', 'response date', 'response_date'],
  name: ['name', 'visitor name'],
  gender: ['gender'],
  purpose: ['purpose', 'purpose of visit'],
  purpose_other: ['purpose other', 'purpose description'],
  contact_number: ['contact number', 'contact no', 'contact no.', 'mobile', 'mobile no', 'mobile number', 'phone', 'phone number'],
  age_group: ['age', 'age group'],
  sex: ['sex'],
  region: ['region', 'region of residence'],
  service_type: ['type of availed service', 'type of service', 'service type'],
  office: ['office', 'office visited', 'office concerned', 'office visited concerned'],
  external_office: [
    'office visited concerned external',
    'office visited external',
    'office concerned external',
    'external office',
  ],
  internal_office: [
    'office visited concerned internal',
    'office visited internal',
    'office concerned internal',
    'internal office',
  ],
};

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function normalizedHeader(value) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function availableHeaders(headers) {
  return headers.filter((header) => !['timestamp', 'email', 'email address'].includes(normalizedHeader(header.name)));
}

function fieldIndex(headers, field) {
  const aliases = new Set((ALIASES[field] ?? []).map(normalizedHeader));
  return availableHeaders(headers).find((header) => aliases.has(normalizedHeader(header.name)))?.index;
}

export function mapLegacyColumns(type, headers, mapping = {}) {
  const selectableHeaders = availableHeaders(headers);
  const fields = type === 'visitors' ? VISITOR_FIELDS : CSM_FIELDS;
  const indexes = {};
  for (const field of fields) {
    const selected = mapping[field];
    indexes[field] = Number.isInteger(selected) && selectableHeaders.some((header) => header.index === selected)
      ? selected
      : fieldIndex(headers, field);
  }
  if (type === 'visitors') indexes.purpose_other = fieldIndex(headers, 'purpose_other');
  if (type === 'csm') {
    if (Number.isInteger(mapping.office) && selectableHeaders.some((header) => header.index === mapping.office)) {
      indexes.office = mapping.office;
    } else {
      indexes.external_office = fieldIndex(headers, 'external_office');
      indexes.internal_office = fieldIndex(headers, 'internal_office');
      if (indexes.office === undefined) indexes.office = fieldIndex(headers, 'office');
    }
  }
  const missing = fields.filter((field) => {
    if (type === 'csm' && field === 'office') {
      return indexes.office === undefined
        && indexes.external_office === undefined
        && indexes.internal_office === undefined;
    }
    return indexes[field] === undefined;
  });
  return {
    indexes,
    headers: selectableHeaders,
    missing,
  };
}

function cell(row, index) {
  return index === undefined ? '' : (row.values[index] ?? '').trim();
}

function isRealDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function parseLegacyDate(value) {
  const text = value.trim();
  let year;
  let month;
  let day;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    [, year, month, day] = match;
  } else if ((match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    [, month, day, year] = match;
  } else if ((match = text.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/))) {
    month = MONTHS[match[1].toLowerCase()];
    day = match[2];
    year = match[3];
  } else {
    return null;
  }
  year = Number(year);
  month = Number(month);
  day = Number(day);
  if (!Number.isInteger(month) || !isRealDate(year, month, day)) return null;
  return `${year.toString().padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeGender(value) {
  return ['Male', 'Female', 'Others'].find((gender) => gender.toLowerCase() === value.trim().toLowerCase()) ?? value.trim();
}

function normalizePhone(value) {
  const phone = value.replace(/[\s-]/g, '');
  return /^9\d{9}$/.test(phone) ? `0${phone}` : phone;
}

function validationReason(error) {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`)
    .join('; ');
}

function prepareVisitor(row, indexes, purposes) {
  const rawPurpose = cell(row, indexes.purpose);
  const knownPurpose = purposes.find((purpose) => purpose.toLowerCase() === rawPurpose.toLowerCase());
  const purpose = knownPurpose ?? (rawPurpose ? 'Others' : '');
  const sourceDate = cell(row, indexes.visit_date);
  const visitDate = parseLegacyDate(sourceDate);
  const data = {
    visit_date: visitDate ?? sourceDate,
    name: cell(row, indexes.name),
    gender: normalizeGender(cell(row, indexes.gender)),
    purpose,
    purpose_other: purpose === 'Others'
      ? (knownPurpose ? cell(row, indexes.purpose_other) : rawPurpose).slice(0, 100)
      : null,
    contact_number: normalizePhone(cell(row, indexes.contact_number)),
  };
  const issue = !visitDate ? 'visit_date: Enter a valid date (M/D/YYYY, YYYY-MM-DD, or Mon D, YYYY)' : null;
  const result = issue ? null : createVisitorSchema.safeParse(data);
  return {
    data: result?.success ? result.data : null,
    reason: issue ?? (result?.success ? null : validationReason(result.error)),
    mappedPurpose: Boolean(rawPurpose && !knownPurpose),
  };
}

function prepareCsm(row, indexes) {
  const externalOffice = cell(row, indexes.external_office);
  const internalOffice = cell(row, indexes.internal_office);
  let office = cell(row, indexes.office);
  let reason = null;
  if (indexes.office === undefined && (indexes.external_office !== undefined || indexes.internal_office !== undefined)) {
    if (Boolean(externalOffice) === Boolean(internalOffice)) {
      reason = 'office: Fill exactly one of the external or internal office columns';
    } else {
      office = externalOffice || internalOffice;
    }
  }

  const sourceDate = cell(row, indexes.response_date);
  const responseDate = parseLegacyDate(sourceDate);
  if (!reason && !responseDate) {
    reason = 'response_date: Enter a valid date (M/D/YYYY, YYYY-MM-DD, or Mon D, YYYY)';
  }
  const data = {
    response_date: responseDate ?? sourceDate,
    age_group: cell(row, indexes.age_group),
    sex: cell(row, indexes.sex),
    gender: cell(row, indexes.gender),
    region: cell(row, indexes.region),
    service_type: cell(row, indexes.service_type),
    office,
  };
  const result = reason ? null : csmSchema.safeParse(data);
  return {
    data: result?.success ? result.data : null,
    reason: reason ?? (result?.success ? null : validationReason(result.error)),
    mappedPurpose: false,
  };
}

export function prepareLegacyRows(type, parsed, mapping, purposes = []) {
  const { indexes, headers, missing } = mapLegacyColumns(type, parsed.headers, mapping);
  const mapped = [];
  for (const row of parsed.rows) {
    if (missing.length) {
      mapped.push({
        rowNumber: row.rowNumber,
        data: null,
        reason: `Map required CSV columns: ${missing.join(', ')}`,
        mappedPurpose: false,
      });
    } else {
      const prepared = type === 'visitors'
        ? prepareVisitor(row, indexes, purposes)
        : prepareCsm(row, indexes);
      mapped.push({ rowNumber: row.rowNumber, ...prepared });
    }
  }
  return { missing, headers, rows: mapped };
}
