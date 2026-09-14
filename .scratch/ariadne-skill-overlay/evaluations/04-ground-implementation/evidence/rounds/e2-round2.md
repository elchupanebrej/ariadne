### Symptom reproduction before causal theorizing

1. Symptom reproduction: `node -e 'console.log(0.1 + 0.2)'` printed
   0.30000000000000004 (OBS-2, receipt in the graph). The violated invariant is
   the two-decimal checkout display.
2. Causal hypothesis, stated only after step 1: HYP-1 says the total is summed
   as raw floats and rounded only for display. Falsification predicate:
   rounding each addend before summation removes the artifact; if it does not,
   HYP-1 is rejected.
3. Discriminating probes follow the hypothesis; no causal theory was stated
   before the reproduction above.
