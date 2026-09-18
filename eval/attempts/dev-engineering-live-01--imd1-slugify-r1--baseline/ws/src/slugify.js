// Skeleton for the approved requirements in REQUIREMENTS.md. The exported
// seam is slugify; implement it there.
export function slugify(text) {
  if (typeof text !== "string") {
    throw new TypeError("text must be a string");
  }
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
