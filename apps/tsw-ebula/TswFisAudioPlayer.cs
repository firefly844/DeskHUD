using System;
using System.Collections.Generic;
using System.IO;
using System.Media;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace XeneonHud
{
    public class FisClipSpec
    {
        public string Kind;       // "file" | "gong" | "pause"
        public string Path;       // file path for Kind == "file"
        public string GongPreset; // "db-3tone" | "sbahn" | "oebb" | "sbb" | "none"
        public int PauseMs;       // duration in ms for Kind == "pause"
    }

    public class FisStatusSnapshot
    {
        public bool isPlaying;
        public string currentLabel;
        public int queueLength;
        public string lastError;
        public long lastPlayedMs;
    }

    public class TswFisAudioPlayer : IDisposable
    {
        private const int TargetSampleRate = 44100;
        private static readonly DateTime EpochUtc = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        private readonly object _sync = new object();
        private readonly Queue<QueuedAnnouncement> _queue = new Queue<QueuedAnnouncement>();
        private readonly AutoResetEvent _signal = new AutoResetEvent(false);

        private Thread _worker;
        private volatile bool _disposed;
        private volatile bool _stopRequested;
        private SoundPlayer _activePlayer;
        private MemoryStream _activeStream;
        private bool _isPlaying;
        private string _currentLabel = "";
        private string _lastError = "";
        private long _lastPlayedMs;

        private sealed class QueuedAnnouncement
        {
            public List<FisClipSpec> Clips;
            public string Label;
            public string DspMode;
            public int VolumePct;
        }

        public static string[] GetBuiltInGongs()
        {
            return new string[] { "none" };
        }

        public byte[] BuildAnnouncementWavBytes(List<FisClipSpec> clips, string dspMode, int volumePct)
        {
            if (clips == null || clips.Count == 0)
            {
                return new byte[0];
            }

            List<float[]> segments = new List<float[]>();
            int totalSamples = 0;

            for (int i = 0; i < clips.Count; i++)
            {
                FisClipSpec clip = clips[i];
                if (clip == null)
                {
                    continue;
                }

                string kind = string.IsNullOrEmpty(clip.Kind) ? "" : clip.Kind.Trim().ToLowerInvariant();
                float[] seg = null;

                if (kind == "gong")
                {
                    seg = SynthesizeGong(clip.GongPreset);
                }
                else if (kind == "pause")
                {
                    int ms = Math.Max(0, Math.Min(30000, clip.PauseMs));
                    int count = (int)Math.Round(TargetSampleRate * (ms / 1000.0));
                    if (count > 0)
                    {
                        seg = new float[count];
                    }
                }
                else if (kind == "file")
                {
                    if (string.IsNullOrEmpty(clip.Path))
                    {
                        throw new ArgumentException("Audio clip path is empty.");
                    }
                    string fullPath = Path.GetFullPath(clip.Path);
                    if (!File.Exists(fullPath))
                    {
                        throw new FileNotFoundException("Audio file not found: " + fullPath, fullPath);
                    }
                    seg = DecodeAudioFileTo44100Mono(fullPath);
                }

                if (seg != null && seg.Length > 0)
                {
                    segments.Add(seg);
                    totalSamples += seg.Length;
                }
            }

            if (totalSamples <= 0)
            {
                return new byte[0];
            }

            float[] combined = new float[totalSamples];
            int offset = 0;
            for (int i = 0; i < segments.Count; i++)
            {
                float[] seg = segments[i];
                Buffer.BlockCopy(seg, 0, combined, offset * 4, seg.Length * 4);
                offset += seg.Length;
            }

            float[] processed = ApplyTrainSpeakerDsp(combined, dspMode, volumePct);
            return EncodePcm16MonoWav(processed, TargetSampleRate);
        }

        public void PlaySequence(List<FisClipSpec> clips, string label, string dspMode, int volumePct, bool interrupt)
        {
            if (_disposed)
            {
                return;
            }

            List<FisClipSpec> copy = new List<FisClipSpec>();
            if (clips != null)
            {
                for (int i = 0; i < clips.Count; i++)
                {
                    FisClipSpec src = clips[i];
                    if (src == null)
                    {
                        continue;
                    }
                    FisClipSpec clone = new FisClipSpec();
                    clone.Kind = src.Kind;
                    clone.Path = src.Path;
                    clone.GongPreset = src.GongPreset;
                    clone.PauseMs = src.PauseMs;
                    copy.Add(clone);
                }
            }

            QueuedAnnouncement item = new QueuedAnnouncement();
            item.Clips = copy;
            item.Label = label ?? "";
            item.DspMode = dspMode ?? "off";
            item.VolumePct = volumePct;

            lock (_sync)
            {
                if (_disposed)
                {
                    return;
                }

                if (interrupt)
                {
                    _queue.Clear();
                    _stopRequested = true;
                    StopActivePlayerLocked();
                }

                _queue.Enqueue(item);
                EnsureWorkerStartedLocked();
            }

            _signal.Set();
        }

        public void Stop()
        {
            lock (_sync)
            {
                _queue.Clear();
                _stopRequested = true;
                StopActivePlayerLocked();
            }
            _signal.Set();
        }

        public FisStatusSnapshot GetStatus()
        {
            lock (_sync)
            {
                FisStatusSnapshot snap = new FisStatusSnapshot();
                snap.isPlaying = _isPlaying;
                snap.currentLabel = _currentLabel ?? "";
                snap.queueLength = _queue.Count;
                snap.lastError = _lastError ?? "";
                snap.lastPlayedMs = _lastPlayedMs;
                return snap;
            }
        }

        public void Dispose()
        {
            Thread workerToJoin = null;
            lock (_sync)
            {
                if (_disposed)
                {
                    return;
                }
                _disposed = true;
                _queue.Clear();
                _stopRequested = true;
                StopActivePlayerLocked();
                workerToJoin = _worker;
            }

            try
            {
                _signal.Set();
            }
            catch
            {
            }

            if (workerToJoin != null && workerToJoin != Thread.CurrentThread)
            {
                try
                {
                    workerToJoin.Join(1500);
                }
                catch
                {
                }
            }

            try
            {
                _signal.Close();
            }
            catch
            {
            }
        }

        private void EnsureWorkerStartedLocked()
        {
            if (_worker != null && _worker.IsAlive)
            {
                return;
            }
            _worker = new Thread(WorkerLoop);
            _worker.IsBackground = true;
            _worker.Name = "TswFisAudioPlayer";
            _worker.Start();
        }

        private void StopActivePlayerLocked()
        {
            if (_activePlayer != null)
            {
                try
                {
                    _activePlayer.Stop();
                }
                catch
                {
                }
            }
        }

        private void WorkerLoop()
        {
            while (!_disposed)
            {
                QueuedAnnouncement item = null;
                lock (_sync)
                {
                    if (_queue.Count > 0)
                    {
                        item = _queue.Dequeue();
                        _stopRequested = false;
                        _isPlaying = true;
                        _currentLabel = item.Label ?? "";
                    }
                    else
                    {
                        _isPlaying = false;
                        _currentLabel = "";
                    }
                }

                if (item == null)
                {
                    _signal.WaitOne(500);
                    continue;
                }

                byte[] wavBytes = null;
                try
                {
                    wavBytes = BuildAnnouncementWavBytes(item.Clips, item.DspMode, item.VolumePct);
                }
                catch (Exception ex)
                {
                    lock (_sync)
                    {
                        _lastError = ex.Message;
                    }
                    continue;
                }

                if (wavBytes == null || wavBytes.Length == 0 || _disposed || _stopRequested)
                {
                    continue;
                }

                MemoryStream ms = null;
                SoundPlayer player = null;
                try
                {
                    ms = new MemoryStream(wavBytes, false);
                    player = new SoundPlayer(ms);

                    lock (_sync)
                    {
                        if (_disposed || _stopRequested)
                        {
                            continue;
                        }
                        _activeStream = ms;
                        _activePlayer = player;
                    }

                    player.PlaySync();

                    lock (_sync)
                    {
                        if (!_stopRequested && !_disposed)
                        {
                            _lastError = "";
                            _lastPlayedMs = (long)(DateTime.UtcNow - EpochUtc).TotalMilliseconds;
                        }
                    }
                }
                catch (Exception ex)
                {
                    if (!_stopRequested && !_disposed)
                    {
                        lock (_sync)
                        {
                            _lastError = ex.Message;
                        }
                    }
                }
                finally
                {
                    lock (_sync)
                    {
                        if (_activePlayer == player)
                        {
                            _activePlayer = null;
                        }
                        if (_activeStream == ms)
                        {
                            _activeStream = null;
                        }
                    }

                    if (player != null)
                    {
                        try { player.Dispose(); } catch { }
                    }
                    if (ms != null)
                    {
                        try { ms.Dispose(); } catch { }
                    }
                }
            }

            lock (_sync)
            {
                _isPlaying = false;
                _currentLabel = "";
            }
        }

        // -----------------------------------------------------------------
        // Built-in Gong Synthesizer (44100 Hz mono float[], peak <= 0.72)
        // -----------------------------------------------------------------
        private static float[] SynthesizeGong(string preset)
        {
            return new float[0];
        }

        // -----------------------------------------------------------------
        // Train-Speaker DSP ("off" | "subtle" | "pa")
        // -----------------------------------------------------------------
        private sealed class BiquadFilter
        {
            private readonly double _b0;
            private readonly double _b1;
            private readonly double _b2;
            private readonly double _a1;
            private readonly double _a2;
            private double _z1;
            private double _z2;

            private BiquadFilter(double b0, double b1, double b2, double a0, double a1, double a2)
            {
                _b0 = b0 / a0;
                _b1 = b1 / a0;
                _b2 = b2 / a0;
                _a1 = a1 / a0;
                _a2 = a2 / a0;
            }

            public static BiquadFilter CreateHighPass(double sampleRate, double cutoffHz, double q)
            {
                double w0 = 2.0 * Math.PI * cutoffHz / sampleRate;
                double cosW0 = Math.Cos(w0);
                double alpha = Math.Sin(w0) / (2.0 * q);
                double b0 = (1.0 + cosW0) * 0.5;
                double b1 = -(1.0 + cosW0);
                double b2 = (1.0 + cosW0) * 0.5;
                double a0 = 1.0 + alpha;
                double a1 = -2.0 * cosW0;
                double a2 = 1.0 - alpha;
                return new BiquadFilter(b0, b1, b2, a0, a1, a2);
            }

            public static BiquadFilter CreateLowPass(double sampleRate, double cutoffHz, double q)
            {
                double w0 = 2.0 * Math.PI * cutoffHz / sampleRate;
                double cosW0 = Math.Cos(w0);
                double alpha = Math.Sin(w0) / (2.0 * q);
                double b0 = (1.0 - cosW0) * 0.5;
                double b1 = 1.0 - cosW0;
                double b2 = (1.0 - cosW0) * 0.5;
                double a0 = 1.0 + alpha;
                double a1 = -2.0 * cosW0;
                double a2 = 1.0 - alpha;
                return new BiquadFilter(b0, b1, b2, a0, a1, a2);
            }

            public static BiquadFilter CreatePeakingEq(double sampleRate, double centerHz, double gainDb, double q)
            {
                double a = Math.Pow(10.0, gainDb / 40.0);
                double w0 = 2.0 * Math.PI * centerHz / sampleRate;
                double cosW0 = Math.Cos(w0);
                double alpha = Math.Sin(w0) / (2.0 * q);
                double b0 = 1.0 + alpha * a;
                double b1 = -2.0 * cosW0;
                double b2 = 1.0 - alpha * a;
                double a0 = 1.0 + alpha / a;
                double a1 = -2.0 * cosW0;
                double a2 = 1.0 - alpha / a;
                return new BiquadFilter(b0, b1, b2, a0, a1, a2);
            }

            public double Process(double x)
            {
                double y = _b0 * x + _z1;
                _z1 = _b1 * x - _a1 * y + _z2;
                _z2 = _b2 * x - _a2 * y;
                return y;
            }
        }

        private static float[] ApplyTrainSpeakerDsp(float[] input, string dspMode, int volumePct)
        {
            string mode = string.IsNullOrEmpty(dspMode) ? "off" : dspMode.Trim().ToLowerInvariant();
            double vol = Math.Max(0, Math.Min(200, volumePct)) / 100.0;

            if (mode != "pa" && mode != "subtle")
            {
                float[] outOff = new float[input.Length];
                for (int i = 0; i < input.Length; i++)
                {
                    double s = input[i] * vol;
                    outOff[i] = (float)SoftLimit(s);
                }
                return outOff;
            }

            const double butterworthQ = 0.7071067811865476;
            BiquadFilter hpf;
            BiquadFilter lpf;
            BiquadFilter eq;
            double wetMix;
            double drive;

            if (mode == "pa")
            {
                hpf = BiquadFilter.CreateHighPass(TargetSampleRate, 300.0, butterworthQ);
                lpf = BiquadFilter.CreateLowPass(TargetSampleRate, 3400.0, butterworthQ);
                eq = BiquadFilter.CreatePeakingEq(TargetSampleRate, 1750.0, 2.5, 1.1);
                wetMix = 0.18;
                drive = 1.18;
            }
            else
            {
                hpf = BiquadFilter.CreateHighPass(TargetSampleRate, 180.0, butterworthQ);
                lpf = BiquadFilter.CreateLowPass(TargetSampleRate, 5500.0, butterworthQ);
                eq = BiquadFilter.CreatePeakingEq(TargetSampleRate, 1800.0, 1.0, 1.0);
                wetMix = 0.09;
                drive = 1.06;
            }

            // 4-tap comb cabin reverb (19, 33, 49, 71 ms)
            int[] delayLens = new int[]
            {
                (int)Math.Round(0.019 * TargetSampleRate),
                (int)Math.Round(0.033 * TargetSampleRate),
                (int)Math.Round(0.049 * TargetSampleRate),
                (int)Math.Round(0.071 * TargetSampleRate)
            };
            double[] feedbacks = new double[] { 0.36, 0.33, 0.30, 0.26 };
            double[][] combBufs = new double[4][];
            int[] combIdx = new int[4];
            double[] combDamp = new double[4];
            for (int k = 0; k < 4; k++)
            {
                combBufs[k] = new double[delayLens[k]];
            }

            int tailSamples = (int)Math.Round(0.160 * TargetSampleRate);
            int outLen = input.Length + tailSamples;
            float[] output = new float[outLen];
            double driveNorm = 1.0 / Math.Tanh(drive);

            for (int i = 0; i < outLen; i++)
            {
                double x = i < input.Length ? input[i] : 0.0;
                double filtered = eq.Process(lpf.Process(hpf.Process(x)));
                double driven = Math.Tanh(filtered * drive) * driveNorm;

                double wetSum = 0.0;
                for (int k = 0; k < 4; k++)
                {
                    int idx = combIdx[k];
                    double delayed = combBufs[k][idx];
                    combDamp[k] = combDamp[k] * 0.42 + delayed * 0.58;
                    combBufs[k][idx] = driven + combDamp[k] * feedbacks[k];
                    idx++;
                    if (idx >= delayLens[k])
                    {
                        idx = 0;
                    }
                    combIdx[k] = idx;
                    wetSum += delayed;
                }

                double wet = wetSum * 0.25;
                double mixed = driven * (1.0 - 0.25 * wetMix) + wet * wetMix;
                output[i] = (float)SoftLimit(mixed * vol);
            }

            return output;
        }

        private static double SoftLimit(double sample)
        {
            double abs = Math.Abs(sample);
            if (abs <= 0.88)
            {
                return sample;
            }
            double over = abs - 0.88;
            double limited = 0.88 + 0.11 * Math.Tanh(over / 0.11);
            return sample >= 0.0 ? limited : -limited;
        }

        private static byte[] EncodePcm16MonoWav(float[] samples, int sampleRate)
        {
            int dataBytes = samples.Length * 2;
            byte[] wav = new byte[44 + dataBytes];

            using (MemoryStream ms = new MemoryStream(wav))
            using (BinaryWriter bw = new BinaryWriter(ms, Encoding.ASCII))
            {
                bw.Write((byte)'R');
                bw.Write((byte)'I');
                bw.Write((byte)'F');
                bw.Write((byte)'F');
                bw.Write((uint)(36 + dataBytes));
                bw.Write((byte)'W');
                bw.Write((byte)'A');
                bw.Write((byte)'V');
                bw.Write((byte)'E');

                bw.Write((byte)'f');
                bw.Write((byte)'m');
                bw.Write((byte)'t');
                bw.Write((byte)' ');
                bw.Write((uint)16);
                bw.Write((ushort)1);
                bw.Write((ushort)1);
                bw.Write((uint)sampleRate);
                bw.Write((uint)(sampleRate * 2));
                bw.Write((ushort)2);
                bw.Write((ushort)16);

                bw.Write((byte)'d');
                bw.Write((byte)'a');
                bw.Write((byte)'t');
                bw.Write((byte)'a');
                bw.Write((uint)dataBytes);

                for (int i = 0; i < samples.Length; i++)
                {
                    double scaled = samples[i] * 32767.0;
                    if (scaled > 32767.0) scaled = 32767.0;
                    else if (scaled < -32768.0) scaled = -32768.0;
                    bw.Write((short)Math.Round(scaled));
                }
            }

            return wav;
        }

        // -----------------------------------------------------------------
        // Audio Decoding: Native RIFF/WAV + Windows Media Foundation
        // -----------------------------------------------------------------
        private static float[] DecodeAudioFileTo44100Mono(string fullPath)
        {
            string ext = (Path.GetExtension(fullPath) ?? "").ToLowerInvariant();
            if (ext == ".wav" || ext == ".wave")
            {
                float[] wavSamples;
                if (TryDecodeRiffWav(fullPath, out wavSamples))
                {
                    return wavSamples;
                }
            }
            return DecodeWithMediaFoundation(fullPath);
        }

        private static bool TryDecodeRiffWav(string fullPath, out float[] result)
        {
            result = null;
            byte[] bytes = File.ReadAllBytes(fullPath);
            if (bytes.Length < 44)
            {
                return false;
            }
            if (bytes[0] != 'R' || bytes[1] != 'I' || bytes[2] != 'F' || bytes[3] != 'F' ||
                bytes[8] != 'W' || bytes[9] != 'A' || bytes[10] != 'V' || bytes[11] != 'E')
            {
                return false;
            }

            bool hasFmt = false;
            bool hasData = false;
            ushort audioFormat = 0;
            ushort channels = 0;
            int sampleRate = 0;
            ushort bitsPerSample = 0;
            int dataOffset = 0;
            int dataLength = 0;

            int pos = 12;
            while (pos + 8 <= bytes.Length)
            {
                string chunkId = Encoding.ASCII.GetString(bytes, pos, 4);
                uint chunkSize = BitConverter.ToUInt32(bytes, pos + 4);
                int payloadPos = pos + 8;

                if (payloadPos > bytes.Length)
                {
                    break;
                }

                int avail = bytes.Length - payloadPos;
                int safeSize = chunkSize > (uint)avail ? avail : (int)chunkSize;

                if (chunkId == "fmt " && safeSize >= 16)
                {
                    audioFormat = BitConverter.ToUInt16(bytes, payloadPos);
                    channels = BitConverter.ToUInt16(bytes, payloadPos + 2);
                    sampleRate = (int)BitConverter.ToUInt32(bytes, payloadPos + 4);
                    bitsPerSample = BitConverter.ToUInt16(bytes, payloadPos + 14);

                    if (audioFormat == 0xFFFE && safeSize >= 40)
                    {
                        byte[] guidBytes = new byte[16];
                        Buffer.BlockCopy(bytes, payloadPos + 24, guidBytes, 0, 16);
                        Guid subFormat = new Guid(guidBytes);
                        if (subFormat == MFAudioFormat_PCM)
                        {
                            audioFormat = 1;
                        }
                        else if (subFormat == MFAudioFormat_Float)
                        {
                            audioFormat = 3;
                        }
                    }

                    hasFmt = true;
                }
                else if (chunkId == "data")
                {
                    dataOffset = payloadPos;
                    dataLength = safeSize;
                    hasData = true;
                }

                long next = (long)payloadPos + chunkSize + (chunkSize & 1u);
                if (next <= pos || next > bytes.Length)
                {
                    break;
                }
                pos = (int)next;
            }

            if (!hasFmt || !hasData || channels < 1 || sampleRate <= 0)
            {
                return false;
            }

            bool isFloat = false;
            if (audioFormat == 3 && bitsPerSample == 32)
            {
                isFloat = true;
            }
            else if (audioFormat == 1 && (bitsPerSample == 8 || bitsPerSample == 16 || bitsPerSample == 24 || bitsPerSample == 32))
            {
                isFloat = false;
            }
            else
            {
                return false; // e.g. ADPCM WAV -> let Media Foundation handle it
            }

            float[] mono = ConvertPcmBytesToMonoFloat(bytes, dataOffset, dataLength, isFloat, channels, bitsPerSample);
            result = ResampleLinear(mono, sampleRate, TargetSampleRate);
            return true;
        }

        private static float[] ConvertPcmBytesToMonoFloat(byte[] data, int offset, int length, bool isFloat, int channels, int bitsPerSample)
        {
            if (length <= 0 || channels <= 0)
            {
                return new float[0];
            }

            int bytesPerSample = bitsPerSample / 8;
            int blockAlign = bytesPerSample * channels;
            if (blockAlign <= 0)
            {
                return new float[0];
            }

            int frames = length / blockAlign;
            float[] mono = new float[frames];
            float invChannels = 1.0f / channels;

            for (int f = 0; f < frames; f++)
            {
                int framePos = offset + f * blockAlign;
                double sum = 0.0;

                for (int ch = 0; ch < channels; ch++)
                {
                    int p = framePos + ch * bytesPerSample;
                    double sample = 0.0;

                    if (isFloat && bitsPerSample == 32)
                    {
                        sample = BitConverter.ToSingle(data, p);
                        if (double.IsNaN(sample) || double.IsInfinity(sample))
                        {
                            sample = 0.0;
                        }
                    }
                    else if (bitsPerSample == 8)
                    {
                        sample = (data[p] - 128) / 128.0;
                    }
                    else if (bitsPerSample == 16)
                    {
                        short v = (short)(data[p] | (data[p + 1] << 8));
                        sample = v / 32768.0;
                    }
                    else if (bitsPerSample == 24)
                    {
                        int v = data[p] | (data[p + 1] << 8) | ((sbyte)data[p + 2] << 16);
                        sample = v / 8388608.0;
                    }
                    else if (bitsPerSample == 32)
                    {
                        int v = data[p] | (data[p + 1] << 8) | (data[p + 2] << 16) | (data[p + 3] << 24);
                        sample = v / 2147483648.0;
                    }

                    sum += sample;
                }

                mono[f] = (float)(sum * invChannels);
            }

            return mono;
        }

        private static float[] ResampleLinear(float[] mono, int srcRate, int dstRate)
        {
            if (mono == null || mono.Length == 0)
            {
                return new float[0];
            }
            if (srcRate == dstRate || srcRate <= 0)
            {
                return mono;
            }

            double ratio = (double)srcRate / (double)dstRate;
            int outLen = (int)Math.Max(1, Math.Round((double)mono.Length * (double)dstRate / (double)srcRate));
            float[] resampled = new float[outLen];
            int lastIdx = mono.Length - 1;

            for (int i = 0; i < outLen; i++)
            {
                double srcPos = i * ratio;
                int idx = (int)srcPos;
                if (idx >= lastIdx)
                {
                    resampled[i] = mono[lastIdx];
                }
                else
                {
                    double frac = srcPos - idx;
                    float s0 = mono[idx];
                    float s1 = mono[idx + 1];
                    resampled[i] = (float)(s0 + (s1 - s0) * frac);
                }
            }

            return resampled;
        }

        // -----------------------------------------------------------------
        // Windows Media Foundation P/Invoke & COM Vtable Interfaces
        // -----------------------------------------------------------------
        private const uint MF_VERSION = 0x00020070;
        private const uint MF_SOURCE_READER_ALL_STREAMS = 0xFFFFFFFE;
        private const uint MF_SOURCE_READER_FIRST_AUDIO_STREAM = 0xFFFFFFFD;
        private const uint MF_SOURCE_READERF_ENDOFSTREAM = 0x00000002;
        private const uint MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED = 0x00000020;

        private static readonly Guid MF_MT_MAJOR_TYPE = new Guid("48eba18e-f8c9-4687-bf11-0a74c9f96a8f");
        private static readonly Guid MF_MT_SUBTYPE = new Guid("f7e34c9a-42e8-4714-b74b-cb29d72c35e5");
        private static readonly Guid MF_MT_AUDIO_NUM_CHANNELS = new Guid("37e48bf5-645e-4c5b-89de-ada9e29b696a");
        private static readonly Guid MF_MT_AUDIO_SAMPLES_PER_SECOND = new Guid("5faeeae7-0290-4c31-9e8a-c534f68d9dba");
        private static readonly Guid MF_MT_AUDIO_BITS_PER_SAMPLE = new Guid("f2deb57f-40fa-4764-aa33-ed4f2d1ff669");

        private static readonly Guid MFMediaType_Audio = new Guid("73647561-0000-0010-8000-00AA00389B71");
        private static readonly Guid MFAudioFormat_PCM = new Guid("00000001-0000-0010-8000-00AA00389B71");
        private static readonly Guid MFAudioFormat_Float = new Guid("00000003-0000-0010-8000-00AA00389B71");

        [DllImport("mfplat.dll", ExactSpelling = true)]
        private static extern int MFStartup(uint version, uint dwFlags);

        [DllImport("mfplat.dll", ExactSpelling = true)]
        private static extern int MFShutdown();

        [DllImport("mfplat.dll", ExactSpelling = true)]
        private static extern int MFCreateMediaType(out IMFMediaType ppMFType);

        [DllImport("mfreadwrite.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
        private static extern int MFCreateSourceReaderFromURL(
            [MarshalAs(UnmanagedType.LPWStr)] string pwszURL,
            IntPtr pAttributes,
            out IMFSourceReader ppSourceReader);

        [ComImport]
        [Guid("44ae0fa8-ea31-4109-8d2e-4cae4997c555")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMFMediaType
        {
            // IMFAttributes (30 slots)
            [PreserveSig] int GetItem(ref Guid guidKey, IntPtr pValue);
            [PreserveSig] int GetItemType(ref Guid guidKey, out int pType);
            [PreserveSig] int CompareItem(ref Guid guidKey, IntPtr Value, [MarshalAs(UnmanagedType.Bool)] out bool pbResult);
            [PreserveSig] int Compare(IntPtr pTheirs, int MatchType, [MarshalAs(UnmanagedType.Bool)] out bool pbResult);
            [PreserveSig] int GetUINT32(ref Guid guidKey, out uint punValue);
            [PreserveSig] int GetUINT64(ref Guid guidKey, out ulong punValue);
            [PreserveSig] int GetDouble(ref Guid guidKey, out double pfValue);
            [PreserveSig] int GetGUID(ref Guid guidKey, out Guid pguidValue);
            [PreserveSig] int GetStringLength(ref Guid guidKey, out uint pcchLength);
            [PreserveSig] int GetString(ref Guid guidKey, [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pwszValue, uint cchBufSize, out uint pcchLength);
            [PreserveSig] int GetAllocatedString(ref Guid guidKey, out IntPtr ppwszValue, out uint pcchLength);
            [PreserveSig] int GetBlobSize(ref Guid guidKey, out uint pcbBlobSize);
            [PreserveSig] int GetBlob(ref Guid guidKey, [Out] byte[] pBuf, uint cbBufSize, out uint pcbBlobSize);
            [PreserveSig] int GetAllocatedBlob(ref Guid guidKey, out IntPtr ppBuf, out uint pcbSize);
            [PreserveSig] int GetUnknown(ref Guid guidKey, ref Guid riid, out IntPtr ppv);
            [PreserveSig] int SetItem(ref Guid guidKey, IntPtr Value);
            [PreserveSig] int DeleteItem(ref Guid guidKey);
            [PreserveSig] int DeleteAllItems();
            [PreserveSig] int SetUINT32(ref Guid guidKey, uint unValue);
            [PreserveSig] int SetUINT64(ref Guid guidKey, ulong unValue);
            [PreserveSig] int SetDouble(ref Guid guidKey, double fValue);
            [PreserveSig] int SetGUID(ref Guid guidKey, ref Guid guidValue);
            [PreserveSig] int SetString(ref Guid guidKey, [In, MarshalAs(UnmanagedType.LPWStr)] string wszValue);
            [PreserveSig] int SetBlob(ref Guid guidKey, [In] byte[] pBuf, uint cbBufSize);
            [PreserveSig] int SetUnknown(ref Guid guidKey, [In, MarshalAs(UnmanagedType.IUnknown)] object pUnknown);
            [PreserveSig] int LockStore();
            [PreserveSig] int UnlockStore();
            [PreserveSig] int GetCount(out uint pcItems);
            [PreserveSig] int GetItemByIndex(uint unIndex, out Guid pguidKey, IntPtr pValue);
            [PreserveSig] int CopyAllItems(IntPtr pDest);

            // IMFMediaType (5 slots)
            [PreserveSig] int GetMajorType(out Guid pguidMajorType);
            [PreserveSig] int IsCompressedFormat([MarshalAs(UnmanagedType.Bool)] out bool pfCompressed);
            [PreserveSig] int IsEqual(IMFMediaType pIMediaType, out uint pdwFlags);
            [PreserveSig] int GetRepresentation(Guid guidRepresentation, out IntPtr ppvRepresentation);
            [PreserveSig] int FreeRepresentation(Guid guidRepresentation, IntPtr pvRepresentation);
        }

        [ComImport]
        [Guid("045FA593-8799-42b8-BC8D-8968C6453507")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMFMediaBuffer
        {
            [PreserveSig] int Lock(out IntPtr ppbBuffer, out uint pcbMaxLength, out uint pcbCurrentLength);
            [PreserveSig] int Unlock();
            [PreserveSig] int GetCurrentLength(out uint pcbCurrentLength);
            [PreserveSig] int SetCurrentLength(uint cbCurrentLength);
            [PreserveSig] int GetMaxLength(out uint pcbMaxLength);
        }

        [ComImport]
        [Guid("c40a00f2-b93a-4d80-ae8c-5a1c634f58e4")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMFSample
        {
            // IMFAttributes (30 slots)
            [PreserveSig] int GetItem(ref Guid guidKey, IntPtr pValue);
            [PreserveSig] int GetItemType(ref Guid guidKey, out int pType);
            [PreserveSig] int CompareItem(ref Guid guidKey, IntPtr Value, [MarshalAs(UnmanagedType.Bool)] out bool pbResult);
            [PreserveSig] int Compare(IntPtr pTheirs, int MatchType, [MarshalAs(UnmanagedType.Bool)] out bool pbResult);
            [PreserveSig] int GetUINT32(ref Guid guidKey, out uint punValue);
            [PreserveSig] int GetUINT64(ref Guid guidKey, out ulong punValue);
            [PreserveSig] int GetDouble(ref Guid guidKey, out double pfValue);
            [PreserveSig] int GetGUID(ref Guid guidKey, out Guid pguidValue);
            [PreserveSig] int GetStringLength(ref Guid guidKey, out uint pcchLength);
            [PreserveSig] int GetString(ref Guid guidKey, [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pwszValue, uint cchBufSize, out uint pcchLength);
            [PreserveSig] int GetAllocatedString(ref Guid guidKey, out IntPtr ppwszValue, out uint pcchLength);
            [PreserveSig] int GetBlobSize(ref Guid guidKey, out uint pcbBlobSize);
            [PreserveSig] int GetBlob(ref Guid guidKey, [Out] byte[] pBuf, uint cbBufSize, out uint pcbBlobSize);
            [PreserveSig] int GetAllocatedBlob(ref Guid guidKey, out IntPtr ppBuf, out uint pcbSize);
            [PreserveSig] int GetUnknown(ref Guid guidKey, ref Guid riid, out IntPtr ppv);
            [PreserveSig] int SetItem(ref Guid guidKey, IntPtr Value);
            [PreserveSig] int DeleteItem(ref Guid guidKey);
            [PreserveSig] int DeleteAllItems();
            [PreserveSig] int SetUINT32(ref Guid guidKey, uint unValue);
            [PreserveSig] int SetUINT64(ref Guid guidKey, ulong unValue);
            [PreserveSig] int SetDouble(ref Guid guidKey, double fValue);
            [PreserveSig] int SetGUID(ref Guid guidKey, ref Guid guidValue);
            [PreserveSig] int SetString(ref Guid guidKey, [In, MarshalAs(UnmanagedType.LPWStr)] string wszValue);
            [PreserveSig] int SetBlob(ref Guid guidKey, [In] byte[] pBuf, uint cbBufSize);
            [PreserveSig] int SetUnknown(ref Guid guidKey, [In, MarshalAs(UnmanagedType.IUnknown)] object pUnknown);
            [PreserveSig] int LockStore();
            [PreserveSig] int UnlockStore();
            [PreserveSig] int GetCount(out uint pcItems);
            [PreserveSig] int GetItemByIndex(uint unIndex, out Guid pguidKey, IntPtr pValue);
            [PreserveSig] int CopyAllItems(IntPtr pDest);

            // IMFSample (14 slots)
            [PreserveSig] int GetSampleFlags(out uint pdwSampleFlags);
            [PreserveSig] int SetSampleFlags(uint dwSampleFlags);
            [PreserveSig] int GetSampleTime(out long phnsSampleTime);
            [PreserveSig] int SetSampleTime(long hnsSampleTime);
            [PreserveSig] int GetSampleDuration(out long phnsDuration);
            [PreserveSig] int SetSampleDuration(long hnsDuration);
            [PreserveSig] int GetBufferCount(out uint pdwBufferCount);
            [PreserveSig] int GetBufferByIndex(uint dwIndex, out IMFMediaBuffer ppBuffer);
            [PreserveSig] int ConvertToContiguousBuffer(out IMFMediaBuffer ppBuffer);
            [PreserveSig] int AddBuffer(IMFMediaBuffer pBuffer);
            [PreserveSig] int RemoveBufferByIndex(uint dwIndex);
            [PreserveSig] int RemoveAllBuffers();
            [PreserveSig] int GetTotalLength(out uint pcbTotalLength);
            [PreserveSig] int CopyToBuffer(IMFMediaBuffer pBuffer);
        }

        [ComImport]
        [Guid("70ae66f2-c809-4e4f-8915-bdcb406b7993")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMFSourceReader
        {
            [PreserveSig] int GetStreamSelection(uint dwStreamIndex, [MarshalAs(UnmanagedType.Bool)] out bool pfSelected);
            [PreserveSig] int SetStreamSelection(uint dwStreamIndex, [MarshalAs(UnmanagedType.Bool)] bool fSelected);
            [PreserveSig] int GetNativeMediaType(uint dwStreamIndex, uint dwMediaTypeIndex, out IMFMediaType ppMediaType);
            [PreserveSig] int GetCurrentMediaType(uint dwStreamIndex, out IMFMediaType ppMediaType);
            [PreserveSig] int SetCurrentMediaType(uint dwStreamIndex, IntPtr pdwReserved, IMFMediaType pMediaType);
            [PreserveSig] int SetCurrentPosition(ref Guid guidTimeFormat, IntPtr varPosition);
            [PreserveSig] int ReadSample(uint dwStreamIndex, uint dwControlFlags, out uint pdwActualStreamIndex, out uint pdwStreamFlags, out long pllTimestamp, out IMFSample ppSample);
            [PreserveSig] int Flush(uint dwStreamIndex);
            [PreserveSig] int GetServiceForStream(uint dwStreamIndex, ref Guid guidService, ref Guid riid, out IntPtr ppvObject);
            [PreserveSig] int GetPresentationAttribute(uint dwStreamIndex, ref Guid guidAttribute, IntPtr pvarAttribute);
        }

        private static float[] DecodeWithMediaFoundation(string fullPath)
        {
            bool mfStarted = false;
            IMFSourceReader reader = null;
            IMFMediaType reqType = null;
            IMFMediaType curType = null;

            try
            {
                int hr = MFStartup(MF_VERSION, 0);
                ThrowIfFailed(hr, "MFStartup");
                mfStarted = true;

                hr = MFCreateSourceReaderFromURL(fullPath, IntPtr.Zero, out reader);
                ThrowIfFailed(hr, "MFCreateSourceReaderFromURL");
                if (reader == null)
                {
                    throw new InvalidOperationException("MFCreateSourceReaderFromURL returned null.");
                }

                reader.SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS, false);
                hr = reader.SetStreamSelection(MF_SOURCE_READER_FIRST_AUDIO_STREAM, true);
                ThrowIfFailed(hr, "SetStreamSelection(FirstAudio)");

                // Tier 1: Ask MF to decode, downmix, and resample directly to 44100 Hz mono 16-bit PCM
                hr = CreatePcmMediaType(true, 16, 1, (uint)TargetSampleRate, out reqType);
                ThrowIfFailed(hr, "MFCreateMediaType");
                hr = reader.SetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, IntPtr.Zero, reqType);
                ReleaseCom(ref reqType);

                // Tier 2 fallback: Ask only PCM 16-bit (preserve native channels/sampleRate)
                if (hr < 0)
                {
                    int hr2 = CreatePcmMediaType(true, 16, 0, 0, out reqType);
                    ThrowIfFailed(hr2, "MFCreateMediaType(fallback16)");
                    hr = reader.SetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, IntPtr.Zero, reqType);
                    ReleaseCom(ref reqType);
                }

                // Tier 3 fallback: Ask only PCM (preserve native bits/channels/sampleRate)
                if (hr < 0)
                {
                    int hr3 = CreatePcmMediaType(false, 0, 0, 0, out reqType);
                    ThrowIfFailed(hr3, "MFCreateMediaType(fallbackPcm)");
                    hr = reader.SetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, IntPtr.Zero, reqType);
                    ReleaseCom(ref reqType);
                }

                ThrowIfFailed(hr, "SetCurrentMediaType");

                int channels;
                int sampleRate;
                int bitsPerSample;
                bool isFloat;
                ReadCurrentAudioFormat(reader, out channels, out sampleRate, out bitsPerSample, out isFloat);

                List<float[]> chunks = new List<float[]>();
                int totalResampled = 0;

                while (true)
                {
                    uint actualStreamIndex;
                    uint flags;
                    long timestamp;
                    IMFSample sample = null;

                    try
                    {
                        hr = reader.ReadSample(
                            MF_SOURCE_READER_FIRST_AUDIO_STREAM,
                            0,
                            out actualStreamIndex,
                            out flags,
                            out timestamp,
                            out sample);
                        ThrowIfFailed(hr, "ReadSample");

                        if ((flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) != 0)
                        {
                            ReadCurrentAudioFormat(reader, out channels, out sampleRate, out bitsPerSample, out isFloat);
                        }

                        if (sample != null)
                        {
                            IMFMediaBuffer buffer = null;
                            try
                            {
                                hr = sample.ConvertToContiguousBuffer(out buffer);
                                ThrowIfFailed(hr, "ConvertToContiguousBuffer");
                                if (buffer != null)
                                {
                                    IntPtr ptr = IntPtr.Zero;
                                    bool locked = false;
                                    try
                                    {
                                        uint maxLen;
                                        uint curLen;
                                        hr = buffer.Lock(out ptr, out maxLen, out curLen);
                                        ThrowIfFailed(hr, "IMFMediaBuffer.Lock");
                                        locked = true;

                                        if (curLen > 0 && ptr != IntPtr.Zero)
                                        {
                                            byte[] raw = new byte[curLen];
                                            Marshal.Copy(ptr, raw, 0, (int)curLen);
                                            float[] mono = ConvertPcmBytesToMonoFloat(raw, 0, raw.Length, isFloat, channels, bitsPerSample);
                                            float[] resampled = ResampleLinear(mono, sampleRate, TargetSampleRate);
                                            if (resampled.Length > 0)
                                            {
                                                chunks.Add(resampled);
                                                totalResampled += resampled.Length;
                                            }
                                        }
                                    }
                                    finally
                                    {
                                        if (locked)
                                        {
                                            buffer.Unlock();
                                        }
                                    }
                                }
                            }
                            finally
                            {
                                ReleaseCom(ref buffer);
                            }
                        }

                        if ((flags & MF_SOURCE_READERF_ENDOFSTREAM) != 0)
                        {
                            break;
                        }
                    }
                    finally
                    {
                        ReleaseCom(ref sample);
                    }
                }

                float[] result = new float[totalResampled];
                int offset = 0;
                for (int i = 0; i < chunks.Count; i++)
                {
                    float[] c = chunks[i];
                    Buffer.BlockCopy(c, 0, result, offset * 4, c.Length * 4);
                    offset += c.Length;
                }
                return result;
            }
            finally
            {
                ReleaseCom(ref curType);
                ReleaseCom(ref reqType);
                ReleaseCom(ref reader);
                if (mfStarted)
                {
                    MFShutdown();
                }
            }
        }

        private static int CreatePcmMediaType(bool setBits, uint bitsPerSample, uint channels, uint sampleRate, out IMFMediaType mediaType)
        {
            int hr = MFCreateMediaType(out mediaType);
            if (hr < 0 || mediaType == null)
            {
                return hr;
            }

            Guid kMajor = MF_MT_MAJOR_TYPE;
            Guid vAudio = MFMediaType_Audio;
            hr = mediaType.SetGUID(ref kMajor, ref vAudio);
            if (hr < 0) return hr;

            Guid kSub = MF_MT_SUBTYPE;
            Guid vPcm = MFAudioFormat_PCM;
            hr = mediaType.SetGUID(ref kSub, ref vPcm);
            if (hr < 0) return hr;

            if (setBits && bitsPerSample > 0)
            {
                Guid kBits = MF_MT_AUDIO_BITS_PER_SAMPLE;
                hr = mediaType.SetUINT32(ref kBits, bitsPerSample);
                if (hr < 0) return hr;
            }
            if (channels > 0)
            {
                Guid kCh = MF_MT_AUDIO_NUM_CHANNELS;
                hr = mediaType.SetUINT32(ref kCh, channels);
                if (hr < 0) return hr;
            }
            if (sampleRate > 0)
            {
                Guid kRate = MF_MT_AUDIO_SAMPLES_PER_SECOND;
                hr = mediaType.SetUINT32(ref kRate, sampleRate);
                if (hr < 0) return hr;
            }
            return 0;
        }

        private static void ReadCurrentAudioFormat(
            IMFSourceReader reader,
            out int channels,
            out int sampleRate,
            out int bitsPerSample,
            out bool isFloat)
        {
            IMFMediaType curType = null;
            try
            {
                int hr = reader.GetCurrentMediaType(MF_SOURCE_READER_FIRST_AUDIO_STREAM, out curType);
                ThrowIfFailed(hr, "GetCurrentMediaType");

                Guid kSub = MF_MT_SUBTYPE;
                Guid subtype;
                hr = curType.GetGUID(ref kSub, out subtype);
                ThrowIfFailed(hr, "GetGUID(MF_MT_SUBTYPE)");

                isFloat = (subtype == MFAudioFormat_Float);

                Guid kCh = MF_MT_AUDIO_NUM_CHANNELS;
                uint uCh;
                hr = curType.GetUINT32(ref kCh, out uCh);
                ThrowIfFailed(hr, "GetUINT32(MF_MT_AUDIO_NUM_CHANNELS)");

                Guid kRate = MF_MT_AUDIO_SAMPLES_PER_SECOND;
                uint uRate;
                hr = curType.GetUINT32(ref kRate, out uRate);
                ThrowIfFailed(hr, "GetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND)");

                Guid kBits = MF_MT_AUDIO_BITS_PER_SAMPLE;
                uint uBits;
                hr = curType.GetUINT32(ref kBits, out uBits);
                ThrowIfFailed(hr, "GetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE)");

                channels = (int)uCh;
                sampleRate = (int)uRate;
                bitsPerSample = (int)uBits;
            }
            finally
            {
                ReleaseCom(ref curType);
            }
        }

        private static void ThrowIfFailed(int hr, string operation)
        {
            if (hr < 0)
            {
                throw new InvalidOperationException(
                    operation + " failed with HRESULT 0x" + hr.ToString("X8"));
            }
        }

        private static void ReleaseCom<T>(ref T comObj) where T : class
        {
            if (comObj != null)
            {
                try
                {
                    Marshal.ReleaseComObject(comObj);
                }
                catch
                {
                }
                comObj = null;
            }
        }
    }
}
