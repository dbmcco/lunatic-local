# Essence: Token probabilities for Lunatic
PROVISIONAL

## Asked
- “can we get lunatic to expose token probabilities”

## Does
Return optional log probabilities for each visible generated token and its strongest alternatives in buffered Qwen4 text chat.

## Maths
- Full-vocabulary log softmax: subtract max first, then subtract log sum of shifted exponentials. Never renormalize over the reported subset. exp(logprob) is the raw model probability before sampling transforms.
- position: pair each selected token with the predicting position's logits, including fresh, restored and resumed positions. Keep the chosen token even when outside top k. Rank ties by ascending ID.
- projection: match emitted IDs and project just the parser's content range. Token bytes concatenate even across UTF-8 splits.

## Blocks
- have Qwen4: crates/model/src/qwen4_gpu.rs, full logits, greedy and sampled single-step decode and exact restores.
- have chat: crates/serve/src/http.rs and qwen4_chat.rs, existing queued text generation, tokenizer and content parser. Tessera register checked; no new client, service call or spend.
- make crates/serve/src/logprobs.rs (next: streaming chat and token-level evaluation)

## Decides
- model prediction: target logits at each position. Existing decoder chooses tokens.
- person request: whether to ask, how many alternatives, what scores mean.
- policy surface: opt-in buffered Qwen4 text chat only, k=0..20, no custom stop strings.
- code arithmetic: validation, stable normalization, selection, byte alignment, explicit errors. No semantic judgments or confidence thresholds.

## Language
- POST /v1/chat/completions: existing messages and sampling × logprobs true or false × top_logprobs 0..20. Read choices[0].logprobs.content rows of token, bytes, logprob and top_logprobs.

## Forbids
- No prompt, reasoning, tool or EOS scores, persistence, second model pass, guessing from answer text, or correctness claim. No change to normal decode when disabled. No live deployment.

## Example
```json
{"messages":[{"role":"user","content":"2+2?"}],"stream":false,"reasoning_effort":"none","logprobs":true,"top_logprobs":5}
```
