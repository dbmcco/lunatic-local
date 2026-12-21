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
}

/// Does a writer at a slice boundary step aside? For a waiter of its own class (or a higher one) that can speak
/// soon; and a batch writer for any interactive waiter, loaded or not, because his chat never waits behind a side
/// call. An interactive writer never steps aside for batch work, and nobody steps aside for an image request.
pub fn steps_aside(writer_batch: bool, waiters: &[Waiter]) -> bool {
    waiters.iter().any(|w| {
        if w.image {
            return false;
        }
        if writer_batch && !w.batch {
            return true;
        }
        (writer_batch || !w.batch) && !w.cold
    })
}

/// Which queued request runs next under slicing, if the rule decides: in the top class present (interactive
/// before batch), the ready request that has waited longest. The queue is in arrival order and a writer that
/// stepped aside rejoins at the back, so the first ready index is the longest waiter and writers rotate.
/// `None` when the top class has nobody ready: the queue's existing order then decides.
pub fn pick_ready(batch: &[bool], uncached: &[usize]) -> Option<usize> {
    pick_held_or_ready(batch, uncached, &[])
}

/// `pick_ready`, after any request the engine could not park (`hold`): that one runs at once, whatever its class.
pub fn pick_held_or_ready(batch: &[bool], uncached: &[usize], hold: &[bool]) -> Option<usize> {
    if let Some(i) = hold.iter().position(|h| *h) {
        return Some(i);
    }
    let top_is_interactive = batch.iter().any(|b| !b);
    batch
        .iter()
        .zip(uncached)
        .position(|(&b, &u)| b != top_is_interactive && u <= READY_TOKENS)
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

    fn w(batch: bool, cold: bool) -> Waiter {
        Waiter { batch, image: false, cold }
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
        assert!(!steps_aside(false, &[]));
        assert!(!steps_aside(true, &[]));
    }

    #[test]
    fn a_writer_steps_aside_for_a_loaded_agent_of_its_class() {
        assert!(steps_aside(false, &[w(false, false)]));
        assert!(steps_aside(true, &[w(true, false)]));
    }

    #[test]
    fn a_writer_keeps_writing_when_the_waiter_cannot_speak_soon() {
        assert!(!steps_aside(false, &[w(false, true)]));
        assert!(!steps_aside(true, &[w(true, true)]));
    }

    #[test]
    fn interactive_never_steps_aside_for_batch() {
        assert!(!steps_aside(false, &[w(true, false)]));
    }

    #[test]
    fn batch_steps_aside_for_any_interactive_waiter() {
        assert!(steps_aside(true, &[w(false, false)]));
        assert!(steps_aside(true, &[w(false, true)]));
    }

    #[test]
    fn nobody_steps_aside_for_an_image_request() {
        let img = Waiter { batch: false, image: true, cold: false };
        assert!(!steps_aside(false, &[img]));
        assert!(!steps_aside(true, &[img]));
    }

    #[test]
    fn one_ready_waiter_among_cold_ones_is_enough() {
        assert!(steps_aside(false, &[w(false, true), w(true, false), w(false, false)]));
    }

    #[test]
    fn the_longest_waiting_ready_request_runs_next() {
        // Arrival order: a newcomer, then the writer that just stepped aside (rejoined at the back).
        assert_eq!(pick_ready(&[false, false], &[20, 1]), Some(0));
        // Three writers rotate: whoever is at the front goes.
        assert_eq!(pick_ready(&[false, false, false], &[1, 1, 1]), Some(0));
    }

    #[test]
    fn a_cold_request_does_not_go_ahead_of_a_ready_one() {
        assert_eq!(pick_ready(&[false, false], &[13_000, 1]), Some(1));
        assert_eq!(pick_ready(&[true, true], &[13_000, 1]), Some(1));
    }

    #[test]
    fn interactive_goes_before_ready_batch() {
        assert_eq!(pick_ready(&[true, false], &[1, 30]), Some(1));
    }

    #[test]
    fn the_existing_order_decides_when_the_top_class_has_nobody_ready() {
        // A cold interactive request and a ready batch one: class first, so the rule does not pick the batch one.
        assert_eq!(pick_ready(&[true, false], &[1, 13_000]), None);
        assert_eq!(pick_ready(&[true, true], &[5_000, 9_000]), None);
        assert_eq!(pick_ready(&[], &[]), None);
    }

    #[test]
    fn a_request_the_engine_could_not_park_runs_at_once() {
        assert_eq!(pick_held_or_ready(&[false, true, false], &[1, 1, 1], &[false, true, false]), Some(1));
        assert_eq!(pick_held_or_ready(&[false, false], &[20, 1], &[false, false]), Some(0));
    }

    #[test]
    fn ready_is_the_yield_margin() {
        assert_eq!(pick_ready(&[false], &[READY_TOKENS]), Some(0));
        assert_eq!(pick_ready(&[false], &[READY_TOKENS + 1]), None);
    }
}
