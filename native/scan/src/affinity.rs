//! CPU affinity detection.
//!
//! This is the only module in the crate allowed to use `unsafe`.
//! It queries `sched_getaffinity` on Linux and Android to count the CPU cores
//! available to this process, and caps worker threads to `cores - 1` (at least 1).

/// Returns the number of worker threads to use: available affinity cores minus one, clamped to >= 1.
pub fn worker_count() -> usize {
    cores().saturating_sub(1).max(1)
}
/// For the few milliseconds of one answer: every core this process may use, eight at most.
pub fn hands() -> usize {
    cores().clamp(1, 8)
}
fn cores() -> usize {
    affinity_cores().or_else(|| std::thread::available_parallelism().ok().map(|n| n.get())).unwrap_or(1)
}

#[cfg(any(target_os = "linux", target_os = "android"))]
fn affinity_cores() -> Option<usize> {
    use std::mem::{size_of, MaybeUninit};

    // SAFETY: `cpu_set_t` is a plain C bitset initialized by `CPU_ZERO` before being
    // passed to `sched_getaffinity` for pid 0 (the calling thread). `CPU_ISSET` only
    // reads bits within `0..CPU_SETSIZE`. No pointers escape and no memory is aliased.
    unsafe {
        let mut set = MaybeUninit::<libc::cpu_set_t>::zeroed().assume_init();
        libc::CPU_ZERO(&mut set);
        let rc = libc::sched_getaffinity(0, size_of::<libc::cpu_set_t>(), &mut set);
        if rc != 0 {
            return None;
        }
        let max_cpus = libc::CPU_SETSIZE as usize;
        let mut count = 0usize;
        for cpu in 0..max_cpus {
            if libc::CPU_ISSET(cpu, &set) {
                count += 1;
            }
        }
        if count > 0 { Some(count) } else { None }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "android")))]
fn affinity_cores() -> Option<usize> {
    None
}
