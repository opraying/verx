#include <stddef.h>
#include <stdint.h>

int blood_shelf_name(char *to, size_t room, const char *path, uint64_t wide, uint64_t high);
// Where they are; 0 if none are kept.
int blood_shelf_folder(char *to, size_t room);
void blood_shelf_seen(const char *name);
void blood_shelf_put(const char *name, const uint8_t *bytes, size_t size);
