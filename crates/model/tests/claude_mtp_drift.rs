//! MTP losslessness probe (copy-only, not for upstream). Under greedy, MTP speculative decoding should emit exactly
//! the target's argmax at every step; it runs the target on [next, draft] as one M=2 batch, so outputs can only
//! differ from plain M=1 decoding through numerics. This finds the first token where `generate_stream_mtp` and
//! plain `generate_stream` part, rebuilds plain's logits there (prefill + M=1 steps over the shared prefix), and
//! reports where MTP's token ranks and the logit margin. Near-tie (rank 2, small margin) = numeric drift; MTP's token
//! far down the list = a check bug.
//!   QWEN4_GGUF=<gguf with .qsc>  MTP_IDS=<json token ids>  [MTP_NEW=300] [MTP_CTX=8192]
#![cfg(target_os = "macos")]

use anyhow::Result;
use gguf::Gguf;
use model::qwen4::Qwen4Config;
use model::qwen4_gpu::Qwen4Gpu;
use sidecar::Sidecar;
use std::path::PathBuf;
use vk::Gpu;

fn argmax(l: &[f32]) -> usize {
    l.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap().0
}

#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn mtp_vs_plain_first_divergence() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let ids: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let n_new: usize = std::env::var("MTP_NEW").ok().map(|s| s.parse()).transpose()?.unwrap_or(300);
    let ctx: u32 = std::env::var("MTP_CTX").ok().map(|s| s.parse()).transpose()?.unwrap_or(8192);
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new(&g, &cfg, &sc, &gpu, ctx, 2, None, true)?;
    assert!(eng.has_mtp, "MTP block not loaded");

    let mut run = |eng: &mut Qwen4Gpu, mtp: bool| -> Result<(Vec<u32>, usize, usize)> {
        eng.reset_state(&gpu)?;
        let mut out = Vec::new();
        let mut sink = |t: u32| {
            out.push(t);
            true
        };
        let st = if mtp {
            eng.generate_stream_mtp(&gpu, &ids, n_new, 1, &mut sink)?
        } else {
            eng.generate_stream(&gpu, &ids, n_new, None, &mut sink)?
        };
        Ok((out, st.accepted, st.drafted))
    };
    let (plain, _, _) = run(&mut eng, false)?;
    let (plain2, _, _) = run(&mut eng, false)?;
    let (spec, acc, drafted) = run(&mut eng, true)?;
    let (spec2, _, _) = run(&mut eng, true)?;
    eprintln!("prompt {} tokens; plain repeatable: {}; spec repeatable: {}; accepted {acc}/{drafted}",
              ids.len(), plain == plain2, spec == spec2);
    let Some(i) = plain.iter().zip(&spec).position(|(a, b)| a != b) else {
        eprintln!("IDENTICAL over {} tokens", plain.len().min(spec.len()));
        return Ok(());
    };
    eprintln!("first divergence at generated token {i}: plain {} vs spec {}", plain[i], spec[i]);

    // Plain's logits at the divergence: prefill the prompt, then M=1 steps over the shared prefix.
    eng.reset_state(&gpu)?;
    let (mut logits, _) = eng.eval_logits(&gpu, &ids)?;
    let mut replay_ok = argmax(&logits) as u32 == plain[0];
    for (k, &t) in plain[..i].iter().enumerate() {
        logits = eng.step_logits(&gpu, t, (ids.len() + k) as u32)?.1;
        replay_ok &= argmax(&logits) as u32 == plain[k + 1];
    }
    let mut order: Vec<usize> = (0..logits.len()).collect();
    order.sort_by(|&a, &b| logits[b].total_cmp(&logits[a]));
    let rank = order.iter().position(|&t| t as u32 == spec[i]).unwrap() + 1;
    let (lp, ls) = (logits[plain[i] as usize], logits[spec[i] as usize]);
    let top: Vec<String> = order[..5].iter().map(|&t| format!("{t}:{:.3}", logits[t])).collect();
    eprintln!("replay reproduces plain up to the divergence: {replay_ok}");
    eprintln!("at divergence (M=1 logits): plain token {:.4}, spec token {:.4}, margin {:.4}, spec rank {rank}; top5 {top:?}",
              lp, ls, lp - ls);
    Ok(())
}

/// Where do M=1 decode and row 0 of the M=2 verify part? Same token, same position, same state: the residual after
/// every block, compared. Needs `QWEN4_DEBUG_LAYER_DUMP=1`.  QWEN4_GGUF=..  MTP_IDS=..  [MTP_STEPS=4]
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn m1_vs_m2_per_layer() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let ids: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let steps: usize = std::env::var("MTP_STEPS").ok().map(|s| s.parse()).transpose()?.unwrap_or(4);
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new(&g, &cfg, &sc, &gpu, 8192, 2, None, true)?;
    let hc = cfg.hc_dim() as usize;
    let kinds: Vec<&str> = (0..cfg.n_layer() as usize).map(|il| if (il + 1) % 4 == 0 { "attn" } else { "gdn" }).collect();
    let (logits, _) = eng.eval_logits(&gpu, &ids)?;
    let mut tok = argmax(&logits) as u32;
    let mut pos = ids.len() as u32;
    for s in 0..steps {
        let (v, _) = eng.step_verify_slice(&gpu, &[tok, tok], pos, None)?;
        let (_, m2) = eng.debug_layer_dump(&gpu)?;
        let (a, _) = eng.step(&gpu, tok, pos)?;
        let (m1, _) = eng.debug_layer_dump(&gpu)?;
        eprintln!("step {s} pos {pos} tok {tok}: M=1 next {a}, M=2 row0 next {}", v[0]);
        for (il, kind) in kinds.iter().enumerate() {
            let x = &m1[il * hc..(il + 1) * hc];
            let y = &m2[il * 2 * hc..il * 2 * hc + hc];
            let differ = x.iter().zip(y).filter(|(p, q)| p.to_bits() != q.to_bits()).count();
            let max = x.iter().zip(y).map(|(p, q)| (p - q).abs()).fold(0.0f32, f32::max);
            let norm = x.iter().map(|p| p * p).sum::<f32>().sqrt();
            eprintln!("  blk {il:2} {kind:4}  differ {differ:5}/{hc}  max|d| {max:.3e}  |x| {norm:.3e}");
        }
        tok = a;
        pos += 1;
    }
    Ok(())
}

/// Inside one block (`QWEN4_DEBUG_STEP_DUMP=<block>`): after each step, every small buffer it binds, M=1 vs row 0 of
/// the M=2 verify. Row 0 is taken as the first 1/m_cap of each buffer (row-major [m_cap, ..]); m_cap is 2 here.
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn m1_vs_m2_steps_in_block() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let ids: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new(&g, &cfg, &sc, &gpu, 8192, 2, None, true)?;
    let (logits, _) = eng.eval_logits(&gpu, &ids)?;
    let tok = argmax(&logits) as u32;
    let pos = ids.len() as u32;
    eng.step_verify_slice(&gpu, &[tok, tok], pos, None)?;
    let [_, m2] = eng.debug_step_dump(&gpu)?;
    eng.step(&gpu, tok, pos)?;
    let [m1, _] = eng.debug_step_dump(&gpu)?;
    eprintln!("steps dumped: M=1 {} entries over {} steps, M=2 {} entries over {} steps",
              m1.len(), m1.last().map_or(0, |e| e.0 + 1), m2.len(), m2.last().map_or(0, |e| e.0 + 1));
    for (k, b, x) in &m1 {
        let Some((_, _, y)) = m2.iter().find(|(k2, b2, _)| k2 == k && b2 == b) else {
            eprintln!("  step {k:2} buf {b:4}: not bound at this step in M=2");
            continue;
        };
        let row = x.len() / 2;
        let f = |v: &[u8]| v[..row - row % 4].chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect::<Vec<_>>();
        let (xf, yf) = (f(x), f(y));
        let bytes_differ = x[..row].iter().zip(&y[..row]).filter(|(p, q)| p != q).count();
        let max = xf.iter().zip(yf).filter(|(p, q)| p.is_finite() && q.is_finite()).map(|(p, q)| (p - q).abs()).fold(0.0f32, f32::max);
        eprintln!("  step {k:2} buf {b:4} ({:7} B/row): bytes differ {bytes_differ:7}  max|d| as f32 {max:.3e}", row);
    }
    Ok(())
}

/// Exact verify on the routes the server takes besides the dedicated k=1 loop (Astra's gates): the spec route with
/// prediction bursts (verify widths up to 8, padded, replay at capacity 8), clean and corrupted, and a warm second
/// turn with a short (8-15 token) suffix after a restored prefix. Every output must equal plain greedy's, in full.
/// QWEN4_EXACT_VERIFY=1 LUNATIC_MTL_MATH=safe QWEN4_GGUF=.. MTP_IDS=.. [MTP_NEW=200]
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn spec_bursts_and_short_warm_suffix_match_plain() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let ids: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let n_new: usize = std::env::var("MTP_NEW").ok().map(|s| s.parse()).transpose()?.unwrap_or(200);
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new_with_slots(&g, &cfg, &sc, &gpu, 8192, 8, None, true, None, 2)?;
    let collect = |eng: &mut Qwen4Gpu, prompt: &[u32], route: &str, pred: Option<&[u32]>| -> Result<(Vec<u32>, usize, usize)> {
        let mut out = Vec::new();
        let mut sink = |t: u32| {
            out.push(t);
            true
        };
        let (acc, drafted) = match route {
            "plain" => {
                eng.generate_stream(&gpu, prompt, n_new, None, &mut sink)?;
                (0, 0)
            }
            "mtp" => {
                let st = eng.generate_stream_mtp(&gpu, prompt, n_new, 1, &mut sink)?;
                (st.accepted, st.drafted)
            }
            _ => {
                let st = eng.generate_stream_spec(&gpu, Some(&sc), prompt, n_new, 1, None, pred, &[], &mut sink)?;
                (st.accepted, st.drafted)
            }
        };
        Ok((out, acc, drafted))
    };
    eng.reset_state(&gpu)?;
    let (plain, _, _) = collect(&mut eng, &ids, "plain", None)?;
    let mut bad = plain.clone();
    for (i, t) in bad.iter_mut().enumerate() {
        if i % 5 == 4 {
            *t = (*t + 1) % cfg.vocab_size;
        }
    }
    for (name, route, pred) in [("mtp", "mtp", None), ("spec, clean prediction", "spec", Some(plain.as_slice())),
                                ("spec, every 5th predicted token wrong", "spec", Some(bad.as_slice())),
                                ("spec, no prediction", "spec", None)] {
        eng.reset_state(&gpu)?;
        let (out, acc, drafted) = collect(&mut eng, &ids, route, pred)?;
        eprintln!("{name}: {} tokens, accepted {acc}/{drafted}, identical to plain: {}", out.len(), out == plain);
        assert_eq!(out, plain, "{name}: output differs from plain greedy");
    }
    // Warm second turn with a short suffix: turn 1 = ids, turn 2 = ids + reply + suffix(L) through each route.
    for l in [8usize, 11, 15] {
        let suffix: Vec<u32> = ids[..l].to_vec();
        let turn2: Vec<u32> = ids.iter().chain(&plain).chain(&suffix).copied().collect();
        let mut outs = Vec::new();
        for route in ["plain", "mtp", "spec"] {
            eng.reset_state(&gpu)?;
            let _ = collect(&mut eng, &ids, route, None)?;
            let hit = eng.restore_prefix_or_reset(&gpu, &turn2, false)?;
            let (out, _, _) = collect(&mut eng, &turn2[hit..], route, None)?;
            eprintln!("warm suffix {l}: {route} restored {hit}, {} tokens", out.len());
            outs.push((route, hit, out));
        }
        for (route, hit, out) in &outs[1..] {
            assert_eq!(*hit, outs[0].1, "warm suffix {l}: {route} restored at {hit}, plain at {}", outs[0].1);
            assert_eq!(out, &outs[0].2, "warm suffix {l}: {route} output differs from plain");
        }
    }
    Ok(())
}

/// Where a fresh turn's MTP cost goes (copy-only probe): prefill with and without the MTP head, and a whole short
/// fresh turn through each route, alternating, REPS times. QWEN4_GGUF=.. MTP_IDS=.. [FRESH_REPEAT=3] [MTP_NEW=16]
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn fresh_turn_cost() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let base: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let rep: usize = std::env::var("FRESH_REPEAT").ok().map(|s| s.parse()).transpose()?.unwrap_or(3);
    let n_new: usize = std::env::var("MTP_NEW").ok().map(|s| s.parse()).transpose()?.unwrap_or(16);
    let ids: Vec<u32> = (0..rep).flat_map(|_| base.iter().copied()).collect();
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new_with_slots(&g, &cfg, &sc, &gpu, 16384, 8, None, true, None, 2)?;
    eprintln!("prompt {} tokens, {n_new} new", ids.len());
    let mut t: std::collections::BTreeMap<&str, Vec<f64>> = Default::default();
    let reps: usize = std::env::var("FRESH_REPS").ok().map(|s| s.parse()).transpose()?.unwrap_or(8);
    for _ in 0..reps {
        for case in ["prefill", "prefill+mtp", "turn plain", "turn mtp", "turn spec"] {
            eng.reset_state(&gpu)?;
            let t0 = std::time::Instant::now();
            let mut sink = |_t: u32| true;
            let (part, pre) = match case {
                "prefill" => ("gpu", eng.prefill_fast(&gpu, &ids, false)?.1),
                "prefill+mtp" => ("gpu", eng.prefill_fast(&gpu, &ids, true)?.1),
                "turn plain" => ("prefill", eng.generate_stream(&gpu, &ids, n_new, None, &mut sink)?.prefill_secs),
                "turn mtp" => ("prefill", eng.generate_stream_mtp(&gpu, &ids, n_new, 1, &mut sink)?.prefill_secs),
                _ => ("prefill", eng.generate_stream_spec(&gpu, Some(&sc), &ids, n_new, 1, None, None, &[], &mut sink)?.prefill_secs),
            };
            let wall = t0.elapsed().as_secs_f64();
            t.entry(case).or_default().push(wall);
            let k: &'static str = Box::leak(format!("{case} [{part}]").into_boxed_str());
            t.entry(k).or_default().push(pre);
            if part == "prefill" {
                let k: &'static str = Box::leak(format!("{case} [after prefill]").into_boxed_str());
                t.entry(k).or_default().push(wall - pre);
            }
        }
    }
    for (k, v) in &t {
        let mut s = v.clone();
        s.sort_by(|a, b| a.total_cmp(b));
        eprintln!("{k:12} median {:.3}s  all {:?}", s[s.len() / 2], v.iter().map(|x| (x * 1000.0).round() / 1000.0).collect::<Vec<_>>());
    }
    Ok(())
}

/// What one forward pass over M rows costs against M = 1 at a doer-sized context: the number batched decode's gain
/// depends on (decode streams the weights once per pass). Uses the single-sequence M-row verify (`step_verify_slice`,
/// replay-SSM read-only), then commits one token so the context grows like decode. GPU seconds, medians.
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn m_row_pass_cost() -> Result<()> {
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let base: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let target: usize = std::env::var("MROW_CTX").ok().map(|s| s.parse()).transpose()?.unwrap_or(32_768);
    let reps: usize = std::env::var("MROW_REPS").ok().map(|s| s.parse()).transpose()?.unwrap_or(20);
    let ids: Vec<u32> = base.iter().copied().cycle().take(target).collect();
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let mut eng = Qwen4Gpu::new_with_slots(&g, &cfg, &sc, &gpu, (target + 4096) as u32, 8, None, true, None, 1)?;
    eng.reset_state(&gpu)?;
    let (mut tok, pre) = eng.prefill_fast(&gpu, &ids, false)?;
    let mut pos = ids.len() as u32;
    eprintln!("prefilled {} tokens in {pre:.2}s gpu", ids.len());
    let mut t: std::collections::BTreeMap<usize, Vec<f64>> = Default::default();
    for _ in 0..reps {
        let (next, s) = eng.step(&gpu, tok, pos)?;
        t.entry(1).or_default().push(s);
        tok = next;
        pos += 1;
        for m in [2usize, 4, 8] {
            let toks = vec![tok; m];
            let (_out, s) = eng.step_verify_slice(&gpu, &toks, pos, None)?;
            let c = eng.commit_state(&gpu, 1)?;
            t.entry(m).or_default().push(s + c);
            pos += 1;
        }
    }
    let one = {
        let mut v = t[&1].clone();
        v.sort_by(|a, b| a.total_cmp(b));
        v[v.len() / 2]
    };
    for (m, v) in &t {
        let mut s = v.clone();
        s.sort_by(|a, b| a.total_cmp(b));
        let med = s[s.len() / 2];
        eprintln!("M={m}: {:.2} ms per pass, {:.2}x M=1, {:.2} ms per row", med * 1e3, med / one, med * 1e3 / *m as f64);
    }
    Ok(())
}

/// Identity gate for prefill yields (qwen4-local DESIGN-interleave §7): a request that yields at prefill chunk ends,
/// with a different, longer request run between each yield and its resume (so the resume really copies from the
/// bank), emits exactly the tokens it emits with no yields. Two yields on one request; tails under 8 tokens; MTP
/// exact on and off. Chunks are 512 tokens here so the gate runs quickly; reference and yield runs use the same size.
///   QWEN4_EXACT_VERIFY=1 QWEN4_GGUF=<gguf> MTP_IDS=<json ids> YIELD_MTP=0|1 [YIELD_NEW=96]
#[test]
#[ignore = "requires Qwen4 weights and exclusive GPU access"]
fn prefill_yield_identity() -> Result<()> {
    use model::qwen4_gpu::Yielded;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;
    let path = PathBuf::from(std::env::var("QWEN4_GGUF")?);
    let base: Vec<u32> = serde_json::from_str(&std::fs::read_to_string(std::env::var("MTP_IDS")?)?)?;
    let n_new: usize = std::env::var("YIELD_NEW").ok().map(|s| s.parse()).transpose()?.unwrap_or(96);
    std::env::set_var("QWEN4_YIELD_MARGIN", "0");
    let mk = |rot: usize, n: usize| -> Vec<u32> { base.iter().copied().cycle().skip(rot).take(n).collect() };
    let a = mk(0, 4 * 512 + 5); // chunk ends at 512..2048, then a 5-token tail (M=1 steps)
    let b = mk(7, 6 * 512 + 300); // longer, different
    let c = mk(211, 5 * 512 + 3);
    assert!(a[0] != b[0] && a[0] != c[0], "prompts must not share a prefix");
    let g = Gguf::open(&path)?;
    let sc = Sidecar::open(&path.with_extension("qsc"))?;
    let cfg = Qwen4Config::from_gguf(&g)?;
    let gpu = Gpu::new()?;
    let new_eng = || -> Result<Qwen4Gpu> {
        let mut e = Qwen4Gpu::new_with_slots(&g, &cfg, &sc, &gpu, 16384, 8, None, true, None, 8)?; // 8 banks, as served
        e.set_prefill_chunk_cap(Some(512));
        Ok(e)
    };
    // Serve's sequence: restore the longest saved prefix, generate from the rest. Returns (outcome, restored prefix).
    let gen = |e: &mut Qwen4Gpu, p: &[u32], mtp: bool| -> (Result<Vec<u32>>, usize) {
        let restored = match e.restore_prefix_or_reset(&gpu, p, mtp) {
            Ok(r) => r,
            Err(err) => return (Err(err), 0),
        };
        let mut out = Vec::new();
        let mut sink = |t: u32| {
            out.push(t);
            true
        };
        let r = if mtp {
            e.generate_stream_mtp(&gpu, &p[restored..], n_new, 1, &mut sink).map(|_| ())
        } else {
            e.generate_stream(&gpu, &p[restored..], n_new, None, &mut sink).map(|_| ())
        };
        (r.map(|_| out), restored)
    };
    let yielded_at = |r: Result<Vec<u32>>| -> Option<usize> { r.err().and_then(|e| e.downcast_ref::<Yielded>().map(|y| y.pos)) };

    // One MTP mode per process (YIELD_MTP=0 or 1): a third engine in one process doesn't get its memory back in time.
    let mtp = std::env::var("YIELD_MTP").map(|v| v == "1").unwrap_or(false);
    {
        let mut e = new_eng()?;
        assert!(!mtp || e.has_mtp, "MTP block not loaded");
        let ra = gen(&mut e, &a, mtp).0?;
        let rb = gen(&mut e, &b, mtp).0?;
        let rc = gen(&mut e, &c, mtp).0?;
        drop(e);

        let mut e = new_eng()?;
        let force = Arc::new(AtomicBool::new(false));
        let f2 = force.clone();
        e.set_yield_probe(Some(Arc::new(move || if f2.load(Ordering::Acquire) { vec![vec![1u32; 16]] } else { vec![] })));
        force.store(true, Ordering::Release);
        let (r, rest0) = gen(&mut e, &a, mtp);
        assert_eq!((yielded_at(r), rest0), (Some(512), 0), "mtp={mtp}: first yield");
        force.store(false, Ordering::Release);
        assert_eq!(gen(&mut e, &b, mtp).0?, rb, "mtp={mtp}: B between yields");
        force.store(true, Ordering::Release);
        e.release_park(&a);
        let (r, rest1) = gen(&mut e, &a, mtp);
        assert_eq!((yielded_at(r), rest1), (Some(1024), 512), "mtp={mtp}: second yield resumes at the first");
        force.store(false, Ordering::Release);
        assert_eq!(gen(&mut e, &c, mtp).0?, rc, "mtp={mtp}: C between yields");
        e.release_park(&a);
        let (r, rest2) = gen(&mut e, &a, mtp);
        assert_eq!(rest2, 1024, "mtp={mtp}: final resume restores the second yield point");
        let out = r?;
        let first_diff = out.iter().zip(&ra).position(|(x, y)| x != y);
        assert_eq!(out, ra, "mtp={mtp}: yielded A differs from A alone (first difference at {first_diff:?})");
        assert_eq!((e.yields_taken, e.yields_unacked), (2, 0), "mtp={mtp}: yield counts");
        eprintln!("mtp={mtp}: A identical over {} tokens after 2 yields; B, C identical", out.len());
    }
    Ok(())
}
