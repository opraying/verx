// Pictures that only the system reads: those with more light than a screen has, say, and rare kinds of HEIC and AVIF. On any thread.
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>
#include <CoreGraphics/CoreGraphics.h>
#include <ImageIO/ImageIO.h>

static CGImageSourceRef source_of(const char *path, const uint8_t *file, size_t size) {
    const void *key = kCGImageSourceShouldCache, *no = kCFBooleanFalse;
    CFDictionaryRef how = CFDictionaryCreate(0, &key, &no, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CGImageSourceRef s = 0;
    if (path) {
        CFURLRef url = CFURLCreateFromFileSystemRepresentation(0, (const UInt8 *)path, (CFIndex)strlen(path), 0);
        if (url) { s = CGImageSourceCreateWithURL(url, how); CFRelease(url); }
    } else {
        CFDataRef data = CFDataCreate(0, file, (CFIndex)size);
        if (data) { s = CGImageSourceCreateWithData(data, how); CFRelease(data); }
    }
    CFRelease(how);
    return s;
}

static int64_t number(CFDictionaryRef d, CFStringRef key) {
    int64_t n = 0;
    CFNumberRef v = CFDictionaryGetValue(d, key);
    if (v && CFGetTypeID(v) == CFNumberGetTypeID()) CFNumberGetValue(v, kCFNumberSInt64Type, &n);
    return n;
}

// As it is to be seen. Reads no more than the beginning.
int32_t blood_loads_system_size(const char *path, const uint8_t *file, size_t size, uint64_t *wide, uint64_t *high) {
    CGImageSourceRef s = source_of(path, file, size);
    if (!s) return 0;
    CFDictionaryRef d = CGImageSourceCopyPropertiesAtIndex(s, CGImageSourceGetPrimaryImageIndex(s), 0);
    CFRelease(s);
    if (!d) return 0;
    int64_t w = number(d, kCGImagePropertyPixelWidth), h = number(d, kCGImagePropertyPixelHeight);
    int side = number(d, kCGImagePropertyOrientation) >= 5;
    CFRelease(d);
    if (w <= 0 || h <= 0) return 0;
    *wide = (uint64_t)(side ? h : w);
    *high = (uint64_t)(side ? w : h);
    return 1;
}

// A CGImage in its own colors, upright and unpacked, that whoever gets it releases.
void *blood_loads_system_read(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high) {
    CGImageSourceRef s = source_of(path, file, size);
    if (!s) return 0;
    int64_t most = (int64_t)(wide > high ? wide : high);
    CFNumberRef n = CFNumberCreate(0, kCFNumberSInt64Type, &most);
    const void *keys[] = {kCGImageSourceCreateThumbnailFromImageAlways, kCGImageSourceCreateThumbnailWithTransform, kCGImageSourceShouldCacheImmediately, kCGImageSourceThumbnailMaxPixelSize};
    const void *values[] = {kCFBooleanTrue, kCFBooleanTrue, kCFBooleanTrue, n};
    CFDictionaryRef how = CFDictionaryCreate(0, keys, values, 4, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CGImageRef made = CGImageSourceCreateThumbnailAtIndex(s, CGImageSourceGetPrimaryImageIndex(s), how);
    CFRelease(how);
    CFRelease(n);
    CFRelease(s);
    return made;
}

static void let_dots_go(void *info, const void *dots, size_t size) { (void)info; (void)size; free((void *)dots); }

// What is drawn, out of pixels that were read here, which it takes; they come from malloc. 0 leaves them.
void *blood_loads_system_wrap(uint8_t *dots, uint64_t wide, uint64_t high, int p3) {
    CGDataProviderRef from = CGDataProviderCreateWithData(0, dots, (size_t)(wide * high * 4), let_dots_go);
    if (!from) return 0;
    CGColorSpaceRef colors = CGColorSpaceCreateWithName(p3 ? kCGColorSpaceDisplayP3 : kCGColorSpaceSRGB);
    CGImageRef made = CGImageCreate((size_t)wide, (size_t)high, 8, 32, (size_t)wide * 4, colors, (CGBitmapInfo)kCGImageAlphaPremultipliedLast, from, 0, 1, kCGRenderingIntentDefault);
    CGColorSpaceRelease(colors);
    // Frees the pixels if there is no image.
    CGDataProviderRelease(from);
    return made;
}
const int blood_loads_system_wraps = 1;

void blood_loads_system_free(void *made) { CFRelease(made); }

void *blood_loads_system_keep(void *made) { return (void *)CFRetain(made); }

// The bytes of a JPEG in its own colors, from malloc.
uint8_t *blood_loads_system_pack(void *made, size_t *size) {
    CFMutableDataRef out = CFDataCreateMutable(0, 0);
    CGImageDestinationRef to = CGImageDestinationCreateWithData(out, CFSTR("public.jpeg"), 1, 0);
    uint8_t *all = 0;
    if (to) {
        double good = 0.85;
        CFNumberRef n = CFNumberCreate(0, kCFNumberDoubleType, &good);
        const void *key = kCGImageDestinationLossyCompressionQuality, *value = n;
        CFDictionaryRef how = CFDictionaryCreate(0, &key, &value, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
        CGImageDestinationAddImage(to, made, how);
        if (CGImageDestinationFinalize(to) && (all = malloc((size_t)CFDataGetLength(out)))) {
            *size = (size_t)CFDataGetLength(out);
            memcpy(all, CFDataGetBytePtr(out), *size);
        }
        CFRelease(how);
        CFRelease(n);
        CFRelease(to);
    }
    CFRelease(out);
    return all;
}

// One that can be seen through is not for a JPEG. Of our own pixels the caller knows.
int blood_loads_system_solid(void *made) {
    CGImageAlphaInfo a = CGImageGetAlphaInfo(made);
    return a == kCGImageAlphaNone || a == kCGImageAlphaNoneSkipFirst || a == kCGImageAlphaNoneSkipLast;
}

int blood_loads_system_dots(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high, uint8_t *dots) { (void)path; (void)file; (void)size; (void)wide; (void)high; (void)dots; return 0; }
#else
#ifdef __ANDROID__
#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <unistd.h>

// `AImageDecoder`, which Android has since 11: before that the backend asks Java. It turns a photo upright by itself.
typedef struct AImageDecoder AImageDecoder;
typedef struct AImageDecoderHeaderInfo AImageDecoderHeaderInfo;
static struct {
    int (*from_file)(int, AImageDecoder **);
    int (*from_bytes)(const void *, size_t, AImageDecoder **);
    void (*end)(AImageDecoder *);
    const AImageDecoderHeaderInfo *(*head)(const AImageDecoder *);
    int32_t (*wide)(const AImageDecoderHeaderInfo *);
    int32_t (*high)(const AImageDecoderHeaderInfo *);
    int (*format)(AImageDecoder *, int32_t);
    int (*colors)(AImageDecoder *, int32_t);
    int (*target)(AImageDecoder *, int32_t, int32_t);
    int (*decode)(AImageDecoder *, void *, size_t, size_t);
} reader;
static pthread_once_t once = PTHREAD_ONCE_INIT;
static int there;

static void find(void) {
    void *all = dlopen("libjnigraphics.so", RTLD_NOW);
    if (!all) return;
#define FIND(field, name) (*(void **)&reader.field = dlsym(all, name))
    there = FIND(from_file, "AImageDecoder_createFromFd") && FIND(from_bytes, "AImageDecoder_createFromBuffer") && FIND(end, "AImageDecoder_delete")
        && FIND(head, "AImageDecoder_getHeaderInfo") && FIND(wide, "AImageDecoderHeaderInfo_getWidth") && FIND(high, "AImageDecoderHeaderInfo_getHeight")
        && FIND(format, "AImageDecoder_setAndroidBitmapFormat") && FIND(colors, "AImageDecoder_setDataSpace")
        && FIND(target, "AImageDecoder_setTargetSize") && FIND(decode, "AImageDecoder_decodeImage");
}

// `fd` stays open as long as it reads.
static AImageDecoder *reads(const char *path, const uint8_t *file, size_t size, int *fd) {
    AImageDecoder *d = 0;
    *fd = -1;
    pthread_once(&once, find);
    if (!there) return 0;
    if (path && (*fd = open(path, O_RDONLY | O_CLOEXEC)) < 0) return 0;
    if ((path ? reader.from_file(*fd, &d) : reader.from_bytes(file, size, &d)) == 0) return d;
    if (*fd >= 0) close(*fd);
    return 0;
}

int32_t blood_loads_system_size(const char *path, const uint8_t *file, size_t size, uint64_t *wide, uint64_t *high) {
    int fd;
    AImageDecoder *d = reads(path, file, size, &fd);
    if (!d) return 0;
    const AImageDecoderHeaderInfo *h = reader.head(d);
    int32_t w = reader.wide(h), t = reader.high(h);
    reader.end(d);
    if (fd >= 0) close(fd);
    if (w <= 0 || t <= 0) return 0;
    *wide = (uint64_t)w;
    *high = (uint64_t)t;
    return 1;
}

// Into pixels of ours, in sRGB, their colors multiplied by how much one sees of them. The numbers are `ANDROID_BITMAP_FORMAT_RGBA_8888`
// and `ADATASPACE_SRGB`.
int blood_loads_system_dots(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high, uint8_t *dots) {
    int fd;
    AImageDecoder *d = reads(path, file, size, &fd);
    if (!d) return 0;
    int ok = !reader.format(d, 1) && !reader.colors(d, 142671872) && !reader.target(d, (int32_t)wide, (int32_t)high)
        && !reader.decode(d, dots, (size_t)wide * 4, (size_t)(wide * high * 4));
    reader.end(d);
    if (fd >= 0) close(fd);
    return ok;
}
#else
// Not yet: the backend asks the system itself, on the main thread.
int32_t blood_loads_system_size(const char *path, const uint8_t *file, size_t size, uint64_t *wide, uint64_t *high) { (void)path; (void)file; (void)size; (void)wide; (void)high; return 0; }
int blood_loads_system_dots(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high, uint8_t *dots) { (void)path; (void)file; (void)size; (void)wide; (void)high; (void)dots; return 0; }
#endif
void *blood_loads_system_read(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high) { (void)path; (void)file; (void)size; (void)wide; (void)high; return 0; }
void *blood_loads_system_wrap(uint8_t *dots, uint64_t wide, uint64_t high, int p3) { (void)p3; (void)dots; (void)wide; (void)high; return 0; }
const int blood_loads_system_wraps = 0;
void blood_loads_system_free(void *made) { (void)made; }
void *blood_loads_system_keep(void *made) { return made; }
uint8_t *blood_loads_system_pack(void *made, size_t *size) { (void)made; (void)size; return 0; }
int blood_loads_system_solid(void *made) { (void)made; return 0; }
#endif
