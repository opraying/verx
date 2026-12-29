// Pictures by the codecs of Windows, and those of films by Media Foundation. In C because any thread may ask, and the bindings are for one.
#define WIN32_LEAN_AND_MEAN
#define COBJMACROS
#include <windows.h>
#include <initguid.h>
#include <wincodec.h>
#include <wincodecsdk.h>
#include <shlwapi.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mferror.h>
#include <stdint.h>
#include <stdlib.h>

#define LET_GO(it) do { if (it) IUnknown_Release((IUnknown *)(it)); } while (0)
// Goes on to what cleans up.
#define TRY(call) do { if (FAILED(hr = (call))) goto end; } while (0)

// The rest of WIC goes by the thread: whoever has not begun with COM does it here.
static int begin(IWICImagingFactory **f, HRESULT *hr) {
    int ours = SUCCEEDED(CoInitializeEx(NULL, COINIT_MULTITHREADED));
    *hr = CoCreateInstance(&CLSID_WICImagingFactory, NULL, CLSCTX_INPROC_SERVER, &IID_IWICImagingFactory, (void **)f);
    return ours;
}

static HRESULT open_file(IWICImagingFactory *f, const uint8_t *file, uint64_t count, IWICBitmapFrameDecode **frame) {
    IStream *s = SHCreateMemStream(file, (UINT)count);
    if (!s) return E_OUTOFMEMORY;
    IWICBitmapDecoder *d = NULL;
    HRESULT hr = IWICImagingFactory_CreateDecoderFromStream(f, s, NULL, WICDecodeMetadataCacheOnDemand, &d);
    if (SUCCEEDED(hr)) hr = IWICBitmapDecoder_GetFrame(d, 0, frame);
    LET_GO(d);
    LET_GO(s);
    return hr;
}

// How it lies in the file, in the numbers of cameras.
static int way_of(IWICBitmapFrameDecode *frame) {
    IWICMetadataQueryReader *about = NULL;
    int way = 1;
    if (FAILED(IWICBitmapFrameDecode_GetMetadataQueryReader(frame, &about))) return 1;
    PROPVARIANT v;
    PropVariantInit(&v);
    if (SUCCEEDED(IWICMetadataQueryReader_GetMetadataByName(about, L"System.Photo.Orientation", &v)) && v.vt == VT_UI2 && v.uiVal >= 1 && v.uiVal <= 8) way = v.uiVal;
    PropVariantClear(&v);
    LET_GO(about);
    return way;
}

static const GUID NO_FORMAT = { 0 };

// How WIC turns each upright.
static const WICBitmapTransformOptions UPRIGHT[9] = { 0, 0, 8, 2, 16, 11, 1, 9, 3 };

// In sRGB, or NULL if it is already, or does not say.
static IWICBitmapSource *in_srgb(IWICImagingFactory *f, IWICBitmapFrameDecode *frame) {
    IWICColorContext *its = NULL, *ours = NULL;
    IWICColorTransform *change = NULL;
    IWICBitmapSource *out = NULL;
    UINT n = 0, space = 0;
    WICColorContextType kind;
    HRESULT hr;
    TRY(IWICImagingFactory_CreateColorContext(f, &its));
    TRY(IWICBitmapFrameDecode_GetColorContexts(frame, 1, &its, &n));
    if (n == 0) goto end;
    TRY(IWICColorContext_GetType(its, &kind));
    if (kind == WICColorContextExifColorSpace && SUCCEEDED(IWICColorContext_GetExifColorSpace(its, &space)) && space == 1) goto end;
    TRY(IWICImagingFactory_CreateColorContext(f, &ours));
    TRY(IWICColorContext_InitializeFromExifColorSpace(ours, 1));
    TRY(IWICImagingFactory_CreateColorTransformer(f, &change));
    TRY(IWICColorTransform_Initialize(change, (IWICBitmapSource *)frame, its, ours, &GUID_WICPixelFormat32bppBGRA));
    out = (IWICBitmapSource *)change;
    change = NULL;
end:
    LET_GO(its);
    LET_GO(ours);
    LET_GO(change);
    return out;
}

// All of it, no larger than `wide` by `high` once it is upright, as red, green, blue and alpha.
static uint8_t *dots_of(IWICImagingFactory *f, IWICBitmapSource *from, WICBitmapTransformOptions turn, uint32_t wide, uint32_t high, HRESULT *wrong) {
    IWICBitmapSource *at = from, *next = NULL;
    IWICBitmapScaler *smaller = NULL;
    IWICBitmap *kept = NULL;
    IWICBitmapFlipRotator *turner = NULL;
    uint8_t *out = NULL;
    UINT w, h;
    HRESULT hr;
    int side = turn & WICBitmapTransformRotate90;
    IWICBitmapSource_AddRef(at);
    TRY(IWICBitmapSource_GetSize(at, &w, &h));
    if (w != (side ? high : wide) || h != (side ? wide : high)) {
        // Mixed with their alpha: otherwise the color of what is not seen would come into its neighbors.
        TRY(WICConvertBitmapSource(&GUID_WICPixelFormat32bppPBGRA, at, &next));
        LET_GO(at);
        at = next;
        next = NULL;
        TRY(IWICImagingFactory_CreateBitmapScaler(f, &smaller));
        TRY(IWICBitmapScaler_Initialize(smaller, at, side ? high : wide, side ? wide : high, WICBitmapInterpolationModeFant));
        LET_GO(at);
        at = (IWICBitmapSource *)smaller;
        smaller = NULL;
    }
    TRY(WICConvertBitmapSource(&GUID_WICPixelFormat32bppRGBA, at, &next));
    LET_GO(at);
    at = next;
    next = NULL;
    if (turn) {
        // It turns by asking for one row after the other, which a file can only give from its beginning.
        TRY(IWICImagingFactory_CreateBitmapFromSource(f, at, WICBitmapCacheOnLoad, &kept));
        TRY(IWICImagingFactory_CreateBitmapFlipRotator(f, &turner));
        TRY(IWICBitmapFlipRotator_Initialize(turner, (IWICBitmapSource *)kept, turn));
        LET_GO(at);
        at = (IWICBitmapSource *)turner;
        turner = NULL;
    }
    out = malloc((size_t)wide * high * 4);
    if (!out) { hr = E_OUTOFMEMORY; goto end; }
    hr = IWICBitmapSource_CopyPixels(at, NULL, wide * 4, wide * high * 4, out);
    if (FAILED(hr)) { free(out); out = NULL; }
end:
    LET_GO(at);
    LET_GO(next);
    LET_GO(smaller);
    LET_GO(kept);
    LET_GO(turner);
    *wrong = hr;
    return out;
}

// What was made, with how many bytes it has before it.
static uint8_t *counted(const void *from, uint64_t count) {
    uint8_t *out = malloc(8 + count);
    memcpy(out, &count, 8);
    memcpy(out + 8, from, count);
    return out;
}

void blood_picture_take(uint8_t *got, uint8_t *out) {
    uint64_t count;
    memcpy(&count, got, 8);
    memcpy(out, got + 8, count);
    free(got);
}

int blood_picture_size(const uint8_t *file, uint64_t count, uint32_t *size) {
    IWICImagingFactory *f = NULL;
    IWICBitmapFrameDecode *frame = NULL;
    HRESULT hr;
    if (count == 0 || count > 0x7FFFFFFF) return 0;
    int ours = begin(&f, &hr);
    if (SUCCEEDED(hr)) hr = open_file(f, file, count, &frame);
    if (SUCCEEDED(hr)) hr = IWICBitmapFrameDecode_GetSize(frame, &size[0], &size[1]);
    if (SUCCEEDED(hr) && way_of(frame) >= 5) { uint32_t w = size[0]; size[0] = size[1]; size[1] = w; }
    LET_GO(frame);
    LET_GO(f);
    if (ours) CoUninitialize();
    return SUCCEEDED(hr);
}

// `wide` and `high` are what it is to be, upright.
uint8_t *blood_picture_read(const uint8_t *file, uint64_t count, uint32_t wide, uint32_t high, int32_t *wrong) {
    IWICImagingFactory *f = NULL;
    IWICBitmapFrameDecode *frame = NULL;
    IWICBitmapSource *seen = NULL;
    uint8_t *dots = NULL, *out = NULL;
    HRESULT hr;
    int ours = begin(&f, &hr);
    if (SUCCEEDED(hr)) hr = open_file(f, file, count, &frame);
    if (SUCCEEDED(hr)) {
        seen = in_srgb(f, frame);
        dots = dots_of(f, seen ? seen : (IWICBitmapSource *)frame, UPRIGHT[way_of(frame)], wide, high, &hr);
    }
    if (dots) out = counted(dots, (uint64_t)wide * high * 4);
    free(dots);
    LET_GO(seen);
    LET_GO(frame);
    LET_GO(f);
    if (ours) CoUninitialize();
    *wrong = hr;
    return out;
}

// `form` is 0 for PNG, 1 for JPEG, 2 for HEIC.
uint8_t *blood_picture_write(const uint8_t *dots, uint32_t wide, uint32_t high, uint32_t form, double good, uint64_t *count, int32_t *wrong) {
    IWICImagingFactory *f = NULL;
    IWICBitmap *from = NULL;
    IWICBitmapSource *fits = NULL;
    IStream *s = NULL;
    IWICBitmapEncoder *e = NULL;
    IWICBitmapFrameEncode *frame = NULL;
    IPropertyBag2 *how = NULL;
    uint8_t *out = NULL;
    HGLOBAL all;
    STATSTG about;
    HRESULT hr;
    int ours = begin(&f, &hr);
    const GUID *kinds[3] = { &GUID_ContainerFormatPng, &GUID_ContainerFormatJpeg, &GUID_ContainerFormatHeif };
    WICPixelFormatGUID want = form == 0 ? GUID_WICPixelFormat32bppBGRA : GUID_WICPixelFormat24bppBGR, has = want;
    if (FAILED(hr)) goto end;
    TRY(IWICImagingFactory_CreateBitmapFromMemory(f, wide, high, &GUID_WICPixelFormat32bppRGBA, wide * 4, wide * high * 4, (BYTE *)dots, &from));
    TRY(CreateStreamOnHGlobal(NULL, TRUE, &s));
    TRY(IWICImagingFactory_CreateEncoder(f, kinds[form], NULL, &e));
    TRY(IWICBitmapEncoder_Initialize(e, s, WICBitmapEncoderNoCache));
    TRY(IWICBitmapEncoder_CreateNewFrame(e, &frame, &how));
    if (form != 0 && how) {
        PROPBAG2 name = { .pstrName = (LPOLESTR)L"ImageQuality" };
        VARIANT v;
        VariantInit(&v);
        v.vt = VT_R4;
        v.fltVal = (float)good;
        TRY(IPropertyBag2_Write(how, 1, &name, &v));
    }
    TRY(IWICBitmapFrameEncode_Initialize(frame, how));
    TRY(IWICBitmapFrameEncode_SetSize(frame, wide, high));
    TRY(IWICBitmapFrameEncode_SetPixelFormat(frame, &has));
    TRY(WICConvertBitmapSource(&has, (IWICBitmapSource *)from, &fits));
    TRY(IWICBitmapFrameEncode_WriteSource(frame, fits, NULL));
    TRY(IWICBitmapFrameEncode_Commit(frame));
    TRY(IWICBitmapEncoder_Commit(e));
    TRY(IStream_Stat(s, &about, STATFLAG_NONAME));
    TRY(GetHGlobalFromStream(s, &all));
    *count = about.cbSize.QuadPart;
    out = counted(GlobalLock(all), *count);
    GlobalUnlock(all);
end:
    LET_GO(how);
    LET_GO(frame);
    LET_GO(e);
    LET_GO(s);
    LET_GO(fits);
    LET_GO(from);
    LET_GO(f);
    if (ours) CoUninitialize();
    *wrong = hr;
    return out;
}

static UINT32 number_in(IMFMediaType *t, const GUID *key, UINT32 otherwise) {
    UINT32 n;
    return SUCCEEDED(IMFMediaType_GetUINT32(t, key, &n)) ? n : otherwise;
}

// The picture that is seen at `seconds`, or the last one. `size` is how large it is, once it is upright.
uint8_t *blood_picture_frame(const uint16_t *place, double seconds, uint32_t most, uint32_t *size, int32_t *wrong) {
    IWICImagingFactory *f = NULL;
    IMFAttributes *how = NULL;
    IMFSourceReader *reader = NULL;
    IMFMediaType *want = NULL, *is = NULL;
    IMFSample *last = NULL;
    IMFMediaBuffer *b = NULL;
    IWICBitmap *all = NULL;
    IWICBitmapClipper *part = NULL;
    uint8_t *dots = NULL, *out = NULL;
    HRESULT hr;
    const DWORD VIDEO = (DWORD)MF_SOURCE_READER_FIRST_VIDEO_STREAM;
    int ours = begin(&f, &hr), media = 0;
    if (FAILED(hr)) goto end;
    TRY(MFStartup(MF_VERSION, MFSTARTUP_LITE));
    media = 1;
    TRY(MFCreateAttributes(&how, 1));
    TRY(IMFAttributes_SetUINT32(how, &MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE));
    TRY(MFCreateSourceReaderFromURL((LPCWSTR)place, how, &reader));
    TRY(IMFSourceReader_SetStreamSelection(reader, (DWORD)MF_SOURCE_READER_ALL_STREAMS, FALSE));
    TRY(IMFSourceReader_SetStreamSelection(reader, VIDEO, TRUE));
    TRY(MFCreateMediaType(&want));
    TRY(IMFMediaType_SetGUID(want, &MF_MT_MAJOR_TYPE, &MFMediaType_Video));
    TRY(IMFMediaType_SetGUID(want, &MF_MT_SUBTYPE, &MFVideoFormat_RGB32));
    TRY(IMFSourceReader_SetCurrentMediaType(reader, VIDEO, NULL, want));
    LONGLONG to = seconds > 0 ? (LONGLONG)(seconds * 1e7) : 0;
    if (to > 0) {
        PROPVARIANT v;
        PropVariantInit(&v);
        v.vt = VT_I8;
        v.hVal.QuadPart = to;
        // It goes to the whole picture before; what cannot be wound is read from its beginning.
        IMFSourceReader_SetCurrentPosition(reader, &NO_FORMAT, &v);
    }
    for (;;) {
        DWORD flags = 0;
        LONGLONG at = 0, lasts = 0;
        IMFSample *s = NULL;
        TRY(IMFSourceReader_ReadSample(reader, VIDEO, 0, NULL, &flags, &at, &s));
        if (s) {
            if (last && at > to) { LET_GO(s); break; }
            LET_GO(last);
            last = s;
            if (FAILED(IMFSample_GetSampleDuration(s, &lasts))) lasts = 0;
            if (at + lasts > to) break;
        }
        if (flags & MF_SOURCE_READERF_ENDOFSTREAM) break;
    }
    if (!last) { hr = MF_E_INVALIDMEDIATYPE; goto end; }
    TRY(IMFSourceReader_GetCurrentMediaType(reader, VIDEO, &is));
    UINT32 w = 0, h = 0, turned = 0, got = 0;
    UINT64 both = 0;
    TRY(IMFMediaType_GetUINT64(is, &MF_MT_FRAME_SIZE, &both));
    w = (UINT32)(both >> 32);
    h = (UINT32)both;
    LONG stride = (LONG)number_in(is, &MF_MT_DEFAULT_STRIDE, w * 4);
    turned = number_in(is, &MF_MT_VIDEO_ROTATION, 0);
    // Films are kept in blocks, so there may be more than is to be seen.
    MFVideoArea area = { { 0, 0 }, { 0, 0 }, { (LONG)w, (LONG)h } };
    if (FAILED(IMFMediaType_GetBlob(is, &MF_MT_MINIMUM_DISPLAY_APERTURE, (UINT8 *)&area, sizeof area, &got)) || area.Area.cx <= 0 || area.Area.cy <= 0) area.Area.cx = (LONG)w, area.Area.cy = (LONG)h, area.OffsetX.value = area.OffsetY.value = 0;
    TRY(IMFSample_ConvertToContiguousBuffer(last, &b));
    BYTE *from;
    DWORD length;
    TRY(IMFMediaBuffer_Lock(b, &from, NULL, &length));
    UINT row = (UINT)abs(stride);
    if ((uint64_t)row * h <= length) {
        hr = IWICImagingFactory_CreateBitmapFromMemory(f, w, h, &GUID_WICPixelFormat32bppBGR, row, row * h, from, &all);
    } else hr = MF_E_INVALIDMEDIATYPE;
    IMFMediaBuffer_Unlock(b);
    if (FAILED(hr)) goto end;
    WICRect seen = { area.OffsetX.value, area.OffsetY.value, area.Area.cx, area.Area.cy };
    // One that stands on its head has the offset from the other end.
    if (stride < 0) seen.Y = (INT)h - seen.Y - seen.Height;
    TRY(IWICImagingFactory_CreateBitmapClipper(f, &part));
    TRY(IWICBitmapClipper_Initialize(part, (IWICBitmapSource *)all, &seen));
    // Turned to the right by so many degrees when it is shown.
    WICBitmapTransformOptions turn = turned == 90 ? WICBitmapTransformRotate90 : turned == 180 ? WICBitmapTransformRotate180 : turned == 270 ? WICBitmapTransformRotate270 : 0;
    uint32_t wide = turned % 180 ? seen.Height : seen.Width, high = turned % 180 ? seen.Width : seen.Height, longest = wide > high ? wide : high;
    if (most && longest > most) {
        wide = (uint32_t)(((uint64_t)wide * most * 2 + longest) / (longest * 2ull));
        high = (uint32_t)(((uint64_t)high * most * 2 + longest) / (longest * 2ull));
        if (!wide) wide = 1;
        if (!high) high = 1;
    }
    if (stride < 0) {
        // First on its feet: WIC mirrors before it turns only from side to side.
        IWICBitmapFlipRotator *feet = NULL;
        TRY(IWICImagingFactory_CreateBitmapFlipRotator(f, &feet));
        hr = IWICBitmapFlipRotator_Initialize(feet, (IWICBitmapSource *)part, WICBitmapTransformFlipVertical);
        if (SUCCEEDED(hr)) dots = dots_of(f, (IWICBitmapSource *)feet, turn, wide, high, &hr);
        LET_GO(feet);
    } else dots = dots_of(f, (IWICBitmapSource *)part, turn, wide, high, &hr);
    if (dots) {
        size[0] = wide;
        size[1] = high;
        out = counted(dots, (uint64_t)wide * high * 4);
    }
end:
    free(dots);
    LET_GO(part);
    LET_GO(all);
    LET_GO(b);
    LET_GO(last);
    LET_GO(is);
    LET_GO(want);
    LET_GO(reader);
    LET_GO(how);
    if (media) MFShutdown();
    LET_GO(f);
    if (ours) CoUninitialize();
    *wrong = hr;
    return out;
}