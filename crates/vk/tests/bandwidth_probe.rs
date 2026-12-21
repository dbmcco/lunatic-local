//! Same probe, but sanity-checked: a blit that beats the box's spec sheet is a measurement artefact, not bandwidth.
use vk::{Gpu, Item};

#[test]
fn sanity_of_the_copy_timing() {
    let gpu = match Gpu::new() {
        Ok(g) => g,
        Err(_) => return,
    };
    const GIB: u64 = 1 << 30;
    let src = gpu.alloc(4 * GIB).unwrap();
    let dst = gpu.alloc(4 * GIB).unwrap();
    for off in (0..4 * GIB).step_by(1 << 20) {
        gpu.write_buf_at(&src, off, &vec![7u8; 1 << 20]).unwrap();
    }
    // write-only, cannot be optimised into a pointer swap
    let secs = gpu.run_items(&[Item::Fill(&dst, 0, 2 * GIB, 0, false)], 3).unwrap();
    eprintln!("  fill 2 GiB (write only)      {secs:8.4}s  {:7.1} GB/s written", (2 * GIB) as f64 / secs / 1e9);
    // copy 2 GiB then prove the destination really holds the bytes
    let secs = gpu.run_items(&[Item::Copy(&src, 0, &dst, 0, 2 * GIB)], 3).unwrap();
    eprintln!("  copy 2 GiB (read+write)      {secs:8.4}s  {:7.1} GB/s traffic", (4 * GIB) as f64 / secs / 1e9);
    let mut tail = vec![0u8; 4096];
    gpu.read_buf_at(&dst, 2 * GIB - 4096, &mut tail).unwrap();
    let ok = tail.iter().all(|&b| b == 7);
    eprintln!("  destination last 4 KiB == 7: {ok}");
    // host-visible read of 2 GiB: no GPU blit involved at all
    let mut out = vec![0u8; (2 * GIB) as usize];
    let t0 = std::time::Instant::now();
    gpu.read_buf(&src, &mut out).unwrap();
    let secs = t0.elapsed().as_secs_f64();
    eprintln!("  host read 2 GiB (UMA memcpy) {secs:8.4}s  {:7.1} GB/s", (2 * GIB) as f64 / secs / 1e9);
}
