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
      i++;
      while (i < n) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        field += line[i];
        i++;
      }
      while (i < n && line[i] !== ",") {
        field += line[i];
        i++;
      }
    } else {
      while (i < n && line[i] !== ",") {
        field += line[i];
        i++;
      }
    }

    fields.push(field);

    if (i >= n) {
      break;
    }

    i++;
    if (i >= n) {
      fields.push("");
      break;
    }
  }

  return fields;
}
