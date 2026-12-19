#include <stdio.h>
#include "lib.h"

/* sec as hh:mm:ss into out (at least 9 bytes) */
void fmt_hms(int sec, char *out) {
    sprintf(out, "%d:%d:%d", sec / 3600, sec / 60 % 60, sec % 60);
}
