// What the C files of this package share.
#pragma once
#include <stddef.h>
#include <stdint.h>

void blood_loads_lock(void);
void blood_loads_unlock(void);
// How many threads are worth starting for work that keeps them busy.
int blood_loads_most_threads(void);
// A thread for `call`, which gets `what`. Whether there is one.
int blood_loads_start(void (*call)(void *what), void *what);
int32_t blood_loads_system_size(const char *path, const uint8_t *file, size_t size, uint64_t *wide, uint64_t *high);
