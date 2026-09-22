export function parseCsvLine(line) {
  if (typeof line !== "string") {
    throw new TypeError("line must be a string");
  }

  const fields = [];
  let field = "";
  let inQuotes = false;
  let atFieldStart = true;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === ",") {
      fields.push(field);
      field = "";
      atFieldStart = true;
      i += 1;
      continue;
    }

    if (ch === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
      i += 1;
      continue;
    }

    field += ch;
    atFieldStart = false;
    i += 1;
  }

  fields.push(field);
  return fields;
}
