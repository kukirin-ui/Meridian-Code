//! Meridian's Learning Kernel, ported from the built Java with the same results bit for bit:
//! - voice: voice/aurora Learning (turn summaries, sessions, promotion to identity, drift, proposals, rollback) and the
//!   state.json format AuralisStore keeps, so a phone's learned profile reads and writes unchanged
//! - difficulty: how hard a message is, before any model sees it (engine/router, new in Rust)
//! - answer: did a model really answer, or does a stronger one take over (engine/router, new in Rust)
//! - bandit: kernel/bandit Arm and Ranker (Beta beliefs with forgetting, Thompson sampling) and library/mind Mind.rank
#![forbid(unsafe_code)]

pub mod answer;
pub mod bandit;
pub mod difficulty;
pub mod state;
pub mod unify;
pub mod voice;
