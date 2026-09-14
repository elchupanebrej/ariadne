❓ **Q2** - **Retry policy**: With the publisher revision CAN-6 satisfying the
hard invariant, which retry policy should the settlement exporter use?

➡️ Recommended: retry with exponential backoff bounded by the business date,
because CAN-7 now has no blocking prerequisite. Frontier recomputed after the
revision: CAN-7 is askable now; the original conflict branch is closed by the
revision and preserved as history.
