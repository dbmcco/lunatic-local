# Qwen4: keep parked checkpoints pinned until their last writer leaves

With decode slicing enabled, park writer A at a checkpoint and park B at either the same history or a longer history that starts with A. Resume B or drop its connection. In 0.6.1, `release_park(&ids)` clears every matching prefix, so A can lose its checkpoint while it is still waiting. Subsequent cache pressure can force an unnecessary prefill. This is a cache residency defect, not a claim of incorrect output.

Give each queued writer a lease on the exact checkpoint it parked. Identical parks share the pin. Resume, cancellation and queue teardown drop only that writer’s claim. If every eligible bank or anchor is occupied, skip the save instead of overwriting a parked writer. Reserve the anchor before growing the bank.

Rust API change: `park_turn_end` returns an optional lease instead of an optional length. Keep it with the parked work, then drop it on resume instead of calling `release_park`. No HTTP changes.

Checks on the patch based directly on v0.6.1:

- `cargo test --locked --offline -p prefix-cache`: 34 passed.
- `cargo test --locked --offline --features metal -p serve -- --skip live_http`: 121 passed, one ignored, two filtered.
- `cargo test --locked --offline --no-default-features -p serve --lib`: 74 passed.
- `cargo test --locked --offline --features metal --workspace --no-run`: compiled. The parked-generation test now drops a second identical claim before cache churn. GPU execution and the live HTTP tests are pending on this branch.
