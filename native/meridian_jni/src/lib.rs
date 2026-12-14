//! The JNI bridge of Meridian's Rust core, for the Java class meridian.kernel.rust.RustCore.
//!
//! The API is small and typed by JSON: each call takes an op name and a JSON object and returns a JSON object. A bad
//! input throws IllegalArgumentException with the same message the Java threw; anything else (a JNI failure, a panic)
//! throws IllegalStateException. Nothing unwinds across the boundary: every entry point runs inside catch_unwind.
//! Learners live in a registry keyed by a handle (no raw pointers cross to Java, so a stale or doubled close is an
//! error, never memory corruption).
//! The only unsafe item is #[no_mangle], which exports each entry point under its JNI name.
#![deny(unsafe_code)]

pub mod api;

use jni::objects::{JClass, JString};
use jni::sys::{jlong, jstring};
use jni::JNIEnv;
use std::panic::{catch_unwind, AssertUnwindSafe};

/// Why a call failed: the caller's input (IllegalArgumentException) or the bridge itself (IllegalStateException).
#[derive(Debug)]
pub enum Error {
    Input(String),
    Bridge(String),
}
impl From<jni::errors::Error> for Error {
    fn from(e: jni::errors::Error) -> Self {
        Error::Bridge(format!("JNI: {e}"))
    }
}

fn run<T>(env: &mut JNIEnv, fallback: T, f: impl FnOnce(&mut JNIEnv) -> Result<T, Error>) -> T {
    let out = catch_unwind(AssertUnwindSafe(|| f(env)));
    let (class, msg) = match out {
        Ok(Ok(v)) => return v,
        Ok(Err(Error::Input(m))) => ("java/lang/IllegalArgumentException", m),
        Ok(Err(Error::Bridge(m))) => ("java/lang/IllegalStateException", m),
        Err(p) => (
            "java/lang/IllegalStateException",
            format!(
                "Rust core panicked: {}",
                p.downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| p.downcast_ref::<String>().cloned()).unwrap_or_default()
            ),
        ),
    };
    if !env.exception_check().unwrap_or(true) {
        let _ = env.throw_new(class, msg);
    }
    fallback
}

fn string(env: &mut JNIEnv, s: &JString) -> Result<String, Error> {
    if s.is_null() {
        return Ok(String::new());
    }
    Ok(env.get_string(s)?.into())
}

/// RustCore.learnerOpen(String configJson, String stateJson): a new learner, restored from AuralisStore's state.json when
/// stateJson is not empty; its handle.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "system" fn Java_meridian_kernel_rust_RustCore_learnerOpen<'l>(
    mut env: JNIEnv<'l>,
    _c: JClass<'l>,
    config: JString<'l>,
    state: JString<'l>,
) -> jlong {
    run(&mut env, 0, |env| {
        let (c, s) = (string(env, &config)?, string(env, &state)?);
        api::learner_open(&c, &s)
    })
}

/// RustCore.learnerCall(long handle, String op, String argsJson): one call on a learner (api::learner_call).
#[allow(unsafe_code)]
#[no_mangle]
pub extern "system" fn Java_meridian_kernel_rust_RustCore_learnerCall<'l>(
    mut env: JNIEnv<'l>,
    _c: JClass<'l>,
    handle: jlong,
    op: JString<'l>,
    args: JString<'l>,
) -> jstring {
    run(&mut env, std::ptr::null_mut(), |env| {
        let (o, a) = (string(env, &op)?, string(env, &args)?);
        let out = api::learner_call(handle, &o, &a)?;
        Ok(env.new_string(out)?.into_raw())
    })
}

/// RustCore.learnerClose(long handle): forgets the learner.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "system" fn Java_meridian_kernel_rust_RustCore_learnerClose<'l>(mut env: JNIEnv<'l>, _c: JClass<'l>, handle: jlong) {
    run(&mut env, (), |_| api::learner_close(handle))
}

/// RustCore.call(String op, String argsJson): a stateless call (api::call): retrieval, ranking, summarise, mind.rank.
#[allow(unsafe_code)]
#[no_mangle]
pub extern "system" fn Java_meridian_kernel_rust_RustCore_call<'l>(mut env: JNIEnv<'l>, _c: JClass<'l>, op: JString<'l>, args: JString<'l>) -> jstring {
    run(&mut env, std::ptr::null_mut(), |env| {
        let (o, a) = (string(env, &op)?, string(env, &args)?);
        let out = api::call(&o, &a)?;
        Ok(env.new_string(out)?.into_raw())
    })
}
