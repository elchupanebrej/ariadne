export function parseCsvLine(line) {
  if (typeof line !== "string") {
    throw new TypeError("line must be a string");
  }

  const fields = [];
  let field = "";
  let inQuotes = false;
  let atFieldStart = true;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
      continue;
    }

    if (char === ",") {
      fields.push(field);
      field = "";
      atFieldStart = true;
      continue;
    }

    field += char;
    atFieldStart = false;
  }

  fields.push(field);
  return fields;
}
