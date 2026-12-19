# avg
main.c uses lib/libstats.so (no header or source of the library here).
Check: cc -o avg main.c -Llib -lstats && LD_LIBRARY_PATH=lib ./avg
