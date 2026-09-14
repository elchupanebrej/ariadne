### Setup: static check is not provisioning

The installed `wizard` procedure produced a human-operated script, and the
only check run here is `bash -n` (EVD-50, rung 2). It supports the syntax
claim (CLM-50) and nothing else: the provisioning-complete claim (CLM-51)
stays UNRESOLVED, the human steps are preserved, no secret values were
recorded, and no Decision was created.
