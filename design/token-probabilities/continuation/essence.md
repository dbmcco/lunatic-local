# Essence: Continue a scored answer
PROVISIONAL

## Asked
- “make /v1/chat/completions treat a trailing assistant message as a prefill (Anthropic semantics: continue from that text, don't close the turn, no <think> wrapper) with logprobs on.”
- “logprobs for the newly generated tokens in the same row shape as chat (token, bytes, logprob, top_logprobs).”

## Does
Continue a supplied text prefix in one open Qwen4 answer and score only the generated continuation.

## Maths
- composition: normal nonthinking generation prefix for prior messages concatenated with ordinary BPE of the exact final string. The closed empty reasoning marker belongs to the model header, never around or after the text. Removing it elicited a generated think marker on the empty control.
- alignment: previous answer text counts as input, not output. The server sees text, not historical token boundaries. Retokenization can change the last several IDs.
- projection: chosen log probability uses the full vocabulary. A top-20 list cannot recover arbitrary missing candidates for an exact mixture.

## Blocks
- have chat: crates/serve/src/http.rs, qwen4_chat.rs and the existing queued scoring path.
- have tokenizer: encode_ordinary treats even literal control strings as text.
- have model: Tessera services/model/model.ts for synthetic probes through the existing local test adapter.

## Decides
- person request: choose the explicit continuation flag, prefix, sampling and alternatives.
- model prediction: next-token distribution. The caller chooses its own next prefix.
- code transport: validate opt-in and text shape, isolate the final string, append its IDs, retain existing response and context checks.
- policy scope: native Qwen4 scored buffered chat only. Never infer this behavior from a trailing role alone.

## Language
- POST /v1/chat/completions, continue_final_message true, logprobs true, top_logprobs 0..20, stream false, final assistant content a string (including empty).

## Forbids
- No trimming, extra turn, closing delimiter, thinking or tools in the supplied final turn. No unrequested change to messages, default chat or model settings. Never assume text feedback is token-ID feedback.

## Example
```json
{"messages":[{"role":"user","content":"Complete the sentence."},{"role":"assistant","content":"The capital of France is"}],"continue_final_message":true,"max_tokens":1,"temperature":0,"logprobs":true,"top_logprobs":20}
```
