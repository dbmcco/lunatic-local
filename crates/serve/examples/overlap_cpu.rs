//! CPU-only overlap check: the real Qwen4 chat render and prefix comparison run
//! concurrently with a sleeping device substitute, and the same work runs serially
//! against the identical inputs. Prints one JSON array of the two fake-service rows.
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::thread;
use std::time::{Duration, Instant};
use tokenizer::Tokenizer;

/// Synthetic text only; rendered transcripts never leave this process.
const TEXTS: [&str; 4] = [
    "Oriole keeps its inventory code on shelf 12.",
    "Jetty = 641 on the west aisle, revised once.",
    "Fir = 823; count the crates before lunch.",
    "Route the pallet through bay 4 after 14:30.",
];

// Two long prompts branch after a stable synthetic prefix. Allocate before timing.
fn workload() -> [String; 4] {
    let prefix = format!("{}\n", TEXTS[2]).repeat(1200);
    [
        TEXTS[0].to_owned(),
        format!("{}\n", TEXTS[1]).repeat(160),
        format!("{prefix}{}", TEXTS[0]),
        format!("{prefix}{}", TEXTS[3]),
    ]
}

/// Stand-in service delays in milliseconds. Not GPU latency.
const DELAYS_MS: [u64; 2] = [0, 20];

/// Rendered chat ids and their shared prefix with the warm baseline render.
struct Prepared {
    ids: Vec<u32>,
    shared: usize,
}

fn render(tok: &Tokenizer, text: &str) -> Result<Vec<u32>> {
    use serve::qwen4_chat::{parse_rich_messages, render_qwen4_tokens};
    let rich = parse_rich_messages(None, &json!([{"role":"user","content":text}]));
    Ok(render_qwen4_tokens(tok, &rich, None, None, Some("none"))?.0)
}

/// The timed path prepares the prompt once, including prefix comparison.
fn prepare(tok: &Tokenizer, baseline: &[u32], text: &str) -> Result<Prepared> {
    let ids = render(tok, text)?;
    Ok(Prepared {
        shared: common(baseline, &ids),
        ids,
    })
}

fn common(a: &[u32], b: &[u32]) -> usize {
    a.iter().zip(b).take_while(|(x, y)| x == y).count()
}

/// Serial control: CPU prep first, then the device wait. The measured span runs
/// from before prep through the sleep, so the wait is never hidden.
fn serial<F>(prep: F, delay: Duration) -> Result<(Prepared, u64, u64)>
where
    F: FnOnce() -> Result<Prepared>,
{
    let start = Instant::now();
    let prep_start = Instant::now();
    let prepared = prep()?;
    let prep_us = prep_start.elapsed().as_micros() as u64;
    thread::sleep(delay);
    Ok((prepared, start.elapsed().as_micros() as u64, prep_us))
}

/// Pipeline: the device stand-in sleeps on a second thread while CPU prep runs,
/// then the join drains. The span includes prep and the drain.
fn pipeline<F>(prep: F, delay: Duration) -> Result<(Prepared, u64)>
where
    F: FnOnce() -> Result<Prepared>,
{
    let start = Instant::now();
    let device = thread::spawn(move || thread::sleep(delay));
    let prepared = prep();
    device
        .join()
        .map_err(|_| anyhow::anyhow!("device stand-in panicked"))?;
    Ok((prepared?, start.elapsed().as_micros() as u64))
}

fn same(a: &Prepared, b: &Prepared) -> bool {
    a.ids == b.ids && a.shared == b.shared
}

/// The seed flips which path starts, and the text index alternates it again, so
/// neither path always pays first-touch costs.
fn pipeline_first(seed: u64, index: usize) -> bool {
    (seed + index as u64) % 2 == 0
}

/// One row per fake-service delay. Every text is warmed on both paths, then the
/// seed alternates which path starts so first-touch order cannot favor either.
fn measure<F>(seed: u64, texts: &[&str], prep: F) -> Result<Vec<Value>>
where
    F: Fn(&str) -> Result<Prepared>,
{
    measure_after(seed, texts, prep, || Ok(()))
}

fn measure_after<F>(
    seed: u64,
    texts: &[&str],
    prep: F,
    before: impl Fn() -> Result<()>,
) -> Result<Vec<Value>>
where
    F: Fn(&str) -> Result<Prepared>,
{
    let mut rows = Vec::with_capacity(DELAYS_MS.len());
    for &delay_ms in &DELAYS_MS {
        let delay = Duration::from_millis(delay_ms);
        let (mut serial_us, mut pipeline_us, mut prep_us, mut tokens) = (0, 0, 0, 0);
        for (i, text) in texts.iter().enumerate() {
            let call = || prep(text);
            ensure!(
                same(&serial(&call, delay)?.0, &pipeline(&call, delay)?.0),
                "warm mismatch at text {i}"
            );
            before()?;
            let (serial_run, pipeline_run) = if pipeline_first(seed, i) {
                let pipelined = pipeline(&call, delay)?;
                before()?;
                (serial(&call, delay)?, pipelined)
            } else {
                let serial_run = serial(&call, delay)?;
                before()?;
                (serial_run, pipeline(&call, delay)?)
            };
            ensure!(
                same(&serial_run.0, &pipeline_run.0),
                "measured mismatch at text {i}"
            );
            serial_us += serial_run.1;
            prep_us += serial_run.2;
            pipeline_us += pipeline_run.1;
            tokens += serial_run.0.ids.len() as u64;
        }
        rows.push(
            json!({"delayMs": delay_ms, "serialUs": serial_us, "pipelineUs": pipeline_us,
                         "prepUs": prep_us, "tokens": tokens, "matched": true}),
        );
    }
    Ok(rows)
}

fn tokenizer(path: &str) -> Result<Tokenizer> {
    let tok = Tokenizer::from_gguf(&gguf::Gguf::open(path.as_ref())?)?;
    ensure!(tok.is_qwen4(), "requires Qwen4 vocabulary");
    Ok(tok)
}

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let path = args.next().context("expected GGUF path")?;
    let seed: u64 = args
        .next()
        .context("expected seed")?
        .parse()
        .context("seed")?;
    ensure!(args.next().is_none(), "unexpected extra argument");
    let tok = tokenizer(&path)?;
    let batch = workload();
    let texts = batch.each_ref().map(String::as_str);
    let baseline = render(&tok, texts[2])?;
    for text in texts {
        let ids = render(&tok, text)?;
        let data = tok.encode_ordinary(text)?;
        ensure!(
            !data.is_empty() && ids.windows(data.len()).any(|run| run == data),
            "user data not intact"
        );
    }
    let prep = |text: &str| prepare(&tok, &baseline, text);
    // Current tokenizer::encode_plain maintains a 16-entry segment cache for
    // 1 KiB..1 MiB. Displace it with distinct ordinary segments outside the
    // timing span; this is not a cold process or disk-cache measurement.
    let probes: Vec<_> = (0..17)
        .map(|i| format!("{} {i}", "probe ".repeat(200)))
        .collect();
    let mut rows = measure(seed, &texts, prep)?;
    for r in &mut rows {
        r["segment"] = json!("warm");
    }
    let mut displaced = measure_after(seed, &texts, prep, || {
        for probe in &probes {
            tok.encode_ordinary(probe)?;
        }
        Ok(())
    })?;
    for r in &mut displaced {
        r["segment"] = json!("displaced");
    }
    rows.extend(displaced);
    println!("{}", Value::Array(rows));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text_ids(text: &str) -> Prepared {
        Prepared {
            ids: text.bytes().map(u32::from).collect(),
            shared: 4,
        }
    }

    fn plain(text: &str) -> Result<Prepared> {
        Ok(text_ids(text))
    }

    /// Prep with a fixed CPU cost, standing in for rendering a long transcript.
    fn costed(text: &str) -> Result<Prepared> {
        thread::sleep(Duration::from_millis(15));
        Ok(text_ids(text))
    }

    fn keys(row: &Value) -> Vec<String> {
        let mut keys: Vec<String> = row.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        keys
    }

    #[test]
    fn texts_are_deterministic_and_distinct() {
        assert!((3..=5).contains(&TEXTS.len()));
        let mut seen = std::collections::HashSet::new();
        for text in TEXTS {
            assert!(!text.is_empty());
            assert!(seen.insert(text));
        }
    }

    #[test]
    fn rows_report_both_delays_with_exact_schema() -> Result<()> {
        let rows = measure(0, &TEXTS, plain)?;
        assert_eq!(rows.len(), DELAYS_MS.len());
        let mut expected: Vec<String> = [
            "delayMs",
            "matched",
            "pipelineUs",
            "prepUs",
            "serialUs",
            "tokens",
        ]
        .map(String::from)
        .to_vec();
        expected.sort();
        for (row, delay) in rows.iter().zip(DELAYS_MS) {
            assert_eq!(keys(row), expected);
            assert_eq!(row["delayMs"], delay);
            assert_eq!(row["matched"], true);
            assert!(row["tokens"].as_u64().unwrap() > 0);
            let serial = row["serialUs"].as_u64().unwrap();
            assert!(row["prepUs"].as_u64().unwrap() <= serial);
            if delay > 0 {
                assert!(serial > 0 && row["pipelineUs"].as_u64().unwrap() > 0);
            }
        }
        Ok(())
    }

    #[test]
    fn overlap_hides_the_device_wait_and_matches_ids() -> Result<()> {
        let rows = measure(7, &TEXTS, costed)?;
        let zero = rows[0]["serialUs"].as_u64().unwrap();
        let serial = rows[1]["serialUs"].as_u64().unwrap();
        let pipelined = rows[1]["pipelineUs"].as_u64().unwrap();
        assert!(pipelined + 2_000 < serial, "{pipelined} vs {serial}");
        assert!(zero > 0);
        assert_eq!(rows[1]["matched"], true);
        Ok(())
    }

    #[test]
    fn every_text_is_warmed_and_checked_on_both_paths() -> Result<()> {
        // A counter makes each call differ, so the warm comparison must reject it
        // before any timing row is produced.
        let calls = std::sync::atomic::AtomicU32::new(0);
        let drifting = |text: &str| -> Result<Prepared> {
            let n = calls.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let mut ids = text_ids(text).ids;
            ids.push(n);
            Ok(Prepared { ids, shared: 4 })
        };
        let err = measure(0, &TEXTS, drifting).unwrap_err().to_string();
        assert!(err.contains("mismatch"), "{err}");
        Ok(())
    }

    #[test]
    fn seed_alternates_which_path_starts() {
        let first: Vec<bool> = (0..TEXTS.len()).map(|i| pipeline_first(3, i)).collect();
        let second: Vec<bool> = (0..TEXTS.len()).map(|i| pipeline_first(4, i)).collect();
        assert_eq!(first, second.iter().map(|x| !x).collect::<Vec<_>>());
        assert!(first.windows(2).all(|w| w[0] != w[1]));
    }

    #[test]
    fn serial_span_covers_prep_plus_delay() -> Result<()> {
        let (prepared, wall, prep_us) = serial(|| costed(TEXTS[0]), Duration::from_millis(20))?;
        assert_eq!(prepared.ids, text_ids(TEXTS[0]).ids);
        assert!(prep_us > 0 && wall > prep_us);
        let (_, pipelined) = pipeline(|| costed(TEXTS[0]), Duration::from_millis(20))?;
        assert!(pipelined < wall);
        Ok(())
    }

    #[test]
    fn common_prefix_is_exact() {
        assert_eq!(common(&[1, 2, 3], &[1, 2, 4]), 2);
        assert_eq!(common(&[], &[1]), 0);
        assert_eq!(common(&[1], &[1]), 1);
    }
}

#[test]
fn realistic_work_includes_long_common_prefix_and_tail_edit() {
    let batch = workload();
    assert_eq!(batch.len(), 4);
    assert!(batch[0].len() < 500);
    assert!(batch[2].len() > 32000);
    assert!(batch[3].starts_with(&batch[2][..32000]));
    assert_ne!(batch[2], batch[3]);
}

#[test]
fn displace_before_both_timed_paths_not_warmup() {
    use std::cell::Cell;
    let displaced = Cell::new(0usize);
    let rows = measure_after(
        2,
        &["A", "B"],
        |_| {
            Ok(Prepared {
                ids: vec![1],
                shared: 0,
            })
        },
        || {
            displaced.set(displaced.get() + 1);
            Ok(())
        },
    )
    .unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(displaced.get(), 2 * 2 * 2);
}
