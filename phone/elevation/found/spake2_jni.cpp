// found: clean-meridian@5cc46d7 apps/core/android/elevation/src/main/cpp/spake2_jni.cpp, whole file (lines 1-72)
// SPDX-License-Identifier: Apache-2.0
// Thin JNI binding over BoringSSL's SPAKE2 (the same implementation adbd uses
// for "Pair device with pairing code"). Keeps the pairing path free of LGPL code.
#include <jni.h>
#include <openssl/curve25519.h>
#include <openssl/mem.h>

#include <cstdint>

namespace {

SPAKE2_CTX *ctxFrom(jlong handle) { return reinterpret_cast<SPAKE2_CTX *>(handle); }

}  // namespace

extern "C" {

JNIEXPORT jlong JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeNew(
        JNIEnv *env, jclass, jint role, jbyteArray myName, jbyteArray theirName) {
    jsize myLen = env->GetArrayLength(myName);
    jsize theirLen = env->GetArrayLength(theirName);
    jbyte *my = env->GetByteArrayElements(myName, nullptr);
    jbyte *their = env->GetByteArrayElements(theirName, nullptr);
    SPAKE2_CTX *ctx = SPAKE2_CTX_new(role == 0 ? spake2_role_alice : spake2_role_bob,
                                     reinterpret_cast<const uint8_t *>(my), static_cast<size_t>(myLen),
                                     reinterpret_cast<const uint8_t *>(their), static_cast<size_t>(theirLen));
    env->ReleaseByteArrayElements(myName, my, JNI_ABORT);
    env->ReleaseByteArrayElements(theirName, their, JNI_ABORT);
    return reinterpret_cast<jlong>(ctx);
}

JNIEXPORT jbyteArray JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeGenerateMessage(
        JNIEnv *env, jclass, jlong handle, jbyteArray password) {
    uint8_t out[SPAKE2_MAX_MSG_SIZE];
    size_t outLen = 0;
    jsize pwLen = env->GetArrayLength(password);
    jbyte *pw = env->GetByteArrayElements(password, nullptr);
    int ok = SPAKE2_generate_msg(ctxFrom(handle), out, &outLen, sizeof(out),
                                 reinterpret_cast<const uint8_t *>(pw), static_cast<size_t>(pwLen));
    env->ReleaseByteArrayElements(password, pw, JNI_ABORT);
    if (!ok) return nullptr;
    jbyteArray result = env->NewByteArray(static_cast<jsize>(outLen));
    env->SetByteArrayRegion(result, 0, static_cast<jsize>(outLen), reinterpret_cast<jbyte *>(out));
    return result;
}

JNIEXPORT jbyteArray JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeProcessMessage(
        JNIEnv *env, jclass, jlong handle, jbyteArray theirMsg) {
    uint8_t key[SPAKE2_MAX_KEY_SIZE];
    size_t keyLen = 0;
    jsize msgLen = env->GetArrayLength(theirMsg);
    jbyte *msg = env->GetByteArrayElements(theirMsg, nullptr);
    int ok = SPAKE2_process_msg(ctxFrom(handle), key, &keyLen, sizeof(key),
                                reinterpret_cast<const uint8_t *>(msg), static_cast<size_t>(msgLen));
    env->ReleaseByteArrayElements(theirMsg, msg, JNI_ABORT);
    if (!ok) return nullptr;
    jbyteArray result = env->NewByteArray(static_cast<jsize>(keyLen));
    env->SetByteArrayRegion(result, 0, static_cast<jsize>(keyLen), reinterpret_cast<jbyte *>(key));
    OPENSSL_cleanse(key, sizeof(key));
    return result;
}

JNIEXPORT void JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeFree(JNIEnv *, jclass, jlong handle) {
    SPAKE2_CTX_free(ctxFrom(handle));
}

}  // extern "C"
