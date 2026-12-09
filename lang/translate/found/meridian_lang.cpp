// found: clean-meridian@5cc46d7 tools/translator/meridian_lang.cpp, whole file (lines 1-111)
// Core · Translator, the native part: Mozilla's Bergamot engine (the one inside Firefox Translations) behind three JNI
// calls for com.meridian.core.lang.Bergamot. It runs only in Core's ":lang" process, so a fault in the engine can never
// take Core itself down. Models come from Mozilla's firefox-translations-models, checked and unpacked by LangPack.java.
//
//   long   load(String config)       a model from a YAML config (paths to model, vocab, shortlist); throws on a bad one
//   byte[] translate(long, byte[])   plain UTF-8 text in and out; throws on an engine error
//   void   free(long)
#include <jni.h>

#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "common/logging.h"
#include "translator/parser.h"
#include "translator/response_options.h"
#include "translator/service.h"
#include "translator/translation_model.h"

using marian::bergamot::BlockingService;
using marian::bergamot::ResponseOptions;
using marian::bergamot::TranslationModel;

namespace {

std::mutex lock;                           // one translation at a time: the service is not thread-safe
std::unique_ptr<BlockingService> service;  // made with the first model

struct Model {
  std::shared_ptr<TranslationModel> model;
};

std::string str(JNIEnv *env, jstring s) {
  if (s == nullptr) return "";
  const char *c = env->GetStringUTFChars(s, nullptr);
  std::string out(c ? c : "");
  if (c) env->ReleaseStringUTFChars(s, c);
  return out;
}

// Text crosses as UTF-8 bytes both ways: Java's modified UTF-8 (GetStringUTFChars) cannot carry 4-byte characters.
std::string bytes(JNIEnv *env, jbyteArray a) {
  if (a == nullptr) return "";
  jsize n = env->GetArrayLength(a);
  std::string out(static_cast<size_t>(n), '\0');
  if (n) env->GetByteArrayRegion(a, 0, n, reinterpret_cast<jbyte *>(&out[0]));
  return out;
}

jbyteArray toBytes(JNIEnv *env, const std::string &s) {
  jbyteArray out = env->NewByteArray(static_cast<jsize>(s.size()));
  if (out && !s.empty()) env->SetByteArrayRegion(out, 0, static_cast<jsize>(s.size()), reinterpret_cast<const jbyte *>(s.data()));
  return out;
}

void raise(JNIEnv *env, const std::string &why) {
  jclass cls = env->FindClass("java/lang/IllegalStateException");
  if (cls) env->ThrowNew(cls, why.c_str());
}

}  // namespace

extern "C" JNIEXPORT jlong JNICALL Java_com_meridian_core_lang_Bergamot_load(JNIEnv *env, jclass, jstring config) {
  try {
    std::lock_guard<std::mutex> hold(lock);
    marian::setThrowExceptionOnAbort(true);  // Marian's ABORT throws instead of ending the process
    if (!service) {
      BlockingService::Config c;
      c.cacheSize = 0;
      c.logger.level = "off";
      service = std::make_unique<BlockingService>(c);
    }
    auto options = marian::bergamot::parseOptionsFromString(str(env, config), /*validate=*/false);
    auto *m = new Model{std::make_shared<TranslationModel>(options, /*replicas=*/1)};
    return reinterpret_cast<jlong>(m);
  } catch (const std::exception &e) {
    raise(env, std::string("the translation model did not load: ") + e.what());
  } catch (...) {
    raise(env, "the translation model did not load");
  }
  return 0;
}

extern "C" JNIEXPORT jbyteArray JNICALL Java_com_meridian_core_lang_Bergamot_translate(JNIEnv *env, jclass, jlong handle,
                                                                                        jbyteArray text) {
  auto *m = reinterpret_cast<Model *>(handle);
  if (m == nullptr) {
    raise(env, "no translation model");
    return nullptr;
  }
  try {
    std::lock_guard<std::mutex> hold(lock);
    std::vector<std::string> source{bytes(env, text)};
    std::vector<ResponseOptions> options(1);
    options[0].HTML = false;
    auto out = service->translateMultiple(m->model, std::move(source), options);
    return toBytes(env, out.empty() ? std::string() : out[0].getTranslatedText());
  } catch (const std::exception &e) {
    raise(env, std::string("the translation failed: ") + e.what());
  } catch (...) {
    raise(env, "the translation failed");
  }
  return nullptr;
}

extern "C" JNIEXPORT void JNICALL Java_com_meridian_core_lang_Bergamot_free(JNIEnv *, jclass, jlong handle) {
  std::lock_guard<std::mutex> hold(lock);
  delete reinterpret_cast<Model *>(handle);
}
