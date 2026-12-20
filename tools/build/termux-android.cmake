# The phone's own toolchain for Meridian's native libraries: CMake run in Termux, where clang runs on Android and builds
# for Android itself (aarch64-linux-android), with the NDK's headers from Termux's ndk-sysroot. No NDK, no second Linux.
#   cmake -DCMAKE_TOOLCHAIN_FILE=tools/build/termux-android.cmake ...
# Used by tools/build/build-spake2.sh and lang/translate/src/android/cpp/build.sh when MERIDIAN_TOOLCHAIN=termux
# (tools/build/phone-kit.sh writes it into ~/meridian-kit/env.sh). CI keeps the NDK's android.toolchain.cmake.
# Each library is checked by tools/build/so_check.py: 16 KB pages, and only Android's own libraries as needs.
set(CMAKE_C_COMPILER clang)
set(CMAKE_CXX_COMPILER clang++)
# the CMakeLists branch on ANDROID, as with the NDK's toolchain; the ABI and the C++ runtime say what the NDK would
set(ANDROID ON CACHE BOOL "" FORCE)
set(ANDROID_ABI arm64-v8a CACHE STRING "" FORCE)
# Termux has libc++ only as libc++_shared.so (from the NDK); the APK carries it next to the libraries that need it
set(ANDROID_STL c++_shared CACHE STRING "" FORCE)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
# the Android version a library is built for, as the NDK's ANDROID_PLATFORM: Termux's clang builds for Android 7 (API 24)
# by default, and a library that uses newer calls (the Translator's engine needs iconv, glob and nl_langinfo, API 26-28)
# says so, as in CI: -DANDROID_PLATFORM=30. The calls are Android's own, found on the phone when the app loads them.
if(NOT ANDROID_PLATFORM)
  set(ANDROID_PLATFORM 26)
endif()
# as the compiler's own target, not in CMAKE_<LANG>_FLAGS: Marian replaces those flags, and the target went with them
set(CMAKE_C_COMPILER_TARGET aarch64-linux-android${ANDROID_PLATFORM})
set(CMAKE_CXX_COMPILER_TARGET aarch64-linux-android${ANDROID_PLATFORM})
# Android 15/16 16 KB pages (developer.android.com/guide/practices/page-sizes), for every shared library built here
set(CMAKE_SHARED_LINKER_FLAGS_INIT "-Wl,-z,max-page-size=16384 -Wl,-z,common-page-size=16384")
# a library inside an APK never looks into Termux for its needs
set(CMAKE_SKIP_RPATH ON)
