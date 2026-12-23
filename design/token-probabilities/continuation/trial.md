# Scored continuation · 23 December 2026

Local release only. See the example in essence.md. Read the new token from
choices[0].logprobs.content[0]. Its bytes are authoritative; a single token
can split a UTF-8 character. An empty content array on stop is not a row.
Use a final empty assistant string for step zero. Do not trim a leading
space. Text feedback preserves the text, not a chosen segmentation.

The two chat routes used the same renderer. Neither the apparent restart
nor an answer including the prefix was evidence of continuation. The old
server saw 39 tokens on the capital example, versus 32 on the literal
control. Omitting the closed reasoning pair from the generation header
instead caused the empty-prefix probe to start generating think tags.

## Checks
- The opt-in strips the last message from the history before parsing. It
  appends ordinary IDs to the nonthinking generation header before the
  context check. No extra delimiter or token after them. Tests cover
  whitespace, Unicode, control-looking input, long/empty prefixes, prior
  history, explicit opt-in and validation. CPU library 140 passed;
  Metal-enabled library 146 passed, 2 ignored; pure integration 38 passed,
  2 live tests filtered. The two suites overlap. Outer launch tests 30 passed.
- Live at 15:28:38 ET (UTC-05:00): all four one-token results and prompt
  lengths matched independent raw completions. George → “ Washington”,
  France → “ Paris”, empty counting response → “one”, legal fragment → “'s”.
  Exact 32/32 cache restore reproduced the chosen score and all 20 alternatives.
  Unflagged chat retained 39 prompt tokens.
- Forced “ a” instead of “ Paris”: 32/33 cached and the next token was
  “ city”, matching the raw control. Seven one-token calls produced
  “1 2 3 4”; all six appends reused the entire preceding prompt (21–22 ms
  each on this short run, not an SLA). No 256-step throughput claim.
- Top 20 is truncated, not renormalized. A corpus-favored candidate outside
  it has an unknown model probability, not zero.

Local engine 95acab3, launcher 258aca9. No changes to the public PR.
