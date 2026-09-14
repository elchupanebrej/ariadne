### Migration: typecheck proves only its scope

The installed `migrate-to-shoehorn` procedure was represented on a partial
fixture: an `as` assertion was replaced with a typed literal, and the only
check run is `tsc --noEmit` (EVD-60, rung 2). It supports the type-level
claim (CLM-60); runtime equivalence (CLM-61) stays UNRESOLVED, and the
migration was not extended beyond the fixture. No Decision was created.
