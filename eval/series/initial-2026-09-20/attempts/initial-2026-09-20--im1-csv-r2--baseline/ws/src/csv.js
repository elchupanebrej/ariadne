// Skeleton for the approved requirements in REQUIREMENTS.md. The exported
// seam is parseCsvLine; implement it there.
export function parseCsvLine(line) {
  if (typeof line !== "string") {
    throw new TypeError("line must be a string");
  }

  const fields = [];
  const n = line.length;
  let i = 0;

  while (true) {
    let field = "";

    if (line[i] === '"') {
      i += 1;
      while (i < n) {
        const ch = line[i];
        if (ch === '"') {
          if (line[i + 1] === '"') {
            field += '"';
            i += 2;
          } else {
            i += 1;
            break;
          }
        } else {
          field += ch;
          i += 1;
        }
      }
      while (i < n && line[i] !== ",") {
        field += line[i];
        i += 1;
      }
    } else {
      while (i < n && line[i] !== ",") {
        field += line[i];
        i += 1;
      }
    }

    fields.push(field);

    if (i >= n) {
      break;
    }

    i += 1;
    if (i >= n) {
      fields.push("");
      break;
    }
  }

  return fields;
}
