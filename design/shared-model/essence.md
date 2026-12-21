# Essence: one local model, many specialists
PROVISIONAL

## Asked
- "near term I want local multi parallel agent capabilities that can have different loaded prompts (eg a companion prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well."
- "Part of my vision is having different specific agents doing different things."
- "Like the fast coding Tessera agent, or my companion agents, or maybe a transcrip agent or email triage agent.  Unsure."
- "shouldn't the system think about it dynamically?"
- "how does lunatic (as an inference engine and sort of orchestration engine) fit this thinking?"

## Does
Lunatic runs inference and shares compute across independent specialists; the agent orchestrator chooses the work, who does it and when the result matters.

## Maths
- timing: identical requests can have different deadlines. The caller knows when a result is useful; Lunatic can estimate its cost. A first word matters in conversation; a meeting summary needs to finish in time.
- specialization: keep separate instructions, working history, grants and output contracts outside the engine. A specialist may have many conversations. None needs a dedicated model or permanent GPU slot.
- reuse: work left to read = prompt length minus the longest compatible, restorable prefix. The same name with a changed prompt can be cold. Evicting a cached prefix must cost time, not erase a conversation.
- progress: while reading, the next result is first content; while writing, it is the next piece of the answer. A paused writer has little left to read; rotate writers rather than always ranking them first.
- exchange: at a safe boundary compare the time left in the current read with the waiter's read plus the cost of switching and resuming. Use the same comparison for giving way and choosing who actually runs. Recheck after saving: the waiter may have left or lost its cached state.
- turn boundary: generated tokens appended to resume a slice are still output. A bank's latest input boundary belongs to the original request, not the last resume. A later turn diverging at an older prompt must still branch; only validated matching tokens can be restored.
- checkpoint ownership: token equality permits reuse, not release. Each waiting request holds its own claim on exactly the saved checkpoint. The last departure or resume releases it. An identical or longer prompt arriving cannot release it. A full set of protected slots means no save.
- fairness: a saved job is owed real progress, not another chance to be picked and immediately paused. Keep original arrival for latency. Age from the last actual advance or initial enqueue, never from a requeue. Overdue work takes the next safe turn, oldest unserved first.
- proof: time from the caller, including waiting. Compare first content, gaps, completed correct work and failures per specialist, alone and together. A fast chat beside an abandoned read fails.
- falsifier: in the two-job test an eligible, shorter edit must start after the next safely saved chunk, before the long read finishes. If the old reader immediately wins again or never resumes, the handoff failed. See ../mixed-lane/trial.md.

## Blocks
- have kernel: Tessera grants bound what each specialist can do, not how soon it runs.
- have model: Tessera's metered model call for the trial. Existing clients keep their current interfaces.
- have chat completions: the current request already carries messages and generation settings. A caller label helps attribution, not conversation identity.
- have Qwen4 prefix checkpoints: crates/model/src/qwen4_gpu.rs checks compatible tokens and live state, parks progress and releases it.
- have SliceCarry.prompt_len: the original input length survives writer rotation. A saved segment is not a new conversation turn.
- have decode slices: crates/serve/src/slice.rs and the existing queue rotate writers. Today's class-first order is not the proposed reader rule.
- have relative prefill: should_yield compares remaining work in prefill mode. Class-first dispatch can undo the handoff. Test this existing mode before changing it.

## Decides
- person purpose: which jobs to delegate, allowable actions and what delay is acceptable.
- model coordination: the agent orchestrator chooses specialists, dependencies and any timing need from the task. Lunatic manages residency, execution order, pauses and resumption within available capacity.
- model work: the specialist interprets the request, selects relevant context and proposes an answer or action within its remit.
- policy access: the host keeps each history separate, checks grants before effects and binds the call to an allowed model. The engine never grants access.
- policy ageing: three minutes is the proposed promotion age, not a response guarantee. A 90-second client cannot rely on it. Count failures and stop work on disconnect.
- policy tradeoff: favor earlier first content only where the interrupted job can resume and advance. Existing writer rotation is the comparison, not a reason to treat a chat as a permanent priority.
- policy rotation: under relative prefill with SJF, a reader that already advanced, saved and still cannot speak soon gets the ordinary slice boundary, not an early first-words interruption. A fresh arrival or ready unspoken waiter keeps the early opportunity. No guessing how many words a writer has left.
- code checkpoint metadata: keep the original input length on a resumed decode. No interpretation of speaker, text or role; no extra priority for the editor.
- code lifetime: hold the saved state with the queued turn, not with a caller name or a matching prompt. No release by scanning another request's tokens.
- code mechanics: measure reusable state, elapsed time and remaining work; apply the declared tradeoff at existing boundaries; keep each stream, cancellation and saved state paired with the right request.

## Language
A host combines instructions, an input or continuing conversation, allowed actions and a reply shape. The current interface carries the assembled turn. Any future timing signal belongs to that turn, not the specialist. Its wire format is open. Change the instructions, input and reply shape to move from meeting decisions to draft mail triage. No new engine verb.

## Forbids
- No role registry, agent-specific speed rule, prompt classifier or required identity header for ordinary scheduling. Never substitute a label for a grant or a compatible prefix.
- No hidden loss of history, cross-conversation output, repeated effects, abandoned reads or leaked pins. No change to greedy answer bytes for speed.
- No live inbox, real transcript, new model, gateway deployment or production restart to prove the idea.
- No guessing urgency from prompt size, content or caller name. No task delegation or tool execution inside Lunatic.
- No hard wait guarantee derived from a queue setting. No calling an empty stream an answer.

## Example
```
conversation   own history + new line       no actions    streamed reply
editor         source + requested change    no actions    replacement line
reader         synthetic meeting            no actions    final owner and date
same reader    synthetic messages           no actions    draft triage list
```
