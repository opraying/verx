// A controller as an open file of /dev/input. What is pressed is asked for, not read as news, so nothing is missed between two frames
// but what was pressed and let go again.
#include <errno.h>
#include <fcntl.h>
#include <glob.h>
#include <linux/input.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define HAS(bits, n) (((bits)[(n) / 8] >> ((n) % 8)) & 1)

// The file, or -1 if it is no controller, may not be read, or is not there. `about` gets the maker, and whether it shakes.
int32_t blood_pads_open(uint32_t number, uint8_t *name, uint64_t room, int32_t *about) {
    char path[40];
    snprintf(path, sizeof path, "/dev/input/event%u", number);
    int writes = 1, fd = open(path, O_RDWR | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) { writes = 0; fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC); }
    if (fd < 0) return -1;
    uint8_t keys[KEY_MAX / 8 + 1] = {0}, axes[ABS_MAX / 8 + 1] = {0}, forces[FF_MAX / 8 + 1] = {0};
    ioctl(fd, EVIOCGBIT(EV_KEY, sizeof keys), keys);
    ioctl(fd, EVIOCGBIT(EV_ABS, sizeof axes), axes);
    if (!HAS(keys, BTN_SOUTH) || !HAS(axes, ABS_X)) { close(fd); return -1; }
    ioctl(fd, EVIOCGBIT(EV_FF, sizeof forces), forces);
    struct input_id id = {0};
    ioctl(fd, EVIOCGID, &id);
    about[0] = id.vendor;
    about[1] = writes && HAS(forces, FF_RUMBLE);
    memset(name, 0, room);
    ioctl(fd, EVIOCGNAME(room - 1), name);
    return fd;
}

// The keys from BTN_SOUTH on, 32 of them, then the four of the cross: 1 or 0 each. For each of the first 18 axes where it is, its
// ends, and 1 if it has it. 0 if the controller is gone.
int32_t blood_pads_read(int32_t fd, uint8_t *pressed, int32_t *axes) {
    uint8_t keys[KEY_MAX / 8 + 1] = {0}, has[ABS_MAX / 8 + 1] = {0};
    if (ioctl(fd, EVIOCGKEY(sizeof keys), keys) < 0) return 0;
    if (ioctl(fd, EVIOCGBIT(EV_ABS, sizeof has), has) < 0) return 0;
    for (int i = 0; i < 32; i++) pressed[i] = HAS(keys, BTN_SOUTH + i);
    for (int i = 0; i < 4; i++) pressed[32 + i] = HAS(keys, BTN_DPAD_UP + i);
    for (int i = 0; i < 18; i++) {
        struct input_absinfo a = {0};
        int there = HAS(has, i) && ioctl(fd, EVIOCGABS(i), &a) >= 0;
        axes[i * 4] = a.value; axes[i * 4 + 1] = a.minimum; axes[i * 4 + 2] = a.maximum; axes[i * 4 + 3] = there;
    }
    return 1;
}

// In place of the shaking with the number `old`. The number of the new one, or -1.
int32_t blood_pads_shake(int32_t fd, int32_t old, uint32_t rumble, uint32_t buzz, uint32_t ms) {
    if (old >= 0) ioctl(fd, EVIOCRMFF, old);
    if (!rumble && !buzz) return -1;
    struct ff_effect e;
    memset(&e, 0, sizeof e);
    e.type = FF_RUMBLE;
    e.id = -1;
    e.u.rumble.strong_magnitude = (uint16_t)rumble;
    e.u.rumble.weak_magnitude = (uint16_t)buzz;
    e.replay.length = (uint16_t)ms;
    if (ioctl(fd, EVIOCSFF, &e) < 0) return -1;
    struct input_event play;
    memset(&play, 0, sizeof play);
    play.type = EV_FF;
    play.code = (uint16_t)e.id;
    play.value = 1;
    return write(fd, &play, sizeof play) == sizeof play ? e.id : -1;
}

static int line_of(const char *path, char *out, int room) {
    FILE *f = fopen(path, "re");
    if (!f) return 0;
    int ok = fgets(out, room, f) != NULL;
    fclose(f);
    return ok;
}

// In percent, and 1000 more while it charges; -1 if it does not say.
int32_t blood_pads_battery(uint32_t number) {
    char pattern[96], text[32];
    snprintf(pattern, sizeof pattern, "/sys/class/input/event%u/device/device/power_supply/*", number);
    glob_t found;
    int32_t out = -1;
    if (glob(pattern, 0, NULL, &found) == 0) {
        char path[512];
        int level;
        snprintf(path, sizeof path, "%s/capacity", found.gl_pathv[0]);
        if (line_of(path, text, sizeof text) && sscanf(text, "%d", &level) == 1 && level >= 0 && level <= 100) {
            snprintf(path, sizeof path, "%s/status", found.gl_pathv[0]);
            out = level + (line_of(path, text, sizeof text) && !strncmp(text, "Charging", 8) ? 1000 : 0);
        }
    }
    globfree(&found);
    return out;
}

void blood_pads_close(int32_t fd) { close(fd); }
