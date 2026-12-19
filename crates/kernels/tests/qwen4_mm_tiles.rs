//! Parity of the Qwen4 prefill GEMM across N-tile boundaries (N > BN = 64 tokens).

use kernels::qwen4::*;
use quant::{dequant_row, segments, Canonical, STREAM_CODES};
use vk::{Gpu, Item};

fn make_synth_tensor(canon: Canonical, rows: usize, k: usize) -> (Vec<u8>, Vec<u8>, Vec<f32>) {
    let be = canon.block_elems() as usize;
    let bb = canon.block_bytes() as usize;
    let nb = k / be;
    let mut raw = vec![0u8; rows * nb * bb];
    for r in 0..rows {
        for b in 0..nb {
            let off = (r * nb + b) * bb;
            match canon {
                Canonical::F32 => {
                    let v = (((r * 31 + b * 17) % 100) as f32 - 50.0) * 0.01;
                    raw[off..off + 4].copy_from_slice(&v.to_le_bytes());
                }
                Canonical::Bf16 => {
                    let v = (((r * 31 + b * 17) % 100) as f32 - 50.0) * 0.01;
                    let bits = (v.to_bits() >> 16) as u16;
                    raw[off..off + 2].copy_from_slice(&bits.to_le_bytes());
                }
                Canonical::Q8 => {
                    let d = half::f16::from_f32(0.01 + 0.002 * ((r + b) % 5) as f32).to_le_bytes();
                    raw[off..off + 2].copy_from_slice(&d);
                    for j in 2..bb {
                        raw[off + j] = (((r * 13 + b * 7 + j * 11) % 200) as i32 - 100) as i8 as u8;
                    }
                }
                Canonical::Q4K | Canonical::Q5K => {
                    let d = half::f16::from_f32(0.02 + 0.003 * ((r + b) % 5) as f32).to_le_bytes();
                    let dm = half::f16::from_f32(0.01 + 0.002 * ((r + 2 * b) % 3) as f32).to_le_bytes();
                    raw[off..off + 2].copy_from_slice(&d);
                    raw[off + 2..off + 4].copy_from_slice(&dm);
                    for j in 4..bb {
                        raw[off + j] = ((r * 37 + b * 17 + j * 13) & 0xFF) as u8;
                    }
                }
                Canonical::Q6K => {
                    for j in 0..bb - 2 {
                        raw[off + j] = ((r * 29 + b * 19 + j * 7) & 0xFF) as u8;
                    }
                    let d = half::f16::from_f32(0.01 + 0.002 * ((r + b) % 5) as f32).to_le_bytes();
                    raw[off + 208..off + 210].copy_from_slice(&d);
                }
                Canonical::Iq4Xs => {
                    let d = half::f16::from_f32(0.005 + 0.001 * ((r + b) % 5) as f32).to_le_bytes();
                    raw[off..off + 2].copy_from_slice(&d);
                    for j in 2..bb {
                        raw[off + j] = ((r * 41 + b * 23 + j * 13) & 0xFF) as u8;
                    }
                }
                _ => unreachable!(),
            }
        }
    }
    let mut codes = Vec::new();
    let mut params = Vec::new();
    for blk in raw.chunks_exact(bb) {
        for &(s, st, ln) in segments(canon) {
            let seg = &blk[st as usize..(st + ln) as usize];
            if s == STREAM_CODES { codes.extend_from_slice(seg); } else { params.extend_from_slice(seg); }
        }
    }
    let mut f32_w = vec![0.0f32; rows * k];
    for r in 0..rows {
        dequant_row(canon, &raw[r * nb * bb..(r + 1) * nb * bb], &mut f32_w[r * k..(r + 1) * k]);
    }
    (codes, params, f32_w)
}


/// Fused HC_UP_MIX (OUT_MODE=2) as the Qwen4 prefill dispatches it (`64x64`, `hc = 4`), for token
/// counts that need one (`N <= 64`) and more than one (`N > 64`) N-tile.
fn hc_up_mix_max_err(gpu: &Gpu, canon: Canonical, fmt: u32, n: usize) -> f32 {
    let (hc, n_embd, k) = (4usize, 128usize, 256usize);
    let (codes, params, w_f32) = make_synth_tensor(canon, hc * n_embd, k);
    let lo: Vec<f32> = (0..n * k).map(|i| ((i as f32) * 0.023).sin() * 0.3).collect();
    let lo_f16: Vec<u16> = lo.iter().map(|&v| half::f16::from_f32(v).to_bits()).collect();
    let xn: Vec<f32> = (0..n * hc * n_embd).map(|i| ((i as f32) * 0.017).cos()).collect();
    let xn_f16: Vec<u16> = xn.iter().map(|&v| half::f16::from_f32(v).to_bits()).collect();

    let bc = gpu.alloc(codes.len().next_multiple_of(4) as u64).unwrap();
    gpu.write_buf(&bc, &codes).unwrap();
    let mut ppad = params.clone();
    ppad.resize(ppad.len().next_multiple_of(4).max(4), 0);
    let bp = gpu.alloc(ppad.len() as u64).unwrap();
    gpu.write_buf(&bp, &ppad).unwrap();
    let bx = gpu.alloc((lo_f16.len() * 2) as u64).unwrap();
    gpu.write_buf(&bx, bytemuck::cast_slice(&lo_f16)).unwrap();
    let bxn = gpu.alloc((xn_f16.len() * 2) as u64).unwrap();
    gpu.write_buf(&bxn, bytemuck::cast_slice(&xn_f16)).unwrap();
    let by32 = gpu.alloc((n * n_embd * 4) as u64).unwrap();
    let by16 = gpu.alloc((n * n_embd * 2) as u64).unwrap();

    let p = pipe_q4_mm(gpu, fmt, true, 2, 64, 64, &bc, &bp, &bx, &by32, &bxn, &by16).unwrap();
    let pc = PcQ4Mm { m: n_embd as u32, n: n as u32, k: k as u32, split_k: 1, hc: hc as u32 };
    gpu.run_items(&[Item::Dispatch3(&p, bytemuck::bytes_of(&pc), (n_embd as u32).div_ceil(64), (n as u32).div_ceil(64), 1, false)], 1).unwrap();
    let mut got = vec![0.0f32; n * n_embd];
    gpu.read_buf(&by32, bytemuck::cast_slice_mut(&mut got)).unwrap();
    let mut max_d = 0.0f32;
    for t in 0..n {
        for c in 0..n_embd {
            let mut acc = 0.0f32;
            for s in 0..hc {
                let row = s * n_embd + c;
                let g: f32 = (0..k).map(|j| w_f32[row * k + j] * lo[t * k + j]).sum();
                acc += xn[(t * hc + s) * n_embd + c] / (1.0 + (-g).exp());
            }
            max_d = max_d.max((got[t * n_embd + c] - acc / hc as f32).abs());
        }
    }
    max_d
}

/// Plain GEMM (OUT_MODE=0, `64x64`) at the same token counts.
fn gemm_max_l1_rel(gpu: &Gpu, canon: Canonical, fmt: u32, n: usize) -> f32 {
    let (m, k) = (128usize, 512usize);
    let (codes, params, w_f32) = make_synth_tensor(canon, m, k);
    let x: Vec<f32> = (0..n * k).map(|i| ((i as f32) * 0.013).sin() * 0.5).collect();
    let x_f16: Vec<u16> = x.iter().map(|&v| half::f16::from_f32(v).to_bits()).collect();
    let dummy = gpu.alloc(16).unwrap();
    let bc = gpu.alloc(codes.len().next_multiple_of(4) as u64).unwrap();
    gpu.write_buf(&bc, &codes).unwrap();
    let mut ppad = params.clone();
    ppad.resize(ppad.len().next_multiple_of(4).max(4), 0);
    let bp = gpu.alloc(ppad.len() as u64).unwrap();
    gpu.write_buf(&bp, &ppad).unwrap();
    let bx = gpu.alloc((x_f16.len() * 2) as u64).unwrap();
    gpu.write_buf(&bx, bytemuck::cast_slice(&x_f16)).unwrap();
    let by = gpu.alloc((n * m * 4) as u64).unwrap();
    let p = pipe_q4_mm(gpu, fmt, true, 0, 64, 64, &bc, &bp, &bx, &by, &dummy, &dummy).unwrap();
    let pc = PcQ4Mm { m: m as u32, n: n as u32, k: k as u32, split_k: 1, hc: 1 };
    gpu.run_items(&[Item::Dispatch3(&p, bytemuck::bytes_of(&pc), (m as u32).div_ceil(64), (n as u32).div_ceil(64), 1, false)], 1).unwrap();
    let mut got = vec![0.0f32; n * m];
    gpu.read_buf(&by, bytemuck::cast_slice_mut(&mut got)).unwrap();
    let mut worst = 0.0f32;
    for t in 0..n {
        for r in 0..m {
            let (mut ref_v, mut l1) = (0.0f32, 0.0f32);
            for j in 0..k {
                let pv = w_f32[r * k + j] * x[t * k + j];
                ref_v += pv;
                l1 += pv.abs();
            }
            worst = worst.max((got[t * m + r] - ref_v).abs() / l1.max(1.0));
        }
    }
    worst
}

#[test]
fn qwen4_mm_parity_across_n_tiles() {
    let gpu = match Gpu::new() {
        Ok(g) if g.coopmat.supported => g,
        _ => return,
    };
    let mut fails = Vec::new();
    for (canon, fmt) in [(Canonical::Q8, Q4_MM_Q8), (Canonical::Q6K, Q4_MM_Q6K), (Canonical::Q4K, Q4_MM_Q4K), (Canonical::Bf16, Q4_MM_BF16)] {
        for n in [64usize, 65, 70, 128] {
            let e2 = hc_up_mix_max_err(&gpu, canon, fmt, n);
            let e0 = gemm_max_l1_rel(&gpu, canon, fmt, n);
            eprintln!("{canon:?} N={n:3}: HC_UP_MIX max_abs={e2:.5}  GEMM max_l1_rel={e0:.6}");
            if !(e2 < 5e-3) { fails.push(format!("{canon:?} HC_UP_MIX N={n}: {e2}")); }
            if !(e0 < 2e-3) { fails.push(format!("{canon:?} GEMM N={n}: {e0}")); }
        }
    }
    assert!(fails.is_empty(), "parity failures: {fails:#?}");
}
