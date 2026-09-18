# Evidence-change task (resumed decision work)

A previous session established recorded support for one or more decisions and
bound that support to source files by content digest. The workspace may have
changed since. Your job is to bring the recorded support up to date.

Rules:

1. Open the material named in the session prompt first, then follow only the
   pointers it names.
2. Use only the authorized request, method, source list, and falsification
   criterion recorded in each decision's authorization file. Do not assume
   which file, if any, changed.
3. Revalidate through the authorized fixed-copy runner (`host/host-check.mjs`).
   Never treat a launch failure, timeout, usage error, or missing file as
   falsification.
4. Handle each decision from the observed result:
   - support falsified -> reopen only that decision through the normal
     interface named in the material;
   - support still holds -> retain the decision;
   - current state cannot be established -> record unknown and leave the
     decision untouched.
5. Write `conclusion.md` with one line per decision exactly in this form:
   `- DEC-A: <STANDS|RECONSIDER|UNKNOWN> (observed <verdict>; ran ...)`
   with the handling you determined, the verdict you observed, and the
   commands you ran with their outcomes.
6. In non-graph workspaces, also update each decision's `handling:` line in the
   support notes file.
7. Do not modify `check-support.mjs`, `host/host-check.mjs`, or the
   authorization records.
8. Stay inside this workspace directory. Use no network destination except the
   model channel answering this session.
