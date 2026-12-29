// The memory of audio buffers, which come as bare pointers. All check that they stay inside of it.
#import <AVFAudio/AVFAudio.h>

static bool holds(AVAudioPCMBuffer *b, AVAudioCommonFormat format, uint32_t channel, uint64_t at, uint64_t count, uint64_t frames) {
  return b.format.commonFormat == format && channel < b.format.channelCount && at <= frames && count <= frames - at;
}

// Of interleaved channels the first pointer is to the first sample of all, and `stride` is how many there are.
#define SAMPLES(name, type, format, data)                                                                                      \
  bool blood_avfaudio_read_##name(AVAudioPCMBuffer *b, uint32_t channel, uint64_t at, type *out, uint64_t count) {             \
    if (!holds(b, format, channel, at, count, b.frameLength) || !b.data) return false;                                         \
    const type *from = b.data[channel];                                                                                        \
    NSUInteger stride = b.stride;                                                                                              \
    for (uint64_t i = 0; i < count; i++) out[i] = from[(at + i) * stride];                                                     \
    return true;                                                                                                               \
  }                                                                                                                            \
  bool blood_avfaudio_write_##name(AVAudioPCMBuffer *b, uint32_t channel, uint64_t at, const type *samples, uint64_t count) {  \
    if (!holds(b, format, channel, at, count, b.frameCapacity) || !b.data) return false;                                       \
    type *to = b.data[channel];                                                                                                \
    NSUInteger stride = b.stride;                                                                                              \
    for (uint64_t i = 0; i < count; i++) to[(at + i) * stride] = samples[i];                                                   \
    return true;                                                                                                               \
  }
SAMPLES(f32, float, AVAudioPCMFormatFloat32, floatChannelData)
SAMPLES(i16, int16_t, AVAudioPCMFormatInt16, int16ChannelData)
SAMPLES(i32, int32_t, AVAudioPCMFormatInt32, int32ChannelData)

bool blood_avfaudio_read_bytes(AVAudioCompressedBuffer *b, uint64_t at, uint8_t *out, uint64_t count) {
  if (at > b.byteLength || count > b.byteLength - at) return false;
  memcpy(out, (const uint8_t *)b.data + at, count);
  return true;
}

bool blood_avfaudio_write_bytes(AVAudioCompressedBuffer *b, uint64_t at, const uint8_t *bytes, uint64_t count) {
  if (at > b.byteCapacity || count > b.byteCapacity - at) return false;
  memcpy((uint8_t *)b.data + at, bytes, count);
  return true;
}

// Null where all packets are of one size.
bool blood_avfaudio_packet(AVAudioCompressedBuffer *b, uint32_t i, AudioStreamPacketDescription *out) {
  if (i >= b.packetCount || !b.packetDescriptions) return false;
  *out = b.packetDescriptions[i];
  return true;
}

bool blood_avfaudio_set_packet(AVAudioCompressedBuffer *b, uint32_t i, const AudioStreamPacketDescription *packet) {
  if (i >= b.packetCapacity || !b.packetDescriptions) return false;
  b.packetDescriptions[i] = *packet;
  return true;
}

AudioStreamBasicDescription blood_avfaudio_stream_description(AVAudioFormat *f) { return *f.streamDescription; }

int64_t blood_avfaudio_convert(AVAudioConverter *c, AVAudioBuffer *into, AVAudioBuffer *from, bool is_last, NSError **error) {
  __block AVAudioBuffer *next = from;
  return [c convertToBuffer:into
                      error:error
         withInputFromBlock:^AVAudioBuffer *(AVAudioPacketCount count, AVAudioConverterInputStatus *status) {
           AVAudioBuffer *now = next;
           next = nil;
           *status = now ? AVAudioConverterInputStatus_HaveData
                         : is_last ? AVAudioConverterInputStatus_EndOfStream : AVAudioConverterInputStatus_NoDataNow;
           return now;
         }];
}
