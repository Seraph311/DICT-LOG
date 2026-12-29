export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];
    if (character === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && next === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
  }
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map((name, index) => ({
    index,
    name: (index === 0 ? name.replace(/^\uFEFF/, '') : name).trim(),
  }));
  return {
    headers: headers.filter((header) => header.name !== ''),
    rows: rows.slice(1).map((values, offset) => ({
      rowNumber: offset + 2,
      values: values.map((value) => value.trim()),
    })),
  };
}

export function rejectionCsv(rows) {
  const escape = (value) => {
    const raw = String(value ?? '');
    const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return [
    'row_number,reason',
    ...rows.map((row) => `${row.rowNumber},${escape(row.reason)}`),
  ].join('\n');
}
