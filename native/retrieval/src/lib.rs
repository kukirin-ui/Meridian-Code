//! Meridian's Retrieval Engine: the pure parts of the fix library's and the Mind's search, ported from Java with the same
//! results bit for bit. SQLite FTS5 keeps doing the candidate search (bm25); this crate builds what is asked of it and ranks
//! what it returns.
//!
//! - text: kernel/text Text.tokens, simhash, hamming; java.lang.Character tables (unicode_tables, generated from the JDK)
//! - card_search: library/card-search CardSearch (terms, match, score) and the fix search order (library/fixes FixLibrary)
//! - trust: kernel/trust Trust and Env, library/card CardKnowledge.shownTrust, library/mind Mind.afterOutcome
//! - mind: library/mind Mind.query's ranking after the SQL, Mind.ftsQuery, Mind.round; FixLibrary.hits' score
#![forbid(unsafe_code)]

pub mod card_search;
pub mod mind;
pub mod structural;
pub mod text;
pub mod trust;
#[rustfmt::skip]
mod unicode_tables;
