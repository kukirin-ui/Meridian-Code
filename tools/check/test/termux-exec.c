/* What Termux's termux-exec library and Android's rules do to a program, for tools/check/test/like-termux.sh (Linux only,
   never on a phone):
   - a program or a script's first line that names /bin/x or /usr/bin/x runs $PREFIX/bin/x (termux-exec, LD_PRELOAD). A
     process started with an environment of its own has no LD_PRELOAD, so there those paths stay what Android has;
   - a hard link is refused (Android's SELinux rules for an app's own files). */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>

#define BIN "/data/data/com.termux/files/usr/bin/"

static const char *moved(const char *path, char *buf) {
    const char *name = !strncmp(path, "/bin/", 5) ? path + 5 : !strncmp(path, "/usr/bin/", 9) ? path + 9 : NULL;
    if (!name || snprintf(buf, PATH_MAX, BIN "%s", name) >= PATH_MAX || access(buf, X_OK)) return path;
    return buf;
}

int execve(const char *path, char *const argv[], char *const envp[]) {
    char real[PATH_MAX], head[256], with[PATH_MAX];
    path = moved(path, real);
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    ssize_t n = fd < 0 ? -1 : read(fd, head, sizeof head - 1);
    if (fd >= 0) close(fd);
    if (n > 2 && head[0] == '#' && head[1] == '!' && !access(path, X_OK)) {
        head[n] = 0; head[strcspn(head, "\n")] = 0;
        char *prog = head + 2 + strspn(head + 2, " \t"), *arg = prog + strcspn(prog, " \t");
        if (*arg) { *arg++ = 0; arg += strspn(arg, " \t"); }
        const char *to = moved(prog, with);
        if (to != prog) {
            int argc = 0, k = 0;
            while (argv[argc]) argc++;
            char *more[argc + 4];
            more[k++] = prog;
            if (*arg) more[k++] = arg;
            more[k++] = (char *) path;
            for (int i = 1; i < argc; i++) more[k++] = argv[i];
            more[k] = NULL;
            return (int) syscall(SYS_execve, to, more, envp);
        }
    }
    return (int) syscall(SYS_execve, path, argv, envp);
}

int execvpe(const char *file, char *const argv[], char *const envp[]) {
    if (strchr(file, '/')) return execve(file, argv, envp);
    const char *p = getenv("PATH");
    int err = ENOENT;
    for (p = p ? p : BIN; ; p++) {
        size_t n = strcspn(p, ":");
        char full[PATH_MAX];
        if (snprintf(full, sizeof full, "%.*s%s%s", (int) n, p, n ? "/" : "", file) < PATH_MAX && !access(full, F_OK)) {
            execve(full, argv, envp);
            if (errno != ENOENT) err = errno;
        }
        p += n;
        if (!*p) break;
    }
    errno = err;
    return -1;
}

int execv(const char *path, char *const argv[]) { return execve(path, argv, environ); }
int execvp(const char *file, char *const argv[]) { return execvpe(file, argv, environ); }

int link(const char *a, const char *b) { (void) a; (void) b; errno = EACCES; return -1; }
int linkat(int da, const char *a, int db, const char *b, int f) {
    (void) da; (void) a; (void) db; (void) b; (void) f;
    errno = EACCES; return -1;
}
