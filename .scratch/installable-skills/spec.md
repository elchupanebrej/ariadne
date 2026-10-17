# Spec: Installable Ariadne skills — the `ariadne install` surface

Status: ready-for-agent

Source: wayfinder map `.scratch/installable-skills/map.md`, decisions in
`issues/01`–`issues/09`. This spec collapses those decisions into a buildable
plan. The map itself is closed to new decisions.

## Problem Statement

A third-party user wants Ariadne's reasoning skills available to their agent,
and Ariadne's CLI available to those skills. Today neither half tells the other
about itself.

If the user finds the skills first, through skills.sh, they get skill
directories and no binary. The skill then instructs an agent to run graph
operations that cannot run. Nothing tells the user before they are mid-task.

If the user finds the CLI first, through npm, they get a working graph engine
and no skills. Nothing tells the user that the reasoning layer is missing. The
CLI works, so the absence is silent.

The two halves are published on channels with different update mechanics, so
they can also drift apart after install: the skills move, the CLI does not, or
the reverse. There is no shared vocabulary for saying which half is wrong.

Finally, the repository contains skills that are not ours. Anything that ships
the whole skills directory would ship another author's work under our name and
our license.

## Solution

A single `install` subcommand and a symmetric story around it.

`ariadne install` copies the Skill Bundle out of the installed package into the
user's skills directory. Project-scoped by default; `--global` for the user
skills directory. It installs all-or-nothing, it never overwrites content it
does not own without `--force`, and `install --check` reports the state of each
skill without writing.

Each half detects the other's absence and says so loudly. The skill states that
the CLI is missing, offers install options, and asks. `ariadne status` states
whether the Skill Bundle is present and what to do about it.

External skills stay external. The install command may detect them and name
them as unmanaged. It never renames them, edits them, or ships them.

## User Stories

1. As a third-party user, I want to install the full Skill Bundle with one
   command after installing the CLI, so that my agent can use Ariadne without
   hunting for pieces.
2. As a third-party user, I want to install the CLI and the Skill Bundle in
   either order, so that whichever I reach for first, the other half is
   reported and reachable.
3. As a third-party user, I want `ariadne install` to write into my project by
   default, so that the install is reproducible and travels with the repo.
4. As a third-party user, I want `--global` to write into my user skills
   directory, so that the skills are shared across projects when I choose that.
5. As a third-party user, I want reinstalling to be a no-op, so that running
   the command twice is not an error and does not churn files.
6. As a third-party user, I want the command to preflight every target before
   writing any, so that I never end up with a partially installed bundle.
7. As a third-party user, I want content I did not install from us to be left
   alone, so that a skill from another source is never replaced by accident.
8. As a third-party user, I want the command to name the exact conflicting path
   when it aborts, so that I can fix the conflict without guessing.
9. As a third-party user, I want `--force` to be the only way to replace
   conflicting content, so that destruction is always deliberate.
10. As a third-party user, I want `install --check` to report without writing,
    so that I can diagnose drift after updating one channel.
11. As a third-party user, I want each skill reported as match, mismatch,
    missing, or foreign, so that I know precisely what is wrong.
12. As a third-party user, I want a non-zero exit when anything is not a match,
    so that the check is usable in a script.
13. As a third-party user, I want the command to fail before writing if the
    package payload is broken, so that a mangled install never lands.
14. As a third-party user, I want the skills I get to come from the package I
    installed, so that skill content and CLI version cannot disagree by
    construction.
15. As a third-party user, I want copies rather than links, so that my skills
    survive `npm ci`, `npm update`, and uninstall.
16. As a third-party user, I want `ariadne status` to tell me whether the Skill
    Bundle is present, so that installing the CLI first still leads me to the
    skills.
17. As a third-party user, I want `status` to say what to do when the bundle is
    missing, so that the fix is one obvious command.
18. As a third-party user, I want the README to lead with the shortest path to
    a working bundle, so that I am not left choosing between channels before I
    understand either.
19. As a third-party user, I want the README to say that either install order
    works, so that I am not misled by the presentation order.
20. As a third-party user, I want the skills.sh instructions to name exact skill
    slugs, so that I do not pick up someone else's skills from a multi-skill
    repository.
21. As a third-party user, I want the skills.sh page to state that the CLI is
    required, so that I learn about the dependency before installing.
22. As a third-party user, I want both update commands documented with their
    drift detector, so that when the channels diverge I know what to run.
23. As a third-party user, I want to be told that skills carry no versions, so
    that I do not look for a version number that will never appear.
24. As an agent, I want the skill to state in the first line of my reply that
    the CLI is missing, so that I never silently produce half a result.
25. As an agent, I want the skill to offer install options and ask me which to
    run, so that I do not take authority over the user's system.
26. As an agent, I want a defined resolution order for the binary, so that I
    find it fast without a configuration file.
27. As an agent, I want to keep rule-based reasoning when artifacts are
    unavailable, so that the thinking work survives a missing tool.
28. As an agent, I want artifacts explicitly marked unavailable rather than
    invented, so that I never fabricate a decision tree, change log, or card ID.
29. As a maintainer, I want external skills detected but never renamed, edited,
    or shipped, so that third-party work stays under its author's control.
30. As a maintainer, I want the published tarball to contain only our own
    skills, so that the Release Compatibility Contract covers exactly what we
    own.
31. As a maintainer, I want external skills reported as unmanaged, so that a
    user who has them knows they are not ours to update.
32. As a maintainer, I want one inventory of installable skills, so that the
    shipped set and the installed set cannot drift apart.
33. As a maintainer, I want the third-party notice to name the external skills
    and their license, so that redistribution stays compliant.

## Implementation Decisions

**Command surface.** `install` with three modifiers: `--global` (target the
user skills directory instead of the project), `--check` (report only, write
nothing), `--force` (permit replacing conflicting content). Default target is
the project skills directory, resolved relative to the current working
directory. The user skills directory resolves from the process home, not from a
hardcoded path, so tests can redirect it by redirecting the process home.

**Skill Bundle.** The installable unit is our own skills and nothing else:
`ariadne`, `ariadne-prime`. `methodize` and `methodize-ariadne` join when their
portability work lands. The shipped set and the installed set are one list;
there is no second inventory.

**External Skills.** `codebase-design`, `grilling`, `domain-modeling` are
External Skills from another author. The install surface must be able to
recognize a target entry that is not in the Skill Bundle and classify it as
`foreign`. It must never rename, edit, or ship them. They are excluded from the
package payload and named in the third-party notice.

**File source.** Skills are copied out of the installed package. Never fetched
from a repository. This makes skill content match CLI version by construction
and keeps installation offline.

**Write mode.** Independent copies. Links into the package tree were rejected:
that tree is rewritten or deleted by `npm ci`, `npm update`, reinstall, and
uninstall, and links need elevated privileges on Windows.

**Conflict policy.** Identity is decided by comparing content against the
bundle. No marker files are left inside a skill directory: a skill's
frontmatter must stay clean for third-party discovery. Behaviors:
content equals bundle → success, no-op;
content differs, is unreadable, or is a dangling link → abort before writing,
name the path, exit non-zero;
`--force` → replace the conflicting entry with our copy;
a foreign entry that resolves to identical content is reported as installed by
another channel and left untouched.

**Bundle check.** Two halves, one mechanism. Self-check: every bundle skill
present with valid frontmatter. Version match: the same content comparison the
conflict policy uses. `install` always runs the self-check and a target scan
before writing and prints per-skill status. `--check` reports only and exits
non-zero on anything that is not a match. No manifest file: it would go stale
and would pollute a directory that third-party tooling scans.

**Symmetry, skill to CLI.** The skill carries a guard that runs before any
artifact operation. It resolves the binary by trying `ariadne`, then
`npx ariadne`. If neither resolves, it states that in the first line of the
reply, offers project-scoped install options, and asks the user which to run.
It never executes the install: the skill offers, the agent acts only on the
user's word. This is the Explicit Command boundary — imported content gains no
command authority. When artifacts are unavailable the agent marks them
unavailable and continues rule-based reasoning; it never fabricates a decision
tree, change log, card ID, or graph state.

**Symmetry, CLI to skills.** `status` gains a skill-bundle block reporting
`installed` or `missing` and naming the fix. Warnings on every command were
rejected as noise. A check-only signal was rejected as too quiet for the
CLI-first user.

**Locator.** No configuration file and no environment variable. The CLI already
walks up from the working directory to find the workspace root, and already
degrades loudly when the binary is absent from PATH elsewhere in the product.
The lookup order lives in the skill text.

**Copy.** The README leads with the npm path as two commands, then offers
skills.sh with the exact slugs `@ariadne` and `@ariadne-prime`. It states that
either order works. The broad skills.sh selector is not shown: a multi-skill
repository would surface External Skills under our banner. The skills.sh
frontmatter keeps its current description, with one added line naming the CLI
as required. Update documentation names both channel commands and points drift
at the content comparison.

## Testing Decisions

A good test here observes external behavior: what lands on disk, what the
command prints, what exit code it returns. Tests must not assert internal
structure of the install implementation, and must not depend on the real user
home directory or the real project skills directory.

**Primary seam — the CLI process.** The assembled CLI is spawned as a
subprocess against a temporary workspace and a redirected process home.
Stdout, exit code, and the resulting filesystem are the observations. This one
seam covers the install command, the check command, the conflict policy,
idempotence, the preflight self-check, and the status block. Prior art: the
existing CLI and end-to-end suites that spawn the built entry point the same
way.

**Reuse — skill content.** The existing canonical-skills suite already asserts
skill frontmatter and self-containment. Extend it in place for the guard
paragraph, the CLI-required line, and the separation between our skills and
External Skills. No new seam.

**Reuse — packaging.** The existing pack-smoke suite already asserts tarball
leakage rules. Extend it in place for the rule that External Skills never ship.
No new seam.

Redirecting the process home is part of the seam contract, not a test hook:
target resolution must follow the process home so that behavior is testable
without special code.

## Out of Scope

- Publishing the package. That is a human-in-the-loop task and stays separate.
- Publishing automation for either channel. It can only be pinned down after
  the first manual publish.
- Portability fixes for `methodize` and `methodize-ariadne`. Separate ticket.
- Renaming or editing External Skills in any way.
- A configuration file or environment variable for locating the binary.
- Any script living in a skill directory.
- Install-time scripts of any kind. Modern package managers block them by
  default, and the CLI must work without them.
- Versioning semantics for skills. There are none on the third-party channel
  and inventing ours would create a second vocabulary to reconcile.

## Further Notes

Two corrections to earlier assumptions are load-bearing and should not be
quietly reverted.

The Skill Bundle is two skills, not five. An earlier reading of the map counted
External Skills as ours and shipped them in the package payload. That was
corrected, and the tests now separate the two sets explicitly.

The install default is the project, not the user home. An earlier draft of the
skill guard assumed a global default and told the agent to hand the user an
install line. The maintainer fixed the model instead: the skill offers options,
the agent asks, and the default target is the project.

The README presentation order is not a priority statement. npm comes first
because it yields a working bundle in two commands without an interactive skill
picker. The symmetry is stated in the prose so the order is not misread.
