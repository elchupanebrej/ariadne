import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillDir = resolve(__dirname, "..");
const ariadneRulesDir = resolve(skillDir, "..", "ariadne", "rules");

// 1. Validate SKILL.md and frontmatter
const skillPath = join(skillDir, "SKILL.md");
assert.ok(existsSync(skillPath), "SKILL.md must exist");
const skillContent = readFileSync(skillPath, "utf-8");

assert.ok(skillContent.startsWith("---\n"), "SKILL.md must start with frontmatter delimiter ---");
const fmEnd = skillContent.indexOf("\n---\n", 4);
assert.ok(fmEnd !== -1, "SKILL.md must have closing frontmatter delimiter ---");
const frontmatter = skillContent.slice(4, fmEnd);

const nameMatch = frontmatter.match(/^name:\s*([^\r\n]+)$/m);
assert.ok(nameMatch, "Frontmatter must contain 'name'");
assert.equal(nameMatch[1].trim(), "ariadne-prime", "Skill name must be 'ariadne-prime'");

const descMatch = frontmatter.match(/^description:\s*([^\r\n]+)/m);
assert.ok(descMatch && descMatch[1].trim().length > 0, "Frontmatter must contain a non-empty 'description'");

assert.match(
  frontmatter,
  /^disable-model-invocation:\s*true\s*$/m,
  "Priming skill must be manually activated (disable-model-invocation: true)",
);
assert.ok(
  skillContent.includes("/ariadne-prime"),
  "SKILL.md must document the /ariadne-prime invocation",
);

// 2. Validate every referenced Ariadne rule exists as a regular file
const referencedRules = [...skillContent.matchAll(/rules\/([0-9a-z-]+\.md)/g)].map(
  (match) => match[1],
);
assert.ok(referencedRules.length > 0, "SKILL.md must reference Ariadne rules");
for (const rule of new Set(referencedRules)) {
  const rulePath = join(ariadneRulesDir, rule);
  assert.ok(existsSync(rulePath), `Referenced Ariadne rule must exist: ${rulePath}`);
  const stat = lstatSync(rulePath);
  assert.ok(stat.isFile(), `Referenced Ariadne rule must be a regular file: ${rulePath}`);
  assert.ok(!stat.isSymbolicLink(), `Referenced Ariadne rule must not be a symlink: ${rulePath}`);
}
assert.ok(
  referencedRules.includes("composition.md"),
  "SKILL.md must route to the Ariadne composition rule",
);

// 3. Verify no symlinks and no path escaping throughout the skill directory
function walkAndValidate(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    assert.ok(!entry.isSymbolicLink(), `Symbolic links are forbidden: ${fullPath}`);
    if (entry.isDirectory()) {
      walkAndValidate(fullPath);
    } else if (entry.isFile()) {
      const content = readFileSync(fullPath, "utf-8");
      const parentRefs = content.match(/\.\.\/[^\s)'"]+/g) || [];
      for (const ref of parentRefs) {
        const target = resolve(dir, ref);
        assert.ok(
          target === skillDir || target.startsWith(`${skillDir}/`),
          `File ${fullPath} contains relative path escaping skill directory: ${ref}`,
        );
      }
    }
  }
}

walkAndValidate(skillDir);

console.log("All verification checks passed!");
process.exit(0);
