# Core · Translator native library (libmeridian_lang.so): Mozilla's Bergamot inference engine from mozilla/translations
# (inference/, pinned in lang/translate/src/android/cpp/build.sh) plus meridian_lang.cpp, the three JNI calls Core uses.
# Built by lang/translate/src/android/cpp/build.sh: in CI for Android arm64-v8a with the NDK, or on a PC for a local check.
cmake_minimum_required(VERSION 3.16)
project(meridian_lang CXX C)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)   # the engine's static libraries go into one shared library

if(NOT INFERENCE_DIR)
  message(FATAL_ERROR "set INFERENCE_DIR to mozilla/translations/inference")
endif()

# the engine as a library only: no tools, tests, Python, CUDA, MKL or FBGEMM
set(COMPILE_TESTS OFF CACHE BOOL "" FORCE)
set(COMPILE_UNIT_TESTS OFF CACHE BOOL "" FORCE)
set(COMPILE_PYTHON OFF CACHE BOOL "" FORCE)
set(COMPILE_CUDA OFF CACHE BOOL "" FORCE)
set(COMPILE_CPU ON CACHE BOOL "" FORCE)
set(USE_MKL OFF CACHE BOOL "" FORCE)
set(USE_FBGEMM OFF CACHE BOOL "" FORCE)
set(USE_DOXYGEN OFF CACHE BOOL "" FORCE)
set(USE_NCCL OFF CACHE BOOL "" FORCE)
set(USE_SENTENCEPIECE ON CACHE BOOL "" FORCE)
set(SSPLIT_COMPILE_LIBRARY_ONLY ON CACHE BOOL "" FORCE)
set(SSPLIT_USE_INTERNAL_PCRE2 ON CACHE BOOL "" FORCE)
set(GIT_SUBMODULE OFF CACHE BOOL "" FORCE)

add_subdirectory(${INFERENCE_DIR} inference EXCLUDE_FROM_ALL)

add_library(meridian_lang SHARED meridian_lang.cpp)
target_link_libraries(meridian_lang PRIVATE bergamot-translator-source)
# the engine sets its include folders per directory, not on its target: take the ones its own library is built with
get_target_property(ENGINE_INCLUDES bergamot-translator-source INCLUDE_DIRECTORIES)
target_include_directories(meridian_lang PRIVATE ${ENGINE_INCLUDES} ${INFERENCE_DIR})
if(NOT ANDROID)
  find_package(JNI REQUIRED)   # the NDK has jni.h itself; a local check takes it from the JDK
  target_include_directories(meridian_lang PRIVATE ${JNI_INCLUDE_DIRS})
endif()
# On ARM Marian sets ARM, FMA, SSE and -flax-vector-conversions for its own folder only (simd_utils, its NEON math);
# Bergamot's own sources and this file include the same headers, so they need the same.
if(CMAKE_SYSTEM_PROCESSOR MATCHES "aarch64|arm")
  foreach(t bergamot-translator-source meridian_lang)
    target_compile_definitions(${t} PRIVATE ARM FMA SSE)
    target_compile_options(${t} PRIVATE -flax-vector-conversions)
  endforeach()
endif()
if(ANDROID)
  target_link_libraries(meridian_lang PRIVATE log)
  # keep only the three JNI calls visible; everything else stays inside the library
  # Android 15/16 16 KB ELF alignment (developer.android.com/guide/practices/page-sizes)
  target_link_options(meridian_lang PRIVATE "-Wl,--gc-sections" "-Wl,--exclude-libs,ALL"
    "-Wl,-z,max-page-size=16384" "-Wl,-z,common-page-size=16384")
endif()
