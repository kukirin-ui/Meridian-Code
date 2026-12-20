# SPDX-License-Identifier: GPL-3.0-or-later
cmake_minimum_required(VERSION 3.22.1)
project(meridian_spake2 C CXX)

# Gradle prefab provides the package. tools/build/build-spake2.sh passes BORINGSSL_ROOT (the pinned prefab, one ABI).
if(DEFINED BORINGSSL_ROOT)
  add_library(boringssl::crypto_static STATIC IMPORTED)
  set_target_properties(boringssl::crypto_static PROPERTIES
    IMPORTED_LOCATION "${BORINGSSL_ROOT}/libcrypto_static.a"
    INTERFACE_INCLUDE_DIRECTORIES "${BORINGSSL_ROOT}/include")
else()
  find_package(boringssl REQUIRED CONFIG)
endif()

add_library(meridian_spake2 SHARED spake2_jni.cpp)
target_compile_options(meridian_spake2 PRIVATE
    -Wall -Wextra -fvisibility=hidden -fno-exceptions -fno-rtti -Os)
target_link_options(meridian_spake2 PRIVATE
    -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,-z,max-page-size=16384)
target_link_libraries(meridian_spake2 boringssl::crypto_static log)
