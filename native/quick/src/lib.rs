//! A program that is started for one question lives for some tens of milliseconds. On a phone two things cost more than its work:
//! the slow core it is started on, and the shell's helpers around it (printf, base64, head: a fork and an exec each).
//!   cores::pin()     this process, and everything it starts, onto the phone's fast cores
//!   b64              a question as one argument, so no pipe and no helper is needed

pub mod b64;
pub mod cores;
