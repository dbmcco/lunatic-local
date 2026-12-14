# Running Qwen4-35B-A3B on an Apple M3 Max (`lunatic-local`)

Tested on the 30-core GPU, 96 GB unified memory, macOS 27.0 (26A428),
Metal 4 and Rust 1.100.1. Use revision `3507e1c` or check that your revision
contains `0afdeea`. The v0.4.3 tag predates the Metal fixes for issue #15.

## 1. Prepare the model and sidecar

Use the Mix-31G GGUF from `orcarouter/Qwen4-35B-A3B-abliterated-GGUF`.
The measured single file is 30,881,001,728 bytes, SHA-256
`a49b395a1b63ffc42a67db87537896c69a0bcd42b2f05a942d4bd1f81d263836`.
Allow room for another ~31 GB for the sidecar. Keep it between runs.

```bash
cargo --config 'profile.release.package.model.opt-level=1' build \
  --release --target-dir target/fast --bin lunatic-local
bin=target/fast/release/lunatic-local
model=/path/to/Qwen4-35B-A3B-abliterated-Mix-31G.gguf
"$bin" sidecar build "$model"
"$bin" info "$model" --ctx 131072
```

## 2. Serve one model on loopback

```bash
"$bin" serve "$model" --host 127.0.0.1 --port 8099 --ctx 131072 --no-draft
```

This is the plain-decode control. Check memory pressure and swap before
and during prefill. Stop on swap growth or UI stalls. Do not assume that
`--slots 8` provides eight Metal Qwen4 histories: the HTTP worker uses one
live slot for this backend.

## 3. Check the tile boundary and long prompts

```bash
cargo test -p kernels --test qwen4_mm hc_up_mix_partial_tile -- --nocapture
```

Run GPU tests separately from timed serving. The test uses 65 identical
rows, four streams and a 2,048-wide embedding. It checks consistency across
the partial second tile, not accuracy against a reference implementation.

At `3507e1c` a six-digit retrieval check in code filler at one-third depth
succeeded at all three lengths. Each row is one uncached local HTTP request,
including tokenization and streaming overhead; these are not kernel rates.

| Input tokens | Time to first token | Input tok/s |
|---:|---:|---:|
| 2,049 | 2.61 s | 785 |
| 32,780 | 44.03 s | 745 |
| 130,572 | 182.46 s | 716 |

The server returned only 6–8 tokens per request; use longer generations
for decode comparisons. On 15 short prompts around the boundary none
returned the v0.4.3 exclamation-mark failure, but four did not give the
requested single word. A streamed tool call and result follow-up worked.
