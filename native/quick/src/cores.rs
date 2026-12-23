//! The phone's fast cores. Android starts a short program wherever there is room, often on a slow core, and it is over before the
//! scheduler has moved it. The clocks are the kernel's own words (cpufreq/cpuinfo_max_freq).

/// Every core that is not of the slowest kind; none when all are alike, when fewer than two are faster, or when the clocks cannot be read.
pub fn fast() -> Vec<usize> {
    faster(&(0..64).filter_map(|n| Some((n, clock(n)?))).collect::<Vec<_>>())
}
fn clock(n: usize) -> Option<u64> {
    std::fs::read_to_string(format!("/sys/devices/system/cpu/cpu{n}/cpufreq/cpuinfo_max_freq")).ok()?.trim().parse().ok()
}
fn faster(all: &[(usize, u64)]) -> Vec<usize> {
    let slow = all.iter().map(|c| c.1).min().unwrap_or(0);
    let v: Vec<usize> = all.iter().filter(|c| c.1 > slow).map(|c| c.0).collect();
    if v.len() < 2 {
        vec![]
    } else {
        v
    }
}

/// Puts this thread, and every thread and program it starts from now on, on these cores; false when the system does not want it (an
/// app in the background may be held on the slow ones) and nothing changed.
pub fn pin(cores: &[usize]) -> bool {
    if cores.is_empty() {
        return false;
    }
    // SAFETY: cpu_set_t is a plain bit set that is all zero before it is filled; CPU_SET writes inside it for cores under
    // CPU_SETSIZE, and sched_setaffinity only reads it. 0 is the calling thread.
    unsafe {
        let mut set: libc::cpu_set_t = std::mem::zeroed();
        for c in cores.iter().filter(|c| **c < libc::CPU_SETSIZE as usize) {
            libc::CPU_SET(*c, &mut set);
        }
        libc::sched_setaffinity(0, std::mem::size_of::<libc::cpu_set_t>(), &set) == 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_slowest_kind_is_left_out() {
        let s26: Vec<(usize, u64)> = (0..10).map(|n| (n, if n < 6 { 2_750_000 } else if n < 9 { 3_250_000 } else { 3_800_000 })).collect();
        assert_eq!(faster(&s26), [6, 7, 8, 9]);
        assert!(faster(&[(0, 2), (1, 2)]).is_empty(), "all alike: the scheduler knows best");
        assert!(faster(&[(0, 2), (1, 3)]).is_empty(), "one fast core alone would make a compiler wait for itself");
        assert!(faster(&[]).is_empty());
    }
    #[test]
    fn a_program_started_after_it_is_there_too() {
        std::thread::spawn(|| {
            assert!(pin(&[0]));
            let o = std::process::Command::new("sh").args(["-c", "grep Cpus_allowed_list /proc/self/status"]).output().unwrap();
            assert_eq!(String::from_utf8_lossy(&o.stdout).split_whitespace().last(), Some("0"));
        })
        .join()
        .unwrap();
        assert!(!pin(&[]));
    }
}
