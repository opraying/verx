// A program behind a pseudo-terminal. All answers below zero are -errno.
#if defined(__APPLE__)
#define _DARWIN_C_SOURCE
#else
#define _GNU_SOURCE
#endif
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

extern char **environ;

static int32_t failed(void) { return errno ? -errno : -EIO; }

static struct winsize sized(int32_t cols, int32_t rows) {
  struct winsize ws;
  memset(&ws, 0, sizeof ws);
  ws.ws_col = (unsigned short)(cols > 0 ? cols : 80);
  ws.ws_row = (unsigned short)(rows > 0 ? rows : 24);
  return ws;
}

// The environment with `more` ("NAME=value") in place of what has the same name.
static char **with(char **more, size_t n) {
  size_t have = 0;
  while (environ[have]) have++;
  char **out = calloc(have + n + 1, sizeof *out);
  if (!out) return NULL;
  size_t k = 0;
  for (size_t i = 0; i < have; i++) {
    int again = 0;
    for (size_t j = 0; j < n; j++) {
      const char *eq = strchr(more[j], '=');
      size_t len = eq ? (size_t)(eq - more[j]) + 1 : strlen(more[j]);
      if (strncmp(environ[i], more[j], len) == 0) again = 1;
    }
    if (!again) out[k++] = environ[i];
  }
  for (size_t j = 0; j < n; j++) out[k++] = more[j];
  return out;
}

// `words`: the folder to start in or nothing, the program and its arguments, then the environment, each ended by a zero.
int32_t blood_pty_open(const uint8_t *words, size_t len, int32_t args, int32_t envs, int32_t cols, int32_t rows, int32_t *pid_out) {
  if (len == 0 || words[len - 1] != 0 || args < 1 || envs < 0) return -EINVAL;
  size_t total = 1 + (size_t)args + (size_t)envs;
  // The arguments end with a NULL, so they are apart from the environment.
  char **list = calloc(total + 1, sizeof *list);
  if (!list) return -ENOMEM;
  size_t at = 0;
  for (size_t i = 0; i < total; i++) {
    if (at >= len) { free(list); return -EINVAL; }
    list[i < 1 + (size_t)args ? i : i + 1] = (char *)words + at;
    at += strlen((const char *)words + at) + 1;
  }
  const char *dir = list[0];
  char **argv = list + 1;
  char **env = with(list + 2 + args, (size_t)envs);
  int32_t result = -ENOMEM;
  int fd = -1, told[2] = { -1, -1 };
  if (!env) goto done;

  fd = posix_openpt(O_RDWR | O_NOCTTY);
  if (fd < 0 || grantpt(fd) != 0 || unlockpt(fd) != 0) { result = failed(); goto done; }
  char tty[256];
  const char *name = ptsname(fd);
  if (!name || strlen(name) >= sizeof tty) { result = -ENOTTY; goto done; }
  strcpy(tty, name);
  if (pipe(told) != 0) { result = failed(); goto done; }
  fcntl(fd, F_SETFD, FD_CLOEXEC);
  fcntl(told[0], F_SETFD, FD_CLOEXEC);
  fcntl(told[1], F_SETFD, FD_CLOEXEC);
  struct winsize ws = sized(cols, rows);

  pid_t pid = fork();
  if (pid < 0) { result = failed(); goto done; }
  if (pid == 0) {
    // Only calls that are safe after a fork.
    setsid();
    int in = open(tty, O_RDWR);
    if (in >= 0) {
      ioctl(in, TIOCSCTTY, 0);
      ioctl(in, TIOCSWINSZ, &ws);
      dup2(in, 0);
      dup2(in, 1);
      dup2(in, 2);
      if (in > 2) close(in);
      sigset_t none;
      sigemptyset(&none);
      sigprocmask(SIG_SETMASK, &none, NULL);
      signal(SIGPIPE, SIG_DFL);
      if (!dir[0] || chdir(dir) == 0) {
        environ = env;
        execvp(argv[0], argv);
      }
    }
    int32_t why = errno ? errno : EIO;
    ssize_t sent = write(told[1], &why, sizeof why);
    (void)sent;
    _exit(127);
  }
  close(told[1]);
  told[1] = -1;
  // It is closed when the program runs, and says why if it does not.
  int32_t why = 0;
  ssize_t n;
  do { n = read(told[0], &why, sizeof why); } while (n < 0 && errno == EINTR);
  if (n == (ssize_t)sizeof why && why > 0) {
    while (waitpid(pid, NULL, 0) < 0 && errno == EINTR) {}
    result = -why;
    goto done;
  }
  fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
  *pid_out = (int32_t)pid;
  result = fd;
  fd = -1;
done:
  if (told[0] >= 0) close(told[0]);
  if (told[1] >= 0) close(told[1]);
  if (fd >= 0) close(fd);
  free(env);
  free(list);
  return result;
}

// How much there was; 0 for nothing yet; -EIO once nobody is at the other end.
int64_t blood_pty_read(int32_t fd, uint8_t *into, size_t room) {
  ssize_t n;
  do { n = read(fd, into, room); } while (n < 0 && errno == EINTR);
  if (n > 0) return n;
  if (n == 0) return -EIO;
  return errno == EAGAIN || errno == EWOULDBLOCK ? 0 : failed();
}

// How much of it went; what did not fit is to be sent again later.
int64_t blood_pty_write(int32_t fd, const uint8_t *from, size_t len) {
  ssize_t n;
  do { n = write(fd, from, len); } while (n < 0 && errno == EINTR);
  if (n >= 0) return n;
  return errno == EAGAIN || errno == EWOULDBLOCK ? 0 : failed();
}

// Until there is something to read, or it hung up, or `ms` are over. Whether one of the first two.
int32_t blood_pty_wait(int32_t fd, int32_t ms) {
  struct pollfd p = { fd, POLLIN, 0 };
  int n;
  do { n = poll(&p, 1, ms); } while (n < 0 && errno == EINTR);
  // Hung up already, but the program may take a moment to be gone.
  if (n > 0 && !(p.revents & POLLIN)) { struct timespec bit = { 0, 1000 * 1000 }; nanosleep(&bit, NULL); }
  return n > 0;
}

int32_t blood_pty_resize(int32_t fd, int32_t cols, int32_t rows) {
  struct winsize ws = sized(cols, rows);
  return ioctl(fd, TIOCSWINSZ, &ws) == 0 ? 0 : failed();
}

// -1 while it runs, then what it answered; 128 and the signal if one ended it.
int32_t blood_pty_ended(int32_t pid) {
  int st = 0;
  pid_t r = waitpid(pid, &st, WNOHANG);
  if (r == 0) return -1;
  if (r < 0) return errno == EINTR ? -1 : 0;
  return WIFEXITED(st) ? WEXITSTATUS(st) : 128 + (WIFSIGNALED(st) ? WTERMSIG(st) : 0);
}

// Hang up, as if the window of the terminal was closed. What does not listen is stopped after a moment. `pid` is 0 if the
// program ended already.
void blood_pty_close(int32_t fd, int32_t pid) {
  close(fd);
  if (pid <= 0) return;
  kill(-pid, SIGHUP);
  kill(pid, SIGHUP);
  struct timespec bit = { 0, 5 * 1000 * 1000 };
  for (int i = 0; i < 40; i++) {
    if (waitpid(pid, NULL, WNOHANG) != 0) return;
    nanosleep(&bit, NULL);
  }
  kill(-pid, SIGKILL);
  kill(pid, SIGKILL);
  while (waitpid(pid, NULL, 0) < 0 && errno == EINTR) {}
}
