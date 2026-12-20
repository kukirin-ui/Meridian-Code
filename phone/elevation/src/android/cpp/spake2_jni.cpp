// SPDX-License-Identifier: GPL-3.0-or-later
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
    if (myName == nullptr || theirName == nullptr) return 0;
    jsize myLen = env->GetArrayLength(myName);
    jsize theirLen = env->GetArrayLength(theirName);
    jbyte *my = env->GetByteArrayElements(myName, nullptr);
    if (my == nullptr) return 0;
    jbyte *their = env->GetByteArrayElements(theirName, nullptr);
    if (their == nullptr) {
        env->ReleaseByteArrayElements(myName, my, JNI_ABORT);
        return 0;
    }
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
    uint8_t out[SPAKE2_MAX_MSG_SIZE] = {};
    size_t outLen = 0;
    if (handle == 0 || password == nullptr) return nullptr;
    jsize pwLen = env->GetArrayLength(password);
    jbyte *pw = env->GetByteArrayElements(password, nullptr);
    if (pw == nullptr) return nullptr;
    int ok = SPAKE2_generate_msg(ctxFrom(handle), out, &outLen, sizeof(out),
                                 reinterpret_cast<const uint8_t *>(pw), static_cast<size_t>(pwLen));
    OPENSSL_cleanse(pw, static_cast<size_t>(pwLen));
    env->ReleaseByteArrayElements(password, pw, JNI_ABORT);
    if (!ok) {
        OPENSSL_cleanse(out, sizeof(out));
        return nullptr;
    }
    jbyteArray result = env->NewByteArray(static_cast<jsize>(outLen));
    if (result != nullptr) {
        env->SetByteArrayRegion(result, 0, static_cast<jsize>(outLen), reinterpret_cast<jbyte *>(out));
    }
    OPENSSL_cleanse(out, sizeof(out));
    return result;
}

JNIEXPORT jbyteArray JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeProcessMessage(
        JNIEnv *env, jclass, jlong handle, jbyteArray theirMsg) {
    uint8_t key[SPAKE2_MAX_KEY_SIZE] = {};
    size_t keyLen = 0;
    if (handle == 0 || theirMsg == nullptr) return nullptr;
    jsize msgLen = env->GetArrayLength(theirMsg);
    jbyte *msg = env->GetByteArrayElements(theirMsg, nullptr);
    if (msg == nullptr) return nullptr;
    int ok = SPAKE2_process_msg(ctxFrom(handle), key, &keyLen, sizeof(key),
                                reinterpret_cast<const uint8_t *>(msg), static_cast<size_t>(msgLen));
    OPENSSL_cleanse(msg, static_cast<size_t>(msgLen));
    env->ReleaseByteArrayElements(theirMsg, msg, JNI_ABORT);
    if (!ok) {
        OPENSSL_cleanse(key, sizeof(key));
        return nullptr;
    }
    jbyteArray result = env->NewByteArray(static_cast<jsize>(keyLen));
    if (result != nullptr) {
        env->SetByteArrayRegion(result, 0, static_cast<jsize>(keyLen), reinterpret_cast<jbyte *>(key));
    }
    OPENSSL_cleanse(key, sizeof(key));
    return result;
}

JNIEXPORT void JNICALL
Java_com_meridian_core_elevation_crypto_Spake2Context_nativeFree(JNIEnv *, jclass, jlong handle) {
    if (handle != 0) SPAKE2_CTX_free(ctxFrom(handle));
}

}  // extern "C"
