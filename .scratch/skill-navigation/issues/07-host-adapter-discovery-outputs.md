# Host Adapter Discovery Outputs

Type: grilling
Status: resolved

## Question

Should the universal navigator compile host-specific discovery artifacts beyond the accepted `.agents/skills` projection? If so, which host adapters belong in this destination, and what boundary keeps those projections consistent with the framework-neutral Master Path and canonical substrate?

## Answer

- `.agents/skills` is the only per-skill discovery and invocation projection in this specification.
- Native discovery manifests and other host-specific outputs are separate platform overlays, outside this destination. Specify them in a later effort only when a concrete host requirement and its discovery contract are known.
- Any future host adapter must project from the canonical substrate and preserve the framework-neutral Master Path and navigator; it must not establish a competing source of truth.

## Comments

The user confirmed this scope boundary during the live decision exchange.
