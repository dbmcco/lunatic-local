//! Metal vision probes, 16 Dec 2026. Two facts, kept apart on purpose.
//!
//! 1. `f16_gemm_matches_the_reference` (in the lib): the shared F16 GEMM is exact on this GPU at the vision shape.
//! 2. `image_embeddings_are_finite` (here, #[ignore]d): the encoder is not. It returns 576x2048 rows that are all NaN
//!    from index 0, identical for different images, while a numpy reference over the same weights and the same packed
//!    patches is finite (absmax 7.38). Run it with:
//!      MMPROJ=... IMG_L=... IMG_R=... cargo test -p model --release --test vision_metal_probe -- --ignored --nocapture
//!    This is the open bug: not the projector, not the tokeniser, not the chat template. It is inside the Metal
//!    vision encode, and the kernel and the data have both been ruled out.
use model::vision::VisionEncoder;
use std::path::Path;

fn stats(e: &model::vision::EncodedImage) -> (usize, f64, f64, u64) {
    let n = e.embds.len();
    let mut l2 = 0.0f64;
    let mut maxabs = 0.0f64;
    let mut h: u64 = 1469598103934665603;
    for (i, v) in e.embds.iter().enumerate() {
        let x = *v as f64;
        l2 += x * x;
        if x.abs() > maxabs { maxabs = x.abs(); }
        if x.is_nan() || x.is_infinite() {
            println!("non-finite at {i}");
            break;
        }
        if i % 4096 == 0 {
            h ^= v.to_bits() as u64;
            h = h.wrapping_mul(1099511628211);
        }
    }
    (n, l2.sqrt(), maxabs, h)
}

#[test]
#[ignore = "known failing: the Metal vision encode returns NaN embeddings (16 Dec)"]
fn image_embeddings_are_finite() {
    let Ok(mmproj) = std::env::var("MMPROJ") else {
        eprintln!("MMPROJ unset: skipping the probe");
        return;
    };
    let (Ok(l), Ok(r)) = (std::env::var("IMG_L"), std::env::var("IMG_R")) else {
        eprintln!("IMG_L/IMG_R unset: skipping the probe");
        return;
    };
    let gpu = vk::Gpu::new().expect("metal device");
    let enc = VisionEncoder::open(Path::new(&mmproj), &gpu).expect("open mmproj");
    let a = enc.encode_image_bytes(&gpu, &std::fs::read(&l).expect("read left")).expect("encode left");
    let b = enc.encode_image_bytes(&gpu, &std::fs::read(&r).expect("read right")).expect("encode right");
    let (na, la, ma, ha) = stats(&a);
    let (nb, lb, mb, hb) = stats(&b);
    println!("left  n_tokens={na} grid={}x{} norm={la:.4} max|v|={ma:.4} hash={ha:016x} enc_ms={:.1}", a.nx, a.ny, a.encode_ms);
    println!("right n_tokens={nb} grid={}x{} norm={lb:.4} max|v|={mb:.4} hash={hb:016x} enc_ms={:.1}", b.nx, b.ny, b.encode_ms);
    assert_eq!(a.n_tokens, 576, "a 768-square image must be 576 tokens");
    assert!(la.is_finite() && la > 0.0, "left embeddings are not a finite non-zero field");
    assert!(lb.is_finite() && lb > 0.0, "right embeddings are not a finite non-zero field");
    assert_ne!(ha, hb, "mirrored pixels produced the same vision embedding: the encoder is not seeing the image");
}
