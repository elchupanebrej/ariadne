#!/usr/bin/env bash
# Installed Matt Pocock skill inventory and version-diff for ticket 06.
#
# Usage: bash inventory.sh [plugin-root]
#
# Emits markdown to stdout. It checks the on-disk plugin checkout against the
# 35-entry research baseline (docs/research/matt-pocock-remaining-skills-
# compatibility.md) and records, per entry: group, on-disk presence, digest,
# plugin distribution, and host link state. Host activation (whether the
# running host actually loaded the skill) is not provable from the filesystem;
# that observation is recorded separately in evidence/host-activation.md.
set -uo pipefail

PLUGIN="${1:-${MATT_PLUGIN:-$HOME/.gemini/config/plugins/mattpocock-skills}}"
PLUGIN_ALT="/mnt/c/Users/bulky/.gemini/config/plugins/mattpocock-skills"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"

# 35-entry baseline: group/name, exactly as inventoried by the research doc
# (18 engineering, 7 productivity, 4 misc, 6 in-progress).
BASELINE="
engineering/ask-matt
engineering/code-review
engineering/codebase-design
engineering/diagnosing-bugs
engineering/domain-modeling
engineering/grill-with-docs
engineering/implement
engineering/improve-codebase-architecture
engineering/prototype
engineering/research
engineering/resolving-merge-conflicts
engineering/setup-matt-pocock-skills
engineering/tdd
engineering/to-spec
engineering/to-tickets
engineering/triage
engineering/wayfinder
engineering/wizard
productivity/grill-me
productivity/grilling
productivity/handoff
productivity/teach
productivity/to-questionnaire
productivity/wait-what
productivity/writing-for-agents
misc/git-guardrails-claude-code
misc/migrate-to-shoehorn
misc/scaffold-exercises
misc/setup-pre-commit
in-progress/claude-handoff
in-progress/loop-me
in-progress/setup-ts-deep-modules
in-progress/writing-beats
in-progress/writing-fragments
in-progress/writing-shape
"

digest16() { sha256sum "$1" 2>/dev/null | cut -c1-16; }

echo "# Installed Matt Pocock skill inventory"
echo
echo "Generated: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo
echo "## Plugin checkouts"
echo
echo "| Checkout | Version | Git revision | Dirty |"
echo "| --- | --- | --- | --- |"
for root in "$PLUGIN" "$PLUGIN_ALT"; do
    if [ -d "$root" ]; then
        version="$(node -e "console.log(require('$root/package.json').version)" 2>/dev/null || echo unavailable)"
        rev="$(git -C "$root" rev-parse HEAD 2>/dev/null || echo not-a-git-checkout)"
        dirty="$(git -C "$root" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
        echo "| \`$root\` | $version | \`${rev:0:7}\` | $dirty untracked/modified paths |"
    else
        echo "| \`$root\` | missing | - | - |"
    fi
done
echo
echo "Predecessor recorded baseline (ticket 04/05 config headers): version 1.2.3, git \`9c9f36c\`."
echo
echo "## 35-entry inventory"
echo
echo "| Group | Entry | On disk | Digest (sha256/16) | In plugin.json | Repo link | opencode link | ~/.agents link |"
echo "| --- | --- | --- | --- | --- | --- | --- | --- |"
distributed="$(node -e "console.log(require('$PLUGIN/.claude-plugin/plugin.json').skills.map((s)=>s.split('/').pop()).join('\n'))" 2>/dev/null || echo "")"
total=0; ondisk=0; distributed_count=0; repo_linked=0; opencode_linked=0; agents_linked=0
engineering=0; productivity=0; misc=0; inprogress=0
for entry in $BASELINE; do
    group="${entry%%/*}"; name="${entry##*/}"
    total=$((total + 1))
    case "$group" in
        engineering) engineering=$((engineering + 1)) ;;
        productivity) productivity=$((productivity + 1)) ;;
        misc) misc=$((misc + 1)) ;;
        in-progress) inprogress=$((inprogress + 1)) ;;
    esac
    file="$PLUGIN/skills/$group/$name/SKILL.md"
    if [ -f "$file" ]; then
        present="yes"; ondisk=$((ondisk + 1)); dg="$(digest16 "$file")"
    else
        present="**MISSING**"; dg="-"
    fi
    if printf '%s\n' "$distributed" | grep -qx "$name"; then dist="yes"; distributed_count=$((distributed_count + 1)); else dist="no"; fi
    if [ -e "$REPO/.agents/skills/$name" ] || [ -d "$REPO/.agents/skills/$name" ]; then repo="yes"; repo_linked=$((repo_linked + 1)); else repo="no"; fi
    if [ -e "$HOME/.config/opencode/skills/$name" ]; then oc="yes"; opencode_linked=$((opencode_linked + 1)); else oc="no"; fi
    if [ -e "$HOME/.agents/skills/$name" ]; then ag="yes"; agents_linked=$((agents_linked + 1)); else ag="no"; fi
    echo "| $group | \`$name\` | $present | \`$dg\` | $dist | $repo | $oc | $ag |"
done
echo
echo "## Summary"
echo
echo "- Entries in baseline: $total (engineering $engineering, productivity $productivity, misc $misc, in-progress $inprogress)"
echo "- Present on disk: $ondisk/$total"
echo "- Declared in \`.claude-plugin/plugin.json\`: $distributed_count/$total"
echo "- Linked in repo \`.agents/skills\`: $repo_linked/$total"
echo "- Linked in \`~/.config/opencode/skills\`: $opencode_linked/$total"
echo "- Linked in \`~/.agents/skills\`: $agents_linked/$total"
echo
echo "## In-progress entries (on-disk presence versus distribution)"
echo
echo "The in-progress README states the six beta skills are excluded from plugin"
echo "distribution. Installed link state for those six:"
echo
for name in claude-handoff loop-me setup-ts-deep-modules writing-beats writing-fragments writing-shape; do
    printf -- '- `%s`: repo link %s, opencode link %s, ~/.agents link %s, plugin.json %s\n' \
        "$name" \
        "$([ -e "$REPO/.agents/skills/$name" ] && echo yes || echo no)" \
        "$([ -e "$HOME/.config/opencode/skills/$name" ] && echo yes || echo no)" \
        "$([ -e "$HOME/.agents/skills/$name" ] && echo yes || echo no)" \
        "$(printf '%s\n' "$distributed" | grep -qx "$name" && echo yes || echo no)"
done
echo
echo "## Digest check against predecessor-recorded prefixes"
echo
echo "| Skill | Recorded (tickets 04/05) | Installed now | Match |"
echo "| --- | --- | --- | --- |"
check_digest() {
    local state="$1" name="$2" group="$3" expected="$4"
    local actual; actual="$(digest16 "$PLUGIN/skills/$group/$name/SKILL.md")"
    if [ "${actual:0:8}" = "$expected" ]; then m="yes"; else m="**no**"; fi
    echo "| \`$name\` | \`$expected\` | \`$actual\` | $m |"
}
check_digest 04 implement engineering 6d3fd9e8
check_digest 04 tdd engineering 6875cbca
check_digest 04 code-review engineering 4e8eeefb
check_digest 04 diagnosing-bugs engineering 573142d2
check_digest 04 resolving-merge-conflicts engineering c7c9ba81
check_digest 05 handoff productivity 7c62de97
check_digest 05 claude-handoff in-progress 6794fb90
echo
echo "## Extra on-disk entries not in the 35-entry baseline"
echo
for group in engineering productivity misc in-progress; do
    for dir in "$PLUGIN/skills/$group"/*/; do
        [ -d "$dir" ] || continue
        name="$(basename "$dir")"
        printf '%s\n' "$BASELINE" | grep -qx "$group/$name" || echo "- \`$group/$name\`"
    done
done
echo
echo "Local (non-plugin) skill entries in \`~/.agents/skills\` not in the baseline:"
echo
for dir in "$HOME/.agents/skills"/*/; do
    [ -d "$dir" ] || continue
    name="$(basename "$dir")"
    printf '%s\n' "$BASELINE" | grep -q "/$name\$" || echo "- \`$name\`"
done
