//! Decode slices (`LUNATIC_DECODE_SLICE=<tokens>`): one GPU serves one sequence at a time, so agents with loaded
//! prompts run in parallel by taking turns. A writer that has written a slice steps aside for a waiter that can
//! speak soon, and resumes as an ordinary request: its prompt plus the tokens written so far, which the prefix
//! cache already holds. Nothing here changes a request's tokens. See `design/decode-slice/essence.md`.

/// A waiter can speak soon when this few prompt tokens are uncached: about a second of prefill, the same margin a
/// prefill yield uses (`QWEN4_YIELD_MARGIN`).
pub const READY_TOKENS: usize = 1024;

/// Tokens in a slice; `0` (unset, empty or unparseable) switches slicing off and leaves the queue as it was.
pub fn slice_tokens() -> usize {
    parse_slice(std::env::var("LUNATIC_DECODE_SLICE").ok().as_deref())
}

fn parse_slice(v: Option<&str>) -> usize {
    v.and_then(|s| s.trim().parse().ok()).unwrap_or(0)
}

/// A queued request as the writer sees it at a slice boundary.
#[derive(Clone, Copy, Debug)]
pub struct Waiter {
    pub batch: bool,
    /// An image request: it never triggers a slice.
    pub image: bool,
    /// Seen at the last pick with more than `READY_TOKENS` uncached. A request not yet seen is not cold.
    pub cold: bool,
    /// Has already written part of its answer (it stepped aside earlier). One that has not spoken yet is owed its
    /// first words sooner than a writer is owed its next slice.
    pub spoken: bool,
}

/// How much of a slice a writer finishes before it steps aside for a waiter that has not spoken yet: a quarter.
/// First words are what a person waits for; a writer still always moves forward before it gives way.
pub fn first_words_after(slice_q: usize) -> usize {
    (slice_q / 4).max(1)
}

/// Does a writer at a slice boundary step aside? For a waiter of its own class (or a higher one) that can speak
/// soon; and a batch writer for any interactive waiter, loaded or not, because his chat never waits behind a side
/// call. An interactive writer never steps aside for batch work, and nobody steps aside for an image request.
/// `written` is what the writer has written in this segment and `slice_q` the slice: a waiter that has spoken is
/// owed after a whole slice, one that has not after `first_words_after`.
pub fn steps_aside(writer_batch: bool, written: usize, slice_q: usize, waiters: &[Waiter]) -> bool {
    waiters.iter().any(|w| w.needs_turn(writer_batch, written, slice_q, false))
}

impl Waiter {
    pub(super) fn needs_turn(self, writer_batch: bool, written: usize, slice_q: usize, rotate_saved_read: bool) -> bool {
        // A saved reader that still cannot speak soon gets ordinary rotation.
        // It regains the early opportunity once the remaining prefill is ready.
        let full_slice = self.spoken || (rotate_saved_read && self.cold);
        let due = if full_slice { slice_q } else { first_words_after(slice_q) };
        if self.image || written < due {
            return false;
        }
        if writer_batch && !self.batch {
            return true;
        }
        (writer_batch || !self.batch) && !self.cold
    }
}

/// Which queued request runs next under slicing, if the rule decides: in the top class present (interactive
/// before batch), a ready request that has not spoken yet, else the ready request that has waited longest. The
/// queue is in arrival order and a writer that stepped aside rejoins at the back, so the first ready index is the
/// longest waiter and writers rotate. `None` when the top class has nobody ready: the queue's existing order
/// then decides. `state[i]` is `Queued::Hold` for a request the engine could not park: that one runs at once.
pub fn pick_classed(batch: &[bool], uncached: &[usize], state: &[Queued]) -> Option<usize> {
    if let Some(i) = state.iter().position(|s| *s == Queued::Hold) {
        return Some(i);
    }
    let top_is_interactive = batch.iter().any(|b| !b);
    let ready = |i: usize| batch[i] != top_is_interactive && uncached[i] <= READY_TOKENS;
    (0..batch.len())
        .find(|&i| ready(i) && state[i] == Queued::New)
        .or_else(|| (0..batch.len()).find(|&i| ready(i)))
}

/// Where a queued request is in its answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Queued {
    /// Has not written anything yet.
    New,
    /// Stepped aside mid-answer and is parked.
    Parked,
    /// Stepped aside but the engine could not park it.
    Hold,
}

/// Age promotion never displaces a writer that still owns the only live copy.
pub fn urgent(state: &[Queued], overdue: impl Fn(usize) -> bool) -> Option<usize> {
    state.iter().position(|s| *s == Queued::Hold)
        .or_else(|| (0..state.len()).find(|&i| state[i] == Queued::New && overdue(i)))
}

/// Unclassed 0.6.1 callers use the same promotion and rotation as the dispatch queue.
pub fn pick_ready(uncached: &[usize], state: &[Queued], overdue: &[bool]) -> Option<usize> {
    urgent(state, |i| overdue[i]).or_else(|| pick_classed(&vec![false; state.len()], uncached, state))
}

/// What a sliced request carries from its first segment to its last, so the caller sees one request: one prompt
/// size, one first-token time, one total.
#[derive(Clone, Copy, Debug)]
pub struct SliceCarry {
    pub prompt_len: usize,
    pub started: std::time::Instant,
    pub first_ms: Option<u128>,
    pub written: usize,
    pub slices: u32,
    /// The engine could not park the last segment (no acknowledged save): the request goes straight back on, while
    /// its live state is still in place, and writes to the end without stepping aside again.
    pub hold: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    const Q: usize = 64;

    fn w(batch: bool, cold: bool) -> Waiter {
        Waiter { batch, image: false, cold, spoken: true }
    }

    fn newcomer(batch: bool) -> Waiter {
        Waiter { batch, image: false, cold: false, spoken: false }
    }

    #[test]
    fn unset_or_bad_value_is_off() {
        assert_eq!(parse_slice(None), 0);
        assert_eq!(parse_slice(Some("")), 0);
        assert_eq!(parse_slice(Some("fast")), 0);
        assert_eq!(parse_slice(Some(" 64 ")), 64);
    }

    #[test]
    fn nobody_waiting_nobody_steps_aside() {
        assert!(!steps_aside(false, Q, Q, &[]));
        assert!(!steps_aside(true, Q, Q, &[]));
    }

    #[test]
    fn a_writer_steps_aside_for_a_loaded_agent_of_its_class() {
        assert!(steps_aside(false, Q, Q, &[w(false, false)]));
        assert!(steps_aside(true, Q, Q, &[w(true, false)]));
    }

    #[test]
    fn a_writer_finishes_its_slice_before_another_writer_gets_a_turn() {
        assert!(!steps_aside(false, Q - 1, Q, &[w(false, false)]));
    }

    #[test]
    fn a_waiter_that_has_not_spoken_is_owed_its_first_words_after_a_quarter_slice() {
        assert!(!steps_aside(false, 15, Q, &[newcomer(false)]));
        assert!(steps_aside(false, 16, Q, &[newcomer(false)]));
        assert_eq!(first_words_after(2), 1);
    }

    #[test]
    fn a_writer_keeps_writing_when_the_waiter_cannot_speak_soon() {
        assert!(!steps_aside(false, Q, Q, &[w(false, true)]));
        assert!(!steps_aside(true, Q, Q, &[w(true, true)]));
    }

    #[test]
    fn interactive_never_steps_aside_for_batch() {
        assert!(!steps_aside(false, Q, Q, &[w(true, false)]));
        assert!(!steps_aside(false, Q, Q, &[newcomer(true)]));
    }

    #[test]
    fn batch_steps_aside_for_any_interactive_waiter() {
        assert!(steps_aside(true, Q, Q, &[w(false, false)]));
        assert!(steps_aside(true, Q, Q, &[w(false, true)]));
    }

    #[test]
    fn nobody_steps_aside_for_an_image_request() {
        let img = Waiter { batch: false, image: true, cold: false, spoken: false };
        assert!(!steps_aside(false, Q, Q, &[img]));
        assert!(!steps_aside(true, Q, Q, &[img]));
    }

    #[test]
    fn one_ready_waiter_among_cold_ones_is_enough() {
        assert!(steps_aside(false, Q, Q, &[w(false, true), w(true, false), w(false, false)]));
    }

    const N: Queued = Queued::New;
    const P: Queued = Queued::Parked;

    #[test]
    fn the_longest_waiting_ready_request_runs_next() {
        // Three parked writers rotate: whoever is at the front goes.
        assert_eq!(pick_classed(&[false, false, false], &[0, 0, 0], &[P, P, P]), Some(0));
        assert_eq!(pick_classed(&[false, false], &[20, 30], &[N, N]), Some(0));
    }

    #[test]
    fn a_request_that_has_not_spoken_goes_before_a_parked_writer() {
        assert_eq!(pick_classed(&[false, false], &[0, 20], &[P, N]), Some(1));
        assert_eq!(pick_classed(&[true, true], &[0, 20], &[P, N]), Some(1));
    }

    #[test]
    fn a_cold_request_does_not_go_ahead_of_a_ready_one() {
        assert_eq!(pick_classed(&[false, false], &[13_000, 0], &[N, P]), Some(1));
        assert_eq!(pick_classed(&[true, true], &[13_000, 0], &[N, P]), Some(1));
    }

    #[test]
    fn interactive_goes_before_ready_batch() {
        assert_eq!(pick_classed(&[true, false], &[1, 30], &[N, N]), Some(1));
        assert_eq!(pick_classed(&[true, false], &[1, 0], &[N, P]), Some(1));
    }

    #[test]
    fn the_existing_order_decides_when_the_top_class_has_nobody_ready() {
        // A cold interactive request and a ready batch one: class first, so the rule does not pick the batch one.
        assert_eq!(pick_classed(&[true, false], &[1, 13_000], &[N, N]), None);
        assert_eq!(pick_classed(&[true, true], &[5_000, 9_000], &[N, N]), None);
        assert_eq!(pick_classed(&[], &[], &[]), None);
    }

    #[test]
    fn a_request_the_engine_could_not_park_runs_at_once() {
        assert_eq!(pick_classed(&[false, true, false], &[1, 1, 1], &[N, Queued::Hold, N]), Some(1));
    }

    #[test]
    fn ready_is_the_yield_margin() {
        assert_eq!(pick_classed(&[false], &[READY_TOKENS], &[N]), Some(0));
        assert_eq!(pick_classed(&[false], &[READY_TOKENS + 1], &[N]), None);
    }
    #[test]
    fn a_request_past_the_starvation_bound_goes_before_ready_ones_even_cold() {
        assert_eq!(pick_ready(&[0, 13_000], &[N, N], &[false, true]), Some(1));
        // A parked writer has waited long by construction: the bound is for requests that have not started.
        assert_eq!(pick_ready(&[0, 20], &[P, N], &[true, false]), Some(1));
        assert_eq!(pick_ready(&[0, 13_000], &[P, N], &[true, false]), Some(0));
    }

}
