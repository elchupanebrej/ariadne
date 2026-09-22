// Skeleton for the approved requirements in REQUIREMENTS.md. The exported
// seam is parseCsvLine; implement it there.
export function parseCsvLine(line) {
  if (typeof line !== "string") {
    throw new TypeError("line must be a string");
  }

  const fields = [];
  let field = "";
  let inQuotes = false;
  let atFieldStart = true;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === ",") {
      fields.push(field);
      field = "";
      atFieldStart = true;
    } else if (char === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
    } else {
      field += char;
      atFieldStart = false;
    }
  }

  fields.push(field);
  return fields;
}
