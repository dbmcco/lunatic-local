//! Local Metal probe: do two different synthetic images encode to different vision embeddings?
//! Run: MMPROJ=<path> IMG_L=<png> IMG_R=<png> cargo test -p model --test vision_metal_probe -- --nocapture
use model::vision::VisionEncoder;
use std::path::Path;

fn sums(e: &model::vision::EncodedImage) -> (usize, f64, f64, u64) {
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
fn two_different_images_encode_to_different_embeddings() {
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
    let (na, la, ma, ha) = sums(&a);
    let na = a.n_tokens;
    let (_nb, lb, mb, hb) = sums(&b);
    let nb = b.n_tokens;
    println!("left  n_tokens={na} grid={}x{} norm={la:.4} max|v|={ma:.4} hash={ha:016x} enc_ms={:.1}", a.nx, a.ny, a.encode_ms);
    println!("right n_tokens={nb} grid={}x{} norm={lb:.4} max|v|={mb:.4} hash={hb:016x} enc_ms={:.1}", b.nx, b.ny, b.encode_ms);
    assert_eq!(na, 576, "a 768-square image must be 576 tokens");
    assert!(la.is_finite() && la > 0.0, "left embeddings are not a finite non-zero field");
    assert!(lb.is_finite() && lb > 0.0, "right embeddings are not a finite non-zero field");
    assert_ne!(ha, hb, "mirrored pixels produced the same vision embedding: the encoder is not seeing the image");
}
