//! Offline, synthetic-only register. Pipe a fixed-size case into the isolated test runner.
use anyhow::{ensure, Context, Result};
use serde_json::json;
use std::fmt::Write;
use tokenizer::Tokenizer;

const KEYS: [&str; 3] = ["Oriole", "Jetty", "Fir"];
const QUESTION: &str = "What are the codes for Oriole, Jetty and Fir, in that order? Reply only with the three codes separated by spaces.";

fn register(rows: usize, revised: bool) -> String {
    let mut text =
        String::from("Read this warehouse register. Each label has one inventory code.\n");
    for i in 0..rows {
        let code = 100 + (i * 137 + i / 17 * 53) % 900;
        if i == rows / 20 {
            text.push_str("Oriole = 739\n");
        } else if i == rows / 2 {
            text.push_str(if revised {
                "Jetty = 285\n"
            } else {
                "Jetty = 641\n"
            });
        } else if i == rows * 19 / 20 {
            text.push_str("Fir = 823\n");
        } else {
            writeln!(text, "Shelf {i:06} = {code}").unwrap();
        }
    }
    text.push_str(QUESTION);
    text
}

struct Case {
    text: String,
    positions: Vec<usize>,
    ids: Vec<u32>,
}

// Qwen4 inserts its own reasoning system message, even for effort=none.
// Count the same segments as HTTP, including the user-data token boundary.
fn render(tok: &Tokenizer, text: &str) -> Result<Vec<u32>> {
    use serve::qwen4_chat::{parse_rich_messages, render_qwen4_tokens};
    let rich = parse_rich_messages(None, &json!([{"role":"user","content":text}]));
    Ok(render_qwen4_tokens(tok, &rich, None, None, Some("none"))?.0)
}

fn build(tok: &Tokenizer, size: usize, revised: bool) -> Result<Case> {
    let count = |n| render(tok, &register(n, revised)).map(|x| x.len());
    let per_thousand = count(2000)? - count(1000)?;
    let rows = (size - 256) * 1000 / per_thousand;
    let mut text = register(rows, revised);
    let n = render(tok, &text)?.len();
    ensure!(
        n < size && size - n < 512,
        "unexpected register length: {n}"
    );
    text.insert_str(text.len() - QUESTION.len(), &"x\n".repeat((size - n) / 2));
    let deficit = size as isize - render(tok, &text)?.len() as isize;
    ensure!((0..=1).contains(&deficit), "padding drift {deficit}");
    if deficit == 1 {
        text.insert_str(text.len() - QUESTION.len() - 1, " x");
    }
    let ids = render(tok, &text)?;
    let data = tok.encode_ordinary(&text)?;
    let offset = ids
        .windows(data.len())
        .position(|s| s == data)
        .context("data not intact")?;
    ensure!(ids.len() == size, "expected {size}, got {}", ids.len());
    let mut positions = vec![];
    for key in KEYS {
        let prefix = &text[..text.find(key).context("missing label")?];
        let before = tok.encode_ordinary(prefix)?;
        ensure!(data.starts_with(&before), "label boundary merged");
        positions.push(offset + before.len());
    }
    Ok(Case {
        text,
        positions,
        ids,
    })
}

fn common(a: &[u32], b: &[u32]) -> usize {
    a.iter().zip(b).take_while(|(x, y)| x == y).count()
}

fn tokenizer(path: &str) -> Result<Tokenizer> {
    let tok = Tokenizer::from_gguf(&gguf::Gguf::open(path.as_ref())?)?;
    ensure!(tok.is_qwen4(), "requires Qwen4 vocabulary");
    Ok(tok)
}

fn supported(size: usize) -> bool {
    (120_000..=500_000).contains(&size) && size % 1000 == 0
}

// The canonical prior answer is fixed synthetic content. Use precisely the same
// transcript for the independent cold reference and the appended warm request.
fn follow_up(tok: &Tokenizer, first: &Case, reverse: bool) -> Result<serde_json::Value> {
    use serve::qwen4_chat::{parse_rich_messages, render_qwen4_tokens_with_hints};
    let (old, new) = if reverse {
        ("285", "641")
    } else {
        ("641", "285")
    };
    let assistant = format!("739 {old} 823");
    let user = format!(
        "Correction to the register: Jetty = {new}. All other codes are unchanged. {QUESTION}"
    );
    let raw = json!([{"role":"user","content":first.text},
        {"role":"assistant","content":assistant},{"role":"user","content":user}]);
    let rich = parse_rich_messages(None, &raw);
    let ids = render_qwen4_tokens_with_hints(tok, &rich, None, None, Some("none"), true)?.0;
    let shared = common(&first.ids, &ids);
    ensure!(
        ids.len() > first.ids.len() && shared > first.positions[2],
        "follow-up rendering drift"
    );
    // This is the canonical continuation in the next input, not a claim about
    // the previous generation's tokenization or its retained checkpoint.
    let answer = tok.encode_ordinary(&assistant)?;
    let assistant_end = shared + answer.len();
    ensure!(
        shared == first.ids.len()
            && assistant_end < ids.len()
            && ids[shared..].starts_with(&answer),
        "canonical assistant boundary drift"
    );
    Ok(
        json!({"assistant":assistant,"user":user,"size":ids.len(),"shared":shared,
               "assistantEnd":assistant_end}),
    )
}

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let tok = tokenizer(&args.next().context("expected GGUF path")?)?;
    let size: usize = args.next().context("expected size")?.parse()?;
    let follow = match args.next().as_deref() {
        None => None,
        Some("append-original") => Some(false),
        Some("append-reverse") => Some(true),
        _ => anyhow::bail!("expected append-original or append-reverse"),
    };
    ensure!(
        supported(size) && args.next().is_none(),
        "expected 120000 through 500000 in steps of 1000"
    );
    let a = build(&tok, size, false)?;
    let b = build(&tok, size, true)?;
    let shared = common(&a.ids, &b.ids);
    ensure!(a.positions == b.positions && shared >= a.positions[1] && shared < a.positions[1] + 12);
    let mut book = json!({"size": size, "positions": a.positions, "shared": shared,
                           "first": a.text, "changed": b.text});
    if let Some(reverse) = follow {
        book["follow"] = follow_up(&tok, if reverse { &b } else { &a }, reverse)?;
    }
    println!("{book}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ladder_bounds() {
        for size in [120_000, 121_000, 160_000, 250_000, 499_000, 500_000] {
            assert!(supported(size));
        }
        for size in [0, 119_000, 160_001, 500_001, 501_000, usize::MAX] {
            assert!(!supported(size));
        }
    }

    #[test]
    fn unique_records_and_one_correction() {
        for size in [1000, 2000] {
            let a = register(size, false);
            let b = register(size, true);
            assert_eq!(a.len(), b.len());
            for key in KEYS {
                assert_eq!(a.matches(key).count(), 2); // one fact, one question
            }
            assert_eq!(a.replacen("Jetty = 641", "Jetty = 285", 1), b);
            assert!(!b.contains("Jetty = 641"));
            assert_ne!(a, b);
        }
    }

    #[test]
    #[ignore = "needs QWEN_TEST_GGUF; CPU only"]
    fn follow_up_uses_the_rendered_transcript_in_both_directions() -> Result<()> {
        let tok = tokenizer(&std::env::var("QWEN_TEST_GGUF")?)?;
        for reverse in [false, true] {
            let original = build(&tok, 160_000, reverse)?;
            let f = follow_up(&tok, &original, reverse)?;
            let (old, new) = if reverse {
                ("285", "641")
            } else {
                ("641", "285")
            };
            assert_eq!(f["assistant"], format!("739 {old} 823"));
            let user = f["user"].as_str().unwrap();
            assert!(user.contains(&format!("Jetty = {new}")) && !user.contains(old));
            let raw = json!([{"role":"user","content":original.text},
                {"role":"assistant","content":f["assistant"]},{"role":"user","content":user}]);
            let rich = serve::qwen4_chat::parse_rich_messages(None, &raw);
            let ids =
                serve::qwen4_chat::render_qwen4_tokens(&tok, &rich, None, None, Some("none"))?.0;
            assert_eq!(f["size"], ids.len());
            assert_eq!(f["shared"], common(&ids, &original.ids));
            let end = f["assistantEnd"]
                .as_u64()
                .context("missing assistant boundary")? as usize;
            let mut through_answer = original.ids.clone();
            through_answer.extend(tok.encode_ordinary(f["assistant"].as_str().unwrap())?);
            assert_eq!(end, through_answer.len());
            assert!(end < ids.len() && ids.starts_with(&through_answer));
            assert!(ids.len() > original.ids.len());
            assert!(common(&ids, &original.ids) >= original.positions[2]);
        }
        Ok(())
    }

    #[test]
    #[ignore = "needs QWEN_TEST_GGUF; CPU only"]
    fn counts_on_real_vocabulary() -> Result<()> {
        let tok = tokenizer(&std::env::var("QWEN_TEST_GGUF")?)?;
        for size in [
            120_000, 121_000, 140_000, 160_000, 200_000, 225_000, 250_000, 275_000, 375_000,
            450_000, 500_000,
        ] {
            let a = build(&tok, size, false)?;
            let b = build(&tok, size, true)?;
            for case in [&a, &b] {
                let raw = json!([{"role":"user","content":case.text}]);
                let rich = serve::qwen4_chat::parse_rich_messages(None, &raw);
                let (actual, _, _) = serve::qwen4_chat::render_qwen4_tokens_with_hints(
                    &tok,
                    &rich,
                    None,
                    None,
                    Some("none"),
                    true,
                )?;
                assert_eq!(actual.len(), size, "HTTP Qwen4 chat path");
                assert!(actual == case.ids, "not the same IDs the server will read");
            }
            assert_eq!(a.ids.len(), size);
            assert_eq!(b.ids.len(), size);
            assert_eq!(a.positions, b.positions);
            let shared = common(&a.ids, &b.ids);
            assert!(shared >= a.positions[1] && shared < a.positions[1] + 12);
            for (pos, percent) in a.positions.iter().zip([5, 50, 95]) {
                assert!(pos.abs_diff(size * percent / 100) < size / 100);
            }
        }
        Ok(())
    }
}
