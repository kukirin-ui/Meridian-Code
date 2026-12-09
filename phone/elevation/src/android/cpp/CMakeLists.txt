# SPDX-License-Identifier: Apache-2.0
cmake_minimum_required(VERSION 3.22.1)
project(meridian_spake2 C CXX)

find_package(boringssl REQUIRED CONFIG)

add_library(meridian_spake2 SHARED spake2_jni.cpp)
target_compile_options(meridian_spake2 PRIVATE
    -Wall -Wextra -fvisibility=hidden -fno-exceptions -fno-rtti -Os)
target_link_options(meridian_spake2 PRIVATE
    -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,-z,max-page-size=16384)
target_link_libraries(meridian_spake2 boringssl::crypto_static log)
