# Buffered token probabilities · 23 December 2026

Local candidate, not the running service. See essence.md for the request body.
Send it to the candidate's POST /v1/chat/completions. For a decoded Python
response, read the first alternative list this way:

```python
from math import exp
for row in response["choices"][0]["logprobs"]["content"]:
    print(row["token"], exp(row["logprob"]),
          [(alt["token"], exp(alt["logprob"])) for alt in row["top_logprobs"]])
```

These are natural logs of the target model's next-token distribution before
temperature, top-k, top-p and min-p. They are not the chance that the answer
is correct. The top list can include the selected token. It is not normalized
separately. For split UTF-8, concatenate bytes before decoding.

With logprobs true, top_logprobs defaults to zero. Native Qwen4 text chat
only; streaming, images and user-specified stop strings return 400 rather
than incomplete scores. Ordinary requests keep their existing response.
The chat parser supplies the exact visible answer span; no score rows for
reasoning, tools or stop IDs are returned. No prompt scoring.

## Review against the provisional card

- Generation: generate_stream_observed and pick_target in qwen4_gpu.rs
  reuse the sampling read or request a full projection for greedy. Keep
  the final short-prefill step scalar and materialize exact restores.
  The observer sees the predicting distribution before the sink advances.
- Transport: QueueReply::Scored in serve/src/lib.rs owns a per-request
  handle across slices. Native Qwen4 uses one executor; history banks do
  not enter the Inkling, translation or CUDA batches. Only requests for
  scores bypass draft verification. Failed alignment is an error.
- Cost: one full logit vector (248320 floats on this vocabulary) reused
  across steps plus normalization and top selection. Only compact rows
  survive. Expect slower scored generation; no speed claim. Do not assume
  identical draws across different scheduling or speculation decisions.

## Evidence

Offline: 138 serve library tests without defaults including the opt-in
GGUF vocabulary test (12 answer tokens, synthetic uniform logits, exact
byte round trip). Metal build: 144 serve library, 38 pure integration,
25 scoped qwen4_gpu tests passed. Suites overlap. One ignored in the Metal
library run; live HTTP tests excluded. Release build and signature check
passed. The private build lives under target/logprobs/build/release/.
No model was loaded for inference, no gateway or running service changed.

Before promotion in a coordinated GPU window: compare scored and ordinary
greedy answers on a cold input, exact repeat, and an appended continuation.
Check the first distribution against eval_logits on the identical rendered
IDs; check subsequent positions by teacher forcing. Verify sampled outputs,
a reader yield and writer resume, cancellation, stop IDs, and ordinary chat
latency. Verify any gateway separately, including field preservation.
