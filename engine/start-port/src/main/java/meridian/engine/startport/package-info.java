/**
 * engine/start-port: the start itself is script/start.sh (and script/litert-server.py for a LiteRT-LM port). This file
 * makes the station a Gradle project again so that StartPortTest runs: it stopped running when Preset.java moved to
 * engine/port-preset and this folder was left without Java code (the build takes a station only with src/main/java).
 */
package meridian.engine.startport;
