// Implementation of the approved requirements in REQUIREMENTS.md. The exported
// seam is parseCsvLine.
export function parseCsvLine(line) {
  if (typeof line !== "string") {
    throw new TypeError("line must be a string");
  }

  const fields = [];
  let current = "";
  let inQuotes = false;
  let atFieldStart = true;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        current += ch;
        i += 1;
      }
    } else if (atFieldStart && ch === '"') {
      inQuotes = true;
      atFieldStart = false;
      i += 1;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
      atFieldStart = true;
      i += 1;
    } else {
      current += ch;
      atFieldStart = false;
      i += 1;
    }
  }

  fields.push(current);
  return fields;
}
