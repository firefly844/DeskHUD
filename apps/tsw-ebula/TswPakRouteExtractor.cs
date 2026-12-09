using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

namespace XeneonHud
{
    public class PakRouteListItem
    {
        public string key;
        public string name;
        public string pakFile;
        public string pakPath;
        public double sizeMb;
        public bool cached;
        public string cacheFile;
        public string extractedAt;
    }

    public class PakRouteRibbon
    {
        public int id;
        public string guid;
        public string sNode;
        public string eNode;
        public double lenM;
        public double grad;
        public double elevM;
        public int vmax;
        public List<double[]> pts;
    }

    public class PakRouteSignal
    {
        public string id;
        public string disp;
        public bool zs3;
        public string dir;
        public double lat;
        public double lon;
        public double hdg;
        public int rid;
        public double t;
        public string cls;
    }

    public class PakRouteSpeed
    {
        public int kmh;
        public int secKmh;
        public int gntKmh;
        public string gntType;
        public string dir;
        public double lat;
        public double lon;
        public int rid;
        public double s;
        public double e;
    }

    public class PakRouteMarker
    {
        public string name;
        public string type;
        public double lat;
        public double lon;
        public double sLat;
        public double sLon;
        public double eLat;
        public double eLon;
        public double lenM;
        public int rid;
    }

    public class PakRouteStats
    {
        public int schemaVersion;
        public string key;
        public string name;
        public string pakFile;
        public string tswDir;
        public double centralLat;
        public double centralLon;
        public int utmZone;
        public int tilesScanned;
        public long elapsedMs;
        public int ribbonCount;
        public int signalCount;
        public int speedCount;
        public int platformCount;
        public int tunnelCount;
        public int sidingCount;
        public int gradientCount;
        public double minLat;
        public double maxLat;
        public double minLon;
        public double maxLon;
    }

    public class PakRouteData : PakRouteStats
    {
        public bool ok;
        public string error;
        public string extractedAt;
        public List<PakRouteRibbon> ribbons;
        public List<PakRouteSignal> signals;
        public List<PakRouteSpeed> speeds;
        public List<PakRouteMarker> markers;
    }

    public class PakWaypoint
    {
        public double lat;
        public double lon;
        public List<int> candidateRibbonIds;
        public bool allowReverse;
    }

    public class PakRoutedEntry
    {
        public double km;
        public double lat;
        public double lon;
        public double ormLat;
        public double ormLon;
        public double vmax;
        public double grad;
        public string kind;
        public string tag;
        public string label;
        public string detail;
        public string dir;
        public string refCode;
        public string ds100;
        public double lengthM;
        public bool isHp;
        public bool isPortal;
        public bool isZs3;
        public bool isGnt;
        public double gntRegVmax;
        public string sigId;
        public string cls;
        public string source;
        public string time;
        public string arr;
        public string dep;
        public string door;
        public string platform;
        public bool isScheduledStop;
        public bool isPassingStation;
        public bool isFinalStop;
        public bool isTunnelExt;
        public double tunnelOffsetMin;
    }

    public class PakTimetableStop
    {
        public string name;
        public string station;
        public string arr;
        public string dep;
        public string door;
        public bool isTunnelExt;
        public double tunnelOffsetMin;
    }

    public class PakTimetableService
    {
        public string id;
        public string name;
        public string title;
        public string serviceClass;
        public List<PakTimetableStop> stops;
    }

    public class PakRoutePathResult
    {
        public bool ok;
        public string error;
        public string key;
        public string name;
        public string fromNode;
        public string toNode;
        public double lengthKm;
        public int ribbonCount;
        public int signalCount;
        public int speedCount;
        public int stationCount;
        public int tunnelCount;
        public double minGrad;
        public double maxGrad;
        public long elapsedMs;
        public bool hasGntData;
        public string gntLabel;
        public string serviceName;
        public string serviceTitle;
        public string serviceClass;
        public int totalStops;
        public int matchedStops;
        public List<string> unmatchedStops;
        public List<PakWaypoint> resolvedWaypoints;
        public List<double[]> polyline;
        public List<PakRoutedEntry> entries;
    }

    public class PakGeoIndexEntry
    {
        public string key;
        public string name;
        public string pakFile;
        public string pakPath;
        public long sizeBytes;
        public long lastWriteTicks;
        public double centralLat;
        public double centralLon;
        public int utmZone;
        public double minLat;
        public double maxLat;
        public double minLon;
        public double maxLon;
        public List<string> tiles;
    }

    public class PakGeoMatch
    {
        public string key;
        public string name;
        public string pakFile;
        public string pakPath;
        public long sizeBytes;
        public double tileDistKm;
        public bool exactTileHit;
    }

    public class PakServiceMatchResult
    {
        public bool matched;
        public double score;
        public int stopIdx;
        public PakTimetableService service;
        public string fromStation;
        public string toStation;
        public string error;
    }

    public class PakCorridorPlan
    {
        public string dlcId;
        public string corridorKey;
        public string segmentId;
        public string lineId;
        public string fromStation;
        public string toStation;
        public string clsTag;
        public string viaStation;
        public int serviceCount;
        public PakTimetableService representative;
        public List<PakTimetableService> memberServices;
    }

    public class PakScenarioFallbackMatch
    {
        public bool matched;
        public string dlcId;
        public string segmentId;
        public string lineId;
        public string fromNode;
        public string toNode;
        public int entryCount;
        public double lengthKm;
        public double score;
        public double gpsDistM;
        public int aheadHits;
    }

    public static class TswPakRouteExtractor
    {
        private const int CurrentRouteSchemaVersion = 5;
        private static readonly object _pakFilterLock = new object();
        private static readonly Dictionary<string, bool> _hasTrackTilesCache = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        private static readonly object _routeObjLock = new object();
        private static readonly Dictionary<string, PakRouteData> _routeObjCache = new Dictionary<string, PakRouteData>(StringComparer.OrdinalIgnoreCase);
        private static readonly object _geoIndexLock = new object();
        private static Dictionary<string, PakGeoIndexEntry> _geoIndexMem = null;

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetFileTime(SafeFileHandle hFile, IntPtr lpCreationTime, IntPtr lpLastAccessTime, out long lpLastWriteTime);

        private static FileStream OpenPakRead(string pakPath)
        {
            return new FileStream(pakPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        }

        private static bool TryGetPakFileMeta(string pakPath, out long length, out long lastWriteTicks)
        {
            length = 0L;
            lastWriteTicks = 0L;
            if (string.IsNullOrEmpty(pakPath)) return false;
            try
            {
                FileInfo fi = new FileInfo(pakPath);
                if (!fi.Exists) return false;
                bool isReparse = (fi.Attributes & FileAttributes.ReparsePoint) != 0;
                if (!isReparse && fi.Length > 0L)
                {
                    length = fi.Length;
                    lastWriteTicks = fi.LastWriteTimeUtc.Ticks;
                    return true;
                }
                using (FileStream fs = OpenPakRead(pakPath))
                {
                    length = fs.Length;
                    long ftWrite;
                    if (GetFileTime(fs.SafeFileHandle, IntPtr.Zero, IntPtr.Zero, out ftWrite) && ftWrite > 0L)
                    {
                        lastWriteTicks = DateTime.FromFileTimeUtc(ftWrite).Ticks;
                    }
                    else
                    {
                        lastWriteTicks = fi.LastWriteTimeUtc.Ticks;
                    }
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        private static string[] FindPakFiles(string rootDir)
        {
            List<string> results = new List<string>();
            if (string.IsNullOrEmpty(rootDir) || !Directory.Exists(rootDir)) return results.ToArray();

            HashSet<string> visitedDirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            HashSet<string> seenFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Queue<string> dirQueue = new Queue<string>();
            Queue<int> depthQueue = new Queue<int>();

            string rootFull = rootDir;
            try { rootFull = Path.GetFullPath(rootDir).TrimEnd('\\', '/'); } catch { }
            visitedDirs.Add(rootFull);
            dirQueue.Enqueue(rootDir);
            depthQueue.Enqueue(0);

            const int maxDepth = 4;
            while (dirQueue.Count > 0)
            {
                string curDir = dirQueue.Dequeue();
                int depth = depthQueue.Dequeue();

                try
                {
                    string[] files = Directory.GetFiles(curDir, "*.pak");
                    foreach (string f in files)
                    {
                        if (!string.IsNullOrEmpty(f) && seenFiles.Add(f))
                        {
                            results.Add(f);
                        }
                    }
                }
                catch { }

                if (depth >= maxDepth) continue;

                try
                {
                    string[] subDirs = Directory.GetDirectories(curDir);
                    foreach (string sub in subDirs)
                    {
                        if (string.IsNullOrEmpty(sub)) continue;
                        string normSub = sub;
                        try { normSub = Path.GetFullPath(sub).TrimEnd('\\', '/'); } catch { }
                        if (visitedDirs.Add(normSub))
                        {
                            dirQueue.Enqueue(sub);
                            depthQueue.Enqueue(depth + 1);
                        }
                    }
                }
                catch { }
            }

            results.Sort(StringComparer.OrdinalIgnoreCase);
            return results.ToArray();
        }
        private class RawCurve
        {
            public bool isArc;
            public double lenCm;
            public double tx;
            public double ty;
            public double radiusCm;
        }

        private class RawVertCurve
        {
            public double startHeightCm;
            public double vtx;
            public double vtz;
        }

        private class RawSignal
        {
            public string sigId;
            public string dispId;
            public bool hasZs3;
            public double locT;
            public Guid propGuid;
            public string cls;
        }

        private class RawSpeed
        {
            public double primaryMs;
            public double secondaryMs;
            public double gntMs;
            public string gntType;
            public double startT;
            public double endT;
            public Guid propGuid;
        }

        private class RawMarker
        {
            public string name;
            public string type;
            public double startT;
            public double endT;
            public Guid propGuid;
        }

        private class RawRibbon
        {
            public int id;
            public Guid ribbonGuid;
            public Guid startNodeGuid;
            public Guid endNodeGuid;
            public double x0Cm;
            public double y0Cm;
            public double z0Cm;
            public RawCurve curve;
            public RawVertCurve vertCurve;
            public int baseVmax;
            public List<int> fwdRefs;
            public List<int> revRefs;
            public Dictionary<int, RawSignal> tileSignals;
            public Dictionary<int, RawSpeed> tileSpeeds;
            public Dictionary<int, RawMarker> tileMarkers;
        }

        private static string DetectTswDir()
        {
            try
            {
                foreach (Process p in Process.GetProcesses())
                {
                    try
                    {
                        string pn = p.ProcessName.ToLowerInvariant();
                        if (pn.Contains("trainsimworld") || pn.Contains("ts2prototype"))
                        {
                            string exe = p.MainModule != null ? p.MainModule.FileName : "";
                            if (!string.IsNullOrEmpty(exe))
                            {
                                DirectoryInfo d = new DirectoryInfo(Path.GetDirectoryName(exe));
                                while (d != null && !Directory.Exists(Path.Combine(d.FullName, @"WindowsNoEditor\TS2Prototype\Content\DLC")))
                                {
                                    d = d.Parent;
                                }
                                if (d != null) return d.FullName;
                            }
                        }
                    }
                    catch { }
                }
            }
            catch { }

            string[] roots = new string[]
            {
                @"C:\Program Files (x86)\Steam\steamapps\common",
                @"C:\Program Files\Steam\steamapps\common",
                @"D:\SteamLibrary\steamapps\common",
                @"E:\SteamLibrary\steamapps\common",
                @"F:\SteamLibrary\steamapps\common",
                @"D:\Steam\steamapps\common",
                @"C:\SteamLibrary\steamapps\common"
            };
            string best = "";
            DateTime bestTime = DateTime.MinValue;
            foreach (string r in roots)
            {
                if (!Directory.Exists(r)) continue;
                try
                {
                    foreach (string dir in Directory.GetDirectories(r, "Train Sim World*"))
                    {
                        if (Directory.Exists(Path.Combine(dir, @"WindowsNoEditor\TS2Prototype\Content\DLC")))
                        {
                            DateTime mt = Directory.GetLastWriteTimeUtc(dir);
                            if (mt > bestTime) { bestTime = mt; best = dir; }
                        }
                    }
                }
                catch { }
            }
            return best;
        }

        private static string ResolveDlcDir(string explicitDir, out string resolvedRoot)
        {
            resolvedRoot = "";
            if (!string.IsNullOrWhiteSpace(explicitDir))
            {
                string cand = explicitDir.Trim().Trim('"').TrimEnd('\\', '/');
                if (!Directory.Exists(cand)) return "";

                string subWin = Path.Combine(cand, @"WindowsNoEditor\TS2Prototype\Content\DLC");
                if (Directory.Exists(subWin))
                {
                    resolvedRoot = cand;
                    return subWin;
                }
                string subProto = Path.Combine(cand, @"TS2Prototype\Content\DLC");
                if (Directory.Exists(subProto))
                {
                    DirectoryInfo par = Directory.GetParent(cand);
                    resolvedRoot = par != null ? par.FullName : cand;
                    return subProto;
                }
                string subContent = Path.Combine(cand, @"Content\DLC");
                if (Directory.Exists(subContent))
                {
                    resolvedRoot = cand;
                    return subContent;
                }
                string subDlc = Path.Combine(cand, "DLC");
                if (Directory.Exists(subDlc))
                {
                    resolvedRoot = cand;
                    return subDlc;
                }
                try
                {
                    if (FindPakFiles(cand).Length > 0 ||
                        string.Equals(Path.GetFileName(cand), "DLC", StringComparison.OrdinalIgnoreCase))
                    {
                        resolvedRoot = cand;
                        return cand;
                    }
                }
                catch { }
                return "";
            }

            string autoRoot = DetectTswDir();
            if (string.IsNullOrEmpty(autoRoot)) return "";
            resolvedRoot = autoRoot;
            string autoDlc = Path.Combine(autoRoot, @"WindowsNoEditor\TS2Prototype\Content\DLC");
            return Directory.Exists(autoDlc) ? autoDlc : "";
        }

        private static string StripPakPrefix(string pakFileName)
        {
            string s = Path.GetFileNameWithoutExtension(pakFileName ?? "");
            if (s.StartsWith("TS2Prototype-WindowsNoEditor-", StringComparison.OrdinalIgnoreCase))
            {
                s = s.Substring("TS2Prototype-WindowsNoEditor-".Length);
            }
            return s;
        }

        public static string NormalizeKey(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            string stripped = StripPakPrefix(s);
            return Regex.Replace(stripped.ToLowerInvariant(), @"[^a-z0-9]+", "");
        }

        private static string ShortGuid(Guid g)
        {
            if (g == Guid.Empty) return "";
            return g.ToString("N").Substring(0, 12);
        }

        private static double R1(double v) { return Math.Round(v, 1); }
        private static double R4(double v) { return Math.Round(v, 4); }
        private static double R6(double v) { return Math.Round(v, 6); }

        private static string ReadFStr(BinaryReader br)
        {
            int len = br.ReadInt32();
            if (len == 0) return "";
            if (len < 0)
            {
                int cnt = -len;
                if (cnt > 250000) throw new InvalidDataException("Bad UTF-16 FString length");
                byte[] b = br.ReadBytes(cnt * 2);
                return Encoding.Unicode.GetString(b).TrimEnd('\0');
            }
            else
            {
                if (len > 250000) throw new InvalidDataException("Bad UTF-8 FString length");
                byte[] b = br.ReadBytes(len);
                return Encoding.UTF8.GetString(b).TrimEnd('\0');
            }
        }

        private static string ReadFName(BinaryReader br, string[] names)
        {
            int idx = br.ReadInt32();
            int num = br.ReadInt32();
            if (idx < 0 || idx >= names.Length) return "";
            return num > 0 ? (names[idx] + "_" + (num - 1)) : names[idx];
        }

        private static string ReadFText(BinaryReader br, long endPos)
        {
            if (br.BaseStream.Position + 5 > endPos)
            {
                br.BaseStream.Position = endPos;
                return "";
            }
            br.ReadUInt32();
            byte histType = br.ReadByte();
            if (histType == 0)
            {
                try
                {
                    ReadFStr(br);
                    ReadFStr(br);
                    string src = ReadFStr(br);
                    br.BaseStream.Position = endPos;
                    return src;
                }
                catch
                {
                    br.BaseStream.Position = endPos;
                    return "";
                }
            }
            br.BaseStream.Position = endPos;
            return "";
        }

        private static bool ReadPropertyTag(
            BinaryReader br, string[] names,
            out string propName, out string propType, out int size,
            out string structName, out string innerType, out bool boolVal)
        {
            propName = ""; propType = ""; size = 0; structName = ""; innerType = ""; boolVal = false;
            if (br.BaseStream.Position + 8 > br.BaseStream.Length) return false;
            propName = ReadFName(br, names);
            if (string.IsNullOrEmpty(propName) || propName == "None") return false;
            propType = ReadFName(br, names);
            size = br.ReadInt32();
            br.ReadInt32(); // arrayIndex

            if (propType == "StructProperty")
            {
                structName = ReadFName(br, names);
                br.ReadBytes(16);
            }
            else if (propType == "BoolProperty")
            {
                boolVal = br.ReadByte() != 0;
            }
            else if (propType == "ByteProperty" || propType == "EnumProperty" || propType == "ArrayProperty" || propType == "SetProperty")
            {
                innerType = ReadFName(br, names);
            }
            else if (propType == "MapProperty")
            {
                innerType = ReadFName(br, names);
                ReadFName(br, names);
            }
            byte hasGuid = br.ReadByte();
            if (hasGuid != 0) br.ReadBytes(16);
            return true;
        }

        private static Dictionary<string, int> ReadPakIndex(FileStream fs, BinaryReader br, out byte[] encBuf, out string[] compNames)
        {
            encBuf = null;
            compNames = new string[0];
            if (fs.Length < 256) return null;

            byte[] tail = new byte[256];
            fs.Seek(fs.Length - 256L, SeekOrigin.Begin);
            fs.Read(tail, 0, 256);

            int magicPos = -1;
            for (int i = 0; i <= 252; i++)
            {
                if (tail[i] == 0xE1 && tail[i + 1] == 0x12 && tail[i + 2] == 0x6F && tail[i + 3] == 0x5A)
                {
                    magicPos = i;
                    break;
                }
            }
            if (magicPos < 0) return null;

            long footerStart = fs.Length - 256L + magicPos;
            fs.Seek(footerStart, SeekOrigin.Begin);
            br.ReadUInt32(); // magic
            int pakVer = br.ReadInt32();
            long indexOffset = br.ReadInt64();
            br.ReadInt64(); // indexSize
            br.ReadBytes(20); // indexHash

            List<string> cmList = new List<string>();
            if (pakVer >= 8)
            {
                for (int c = 0; c < 5; c++)
                {
                    byte[] cb = br.ReadBytes(32);
                    int z = Array.IndexOf(cb, (byte)0);
                    string cn = Encoding.ASCII.GetString(cb, 0, z >= 0 ? z : 32).Trim();
                    if (!string.IsNullOrEmpty(cn)) cmList.Add(cn);
                }
            }
            compNames = cmList.ToArray();

            fs.Seek(indexOffset, SeekOrigin.Begin);
            ReadFStr(br); // mountPoint
            br.ReadInt32(); // numEntries
            br.ReadUInt64(); // pathHashSeed
            int hasPathHash = br.ReadInt32();
            if (hasPathHash != 0)
            {
                br.ReadInt64();
                br.ReadInt64();
                br.ReadBytes(20);
            }
            int hasFullDir = br.ReadInt32();
            long fullDirOff = 0;
            if (hasFullDir != 0)
            {
                fullDirOff = br.ReadInt64();
                br.ReadInt64();
                br.ReadBytes(20);
            }
            int encSize = br.ReadInt32();
            if (encSize <= 0 || encSize > 120 * 1024 * 1024 || fullDirOff <= 0) return null;
            encBuf = br.ReadBytes(encSize);

            Dictionary<string, int> fileOffsets = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            fs.Seek(fullDirOff, SeekOrigin.Begin);
            int dirCnt = br.ReadInt32();
            for (int d = 0; d < dirCnt; d++)
            {
                string dirName = ReadFStr(br);
                int fCnt = br.ReadInt32();
                for (int f = 0; f < fCnt; f++)
                {
                    string fName = ReadFStr(br);
                    int encOff = br.ReadInt32();
                    if (encOff >= 0) fileOffsets[dirName + fName] = encOff;
                }
            }
            return fileOffsets;
        }

        private static byte[] ExtractPakEntry(FileStream fs, BinaryReader br, byte[] encBuf, int encOffset, string[] compNames)
        {
            using (MemoryStream ems = new MemoryStream(encBuf))
            using (BinaryReader ebr = new BinaryReader(ems))
            {
                ems.Seek(encOffset, SeekOrigin.Begin);
                uint flags = ebr.ReadUInt32();
                bool isOffset32 = ((flags >> 31) & 1) != 0;
                bool isUncomp32 = ((flags >> 30) & 1) != 0;
                bool isEncrypted = ((flags >> 22) & 1) != 0;
                if (isEncrypted) return null;

                long offset = isOffset32 ? (long)ebr.ReadUInt32() : ebr.ReadInt64();
                long uncompSize = isUncomp32 ? (long)ebr.ReadUInt32() : ebr.ReadInt64();
                if (uncompSize <= 0 || uncompSize > 1024L * 1024L * 1024L) return null;

                fs.Seek(offset, SeekOrigin.Begin);
                br.ReadInt64(); // dummy offset
                br.ReadInt64(); // compSize
                long hUncomp = br.ReadInt64();
                if (hUncomp <= 0 || hUncomp > 1024L * 1024L * 1024L) return null;
                int hCompMethod = br.ReadInt32();
                br.ReadBytes(20); // sha1
                List<long[]> blocks = new List<long[]>();
                if (hCompMethod != 0)
                {
                    int bCnt = br.ReadInt32();
                    if (bCnt <= 0 || bCnt > 65536) return null;
                    for (int i = 0; i < bCnt; i++)
                    {
                        long s = br.ReadInt64();
                        long e = br.ReadInt64();
                        blocks.Add(new long[] { s, e });
                    }
                }
                byte hFlags = br.ReadByte();
                if ((hFlags & 1) != 0) return null;
                br.ReadUInt32(); // blockSize

                if (hCompMethod == 0)
                {
                    return br.ReadBytes((int)hUncomp);
                }

                string mName = (hCompMethod >= 1 && hCompMethod <= compNames.Length) ? compNames[hCompMethod - 1] : "";
                if (!mName.Equals("Zlib", StringComparison.OrdinalIgnoreCase)) return null;

                byte[] outBuf = new byte[(int)hUncomp];
                using (MemoryStream outMs = new MemoryStream(outBuf, 0, outBuf.Length, true))
                {
                    foreach (long[] b in blocks)
                    {
                        fs.Seek(offset + b[0], SeekOrigin.Begin);
                        int bLen = (int)(b[1] - b[0]);
                        if (bLen <= 2) return null;
                        byte[] cData = br.ReadBytes(bLen);
                        using (MemoryStream zms = new MemoryStream(cData, 2, cData.Length - 2))
                        using (DeflateStream ds = new DeflateStream(zms, CompressionMode.Decompress))
                        {
                            ds.CopyTo(outMs);
                        }
                    }
                    return outBuf;
                }
            }
        }

        private class UAssetExport
        {
            public string objName;
            public string clsName;
            public long relOff;
            public long size;
        }

        private static bool ParseUAssetHeader(byte[] uasset, out string[] names, out List<UAssetExport> exports)
        {
            List<string> dummyImports;
            return ParseUAssetHeader(uasset, out names, out exports, out dummyImports);
        }

        private static bool ParseUAssetHeader(byte[] uasset, out string[] names, out List<UAssetExport> exports, out List<string> importObjNames)
        {
            names = new string[0];
            exports = new List<UAssetExport>();
            importObjNames = new List<string>();
            if (uasset == null || uasset.Length < 64) return false;
            if (BitConverter.ToUInt32(uasset, 0) != 0x9E2A83C1u) return false;

            using (MemoryStream ms = new MemoryStream(uasset))
            using (BinaryReader br = new BinaryReader(ms))
            {
                br.ReadBytes(20);
                int cc = br.ReadInt32();
                if (cc < 0 || cc > 5000) return false;
                br.ReadBytes(cc * 20);
                int totalHeaderSize = br.ReadInt32();
                ReadFStr(br); // folder
                br.ReadUInt32(); // pkgFlags
                int nameCnt = br.ReadInt32();
                int nameOff = br.ReadInt32();
                br.ReadInt32(); // gatherableCount
                br.ReadInt32(); // gatherableOffset
                int expCnt = br.ReadInt32();
                int expOff = br.ReadInt32();
                int impCnt = br.ReadInt32();
                int impOff = br.ReadInt32();
                if (nameCnt <= 0 || nameCnt > 250000 || nameOff <= 0 || nameOff >= uasset.Length) return false;

                ms.Seek(nameOff, SeekOrigin.Begin);
                names = new string[nameCnt];
                for (int i = 0; i < nameCnt; i++)
                {
                    names[i] = ReadFStr(br);
                    br.ReadUInt32();
                }

                List<string> impNames = new List<string>();
                if (impCnt > 0 && impOff > 0 && impOff < uasset.Length)
                {
                    ms.Seek(impOff, SeekOrigin.Begin);
                    for (int i = 0; i < impCnt; i++)
                    {
                        ReadFName(br, names); // classPkg
                        string cn = ReadFName(br, names);
                        br.ReadInt32(); // outer
                        string on = ReadFName(br, names);
                        impNames.Add(on + " (" + cn + ")");
                        importObjNames.Add(on ?? "");
                    }
                }

                if (expCnt > 0 && expOff > 0 && expOff < uasset.Length)
                {
                    ms.Seek(expOff, SeekOrigin.Begin);
                    for (int i = 0; i < expCnt; i++)
                    {
                        int clsIdx = br.ReadInt32();
                        br.ReadInt32(); // superIdx
                        br.ReadInt32(); // templateIdx
                        br.ReadInt32(); // outerIdx
                        string objName = ReadFName(br, names);
                        br.ReadUInt32(); // objFlags
                        long serSz = br.ReadInt64();
                        long serOff = br.ReadInt64();
                        br.ReadBytes(12 + 16 + 4 + 8 + 20);
                        string clsName = (clsIdx < 0 && (-clsIdx - 1) < impNames.Count) ? impNames[-clsIdx - 1] : ("idx:" + clsIdx);
                        exports.Add(new UAssetExport
                        {
                            objName = objName,
                            clsName = clsName,
                            relOff = serOff - totalHeaderSize,
                            size = serSz
                        });
                    }
                }
            }
            return true;
        }

        private static bool TryReadWorldOriginFromAsset(byte[] ua, byte[] ue, out double lat0, out double lon0)
        {
            lat0 = 0.0;
            lon0 = 0.0;
            string[] names;
            List<UAssetExport> exports;
            if (!ParseUAssetHeader(ua, out names, out exports)) return false;

            foreach (UAssetExport e in exports)
            {
                if (e.clsName.IndexOf("WorldSettings", StringComparison.OrdinalIgnoreCase) < 0) continue;
                if (e.relOff < 0 || e.relOff >= ue.Length) continue;
                using (MemoryStream ms = new MemoryStream(ue))
                using (BinaryReader br = new BinaryReader(ms))
                {
                    ms.Seek(e.relOff, SeekOrigin.Begin);
                    long limit = Math.Min(ue.Length, e.relOff + e.size);
                    string pn, pt, sn, it; int psz; bool bv;
                    bool gotLat = false, gotLon = false;
                    while (ms.Position < limit && ReadPropertyTag(br, names, out pn, out pt, out psz, out sn, out it, out bv))
                    {
                        long vs = ms.Position;
                        long ve = vs + psz;
                        if (ve > limit || psz < 0) break;
                        if (pn == "CentralLatitude" && pt == "FloatProperty" && psz == 4)
                        {
                            lat0 = br.ReadSingle();
                            gotLat = true;
                        }
                        else if (pn == "CentralLongitude" && pt == "FloatProperty" && psz == 4)
                        {
                            lon0 = br.ReadSingle();
                            gotLon = true;
                        }
                        ms.Position = ve;
                    }
                    if (gotLat && gotLon && (Math.Abs(lat0) > 0.01 || Math.Abs(lon0) > 0.01)) return true;
                }
            }
            return false;
        }

        private static void LatLonToUtmNoFalseEasting(double latDeg, double lonDeg, int utmZone, out double eastingM, out double northingM)
        {
            const double a = 6378137.0;
            const double e2 = 0.006694379990141316;
            double ep2 = e2 / (1.0 - e2);
            const double k0 = 0.9996;
            double cmDeg = (utmZone - 1) * 6.0 - 180.0 + 3.0;
            double phi = latDeg * Math.PI / 180.0;
            double lam = lonDeg * Math.PI / 180.0;
            double cm = cmDeg * Math.PI / 180.0;

            double sinP = Math.Sin(phi);
            double cosP = Math.Cos(phi);
            double tanP = Math.Tan(phi);
            double N = a / Math.Sqrt(1.0 - e2 * sinP * sinP);
            double T = tanP * tanP;
            double C = ep2 * cosP * cosP;
            double A = cosP * (lam - cm);
            double M = a * ((1.0 - e2 / 4.0 - 3.0 * e2 * e2 / 64.0 - 5.0 * e2 * e2 * e2 / 256.0) * phi
                - (3.0 * e2 / 8.0 + 3.0 * e2 * e2 / 32.0 + 45.0 * e2 * e2 * e2 / 1024.0) * Math.Sin(2.0 * phi)
                + (15.0 * e2 * e2 / 256.0 + 45.0 * e2 * e2 * e2 / 1024.0) * Math.Sin(4.0 * phi)
                - (35.0 * e2 * e2 * e2 / 3072.0) * Math.Sin(6.0 * phi));

            double A2 = A * A;
            double A3 = A2 * A;
            double A4 = A2 * A2;
            double A5 = A4 * A;
            double A6 = A4 * A2;

            eastingM = k0 * N * (A + (1.0 - T + C) * A3 / 6.0 + (5.0 - 18.0 * T + T * T + 72.0 * C - 58.0 * ep2) * A5 / 120.0);
            northingM = k0 * (M + N * tanP * (A2 / 2.0 + (5.0 - T + 9.0 * C + 4.0 * C * C) * A4 / 24.0 + (61.0 - 58.0 * T + T * T + 600.0 * C - 330.0 * ep2) * A6 / 720.0));
        }

        private static void UtmNoFalseEastingToLatLon(double eastingM, double northingM, int utmZone, out double latDeg, out double lonDeg)
        {
            const double a = 6378137.0;
            const double e2 = 0.006694379990141316;
            double ep2 = e2 / (1.0 - e2);
            const double k0 = 0.9996;
            double cmDeg = (utmZone - 1) * 6.0 - 180.0 + 3.0;
            double cm = cmDeg * Math.PI / 180.0;

            double M = northingM / k0;
            double e1 = (1.0 - Math.Sqrt(1.0 - e2)) / (1.0 + Math.Sqrt(1.0 - e2));
            double mu = M / (a * (1.0 - e2 / 4.0 - 3.0 * e2 * e2 / 64.0 - 5.0 * e2 * e2 * e2 / 256.0));
            double phi1 = mu
                + (3.0 * e1 / 2.0 - 27.0 * e1 * e1 * e1 / 32.0) * Math.Sin(2.0 * mu)
                + (21.0 * e1 * e1 / 16.0 - 55.0 * e1 * e1 * e1 * e1 / 32.0) * Math.Sin(4.0 * mu)
                + (151.0 * e1 * e1 * e1 / 96.0) * Math.Sin(6.0 * mu)
                + (1097.0 * e1 * e1 * e1 * e1 / 512.0) * Math.Sin(8.0 * mu);

            double sin1 = Math.Sin(phi1);
            double cos1 = Math.Cos(phi1);
            double tan1 = Math.Tan(phi1);
            double N1 = a / Math.Sqrt(1.0 - e2 * sin1 * sin1);
            double T1 = tan1 * tan1;
            double C1 = ep2 * cos1 * cos1;
            double R1 = a * (1.0 - e2) / Math.Pow(1.0 - e2 * sin1 * sin1, 1.5);
            double D = eastingM / (N1 * k0);
            double D2 = D * D;
            double D3 = D2 * D;
            double D4 = D2 * D2;
            double D5 = D4 * D;
            double D6 = D4 * D2;

            double latRad = phi1 - (N1 * tan1 / R1) * (D2 / 2.0
                - (5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * ep2) * D4 / 24.0
                + (61.0 + 90.0 * T1 + 298.0 * C1 + 45.0 * T1 * T1 - 252.0 * ep2 - 3.0 * C1 * C1) * D6 / 720.0);

            double lonRad = cm + (D
                - (1.0 + 2.0 * T1 + C1) * D3 / 6.0
                + (5.0 - 2.0 * C1 + 28.0 * T1 - 3.0 * C1 * C1 + 8.0 * ep2 + 24.0 * T1 * T1) * D5 / 120.0) / cos1;

            latDeg = latRad * 180.0 / Math.PI;
            lonDeg = lonRad * 180.0 / Math.PI;
        }

        private static void EvalCurveCm(
            RawRibbon rib,
            Dictionary<Guid, double[]> nodePosCm,
            double t,
            out double xCm,
            out double yCm,
            out double outTanX,
            out double outTanY)
        {
            t = Math.Max(0.0, Math.Min(1.0, t));
            xCm = rib.x0Cm;
            yCm = rib.y0Cm;
            outTanX = 1.0;
            outTanY = 0.0;

            RawCurve c = rib.curve;
            if (c == null || c.lenCm <= 0.1) return;

            double tx = c.tx;
            double ty = c.ty;
            double tn = Math.Sqrt(tx * tx + ty * ty);
            if (tn < 1e-6)
            {
                tx = 1.0;
                ty = 0.0;
            }
            else
            {
                tx /= tn;
                ty /= tn;
            }
            outTanX = tx;
            outTanY = ty;

            double s = t * c.lenCm;
            if (c.isArc)
            {
                if (Math.Abs(c.radiusCm) < 1.0)
                {
                    xCm = rib.x0Cm + s * tx;
                    yCm = rib.y0Cm + s * ty;
                }
                else
                {
                    // Verified sign convention against 554 TSW CircularArcs (0.01 cm mean error):
                    // normal = (ty, -tx), C = P0 + R * normal, rotate by -s / R
                    double R = c.radiusCm;
                    double nx = ty;
                    double ny = -tx;
                    double cx = rib.x0Cm + R * nx;
                    double cy = rib.y0Cm + R * ny;
                    double th = -s / R;
                    double cosTh = Math.Cos(th);
                    double sinTh = Math.Sin(th);
                    double dx = rib.x0Cm - cx;
                    double dy = rib.y0Cm - cy;
                    xCm = cx + dx * cosTh - dy * sinTh;
                    yCm = cy + dx * sinTh + dy * cosTh;
                    outTanX = tx * cosTh - ty * sinTh;
                    outTanY = tx * sinTh + ty * cosTh;
                }
                return;
            }

            // Clothoid spiral / fallback: quadratic Bezier anchored on EndNodeGuid when known
            double[] endP;
            if (rib.endNodeGuid != Guid.Empty && nodePosCm.TryGetValue(rib.endNodeGuid, out endP))
            {
                double chord = Math.Sqrt((endP[0] - rib.x0Cm) * (endP[0] - rib.x0Cm) + (endP[1] - rib.y0Cm) * (endP[1] - rib.y0Cm));
                if (chord > 10.0 && chord < c.lenCm * 1.5 + 500.0)
                {
                    double p1x = rib.x0Cm + 0.5 * c.lenCm * tx;
                    double p1y = rib.y0Cm + 0.5 * c.lenCm * ty;
                    double omt = 1.0 - t;
                    xCm = omt * omt * rib.x0Cm + 2.0 * omt * t * p1x + t * t * endP[0];
                    yCm = omt * omt * rib.y0Cm + 2.0 * omt * t * p1y + t * t * endP[1];
                    double dtx = 2.0 * omt * (p1x - rib.x0Cm) + 2.0 * t * (endP[0] - p1x);
                    double dty = 2.0 * omt * (p1y - rib.y0Cm) + 2.0 * t * (endP[1] - p1y);
                    double dn = Math.Sqrt(dtx * dtx + dty * dty);
                    if (dn > 1e-6)
                    {
                        outTanX = dtx / dn;
                        outTanY = dty / dn;
                    }
                    return;
                }
            }

            xCm = rib.x0Cm + s * tx;
            yCm = rib.y0Cm + s * ty;
        }

        private static string ShortSignalClassName(string fullCls)
        {
            if (string.IsNullOrEmpty(fullCls)) return "";
            int idx = fullCls.IndexOf(" (", StringComparison.Ordinal);
            return idx > 0 ? fullCls.Substring(0, idx) : fullCls;
        }

        private static bool HasTrackTiles(string pakPath, long lastWriteTicks)
        {
            string cacheKey = pakPath + "|" + lastWriteTicks.ToString(CultureInfo.InvariantCulture);
            lock (_pakFilterLock)
            {
                bool cachedRes;
                if (_hasTrackTilesCache.TryGetValue(cacheKey, out cachedRes)) return cachedRes;
            }

            bool found = false;
            try
            {
                using (FileStream fs = OpenPakRead(pakPath))
                using (BinaryReader br = new BinaryReader(fs))
                {
                    if (fs.Length >= 256)
                    {
                        byte[] tail = new byte[256];
                        fs.Seek(fs.Length - 256L, SeekOrigin.Begin);
                        fs.Read(tail, 0, 256);

                        int magicPos = -1;
                        for (int i = 0; i <= 252; i++)
                        {
                            if (tail[i] == 0xE1 && tail[i + 1] == 0x12 && tail[i + 2] == 0x6F && tail[i + 3] == 0x5A)
                            {
                                magicPos = i;
                                break;
                            }
                        }
                        if (magicPos >= 0)
                        {
                            long footerStart = fs.Length - 256L + magicPos;
                            fs.Seek(footerStart, SeekOrigin.Begin);
                            br.ReadUInt32(); // magic
                            int pakVer = br.ReadInt32();
                            long indexOffset = br.ReadInt64();
                            br.ReadInt64(); // indexSize
                            br.ReadBytes(20); // indexHash
                            if (pakVer >= 8) br.ReadBytes(5 * 32);

                            if (indexOffset > 0 && indexOffset < fs.Length)
                            {
                                fs.Seek(indexOffset, SeekOrigin.Begin);
                                ReadFStr(br); // mountPoint
                                br.ReadInt32(); // numEntries
                                br.ReadUInt64(); // pathHashSeed
                                int hasPathHash = br.ReadInt32();
                                if (hasPathHash != 0)
                                {
                                    br.ReadInt64();
                                    br.ReadInt64();
                                    br.ReadBytes(20);
                                }
                                int hasFullDir = br.ReadInt32();
                                long fullDirOff = 0;
                                if (hasFullDir != 0)
                                {
                                    fullDirOff = br.ReadInt64();
                                    br.ReadInt64();
                                    br.ReadBytes(20);
                                }
                                if (fullDirOff > 0 && fullDirOff < fs.Length)
                                {
                                    fs.Seek(fullDirOff, SeekOrigin.Begin);
                                    int dirCnt = br.ReadInt32();
                                    for (int d = 0; d < dirCnt && !found; d++)
                                    {
                                        string dirName = ReadFStr(br);
                                        int fCnt = br.ReadInt32();
                                        bool isTilesDir = dirName.IndexOf("/Tiles", StringComparison.OrdinalIgnoreCase) >= 0;
                                        for (int f = 0; f < fCnt; f++)
                                        {
                                            string fName = ReadFStr(br);
                                            br.ReadInt32();
                                            if (isTilesDir &&
                                                fName.StartsWith("TT_", StringComparison.OrdinalIgnoreCase) &&
                                                fName.EndsWith(".umap", StringComparison.OrdinalIgnoreCase))
                                            {
                                                found = true;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch { }

            lock (_pakFilterLock)
            {
                _hasTrackTilesCache[cacheKey] = found;
            }
            return found;
        }

        public static List<PakRouteListItem> ListLocalRoutePaks(string pakRoutesDir, string explicitTswDir)
        {
            List<PakRouteListItem> list = new List<PakRouteListItem>();
            string tswDir;
            string dlcDir = ResolveDlcDir(explicitTswDir, out tswDir);
            if (string.IsNullOrEmpty(dlcDir)) return list;

            string[] paks = FindPakFiles(dlcDir);
            foreach (string pakPath in paks)
            {
                try
                {
                    long pakLen;
                    long pakTicks;
                    if (!TryGetPakFileMeta(pakPath, out pakLen, out pakTicks)) continue;
                    if (pakLen < 150L * 1024L * 1024L) continue;
                    if (!HasTrackTiles(pakPath, pakTicks)) continue;
                    string pakFile = Path.GetFileName(pakPath);
                    string key = NormalizeKey(pakFile);
                    if (string.IsNullOrEmpty(key)) continue;

                    string cacheFile = string.IsNullOrEmpty(pakRoutesDir)
                        ? ""
                        : Path.Combine(pakRoutesDir, key + ".pakroute.json.gz");
                    bool cached = !string.IsNullOrEmpty(cacheFile) && File.Exists(cacheFile);
                    string extractedAt = cached
                        ? File.GetLastWriteTimeUtc(cacheFile).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture)
                        : "";

                    list.Add(new PakRouteListItem
                    {
                        key = key,
                        name = StripPakPrefix(pakFile),
                        pakFile = pakFile,
                        pakPath = pakPath,
                        sizeMb = Math.Round(pakLen / (1024.0 * 1024.0), 1),
                        cached = cached,
                        cacheFile = cached ? Path.GetFileName(cacheFile) : "",
                        extractedAt = extractedAt
                    });
                }
                catch { }
            }

            list.Sort(delegate(PakRouteListItem a, PakRouteListItem b)
            {
                return string.Compare(a.name, b.name, StringComparison.OrdinalIgnoreCase);
            });
            return list;
        }

        private static PakRouteListItem FindMatchingPak(string pakRoutesDir, string keyOrPak, string explicitTswDir)
        {
            List<PakRouteListItem> all = ListLocalRoutePaks(pakRoutesDir, explicitTswDir);
            if (all.Count == 0 || string.IsNullOrWhiteSpace(keyOrPak)) return null;

            string norm = NormalizeKey(keyOrPak);
            foreach (PakRouteListItem item in all)
            {
                if (string.Equals(item.key, norm, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(item.pakFile, keyOrPak, StringComparison.OrdinalIgnoreCase))
                {
                    return item;
                }
            }
            foreach (PakRouteListItem item in all)
            {
                if (item.key.IndexOf(norm, StringComparison.OrdinalIgnoreCase) >= 0 ||
                    norm.IndexOf(item.key, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return item;
                }
            }
            return null;
        }

        private static int ParseTrackRuleNameKmh(string ruleName)
        {
            if (string.IsNullOrWhiteSpace(ruleName)) return 0;
            Match mMph = Regex.Match(ruleName, @"(?:^|_|Rule|TR|E|D|V|K)0*(\d{2,3})\s*mph\b", RegexOptions.IgnoreCase);
            if (mMph.Success)
            {
                int mph;
                if (int.TryParse(mMph.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out mph) && mph >= 5 && mph <= 250)
                {
                    int kmhMph = (int)(Math.Round((mph * 1.60934) / 5.0) * 5.0);
                    if (kmhMph >= 5 && kmhMph <= 400) return kmhMph;
                }
            }
            Match mMetric = Regex.Match(ruleName, @"(?:_|Rule|TR|E|D|V|K)0*(\d{2,3})(?:LZB|ETCS|GNT|PZB|Diesel|Elec[a-z]*|Kmh|KMH)?(?:$|_)", RegexOptions.IgnoreCase);
            if (mMetric.Success)
            {
                int kmh;
                if (int.TryParse(mMetric.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out kmh) && kmh >= 5 && kmh <= 400)
                {
                    return kmh;
                }
            }
            return 0;
        }

        private static int ResolveTrackRuleKmh(
            string ruleName,
            FileStream fs,
            BinaryReader br,
            byte[] encBuf,
            Dictionary<string, int> map,
            string[] compNames,
            Dictionary<string, string> ruleAssetByName,
            Dictionary<string, int> cache)
        {
            if (string.IsNullOrWhiteSpace(ruleName)) return 0;
            int cached;
            if (cache.TryGetValue(ruleName, out cached)) return cached;

            int kmh = 0;
            string uassetPath;
            if (ruleAssetByName != null && ruleAssetByName.TryGetValue(ruleName, out uassetPath))
            {
                try
                {
                    string uexpPath = uassetPath.Substring(0, uassetPath.Length - 7) + ".uexp";
                    int uaOff, ueOff;
                    if (map.TryGetValue(uassetPath, out uaOff) && map.TryGetValue(uexpPath, out ueOff))
                    {
                        byte[] ua = ExtractPakEntry(fs, br, encBuf, uaOff, compNames);
                        byte[] ue = ExtractPakEntry(fs, br, encBuf, ueOff, compNames);
                        string[] names;
                        List<UAssetExport> exports;
                        if (ua != null && ue != null && ParseUAssetHeader(ua, out names, out exports))
                        {
                            using (MemoryStream ms = new MemoryStream(ue))
                            using (BinaryReader mbr = new BinaryReader(ms))
                            {
                                foreach (UAssetExport exp in exports)
                                {
                                    if (exp.relOff < 0 || exp.relOff >= ue.Length) continue;
                                    long limit = Math.Min(ue.Length, exp.relOff + exp.size);
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    float primMs = 0.0f, secMs = 0.0f;
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "PrimarySpeedLimit" && sn == "SpeedQuantity" && psz == 4) primMs = mbr.ReadSingle();
                                        else if (pn == "SecondarySpeedLimit" && sn == "SpeedQuantity" && psz == 4) secMs = mbr.ReadSingle();
                                        ms.Position = ve;
                                    }
                                    float effMs = primMs > 0.1f ? primMs : secMs;
                                    if (effMs > 0.1f)
                                    {
                                        int parsed = (int)Math.Round(effMs * 3.6);
                                        if (parsed >= 5 && parsed <= 400)
                                        {
                                            kmh = parsed;
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                catch { }
            }

            if (kmh <= 0)
            {
                kmh = ParseTrackRuleNameKmh(ruleName);
            }
            cache[ruleName] = kmh;
            return kmh;
        }

        public static PakRouteData ExtractRouteFromPak(string pakPath, string tswDir, string key, string routeName)
        {
            Stopwatch sw = Stopwatch.StartNew();
            PakRouteData data = new PakRouteData
            {
                schemaVersion = CurrentRouteSchemaVersion,
                ok = false,
                error = "",
                key = key,
                name = routeName,
                pakFile = Path.GetFileName(pakPath),
                tswDir = tswDir ?? "",
                extractedAt = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
                minLat = 90.0,
                maxLat = -90.0,
                minLon = 180.0,
                maxLon = -180.0,
                ribbons = new List<PakRouteRibbon>(),
                signals = new List<PakRouteSignal>(),
                speeds = new List<PakRouteSpeed>(),
                markers = new List<PakRouteMarker>()
            };

            if (string.IsNullOrEmpty(pakPath) || !File.Exists(pakPath))
            {
                data.error = "PAK-Datei nicht gefunden: " + (pakPath ?? "");
                return data;
            }

            try
            {
                using (FileStream fs = OpenPakRead(pakPath))
                using (BinaryReader br = new BinaryReader(fs))
                {
                    byte[] encBuf;
                    string[] compNames;
                    Dictionary<string, int> map = ReadPakIndex(fs, br, out encBuf, out compNames);
                    if (map == null || encBuf == null)
                    {
                        data.error = "PAK-Index konnte nicht gelesen werden (ggf. verschlüsselt).";
                        return data;
                    }

                    // 1) Find WorldOrigin (CentralLatitude / CentralLongitude) and TrackRule assets
                    List<string> mapCandidates = new List<string>();
                    List<string> ttTiles = new List<string>();
                    Dictionary<string, string> ruleAssetByName = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    Dictionary<string, int> trackRuleKmhCache = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                    foreach (KeyValuePair<string, int> kv in map)
                    {
                        if (kv.Key.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase) &&
                            (kv.Key.IndexOf("TrackRule", StringComparison.OrdinalIgnoreCase) >= 0 ||
                             kv.Key.IndexOf("Track_Rule", StringComparison.OrdinalIgnoreCase) >= 0 ||
                             kv.Key.IndexOf("/TR_", StringComparison.OrdinalIgnoreCase) >= 0))
                        {
                            string baseRuleName = Path.GetFileNameWithoutExtension(kv.Key);
                            if (!string.IsNullOrEmpty(baseRuleName) && !ruleAssetByName.ContainsKey(baseRuleName))
                            {
                                ruleAssetByName[baseRuleName] = kv.Key;
                            }
                        }
                        if (!kv.Key.EndsWith(".umap", StringComparison.OrdinalIgnoreCase)) continue;
                        if (kv.Key.IndexOf("/Tiles/TT_", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            ttTiles.Add(kv.Key);
                        }
                        else if ((kv.Key.IndexOf("/Map/", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                  kv.Key.IndexOf("/Maps/", StringComparison.OrdinalIgnoreCase) >= 0) &&
                                 kv.Key.IndexOf("/Tiles/", StringComparison.OrdinalIgnoreCase) < 0 &&
                                 kv.Key.IndexOf("Training", StringComparison.OrdinalIgnoreCase) < 0)
                        {
                            mapCandidates.Add(kv.Key);
                        }
                    }
                    mapCandidates.Sort(delegate(string a, string b) { return a.Length.CompareTo(b.Length); });
                    ttTiles.Sort(StringComparer.OrdinalIgnoreCase);

                    double lat0 = 0.0, lon0 = 0.0;
                    bool hasOrigin = false;
                    foreach (string mp in mapCandidates)
                    {
                        string uexpKey = mp.Substring(0, mp.Length - 5) + ".uexp";
                        int uexpOff;
                        if (!map.TryGetValue(uexpKey, out uexpOff)) continue;
                        byte[] ua = ExtractPakEntry(fs, br, encBuf, map[mp], compNames);
                        byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                        if (ua != null && ue != null && TryReadWorldOriginFromAsset(ua, ue, out lat0, out lon0))
                        {
                            hasOrigin = true;
                            break;
                        }
                    }

                    // 2) Scan all active TT_*.umap tiles
                    List<RawRibbon> rawRibbons = new List<RawRibbon>();
                    HashSet<Guid> seenRibbons = new HashSet<Guid>();
                    Dictionary<Guid, double[]> nodePosCm = new Dictionary<Guid, double[]>();

                    foreach (string tileUmap in ttTiles)
                    {
                        string basePath = tileUmap.Substring(0, tileUmap.Length - 5);
                        int uexpOff;
                        if (!map.TryGetValue(basePath + ".uexp", out uexpOff)) continue;

                        byte[] ua = ExtractPakEntry(fs, br, encBuf, map[tileUmap], compNames);
                        string[] names;
                        List<UAssetExport> exports;
                        List<string> importObjNames;
                        if (!ParseUAssetHeader(ua, out names, out exports, out importObjNames)) continue;
                        if (exports.Count <= 5) continue;

                        // Fast pre-check: skip tiles that contain no NetworkRibbon and no WorldSettings (when origin still missing)
                        bool anyTrack = false;
                        foreach (UAssetExport e in exports)
                        {
                            if (e.clsName.StartsWith("NetworkRibbon ", StringComparison.Ordinal) ||
                                (!hasOrigin && e.clsName.IndexOf("WorldSettings", StringComparison.OrdinalIgnoreCase) >= 0))
                            {
                                anyTrack = true;
                                break;
                            }
                        }
                        if (!anyTrack) continue;

                        byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                        if (ue == null || ue.Length < 32) continue;

                        if (!hasOrigin)
                        {
                            double tLat0, tLon0;
                            if (TryReadWorldOriginFromAsset(ua, ue, out tLat0, out tLon0))
                            {
                                lat0 = tLat0;
                                lon0 = tLon0;
                                hasOrigin = true;
                            }
                        }

                        data.tilesScanned++;
                        Dictionary<int, RawCurve> curves = new Dictionary<int, RawCurve>();
                        Dictionary<int, RawVertCurve> vertCurves = new Dictionary<int, RawVertCurve>();
                        Dictionary<int, RawSignal> tileSignals = new Dictionary<int, RawSignal>();
                        Dictionary<int, RawSpeed> tileSpeeds = new Dictionary<int, RawSpeed>();
                        Dictionary<int, RawMarker> tileMarkers = new Dictionary<int, RawMarker>();

                        using (MemoryStream ms = new MemoryStream(ue))
                        using (BinaryReader mbr = new BinaryReader(ms))
                        {
                            // Pass A: parse Curves, VerticalCurves, Signals, Speeds, Markers
                            for (int i = 0; i < exports.Count; i++)
                            {
                                UAssetExport exp = exports[i];
                                if (exp.relOff < 0 || exp.relOff >= ue.Length) continue;
                                string cn = exp.clsName;
                                int expRef = i + 1;
                                long limit = Math.Min(ue.Length, exp.relOff + exp.size);

                                if (cn.StartsWith("NetworkCurve", StringComparison.Ordinal))
                                {
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    RawCurve rc = new RawCurve { isArc = cn.IndexOf("CircularArc", StringComparison.Ordinal) >= 0, tx = 1.0, ty = 0.0 };
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "Length" && pt == "FloatProperty" && psz == 4) rc.lenCm = mbr.ReadSingle();
                                        else if (pn == "Radius" && pt == "FloatProperty" && psz == 4) rc.radiusCm = mbr.ReadSingle();
                                        else if (pn == "StartTangent2D" && sn == "Vector2D" && psz == 8)
                                        {
                                            rc.tx = mbr.ReadSingle();
                                            rc.ty = mbr.ReadSingle();
                                        }
                                        ms.Position = ve;
                                    }
                                    if (rc.lenCm > 0.01) curves[expRef] = rc;
                                }
                                else if (cn.StartsWith("NetworkVerticalCurve", StringComparison.Ordinal))
                                {
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    RawVertCurve vc = new RawVertCurve();
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "StartHeight" && pt == "FloatProperty" && psz == 4) vc.startHeightCm = mbr.ReadSingle();
                                        else if (pn == "StartTangent2D" && sn == "Vector2D" && psz == 8)
                                        {
                                            vc.vtx = mbr.ReadSingle();
                                            vc.vtz = mbr.ReadSingle();
                                        }
                                        ms.Position = ve;
                                    }
                                    vertCurves[expRef] = vc;
                                    data.gradientCount++;
                                }
                                else if (cn.IndexOf("SignalModel", StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    RawSignal sig = new RawSignal { sigId = "", dispId = "", cls = ShortSignalClassName(cn) };
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "SignalID" && pt == "StrProperty") sig.sigId = ReadFStr(mbr);
                                        else if (pn == "SignalDisplayID" && pt == "StrProperty") sig.dispId = ReadFStr(mbr);
                                        else if (pn == "HasZs3" && pt == "BoolProperty") sig.hasZs3 = bv;
                                        else if (pn == "Location" && pt == "FloatProperty" && psz == 4) sig.locT = mbr.ReadSingle();
                                        else if (pn == "PropertyGuid" && sn == "Guid" && psz == 16) sig.propGuid = new Guid(mbr.ReadBytes(16));
                                        ms.Position = ve;
                                    }
                                    if (!string.IsNullOrEmpty(sig.sigId) || !string.IsNullOrEmpty(sig.dispId))
                                    {
                                        tileSignals[expRef] = sig;
                                    }
                                }
                                else if (cn.StartsWith("TrackSpeedLimitProperty ", StringComparison.Ordinal))
                                {
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    RawSpeed spd = new RawSpeed { startT = 0.0, endT = 1.0, gntType = "" };
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "PrimarySpeedLimit" && sn == "SpeedQuantity" && psz == 4) spd.primaryMs = mbr.ReadSingle();
                                        else if (pn == "SecondarySpeedLimit" && sn == "SpeedQuantity" && psz == 4) spd.secondaryMs = mbr.ReadSingle();
                                        else if (pn == "AncillarySpeedLimits" && pt == "StructProperty" && psz > 0)
                                        {
                                            string ipn, ipt, isn, iit; int ipsz; bool ibv;
                                            while (ms.Position < ve && ReadPropertyTag(mbr, names, out ipn, out ipt, out ipsz, out isn, out iit, out ibv))
                                            {
                                                long ivs = ms.Position; long ive = ivs + ipsz; if (ive > ve || ipsz < 0) break;
                                                if (ipn == "Entries" && ipt == "ArrayProperty" && iit == "StructProperty" && ipsz >= 4)
                                                {
                                                    int cnt = mbr.ReadInt32();
                                                    string hpn, hpt, hsn, hit; int hpsz; bool hbv;
                                                    if (cnt > 0 && cnt < 64 && ReadPropertyTag(mbr, names, out hpn, out hpt, out hpsz, out hsn, out hit, out hbv))
                                                    {
                                                        for (int el = 0; el < cnt && ms.Position < ive; el++)
                                                        {
                                                            string ancName = "";
                                                            double ancMs = 0.0;
                                                            string spn, spt, ssn, sit; int spsz; bool sbv;
                                                            while (ms.Position < ive && ReadPropertyTag(mbr, names, out spn, out spt, out spsz, out ssn, out sit, out sbv))
                                                            {
                                                                long svs = ms.Position; long sve = svs + spsz; if (sve > ive || spsz < 0) break;
                                                                if (spn == "Name" && spsz >= 8) ancName = ReadFName(mbr, names);
                                                                else if (spn == "Speed" && ssn == "SpeedQuantity" && spsz == 4) ancMs = mbr.ReadSingle();
                                                                ms.Position = sve;
                                                            }
                                                            if (ancMs > 0.1 && !string.IsNullOrEmpty(ancName))
                                                            {
                                                                if (string.Equals(ancName, "GNT", StringComparison.OrdinalIgnoreCase))
                                                                {
                                                                    spd.gntMs = ancMs;
                                                                    spd.gntType = "GNT";
                                                                }
                                                                else if (ancName.StartsWith("EPS", StringComparison.OrdinalIgnoreCase))
                                                                {
                                                                    if (spd.gntMs <= 0.1 || ancName.IndexOf("390", StringComparison.OrdinalIgnoreCase) >= 0)
                                                                    {
                                                                        spd.gntMs = ancMs;
                                                                        spd.gntType = "EPS";
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                                ms.Position = ive;
                                            }
                                        }
                                        else if (pn == "Start" && pt == "FloatProperty" && psz == 4) spd.startT = mbr.ReadSingle();
                                        else if (pn == "End" && pt == "FloatProperty" && psz == 4) spd.endT = mbr.ReadSingle();
                                        else if (pn == "PropertyGuid" && sn == "Guid" && psz == 16) spd.propGuid = new Guid(mbr.ReadBytes(16));
                                        ms.Position = ve;
                                    }
                                    if (spd.primaryMs > 0.1 || spd.gntMs > 0.1) tileSpeeds[expRef] = spd;
                                }
                                else if (cn.StartsWith("TrackMarkerProperty ", StringComparison.Ordinal))
                                {
                                    ms.Seek(exp.relOff, SeekOrigin.Begin);
                                    RawMarker mk = new RawMarker { name = "", type = "destination", startT = 0.0, endT = 1.0 };
                                    string markerNameFallback = "";
                                    string pn, pt, sn, it; int psz; bool bv;
                                    while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                    {
                                        long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                        if (pn == "DisplayName" && pt == "TextProperty") mk.name = ReadFText(mbr, ve);
                                        else if (pn == "MarkerName" && pt == "NameProperty" && psz >= 8) markerNameFallback = ReadFName(mbr, names);
                                        else if (pn == "MarkerType" && pt == "EnumProperty" && psz >= 8)
                                        {
                                            string mt = ReadFName(mbr, names).ToLowerInvariant();
                                            if (mt.Contains("tunnel")) mk.type = "tunnel";
                                            else if (mt.Contains("siding")) mk.type = "siding";
                                            else if (mt.Contains("platform")) mk.type = "platform";
                                            else mk.type = "destination";
                                        }
                                        else if (pn == "Start" && pt == "FloatProperty" && psz == 4) mk.startT = mbr.ReadSingle();
                                        else if (pn == "End" && pt == "FloatProperty" && psz == 4) mk.endT = mbr.ReadSingle();
                                        else if (pn == "PropertyGuid" && sn == "Guid" && psz == 16) mk.propGuid = new Guid(mbr.ReadBytes(16));
                                        ms.Position = ve;
                                    }
                                    if (string.IsNullOrEmpty(mk.name)) mk.name = markerNameFallback;
                                    if (mk.type == "siding")
                                    {
                                        data.sidingCount++;
                                    }
                                    if (!string.IsNullOrEmpty(mk.name))
                                    {
                                        tileMarkers[expRef] = mk;
                                    }
                                }
                            }

                            // Pass B: parse NetworkRibbons in this tile
                            for (int i = 0; i < exports.Count; i++)
                            {
                                UAssetExport exp = exports[i];
                                if (!exp.clsName.StartsWith("NetworkRibbon ", StringComparison.Ordinal)) continue;
                                if (exp.relOff < 0 || exp.relOff >= ue.Length) continue;
                                long limit = Math.Min(ue.Length, exp.relOff + exp.size);
                                ms.Seek(exp.relOff, SeekOrigin.Begin);

                                Guid rGuid = Guid.Empty, sGuid = Guid.Empty, eGuid = Guid.Empty;
                                int curveRef = 0, vCurveRef = 0, trackRuleRef = 0;
                                double fx = 0.0, fy = 0.0;
                                float fz = 0.0f;
                                bool hasFar = false;
                                List<int> fwdRefs = null;
                                List<int> revRefs = null;

                                string pn, pt, sn, it; int psz; bool bv;
                                while (ms.Position < limit && ReadPropertyTag(mbr, names, out pn, out pt, out psz, out sn, out it, out bv))
                                {
                                    long vs = ms.Position; long ve = vs + psz; if (ve > limit || psz < 0) break;
                                    if (pn == "RibbonGuid" && sn == "Guid" && psz == 16) rGuid = new Guid(mbr.ReadBytes(16));
                                    else if (pn == "StartNodeGuid" && sn == "Guid" && psz == 16) sGuid = new Guid(mbr.ReadBytes(16));
                                    else if (pn == "EndNodeGuid" && sn == "Guid" && psz == 16) eGuid = new Guid(mbr.ReadBytes(16));
                                    else if (pn == "TrackRule" && pt == "ObjectProperty" && psz == 4) trackRuleRef = mbr.ReadInt32();
                                    else if (pn == "Curve" && pt == "ObjectProperty" && psz == 4) curveRef = mbr.ReadInt32();
                                    else if (pn == "VerticalCurve" && pt == "ObjectProperty" && psz == 4) vCurveRef = mbr.ReadInt32();
                                    else if (pn == "CachedStartPosition" && sn == "FarVector")
                                    {
                                        string fpn, fpt, fsn, fit; int fsz; bool fbv;
                                        while (ms.Position < ve && ReadPropertyTag(mbr, names, out fpn, out fpt, out fsz, out fsn, out fit, out fbv))
                                        {
                                            long fvs = ms.Position; long fve = fvs + fsz; if (fve > ve || fsz < 0) break;
                                            if (fpn == "X" && fpt == "DoubleProperty" && fsz == 8) { fx = mbr.ReadDouble(); hasFar = true; }
                                            else if (fpn == "Y" && fpt == "DoubleProperty" && fsz == 8) { fy = mbr.ReadDouble(); }
                                            else if (fpn == "Z" && fpt == "FloatProperty" && fsz == 4) { fz = mbr.ReadSingle(); }
                                            ms.Position = fve;
                                        }
                                    }
                                    else if (pn == "NetworkProperties" && pt == "ArrayProperty" && psz >= 4)
                                    {
                                        int cnt = mbr.ReadInt32();
                                        if (cnt > 0 && cnt < 1000 && ms.Position + cnt * 4 <= ve)
                                        {
                                            fwdRefs = new List<int>(cnt);
                                            for (int k = 0; k < cnt; k++) fwdRefs.Add(mbr.ReadInt32());
                                        }
                                    }
                                    else if (pn == "NetworkPropertiesReverseOrder" && pt == "ArrayProperty" && psz >= 4)
                                    {
                                        int cnt = mbr.ReadInt32();
                                        if (cnt > 0 && cnt < 1000 && ms.Position + cnt * 4 <= ve)
                                        {
                                            revRefs = new List<int>(cnt);
                                            for (int k = 0; k < cnt; k++) revRefs.Add(mbr.ReadInt32());
                                        }
                                    }
                                    ms.Position = ve;
                                }

                                if (!hasFar) continue;
                                if (rGuid != Guid.Empty && !seenRibbons.Add(rGuid)) continue;

                                RawCurve rc = null;
                                if (curveRef > 0) curves.TryGetValue(curveRef, out rc);
                                RawVertCurve vc = null;
                                if (vCurveRef > 0) vertCurves.TryGetValue(vCurveRef, out vc);
                                int baseVmax = 0;
                                if (trackRuleRef < 0)
                                {
                                    int impIdx = -trackRuleRef - 1;
                                    if (impIdx >= 0 && impIdx < importObjNames.Count)
                                    {
                                        baseVmax = ResolveTrackRuleKmh(importObjNames[impIdx], fs, br, encBuf, map, compNames, ruleAssetByName, trackRuleKmhCache);
                                    }
                                }

                                RawRibbon rr = new RawRibbon
                                {
                                    id = rawRibbons.Count,
                                    ribbonGuid = rGuid,
                                    startNodeGuid = sGuid,
                                    endNodeGuid = eGuid,
                                    x0Cm = fx,
                                    y0Cm = fy,
                                    z0Cm = fz,
                                    curve = rc,
                                    vertCurve = vc,
                                    baseVmax = baseVmax,
                                    fwdRefs = fwdRefs,
                                    revRefs = revRefs,
                                    tileSignals = tileSignals,
                                    tileSpeeds = tileSpeeds,
                                    tileMarkers = tileMarkers
                                };
                                rawRibbons.Add(rr);

                                if (sGuid != Guid.Empty && !nodePosCm.ContainsKey(sGuid))
                                {
                                    nodePosCm[sGuid] = new double[] { fx, fy };
                                }
                                if (eGuid != Guid.Empty && rc != null && rc.isArc && !nodePosCm.ContainsKey(eGuid))
                                {
                                    double exCm, eyCm, etx, ety;
                                    EvalCurveCm(rr, nodePosCm, 1.0, out exCm, out eyCm, out etx, out ety);
                                    nodePosCm[eGuid] = new double[] { exCm, eyCm };
                                }
                            }
                        }
                    }

                    if (!hasOrigin)
                    {
                        data.error = "Kein Weltursprung (CentralLatitude/CentralLongitude) in den Map-Assets gefunden.";
                        return data;
                    }

                    data.centralLat = Math.Round(lat0, 6);
                    data.centralLon = Math.Round(lon0, 6);
                    int utmZone = (int)Math.Floor((lon0 + 180.0) / 6.0) + 1;
                    if (utmZone < 1) utmZone = 1;
                    if (utmZone > 60) utmZone = 60;
                    data.utmZone = utmZone;

                    double E0, N0;
                    LatLonToUtmNoFalseEasting(lat0, lon0, utmZone, out E0, out N0);

                    HashSet<Guid> seenSignals = new HashSet<Guid>();
                    HashSet<string> seenSpeedKeys = new HashSet<string>();
                    HashSet<Guid> seenMarkers = new HashSet<Guid>();

                    foreach (RawRibbon rr in rawRibbons)
                    {
                        double lenCm = rr.curve != null ? rr.curve.lenCm : 0.0;
                        int steps = 1;
                        if (rr.curve != null)
                        {
                            if (rr.curve.isArc && Math.Abs(rr.curve.radiusCm) >= 1.0)
                            {
                                double ang = Math.Abs(lenCm / rr.curve.radiusCm);
                                steps = Math.Max(2, Math.Min(12, (int)Math.Ceiling(ang / 0.04)));
                            }
                            else if (!rr.curve.isArc && lenCm > 100.0)
                            {
                                steps = 4;
                            }
                        }

                        List<double[]> pts = new List<double[]>(steps + 1);
                        for (int s = 0; s <= steps; s++)
                        {
                            double t = (steps == 0) ? 0.0 : (double)s / (double)steps;
                            double xCm, yCm, tx, ty;
                            EvalCurveCm(rr, nodePosCm, t, out xCm, out yCm, out tx, out ty);
                            double la, lo;
                            UtmNoFalseEastingToLatLon(E0 + xCm / 100.0, N0 - yCm / 100.0, utmZone, out la, out lo);
                            double rLa = R6(la);
                            double rLo = R6(lo);
                            pts.Add(new double[] { rLa, rLo });
                            if (rLa < data.minLat) data.minLat = rLa;
                            if (rLa > data.maxLat) data.maxLat = rLa;
                            if (rLo < data.minLon) data.minLon = rLo;
                            if (rLo > data.maxLon) data.maxLon = rLo;
                        }

                        double gradPm = 0.0;
                        if (rr.vertCurve != null && Math.Abs(rr.vertCurve.vtx) > 1e-5)
                        {
                            gradPm = (rr.vertCurve.vtz / rr.vertCurve.vtx) * 1000.0;
                        }

                        data.ribbons.Add(new PakRouteRibbon
                        {
                            id = rr.id,
                            guid = ShortGuid(rr.ribbonGuid),
                            sNode = ShortGuid(rr.startNodeGuid),
                            eNode = ShortGuid(rr.endNodeGuid),
                            lenM = R1(lenCm / 100.0),
                            grad = R1(gradPm),
                            elevM = R1(rr.z0Cm / 100.0),
                            vmax = rr.baseVmax,
                            pts = pts
                        });

                        // Process forward & reverse properties attached to this ribbon
                        for (int passDir = 0; passDir < 2; passDir++)
                        {
                            List<int> refs = (passDir == 0) ? rr.fwdRefs : rr.revRefs;
                            if (refs == null || refs.Count == 0) continue;
                            string dirLabel = (passDir == 0) ? "fwd" : "rev";
                            double dirSign = (passDir == 0) ? 1.0 : -1.0;

                            foreach (int expRef in refs)
                            {
                                RawSignal sig;
                                if (rr.tileSignals.TryGetValue(expRef, out sig))
                                {
                                    if (sig.propGuid == Guid.Empty || seenSignals.Add(sig.propGuid))
                                    {
                                        double xCm, yCm, tx, ty;
                                        EvalCurveCm(rr, nodePosCm, sig.locT, out xCm, out yCm, out tx, out ty);
                                        double la, lo;
                                        UtmNoFalseEastingToLatLon(E0 + xCm / 100.0, N0 - yCm / 100.0, utmZone, out la, out lo);
                                        double east = tx * dirSign;
                                        double north = -ty * dirSign;
                                        double hdg = (Math.Atan2(east, north) * 180.0 / Math.PI + 360.0) % 360.0;

                                        data.signals.Add(new PakRouteSignal
                                        {
                                            id = sig.sigId,
                                            disp = sig.dispId,
                                            zs3 = sig.hasZs3,
                                            dir = dirLabel,
                                            lat = R6(la),
                                            lon = R6(lo),
                                            hdg = R1(hdg),
                                            rid = rr.id,
                                            t = R4(sig.locT),
                                            cls = sig.cls
                                        });
                                    }
                                }

                                RawSpeed spd;
                                if (rr.tileSpeeds.TryGetValue(expRef, out spd))
                                {
                                    string spdKey = rr.id.ToString(CultureInfo.InvariantCulture) + ":" + passDir.ToString(CultureInfo.InvariantCulture) + ":" + expRef.ToString(CultureInfo.InvariantCulture);
                                    if (seenSpeedKeys.Add(spdKey))
                                    {
                                        int kmh = spd.primaryMs > 0.1 ? (int)Math.Round(spd.primaryMs * 3.6) : 0;
                                        int gntKmh = spd.gntMs > 0.1 ? (int)Math.Round(spd.gntMs * 3.6) : 0;
                                        bool validPrim = (kmh >= 5 && kmh <= 400);
                                        bool validGnt = (gntKmh >= 5 && gntKmh <= 400);
                                        if (validPrim || validGnt)
                                        {
                                            int secKmh = spd.secondaryMs > 0.1 ? (int)Math.Round(spd.secondaryMs * 3.6) : 0;
                                            double posT = (passDir == 0) ? spd.startT : spd.endT;
                                            double xCm, yCm, tx, ty;
                                            EvalCurveCm(rr, nodePosCm, posT, out xCm, out yCm, out tx, out ty);
                                            double la, lo;
                                            UtmNoFalseEastingToLatLon(E0 + xCm / 100.0, N0 - yCm / 100.0, utmZone, out la, out lo);

                                            data.speeds.Add(new PakRouteSpeed
                                            {
                                                kmh = validPrim ? kmh : 0,
                                                secKmh = secKmh,
                                                gntKmh = validGnt ? gntKmh : 0,
                                                gntType = validGnt ? (spd.gntType ?? "GNT") : "",
                                                dir = dirLabel,
                                                lat = R6(la),
                                                lon = R6(lo),
                                                rid = rr.id,
                                                s = R4(spd.startT),
                                                e = R4(spd.endT)
                                            });
                                        }
                                    }
                                }

                                RawMarker mk;
                                if (rr.tileMarkers.TryGetValue(expRef, out mk))
                                {
                                    if (mk.propGuid == Guid.Empty || seenMarkers.Add(mk.propGuid))
                                    {
                                        double sxCm, syCm, exCm, eyCm, mxCm, myCm, tx, ty;
                                        EvalCurveCm(rr, nodePosCm, mk.startT, out sxCm, out syCm, out tx, out ty);
                                        EvalCurveCm(rr, nodePosCm, mk.endT, out exCm, out eyCm, out tx, out ty);
                                        EvalCurveCm(rr, nodePosCm, 0.5 * (mk.startT + mk.endT), out mxCm, out myCm, out tx, out ty);
                                        double sLa, sLo, eLa, eLo, mLa, mLo;
                                        UtmNoFalseEastingToLatLon(E0 + sxCm / 100.0, N0 - syCm / 100.0, utmZone, out sLa, out sLo);
                                        UtmNoFalseEastingToLatLon(E0 + exCm / 100.0, N0 - eyCm / 100.0, utmZone, out eLa, out eLo);
                                        UtmNoFalseEastingToLatLon(E0 + mxCm / 100.0, N0 - myCm / 100.0, utmZone, out mLa, out mLo);

                                        if (mk.type == "tunnel") data.tunnelCount++;
                                        else if (mk.type == "platform") data.platformCount++;

                                        data.markers.Add(new PakRouteMarker
                                        {
                                            name = mk.name,
                                            type = mk.type,
                                            lat = R6(mLa),
                                            lon = R6(mLo),
                                            sLat = R6(sLa),
                                            sLon = R6(sLo),
                                            eLat = R6(eLa),
                                            eLon = R6(eLo),
                                            lenM = R1(Math.Abs(mk.endT - mk.startT) * lenCm / 100.0),
                                            rid = rr.id
                                        });
                                    }
                                }
                            }
                        }
                    }

                    sw.Stop();
                    data.elapsedMs = sw.ElapsedMilliseconds;
                    data.ribbonCount = data.ribbons.Count;
                    data.signalCount = data.signals.Count;
                    data.speedCount = data.speeds.Count;
                    if (data.ribbons.Count == 0)
                    {
                        data.minLat = lat0;
                        data.maxLat = lat0;
                        data.minLon = lon0;
                        data.maxLon = lon0;
                    }
                    data.ok = true;
                }
            }
            catch (Exception ex)
            {
                sw.Stop();
                data.elapsedMs = sw.ElapsedMilliseconds;
                data.error = ex.Message;
            }
            return data;
        }

        public static string ExtractOrLoadRouteJson(string pakRoutesDir, string keyOrPak, string explicitTswDir, bool forceRefresh)
        {
            JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            string normKey = NormalizeKey(keyOrPak);
            if (!forceRefresh && !string.IsNullOrEmpty(pakRoutesDir) && !string.IsNullOrEmpty(normKey))
            {
                string cachePath = Path.Combine(pakRoutesDir, normKey + ".pakroute.json.gz");
                if (File.Exists(cachePath))
                {
                    using (FileStream fs = File.OpenRead(cachePath))
                    using (GZipStream gzs = new GZipStream(fs, CompressionMode.Decompress))
                    using (StreamReader sr = new StreamReader(gzs, Encoding.UTF8))
                    {
                        string cachedJson = sr.ReadToEnd();
                        if (cachedJson.IndexOf("\"schemaVersion\":" + CurrentRouteSchemaVersion.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal) >= 0)
                        {
                            return cachedJson;
                        }
                    }
                }
            }

            PakRouteListItem match = FindMatchingPak(pakRoutesDir, keyOrPak, explicitTswDir);
            if (match == null)
            {
                PakRouteData err = new PakRouteData { ok = false, error = "Keine passende lokale TSW-Strecken-.pak gefunden für: " + (keyOrPak ?? "") };
                return jss.Serialize(err);
            }

            if (!forceRefresh && !string.IsNullOrEmpty(pakRoutesDir))
            {
                string cachePath = Path.Combine(pakRoutesDir, match.key + ".pakroute.json.gz");
                if (File.Exists(cachePath))
                {
                    using (FileStream fs = File.OpenRead(cachePath))
                    using (GZipStream gzs = new GZipStream(fs, CompressionMode.Decompress))
                    using (StreamReader sr = new StreamReader(gzs, Encoding.UTF8))
                    {
                        string cachedJson = sr.ReadToEnd();
                        if (cachedJson.IndexOf("\"schemaVersion\":" + CurrentRouteSchemaVersion.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal) >= 0)
                        {
                            return cachedJson;
                        }
                    }
                }
            }

            string tswDir;
            string resolvedDlc = ResolveDlcDir(explicitTswDir, out tswDir);
            if (string.IsNullOrEmpty(tswDir)) tswDir = !string.IsNullOrWhiteSpace(explicitTswDir) ? explicitTswDir : DetectTswDir();
            PakRouteData extracted = ExtractRouteFromPak(match.pakPath, tswDir, match.key, match.name);
            string json = jss.Serialize(extracted);

            if (extracted.ok && !string.IsNullOrEmpty(pakRoutesDir))
            {
                Directory.CreateDirectory(pakRoutesDir);
                string cachePath = Path.Combine(pakRoutesDir, match.key + ".pakroute.json.gz");
                string tmpCachePath = cachePath + ".tmp." + Guid.NewGuid().ToString("N").Substring(0, 6);
                byte[] utf8Bytes = new UTF8Encoding(false).GetBytes(json);
                using (FileStream fs = File.Create(tmpCachePath))
                using (GZipStream gzs = new GZipStream(fs, CompressionLevel.Fastest))
                {
                    gzs.Write(utf8Bytes, 0, utf8Bytes.Length);
                }
                File.Copy(tmpCachePath, cachePath, true);
                try { File.Delete(tmpCachePath); } catch { }
            }
            if (extracted.ok)
            {
                CacheRouteObject(match.key, extracted);
            }
            return json;
        }

        private static void CacheRouteObject(string key, PakRouteData data)
        {
            if (string.IsNullOrEmpty(key) || data == null) return;
            lock (_routeObjLock)
            {
                if (_routeObjCache.Count >= 2 && !_routeObjCache.ContainsKey(key))
                {
                    string firstKey = null;
                    foreach (string k in _routeObjCache.Keys) { firstKey = k; break; }
                    if (firstKey != null) _routeObjCache.Remove(firstKey);
                }
                _routeObjCache[key] = data;
            }
        }

        public static PakRouteData LoadOrExtractRouteObject(string pakRoutesDir, string keyOrPak, string explicitTswDir, bool forceRefresh)
        {
            string normKey = NormalizeKey(keyOrPak);
            if (!forceRefresh && !string.IsNullOrEmpty(normKey))
            {
                lock (_routeObjLock)
                {
                    PakRouteData cachedObj;
                    if (_routeObjCache.TryGetValue(normKey, out cachedObj) && cachedObj != null && cachedObj.ok && cachedObj.schemaVersion >= CurrentRouteSchemaVersion)
                    {
                        return cachedObj;
                    }
                }
            }

            string json = ExtractOrLoadRouteJson(pakRoutesDir, keyOrPak, explicitTswDir, forceRefresh);
            JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            PakRouteData obj = jss.Deserialize<PakRouteData>(json);
            if (obj != null && obj.ok && !string.IsNullOrEmpty(obj.key))
            {
                CacheRouteObject(obj.key, obj);
            }
            return obj;
        }

        private class PakDirEdge
        {
            public int edgeId;
            public int ribbonIdx;
            public bool isRev;
            public string fromNode;
            public string toNode;
            public int vmax;
            public double lenM;
            public double costM;
            public double entryBrg;
            public double exitBrg;
            public bool hasBearing;
        }

        private class PakSnapCand
        {
            public int ribbonIdx;
            public double distM;
            public double frac;
        }

        private class PakStep
        {
            public int ribbonIdx;
            public bool isRev;
            public double startFrac;
            public double endFrac;
            public double startKm;
            public double endKm;
        }

        private class PakHeapItem
        {
            public int stateId;
            public double cost;
        }

        private class PakMinHeap
        {
            private readonly List<PakHeapItem> _items = new List<PakHeapItem>();
            public int Count { get { return _items.Count; } }

            public void Push(int stateId, double cost)
            {
                _items.Add(new PakHeapItem { stateId = stateId, cost = cost });
                int i = _items.Count - 1;
                while (i > 0)
                {
                    int p = (i - 1) >> 1;
                    if (_items[p].cost <= _items[i].cost) break;
                    PakHeapItem t = _items[p]; _items[p] = _items[i]; _items[i] = t;
                    i = p;
                }
            }

            public PakHeapItem Pop()
            {
                PakHeapItem top = _items[0];
                int last = _items.Count - 1;
                _items[0] = _items[last];
                _items.RemoveAt(last);
                int n = _items.Count;
                int i = 0;
                while (true)
                {
                    int l = (i << 1) + 1;
                    int r = l + 1;
                    int sm = i;
                    if (l < n && _items[l].cost < _items[sm].cost) sm = l;
                    if (r < n && _items[r].cost < _items[sm].cost) sm = r;
                    if (sm == i) break;
                    PakHeapItem t = _items[i]; _items[i] = _items[sm]; _items[sm] = t;
                    i = sm;
                }
                return top;
            }
        }

        private static double HaversineM(double lat1, double lon1, double lat2, double lon2)
        {
            const double R = 6371000.0;
            double dLat = (lat2 - lat1) * Math.PI / 180.0;
            double dLon = (lon2 - lon1) * Math.PI / 180.0;
            double a = Math.Sin(dLat / 2.0) * Math.Sin(dLat / 2.0) +
                       Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0) *
                       Math.Sin(dLon / 2.0) * Math.Sin(dLon / 2.0);
            return R * 2.0 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1.0 - a));
        }

        private static double BearingDeg(double lat1, double lon1, double lat2, double lon2)
        {
            double phi1 = lat1 * Math.PI / 180.0;
            double phi2 = lat2 * Math.PI / 180.0;
            double dLon = (lon2 - lon1) * Math.PI / 180.0;
            double y = Math.Sin(dLon) * Math.Cos(phi2);
            double x = Math.Cos(phi1) * Math.Sin(phi2) - Math.Sin(phi1) * Math.Cos(phi2) * Math.Cos(dLon);
            double deg = Math.Atan2(y, x) * 180.0 / Math.PI;
            return (deg + 360.0) % 360.0;
        }

        private static double TurnAngleDeg(double b1, double b2)
        {
            double d = Math.Abs(b1 - b2) % 360.0;
            return d > 180.0 ? 360.0 - d : d;
        }

        private static bool TryComputeEdgeBearings(
            List<double[]> pts,
            double lenM,
            out double fEntry,
            out double fExit,
            out double rEntry,
            out double rExit)
        {
            fEntry = 0.0;
            fExit = 0.0;
            rEntry = 0.0;
            rExit = 0.0;
            if (pts == null || pts.Count < 2 || lenM < 1.2) return false;
            int np = pts.Count;

            int entryK = -1;
            for (int k = 1; k < np; k++)
            {
                if (HaversineM(pts[0][0], pts[0][1], pts[k][0], pts[k][1]) >= 1.0)
                {
                    entryK = k;
                    break;
                }
            }
            if (entryK < 0) return false;

            int exitK = -1;
            for (int k = np - 2; k >= 0; k--)
            {
                if (HaversineM(pts[k][0], pts[k][1], pts[np - 1][0], pts[np - 1][1]) >= 1.0)
                {
                    exitK = k;
                    break;
                }
            }
            if (exitK < 0) return false;

            fEntry = BearingDeg(pts[0][0], pts[0][1], pts[entryK][0], pts[entryK][1]);
            rExit = BearingDeg(pts[entryK][0], pts[entryK][1], pts[0][0], pts[0][1]);
            fExit = BearingDeg(pts[exitK][0], pts[exitK][1], pts[np - 1][0], pts[np - 1][1]);
            rEntry = BearingDeg(pts[np - 1][0], pts[np - 1][1], pts[exitK][0], pts[exitK][1]);
            return true;
        }

        private static void ProjectPointOnRibbonFrac(
            PakRouteRibbon r,
            double lat,
            double lon,
            double cosLat,
            out double bestDistM,
            out double frac)
        {
            bestDistM = 1e9;
            frac = 0.0;
            if (r == null || r.pts == null || r.pts.Count < 2) return;

            double totalLen = 0.0;
            double[] cumLen = new double[r.pts.Count];
            for (int k = 1; k < r.pts.Count; k++)
            {
                totalLen += HaversineM(r.pts[k - 1][0], r.pts[k - 1][1], r.pts[k][0], r.pts[k][1]);
                cumLen[k] = totalLen;
            }
            if (totalLen < 0.1) totalLen = 0.1;

            double bestAlong = 0.0;
            for (int k = 0; k < r.pts.Count - 1; k++)
            {
                double ax = r.pts[k][1] * cosLat;
                double ay = r.pts[k][0];
                double bx = r.pts[k + 1][1] * cosLat;
                double by = r.pts[k + 1][0];
                double px = lon * cosLat;
                double py = lat;
                double dx = bx - ax;
                double dy = by - ay;
                double l2 = dx * dx + dy * dy;
                double t = l2 > 1e-18 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0.0;
                if (t < 0.0) t = 0.0;
                if (t > 1.0) t = 1.0;
                double projLat = r.pts[k][0] + t * (r.pts[k + 1][0] - r.pts[k][0]);
                double projLon = r.pts[k][1] + t * (r.pts[k + 1][1] - r.pts[k][1]);
                double d = HaversineM(lat, lon, projLat, projLon);
                if (d < bestDistM)
                {
                    bestDistM = d;
                    bestAlong = cumLen[k] + t * (cumLen[k + 1] - cumLen[k]);
                }
            }
            frac = Math.Max(0.0, Math.Min(1.0, bestAlong / totalLen));
        }

        private static List<PakSnapCand> SnapWaypointToCandidateRibbons(
            List<PakRouteRibbon> ribbons,
            Dictionary<int, int> ribbonIdxById,
            List<int> candRibbonIds,
            double lat,
            double lon)
        {
            List<PakSnapCand> outList = new List<PakSnapCand>();
            if (ribbons == null || ribbonIdxById == null || candRibbonIds == null || candRibbonIds.Count == 0) return outList;
            double cosLat = Math.Cos(lat * Math.PI / 180.0);
            HashSet<int> seenIdx = new HashSet<int>();
            for (int i = 0; i < candRibbonIds.Count; i++)
            {
                int rIdx;
                if (!ribbonIdxById.TryGetValue(candRibbonIds[i], out rIdx)) continue;
                if (!seenIdx.Add(rIdx)) continue;
                PakRouteRibbon r = ribbons[rIdx];
                if (r.pts == null || r.pts.Count < 2 || string.IsNullOrEmpty(r.sNode) || string.IsNullOrEmpty(r.eNode)) continue;
                double dM, frac;
                ProjectPointOnRibbonFrac(r, lat, lon, cosLat, out dM, out frac);
                outList.Add(new PakSnapCand
                {
                    ribbonIdx = rIdx,
                    distM = dM * 0.45,
                    frac = frac
                });
            }
            return outList;
        }

        private static List<PakSnapCand> SnapWaypointToRibbons(List<PakRouteRibbon> ribbons, double lat, double lon)
        {
            List<PakSnapCand> all = new List<PakSnapCand>();
            double cosLat = Math.Cos(lat * Math.PI / 180.0);
            for (int rIdx = 0; rIdx < ribbons.Count; rIdx++)
            {
                PakRouteRibbon r = ribbons[rIdx];
                if (r.pts == null || r.pts.Count < 2 || string.IsNullOrEmpty(r.sNode) || string.IsNullOrEmpty(r.eNode)) continue;
                double[] p0 = r.pts[0];
                if (Math.Abs(p0[0] - lat) > 0.02 || Math.Abs(p0[1] - lon) > 0.03) continue;

                double bestDist, frac;
                ProjectPointOnRibbonFrac(r, lat, lon, cosLat, out bestDist, out frac);
                if (bestDist <= 300.0)
                {
                    all.Add(new PakSnapCand
                    {
                        ribbonIdx = rIdx,
                        distM = bestDist,
                        frac = frac
                    });
                }
            }
            all.Sort(delegate(PakSnapCand a, PakSnapCand b) { return a.distM.CompareTo(b.distM); });
            if (all.Count == 0) return all;

            double maxAllow = Math.Max(25.0, all[0].distM + 20.0);
            List<PakSnapCand> filtered = new List<PakSnapCand>();
            for (int i = 0; i < all.Count && filtered.Count < 14; i++)
            {
                if (all[i].distM <= maxAllow) filtered.Add(all[i]);
            }
            return filtered;
        }

        private static string CleanPakStationName(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = Regex.Replace(raw, @"\s+(Platform|Bahnsteig|Bstg|Pl|Track|Gleis|Siding|Sidings|Stabling|Passing\s+Loop|Loop|Bay|Abst\.?|Abstellgleis|Abstellgruppe|Abstellbahnhof|Abstellbf|Nebengleis|Ladegleis|Ausziehgleis|Loading)\b.*$", "", RegexOptions.IgnoreCase).Trim();
            s = Regex.Replace(s, @"\s+\d+[A-Za-z]?(?:[\-/]\d+[A-Za-z]?)?$", "").Trim();
            s = Regex.Replace(s, @"[\s\-\u2013\u2014]+$", "").Trim();
            return string.IsNullOrEmpty(s) ? raw.Trim() : s;
        }

        private static string CleanPakTunnelName(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "Tunnel";
            string s = Regex.Replace(raw, @"\s+(Gleis|Track|Tube|Röhre)\s*\d+.*$", "", RegexOptions.IgnoreCase).Trim();
            s = Regex.Replace(s, @"\s+\d+$", "").Trim();
            return string.IsNullOrEmpty(s) ? raw.Trim() : s;
        }

        private static void ClassifyPakSignal(string sigId, string dispId, out string tag, out bool isShunt, out bool skip)
        {
            tag = "Bk";
            isShunt = false;
            skip = false;
            string sLow = (sigId ?? "").ToLowerInvariant();
            string dClean = (dispId ?? "").Replace("_", "").Replace("-", "").Replace(" ", "").Trim();

            if (sLow.Contains("ra10") || sLow.Contains("ra1o") || dClean.Equals("ra10", StringComparison.OrdinalIgnoreCase))
            {
                skip = true;
                return;
            }
            if (sLow.Contains("ne1") || dClean.Equals("ne1", StringComparison.OrdinalIgnoreCase))
            {
                tag = "Ne 1";
                return;
            }
            if (sLow.Contains("esig"))
            {
                if (Regex.IsMatch(dClean, @"^[RSTUZ]_?\d", RegexOptions.IgnoreCase))
                {
                    tag = "Zsig";
                    return;
                }
                tag = "Esig";
                return;
            }
            if (sLow.Contains("asig")) { tag = "Asig"; return; }
            if (sLow.Contains("zsig")) { tag = "Zsig"; return; }
            if (sLow.Contains("bksig") || sLow.Contains("sbk") || sLow.Contains("_auto"))
            {
                tag = (sLow.Contains("auto") || sLow.Contains("sbk")) ? "Sbk" : "Bk";
                return;
            }
            if (sLow.Contains("shunt") || sLow.Contains("yardexit") || sLow.Contains("mlshunt") || sLow.Contains("shnt"))
            {
                tag = "Ls";
                isShunt = true;
                return;
            }

            if (dClean.Length > 0)
            {
                if (dClean.IndexOf("ls", StringComparison.OrdinalIgnoreCase) >= 0) { tag = "Ls"; isShunt = true; return; }
                if (dClean.EndsWith("'") || dClean.EndsWith("I", StringComparison.Ordinal) || Regex.IsMatch(dClean, @"^\d+[IVX']*$"))
                {
                    if (Regex.IsMatch(dClean, @"[I']$"))
                    {
                        tag = "Ls";
                        isShunt = true;
                        return;
                    }
                    tag = "Bk";
                    return;
                }
                char c0 = char.ToUpperInvariant(dClean[0]);
                if (c0 >= 'A' && c0 <= 'G') { tag = "Esig"; return; }
                if (c0 >= 'N' && c0 <= 'P') { tag = "Asig"; return; }
                if (c0 >= 'R' && c0 <= 'Z') { tag = "Zsig"; return; }
            }
        }

        private static List<double[]> ExtractTrimmedRibbonPoints(PakRouteRibbon r, bool isRev, double startFrac, double endFrac)
        {
            List<double[]> raw = new List<double[]>(r.pts.Count);
            if (!isRev)
            {
                for (int i = 0; i < r.pts.Count; i++) raw.Add(r.pts[i]);
            }
            else
            {
                for (int i = r.pts.Count - 1; i >= 0; i--) raw.Add(r.pts[i]);
            }

            double sF = Math.Max(0.0, Math.Min(1.0, startFrac));
            double eF = Math.Max(sF, Math.Min(1.0, endFrac));
            if (sF <= 0.001 && eF >= 0.999) return raw;

            double tot = 0.0;
            double[] cum = new double[raw.Count];
            for (int i = 1; i < raw.Count; i++)
            {
                tot += HaversineM(raw[i - 1][0], raw[i - 1][1], raw[i][0], raw[i][1]);
                cum[i] = tot;
            }
            if (tot < 0.1) return raw;

            double sTarget = sF * tot;
            double eTarget = eF * tot;
            List<double[]> trimmed = new List<double[]>();

            for (int i = 0; i < raw.Count - 1; i++)
            {
                double a = cum[i];
                double b = cum[i + 1];
                if (b < sTarget - 1e-6 || a > eTarget + 1e-6) continue;
                double segLen = Math.Max(1e-6, b - a);
                if (trimmed.Count == 0)
                {
                    double t0 = Math.Max(0.0, Math.Min(1.0, (sTarget - a) / segLen));
                    trimmed.Add(new double[]
                    {
                        raw[i][0] + t0 * (raw[i + 1][0] - raw[i][0]),
                        raw[i][1] + t0 * (raw[i + 1][1] - raw[i][1])
                    });
                }
                if (b <= eTarget + 1e-6)
                {
                    trimmed.Add(new double[] { raw[i + 1][0], raw[i + 1][1] });
                }
                else
                {
                    double t1 = Math.Max(0.0, Math.Min(1.0, (eTarget - a) / segLen));
                    trimmed.Add(new double[]
                    {
                        raw[i][0] + t1 * (raw[i + 1][0] - raw[i][0]),
                        raw[i][1] + t1 * (raw[i + 1][1] - raw[i][1])
                    });
                    break;
                }
            }
            return trimmed.Count >= 2 ? trimmed : raw;
        }

        private class PakSpeedSpan
        {
            public int kmh;
            public int secKmh;
            public int gntKmh;
            public int regKmh;
            public string gntType;
            public double entryKm;
            public double exitKm;
            public double lat;
            public double lon;
            public double grad;
            public bool isOverride;
            public bool hasBrg;
            public double inBrg;
            public double outBrg;
        }

        private class PakSpeedZone
        {
            public int kmh;
            public int secKmh;
            public int gntKmh;
            public int regKmh;
            public string gntType;
            public double entryKm;
            public double lenKm;
            public double lat;
            public double lon;
            public double grad;
            public bool isOverride;
            public bool hasBrg;
            public double inBrg;
            public double outBrg;
        }

        private class PakSpeedOverride
        {
            public double a;
            public double b;
            public int kmh;
            public int secKmh;
            public int gntKmh;
            public string gntType;
        }

        private static void InterpolateRibbonCoord(PakRouteRibbon r, double tRibbon, out double lat, out double lon)
        {
            lat = 0.0;
            lon = 0.0;
            if (r == null || r.pts == null || r.pts.Count == 0) return;
            if (r.pts.Count == 1)
            {
                lat = r.pts[0][0];
                lon = r.pts[0][1];
                return;
            }
            double t = Math.Max(0.0, Math.Min(1.0, tRibbon));
            int n = r.pts.Count;
            double[] cum = new double[n];
            double tot = 0.0;
            for (int i = 1; i < n; i++)
            {
                tot += HaversineM(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1]);
                cum[i] = tot;
            }
            if (tot < 0.05)
            {
                lat = r.pts[0][0];
                lon = r.pts[0][1];
                return;
            }
            double target = t * tot;
            for (int i = 1; i < n; i++)
            {
                if (target <= cum[i] + 1e-6 || i == n - 1)
                {
                    double seg = cum[i] - cum[i - 1];
                    double u = seg > 1e-6 ? Math.Max(0.0, Math.Min(1.0, (target - cum[i - 1]) / seg)) : 0.0;
                    lat = R6(r.pts[i - 1][0] + u * (r.pts[i][0] - r.pts[i - 1][0]));
                    lon = R6(r.pts[i - 1][1] + u * (r.pts[i][1] - r.pts[i - 1][1]));
                    return;
                }
            }
        }

        private static List<PakSpeedSpan> CollectEffectiveSpeedSpansForStep(
            PakStep st,
            PakRouteRibbon r,
            List<PakRouteSpeed> spds,
            double effGrad,
            bool isAsc)
        {
            List<PakSpeedSpan> spans = new List<PakSpeedSpan>();
            if (st == null || r == null) return spans;
            double sf = st.startFrac;
            double ef = st.endFrac;
            if (ef - sf <= 1e-5) return spans;

            List<PakSpeedOverride> ovs = new List<PakSpeedOverride>();
            if (spds != null)
            {
                for (int i = 0; i < spds.Count; i++)
                {
                    PakRouteSpeed sp = spds[i];
                    bool spIsAsc = (sp.dir == "fwd" && !st.isRev) || (sp.dir == "rev" && st.isRev);
                    if (spIsAsc != isAsc) continue;
                    double s0 = Math.Min(sp.s, sp.e);
                    double s1 = Math.Max(sp.s, sp.e);
                    double o0 = st.isRev ? (1.0 - s1) : s0;
                    double o1 = st.isRev ? (1.0 - s0) : s1;
                    double a = Math.Max(sf, o0);
                    double b = Math.Min(ef, o1);
                    if (b - a > 1e-4 && sp.kmh >= 5 && sp.kmh <= 400)
                    {
                        ovs.Add(new PakSpeedOverride { a = a, b = b, kmh = sp.kmh, secKmh = sp.secKmh });
                    }
                }
            }

            List<double> cuts = new List<double>();
            cuts.Add(sf);
            cuts.Add(ef);
            for (int i = 0; i < ovs.Count; i++)
            {
                cuts.Add(ovs[i].a);
                cuts.Add(ovs[i].b);
            }
            cuts.Sort();

            List<double> uniqCuts = new List<double>(cuts.Count);
            for (int i = 0; i < cuts.Count; i++)
            {
                if (uniqCuts.Count == 0 || cuts[i] - uniqCuts[uniqCuts.Count - 1] > 1e-4)
                {
                    uniqCuts.Add(cuts[i]);
                }
            }
            if (uniqCuts.Count >= 2) uniqCuts[uniqCuts.Count - 1] = ef;

            double spanFrac = Math.Max(1e-6, ef - sf);
            double stepKmLen = Math.Max(0.0, st.endKm - st.startKm);
            double gradVal = isAsc ? R1(effGrad) : R1(-effGrad);

            double fEntry = 0.0, fExit = 0.0, rEntry = 0.0, rExit = 0.0;
            bool ribHasBrg = (r.lenM >= 5.0 && TryComputeEdgeBearings(r.pts, r.lenM, out fEntry, out fExit, out rEntry, out rExit));
            bool travFwd = isAsc ? !st.isRev : st.isRev;
            double ribInBrg = ribHasBrg ? (travFwd ? fEntry : rEntry) : 0.0;
            double ribOutBrg = ribHasBrg ? (travFwd ? fExit : rExit) : 0.0;

            for (int i = 0; i < uniqCuts.Count - 1; i++)
            {
                double f0 = uniqCuts[i];
                double f1 = uniqCuts[i + 1];
                if (f1 - f0 <= 1e-4) continue;
                double fMid = 0.5 * (f0 + f1);

                PakSpeedOverride bestOv = null;
                double bestOvSpan = double.MaxValue;
                for (int oi = 0; oi < ovs.Count; oi++)
                {
                    PakSpeedOverride ov = ovs[oi];
                    if (fMid >= ov.a - 1e-6 && fMid <= ov.b + 1e-6)
                    {
                        double spLen = ov.b - ov.a;
                        if (spLen < bestOvSpan)
                        {
                            bestOvSpan = spLen;
                            bestOv = ov;
                        }
                    }
                }

                int kmh = (bestOv != null) ? bestOv.kmh : r.vmax;
                int secKmh = (bestOv != null) ? bestOv.secKmh : 0;
                bool isOv = (bestOv != null);
                if (kmh < 5 || kmh > 400) continue;

                double entryFrac = isAsc ? f0 : f1;
                double exitFrac = isAsc ? f1 : f0;
                double entryKm = st.startKm + ((entryFrac - sf) / spanFrac) * stepKmLen;
                double exitKm = st.startKm + ((exitFrac - sf) / spanFrac) * stepKmLen;
                double tRibEntry = st.isRev ? (1.0 - entryFrac) : entryFrac;
                double lat, lon;
                InterpolateRibbonCoord(r, tRibEntry, out lat, out lon);

                spans.Add(new PakSpeedSpan
                {
                    kmh = kmh,
                    secKmh = secKmh,
                    entryKm = entryKm,
                    exitKm = exitKm,
                    lat = lat,
                    lon = lon,
                    grad = gradVal,
                    isOverride = isOv,
                    hasBrg = ribHasBrg,
                    inBrg = ribInBrg,
                    outBrg = ribOutBrg
                });
            }

            if (!isAsc && spans.Count > 1)
            {
                spans.Reverse();
            }
            return spans;
        }

        private static void EmitDirectionalSpeedEntries(
            PakRouteData data,
            List<PakStep> steps,
            Dictionary<int, List<PakRouteSpeed>> spdByRid,
            bool isAsc,
            PakRoutePathResult res)
        {
            List<PakSpeedZone> zones = new List<PakSpeedZone>();
            int stepStart = isAsc ? 0 : (steps.Count - 1);
            int stepEnd = isAsc ? steps.Count : -1;
            int stepDelta = isAsc ? 1 : -1;

            for (int si = stepStart; si != stepEnd; si += stepDelta)
            {
                PakStep st = steps[si];
                PakRouteRibbon r = data.ribbons[st.ribbonIdx];
                double effGrad = st.isRev ? -r.grad : r.grad;
                List<PakRouteSpeed> spds = null;
                spdByRid.TryGetValue(r.id, out spds);
                List<PakSpeedSpan> stepSpans = CollectEffectiveSpeedSpansForStep(st, r, spds, effGrad, isAsc);

                for (int ki = 0; ki < stepSpans.Count; ki++)
                {
                    PakSpeedSpan sp = stepSpans[ki];
                    double segLenKm = Math.Abs(sp.exitKm - sp.entryKm);
                    if (zones.Count > 0 && zones[zones.Count - 1].kmh == sp.kmh)
                    {
                        PakSpeedZone prev = zones[zones.Count - 1];
                        prev.lenKm += segLenKm;
                        if (sp.isOverride) prev.isOverride = true;
                        if (sp.hasBrg)
                        {
                            if (!prev.hasBrg) prev.inBrg = sp.inBrg;
                            prev.outBrg = sp.outBrg;
                            prev.hasBrg = true;
                        }
                        if (prev.secKmh <= 0 && sp.secKmh > 0) prev.secKmh = sp.secKmh;
                    }
                    else
                    {
                        zones.Add(new PakSpeedZone
                        {
                            kmh = sp.kmh,
                            secKmh = sp.secKmh,
                            entryKm = sp.entryKm,
                            lenKm = segLenKm,
                            lat = sp.lat,
                            lon = sp.lon,
                            grad = sp.grad,
                            isOverride = sp.isOverride,
                            hasBrg = sp.hasBrg,
                            inBrg = sp.inBrg,
                            outBrg = sp.outBrg
                        });
                    }
                }
            }

            // Suppress < 25 m TrackRule switch-tongue glitches, short upward speed spikes (< 140 m), AND straight-through switch TrackRule dips (< 165 m, non-curved)
            bool changed = true;
            while (changed && zones.Count >= 3)
            {
                changed = false;
                for (int i = 1; i < zones.Count - 1; i++)
                {
                    PakSpeedZone z = zones[i];
                    double zBendDeg = z.hasBrg ? TurnAngleDeg(z.inBrg, z.outBrg) : 0.0;
                    double zRadiusM = (zBendDeg >= 0.5 && z.lenKm >= 0.005) ? ((z.lenKm * 1000.0) / (zBendDeg * Math.PI / 180.0)) : 99999.0;
                    bool zCurved = (zBendDeg >= 5.5) || (z.kmh <= 60 && zRadiusM <= 550.0) || (z.kmh <= 80 && zRadiusM <= 850.0);
                    bool isTinySwitchGlitch = (!z.isOverride && z.lenKm < 0.025 && zones[i - 1].kmh == zones[i + 1].kmh);
                    bool isShortUpwardSpike = (z.lenKm < 0.140 && z.kmh > zones[i - 1].kmh && z.kmh > zones[i + 1].kmh);
                    bool isStraightSwitchDip = (!z.isOverride && !zCurved && z.lenKm < 0.165 && z.kmh < zones[i - 1].kmh && z.kmh < zones[i + 1].kmh);
                    bool isHighSpeedStraightSwitchDip = (!z.isOverride && !zCurved && zBendDeg < 2.5 && z.lenKm < 0.230 &&
                        zones[i - 1].kmh >= 200 && zones[i - 1].kmh == zones[i + 1].kmh && z.kmh < zones[i - 1].kmh);
                    if (isTinySwitchGlitch || isShortUpwardSpike || isStraightSwitchDip || isHighSpeedStraightSwitchDip)
                    {
                        if (zones[i - 1].kmh == zones[i + 1].kmh)
                        {
                            zones[i - 1].lenKm += z.lenKm + zones[i + 1].lenKm;
                            if (zones[i + 1].isOverride) zones[i - 1].isOverride = true;
                            if (zones[i + 1].hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = zones[i + 1].inBrg;
                                zones[i - 1].outBrg = zones[i + 1].outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            else if (z.hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = z.inBrg;
                                zones[i - 1].outBrg = z.outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            zones.RemoveAt(i + 1);
                            zones.RemoveAt(i);
                        }
                        else
                        {
                            zones[i - 1].lenKm += z.lenKm;
                            if (z.hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = z.inBrg;
                                zones[i - 1].outBrg = z.outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            zones.RemoveAt(i);
                        }
                        changed = true;
                        break;
                    }
                }
            }

            string dirStr = isAsc ? "asc" : "desc";
            for (int i = 0; i < zones.Count; i++)
            {
                PakSpeedZone z = zones[i];
                res.entries.Add(new PakRoutedEntry
                {
                    km = Math.Round(z.entryKm, 3),
                    lat = z.lat,
                    lon = z.lon,
                    ormLat = z.lat,
                    ormLon = z.lon,
                    vmax = z.kmh,
                    grad = z.grad,
                    kind = "speed",
                    tag = "Lf 7",
                    label = "Vmax " + z.kmh.ToString(CultureInfo.InvariantCulture),
                    detail = z.secKmh > 0
                        ? ("Sekundär: " + z.secKmh.ToString(CultureInfo.InvariantCulture) + " km/h")
                        : (z.isOverride ? "PAK TrackSpeedLimit" : "PAK TrackRule"),
                    dir = dirStr,
                    refCode = z.kmh.ToString(CultureInfo.InvariantCulture),
                    source = "pak"
                });
                res.speedCount++;
            }
        }

        private static List<PakSpeedSpan> CollectEffectiveGntSpeedSpansForStep(
            PakStep st,
            PakRouteRibbon r,
            List<PakRouteSpeed> spds,
            double effGrad,
            bool isAsc)
        {
            List<PakSpeedSpan> spans = new List<PakSpeedSpan>();
            if (st == null || r == null) return spans;
            double sf = st.startFrac;
            double ef = st.endFrac;
            if (ef - sf <= 1e-5) return spans;

            List<PakSpeedOverride> regOvs = new List<PakSpeedOverride>();
            List<PakSpeedOverride> gntOvs = new List<PakSpeedOverride>();
            if (spds != null)
            {
                for (int i = 0; i < spds.Count; i++)
                {
                    PakRouteSpeed sp = spds[i];
                    bool spIsAsc = (sp.dir == "fwd" && !st.isRev) || (sp.dir == "rev" && st.isRev);
                    if (spIsAsc != isAsc) continue;
                    double s0 = Math.Min(sp.s, sp.e);
                    double s1 = Math.Max(sp.s, sp.e);
                    double o0 = st.isRev ? (1.0 - s1) : s0;
                    double o1 = st.isRev ? (1.0 - s0) : s1;
                    double a = Math.Max(sf, o0);
                    double b = Math.Min(ef, o1);
                    if (b - a <= 1e-4) continue;
                    if (sp.kmh >= 5 && sp.kmh <= 400)
                    {
                        regOvs.Add(new PakSpeedOverride { a = a, b = b, kmh = sp.kmh, secKmh = sp.secKmh });
                    }
                    if (sp.gntKmh >= 5 && sp.gntKmh <= 400)
                    {
                        gntOvs.Add(new PakSpeedOverride
                        {
                            a = a,
                            b = b,
                            gntKmh = sp.gntKmh,
                            gntType = !string.IsNullOrEmpty(sp.gntType) ? sp.gntType : "GNT"
                        });
                    }
                }
            }

            List<double> cuts = new List<double>();
            cuts.Add(sf);
            cuts.Add(ef);
            for (int i = 0; i < regOvs.Count; i++)
            {
                cuts.Add(regOvs[i].a);
                cuts.Add(regOvs[i].b);
            }
            for (int i = 0; i < gntOvs.Count; i++)
            {
                cuts.Add(gntOvs[i].a);
                cuts.Add(gntOvs[i].b);
            }
            cuts.Sort();

            List<double> uniqCuts = new List<double>(cuts.Count);
            for (int i = 0; i < cuts.Count; i++)
            {
                if (uniqCuts.Count == 0 || cuts[i] - uniqCuts[uniqCuts.Count - 1] > 1e-4)
                {
                    uniqCuts.Add(cuts[i]);
                }
            }
            if (uniqCuts.Count >= 2) uniqCuts[uniqCuts.Count - 1] = ef;

            double spanFrac = Math.Max(1e-6, ef - sf);
            double stepKmLen = Math.Max(0.0, st.endKm - st.startKm);
            double gradVal = isAsc ? R1(effGrad) : R1(-effGrad);

            double fEntry = 0.0, fExit = 0.0, rEntry = 0.0, rExit = 0.0;
            bool ribHasBrg = (r.lenM >= 5.0 && TryComputeEdgeBearings(r.pts, r.lenM, out fEntry, out fExit, out rEntry, out rExit));
            bool travFwd = isAsc ? !st.isRev : st.isRev;
            double ribInBrg = ribHasBrg ? (travFwd ? fEntry : rEntry) : 0.0;
            double ribOutBrg = ribHasBrg ? (travFwd ? fExit : rExit) : 0.0;

            for (int i = 0; i < uniqCuts.Count - 1; i++)
            {
                double f0 = uniqCuts[i];
                double f1 = uniqCuts[i + 1];
                if (f1 - f0 <= 1e-4) continue;
                double fMid = 0.5 * (f0 + f1);

                PakSpeedOverride bestRegOv = null;
                double bestRegSpan = double.MaxValue;
                for (int oi = 0; oi < regOvs.Count; oi++)
                {
                    PakSpeedOverride ov = regOvs[oi];
                    if (fMid >= ov.a - 1e-6 && fMid <= ov.b + 1e-6)
                    {
                        double spLen = ov.b - ov.a;
                        if (spLen < bestRegSpan) { bestRegSpan = spLen; bestRegOv = ov; }
                    }
                }

                PakSpeedOverride bestGntOv = null;
                double bestGntSpan = double.MaxValue;
                for (int oi = 0; oi < gntOvs.Count; oi++)
                {
                    PakSpeedOverride ov = gntOvs[oi];
                    if (fMid >= ov.a - 1e-6 && fMid <= ov.b + 1e-6)
                    {
                        double spLen = ov.b - ov.a;
                        if (spLen < bestGntSpan) { bestGntSpan = spLen; bestGntOv = ov; }
                    }
                }

                int regKmh = (bestRegOv != null) ? bestRegOv.kmh : r.vmax;
                int effKmh = (bestGntOv != null) ? bestGntOv.gntKmh : regKmh;
                string gType = (bestGntOv != null && !string.IsNullOrEmpty(bestGntOv.gntType)) ? bestGntOv.gntType : "GNT";
                if (effKmh < 5 || effKmh > 400) continue;

                double entryFrac = isAsc ? f0 : f1;
                double exitFrac = isAsc ? f1 : f0;
                double entryKm = st.startKm + ((entryFrac - sf) / spanFrac) * stepKmLen;
                double exitKm = st.startKm + ((exitFrac - sf) / spanFrac) * stepKmLen;
                double tRibEntry = st.isRev ? (1.0 - entryFrac) : entryFrac;
                double lat, lon;
                InterpolateRibbonCoord(r, tRibEntry, out lat, out lon);

                spans.Add(new PakSpeedSpan
                {
                    kmh = effKmh,
                    regKmh = regKmh,
                    gntKmh = (bestGntOv != null) ? bestGntOv.gntKmh : 0,
                    gntType = gType,
                    entryKm = entryKm,
                    exitKm = exitKm,
                    lat = lat,
                    lon = lon,
                    grad = gradVal,
                    isOverride = (bestRegOv != null || bestGntOv != null),
                    hasBrg = ribHasBrg,
                    inBrg = ribInBrg,
                    outBrg = ribOutBrg
                });
            }

            if (!isAsc && spans.Count > 1)
            {
                spans.Reverse();
            }
            return spans;
        }

        private static void EmitDirectionalGntSpeedEntries(
            PakRouteData data,
            List<PakStep> steps,
            Dictionary<int, List<PakRouteSpeed>> spdByRid,
            bool isAsc,
            PakRoutePathResult res)
        {
            List<PakSpeedZone> zones = new List<PakSpeedZone>();
            int stepStart = isAsc ? 0 : (steps.Count - 1);
            int stepEnd = isAsc ? steps.Count : -1;
            int stepDelta = isAsc ? 1 : -1;

            for (int si = stepStart; si != stepEnd; si += stepDelta)
            {
                PakStep st = steps[si];
                PakRouteRibbon r = data.ribbons[st.ribbonIdx];
                double effGrad = st.isRev ? -r.grad : r.grad;
                List<PakRouteSpeed> spds = null;
                spdByRid.TryGetValue(r.id, out spds);
                List<PakSpeedSpan> stepSpans = CollectEffectiveGntSpeedSpansForStep(st, r, spds, effGrad, isAsc);

                for (int ki = 0; ki < stepSpans.Count; ki++)
                {
                    PakSpeedSpan sp = stepSpans[ki];
                    double segLenKm = Math.Abs(sp.exitKm - sp.entryKm);
                    bool curDiff = (sp.gntKmh > 0 && sp.kmh != sp.regKmh);
                    if (zones.Count > 0)
                    {
                        PakSpeedZone prev = zones[zones.Count - 1];
                        bool prevDiff = (prev.gntKmh > 0 && prev.kmh != prev.regKmh);
                        if (prev.kmh == sp.kmh && prevDiff == curDiff)
                        {
                            prev.lenKm += segLenKm;
                            if (sp.isOverride) prev.isOverride = true;
                            if (prev.regKmh <= 0 && sp.regKmh > 0) prev.regKmh = sp.regKmh;
                            if (sp.hasBrg)
                            {
                                if (!prev.hasBrg) prev.inBrg = sp.inBrg;
                                prev.outBrg = sp.outBrg;
                                prev.hasBrg = true;
                            }
                            continue;
                        }
                    }
                    zones.Add(new PakSpeedZone
                    {
                        kmh = sp.kmh,
                        regKmh = sp.regKmh,
                        gntKmh = sp.gntKmh,
                        gntType = sp.gntType,
                        entryKm = sp.entryKm,
                        lenKm = segLenKm,
                        lat = sp.lat,
                        lon = sp.lon,
                        grad = sp.grad,
                        isOverride = sp.isOverride,
                        hasBrg = sp.hasBrg,
                        inBrg = sp.inBrg,
                        outBrg = sp.outBrg
                    });
                }
            }

            bool sliverMerged = true;
            while (sliverMerged && zones.Count >= 2)
            {
                sliverMerged = false;
                for (int i = 0; i < zones.Count; i++)
                {
                    PakSpeedZone z = zones[i];
                    if (z.lenKm >= 0.025) continue;
                    if (i > 0 && zones[i - 1].kmh == z.kmh)
                    {
                        zones[i - 1].lenKm += z.lenKm;
                        zones.RemoveAt(i);
                        sliverMerged = true;
                        break;
                    }
                    if (i + 1 < zones.Count && zones[i + 1].kmh == z.kmh)
                    {
                        zones[i + 1].lenKm += z.lenKm;
                        zones[i + 1].entryKm = z.entryKm;
                        zones[i + 1].lat = z.lat;
                        zones[i + 1].lon = z.lon;
                        zones.RemoveAt(i);
                        sliverMerged = true;
                        break;
                    }
                }
            }

            bool changed = true;
            while (changed && zones.Count >= 3)
            {
                changed = false;
                for (int i = 1; i < zones.Count - 1; i++)
                {
                    PakSpeedZone z = zones[i];
                    double zBendDeg = z.hasBrg ? TurnAngleDeg(z.inBrg, z.outBrg) : 0.0;
                    double zRadiusM = (zBendDeg >= 0.5 && z.lenKm >= 0.005) ? ((z.lenKm * 1000.0) / (zBendDeg * Math.PI / 180.0)) : 99999.0;
                    bool zCurved = (zBendDeg >= 5.5) || (z.kmh <= 60 && zRadiusM <= 550.0) || (z.kmh <= 80 && zRadiusM <= 850.0);
                    bool isTinySwitchGlitch = (!z.isOverride && z.lenKm < 0.025 && zones[i - 1].kmh == zones[i + 1].kmh);
                    bool isShortUpwardSpike = (z.lenKm < 0.140 && z.kmh > zones[i - 1].kmh && z.kmh > zones[i + 1].kmh);
                    bool isStraightSwitchDip = (!z.isOverride && !zCurved && z.lenKm < 0.165 && z.kmh < zones[i - 1].kmh && z.kmh < zones[i + 1].kmh);
                    bool isHighSpeedStraightSwitchDip = (!z.isOverride && !zCurved && zBendDeg < 2.5 && z.lenKm < 0.230 &&
                        zones[i - 1].kmh >= 200 && zones[i - 1].kmh == zones[i + 1].kmh && z.kmh < zones[i - 1].kmh);
                    if (isTinySwitchGlitch || isShortUpwardSpike || isStraightSwitchDip || isHighSpeedStraightSwitchDip)
                    {
                        if (zones[i - 1].kmh == zones[i + 1].kmh)
                        {
                            zones[i - 1].lenKm += z.lenKm + zones[i + 1].lenKm;
                            if (zones[i + 1].isOverride) zones[i - 1].isOverride = true;
                            if (zones[i + 1].hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = zones[i + 1].inBrg;
                                zones[i - 1].outBrg = zones[i + 1].outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            else if (z.hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = z.inBrg;
                                zones[i - 1].outBrg = z.outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            zones.RemoveAt(i + 1);
                            zones.RemoveAt(i);
                        }
                        else
                        {
                            zones[i - 1].lenKm += z.lenKm;
                            if (z.hasBrg)
                            {
                                if (!zones[i - 1].hasBrg) zones[i - 1].inBrg = z.inBrg;
                                zones[i - 1].outBrg = z.outBrg;
                                zones[i - 1].hasBrg = true;
                            }
                            zones.RemoveAt(i);
                        }
                        changed = true;
                        break;
                    }
                }
            }

            string dirStr = isAsc ? "asc" : "desc";
            for (int i = 0; i < zones.Count; i++)
            {
                PakSpeedZone z = zones[i];
                if (z.kmh < 5 || z.kmh > 400) continue;
                string zType = !string.IsNullOrEmpty(z.gntType) ? z.gntType : "GNT";
                bool isGntBoost = (z.gntKmh > 0 && z.kmh != z.regKmh);
                res.entries.Add(new PakRoutedEntry
                {
                    km = Math.Round(z.entryKm, 3),
                    lat = z.lat,
                    lon = z.lon,
                    ormLat = z.lat,
                    ormLon = z.lon,
                    vmax = z.kmh,
                    grad = z.grad,
                    kind = "speed",
                    tag = "Lf 7",
                    label = "Vmax " + z.kmh.ToString(CultureInfo.InvariantCulture),
                    detail = isGntBoost
                        ? ("PAK " + zType)
                        : (z.isOverride ? "PAK TrackSpeedLimit" : "PAK TrackRule"),
                    dir = dirStr,
                    refCode = z.kmh.ToString(CultureInfo.InvariantCulture),
                    isGnt = false,
                    gntRegVmax = 0.0,
                    source = "pak"
                });
                res.speedCount++;
            }
        }

        private static bool IsTurnaroundDetourLeg(double legRouteM, double legCrowM)
        {
            if (legRouteM < 8000.0) return false;
            if (legCrowM < 2000.0 && legRouteM > Math.Max(8000.0, legCrowM * 6.0))
            {
                return true;
            }
            if (legRouteM > 15000.0 && (legRouteM - legCrowM) > 12000.0)
            {
                double denom = Math.Max(legCrowM, 1000.0);
                if ((legRouteM / denom) > 5.5) return true;
            }
            return false;
        }

        private static double ComputeDirectedEdgeCost(
            double lenM,
            int effVmax,
            bool sigThis,
            bool sigOpp,
            bool useGntSpeeds,
            int gntThis,
            int gntOpp,
            bool hasBrg,
            double ribBendDeg,
            int ruleVmax)
        {
            double spdMult = 1.0;
            if (effVmax > 0 && effVmax <= 30) spdMult = 3.0;
            else if (effVmax > 0 && effVmax <= 45) spdMult = 2.0;
            else if (effVmax > 0 && effVmax <= 65) spdMult = 1.35;
            else if (effVmax > 0 && effVmax <= 85) spdMult = 1.20;
            else if (effVmax > 0 && effVmax <= 115) spdMult = 1.12;
            else if (effVmax > 0 && effVmax <= 155) spdMult = 1.05;
            double cost = lenM * spdMult;
            if (hasBrg && lenM < 120.0 && ruleVmax > 0 && ruleVmax <= 80 && ribBendDeg >= 4.0)
            {
                cost += ribBendDeg * 8.0;
            }
            if (!sigThis && sigOpp)
            {
                cost = cost * 1.45 + 45.0;
            }
            if (useGntSpeeds)
            {
                if (gntThis >= 5) cost *= 0.88;
                else if (gntOpp >= 5) cost = cost * 1.50 + 40.0;
            }
            return cost;
        }

        public static PakRoutePathResult RouteOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            List<PakWaypoint> waypoints,
            bool includeBothDirs,
            bool includeShuntSignals)
        {
            return RouteOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, waypoints, includeBothDirs, includeShuntSignals, false);
        }

        public static PakRoutePathResult RouteOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            List<PakWaypoint> waypoints,
            bool includeBothDirs,
            bool includeShuntSignals,
            bool useGntSpeeds)
        {
            Stopwatch sw = Stopwatch.StartNew();
            PakRoutePathResult res = new PakRoutePathResult
            {
                ok = false,
                error = "",
                fromNode = "Start",
                toNode = "Ziel",
                minGrad = 0.0,
                maxGrad = 0.0,
                hasGntData = false,
                gntLabel = "",
                polyline = new List<double[]>(),
                entries = new List<PakRoutedEntry>()
            };

            if (waypoints == null || waypoints.Count < 2)
            {
                res.error = "Mindestens Start- und Zielpunkt benötigt.";
                return res;
            }

            PakRouteData data = LoadOrExtractRouteObject(pakRoutesDir, keyOrPak, explicitTswDir, false);
            if (data == null || !data.ok || data.ribbons == null || data.ribbons.Count == 0)
            {
                res.error = (data != null && !string.IsNullOrEmpty(data.error)) ? data.error : "PAK-Streckendaten nicht geladen.";
                return res;
            }
            res.key = data.key;
            res.name = data.name;

            HashSet<int> hasMainSigFwd = new HashSet<int>();
            HashSet<int> hasMainSigRev = new HashSet<int>();
            if (data.signals != null)
            {
                foreach (PakRouteSignal s in data.signals)
                {
                    string sTag;
                    bool isShunt, skip;
                    ClassifyPakSignal(s.id, s.disp, out sTag, out isShunt, out skip);
                    if (skip || isShunt) continue;
                    if (s.dir == "fwd") hasMainSigFwd.Add(s.rid);
                    else if (s.dir == "rev") hasMainSigRev.Add(s.rid);
                }
            }
            Dictionary<int, int> maxGntFwd = new Dictionary<int, int>();
            Dictionary<int, int> maxGntRev = new Dictionary<int, int>();
            if (data.speeds != null)
            {
                foreach (PakRouteSpeed sp in data.speeds)
                {
                    if (sp.gntKmh < 5) continue;
                    Dictionary<int, int> tgt = (sp.dir == "rev") ? maxGntRev : maxGntFwd;
                    int cur;
                    if (!tgt.TryGetValue(sp.rid, out cur) || sp.gntKmh > cur) tgt[sp.rid] = sp.gntKmh;
                }
            }

            // 1) Build directed graph over NetworkRibbons (with speed-weighted + Regelgleis/GNT edge costs)
            List<PakDirEdge> edges = new List<PakDirEdge>(data.ribbons.Count * 2);
            Dictionary<string, List<int>> outEdgesByNode = new Dictionary<string, List<int>>(StringComparer.Ordinal);
            Dictionary<int, int[]> edgesByRibbon = new Dictionary<int, int[]>();
            Dictionary<int, int> ribbonIdxById = new Dictionary<int, int>(data.ribbons.Count);

            for (int rIdx = 0; rIdx < data.ribbons.Count; rIdx++)
            {
                PakRouteRibbon r = data.ribbons[rIdx];
                ribbonIdxById[r.id] = rIdx;
                if (r.pts == null || r.pts.Count < 2 || string.IsNullOrEmpty(r.sNode) || string.IsNullOrEmpty(r.eNode)) continue;
                double len = Math.Max(0.5, r.lenM);

                double fEntry, fExit, rEntry, rExit;
                bool hasBrg = TryComputeEdgeBearings(r.pts, r.lenM, out fEntry, out fExit, out rEntry, out rExit);
                double ribBendDeg = hasBrg ? TurnAngleDeg(fEntry, fExit) : 0.0;

                bool sigF = hasMainSigFwd.Contains(r.id);
                bool sigR = hasMainSigRev.Contains(r.id);
                int gntF = 0; maxGntFwd.TryGetValue(r.id, out gntF);
                int gntR = 0; maxGntRev.TryGetValue(r.id, out gntR);
                int vmaxF = (useGntSpeeds && gntF > r.vmax) ? gntF : r.vmax;
                int vmaxR = (useGntSpeeds && gntR > r.vmax) ? gntR : r.vmax;
                double costF = ComputeDirectedEdgeCost(len, vmaxF, sigF, sigR, useGntSpeeds, gntF, gntR, hasBrg, ribBendDeg, r.vmax);
                double costR = ComputeDirectedEdgeCost(len, vmaxR, sigR, sigF, useGntSpeeds, gntR, gntF, hasBrg, ribBendDeg, r.vmax);

                int efId = edges.Count;
                edges.Add(new PakDirEdge
                {
                    edgeId = efId,
                    ribbonIdx = rIdx,
                    isRev = false,
                    fromNode = r.sNode,
                    toNode = r.eNode,
                    vmax = vmaxF,
                    lenM = len,
                    costM = costF,
                    entryBrg = fEntry,
                    exitBrg = fExit,
                    hasBearing = hasBrg
                });
                int erId = edges.Count;
                edges.Add(new PakDirEdge
                {
                    edgeId = erId,
                    ribbonIdx = rIdx,
                    isRev = true,
                    fromNode = r.eNode,
                    toNode = r.sNode,
                    vmax = vmaxR,
                    lenM = len,
                    costM = costR,
                    entryBrg = rEntry,
                    exitBrg = rExit,
                    hasBearing = hasBrg
                });
                edgesByRibbon[rIdx] = new int[] { efId, erId };

                List<int> listF;
                if (!outEdgesByNode.TryGetValue(r.sNode, out listF))
                {
                    listF = new List<int>(4);
                    outEdgesByNode[r.sNode] = listF;
                }
                listF.Add(efId);

                List<int> listR;
                if (!outEdgesByNode.TryGetValue(r.eNode, out listR))
                {
                    listR = new List<int>(4);
                    outEdgesByNode[r.eNode] = listR;
                }
                listR.Add(erId);
            }

            // 2) Snap waypoints (strict candidateRibbonIds when provided by platform resolver, with radius fallback)
            List<List<PakSnapCand>> wpSnaps = new List<List<PakSnapCand>>(waypoints.Count);
            List<List<PakSnapCand>> wpFallbackSnaps = new List<List<PakSnapCand>>(waypoints.Count);
            for (int w = 0; w < waypoints.Count; w++)
            {
                List<PakSnapCand> radiusCands = SnapWaypointToRibbons(data.ribbons, waypoints[w].lat, waypoints[w].lon);
                List<PakSnapCand> strictCands = SnapWaypointToCandidateRibbons(data.ribbons, ribbonIdxById, waypoints[w].candidateRibbonIds, waypoints[w].lat, waypoints[w].lon);
                List<PakSnapCand> primary = (strictCands.Count > 0) ? strictCands : radiusCands;
                if (primary.Count == 0)
                {
                    res.error = "Wegpunkt #" + (w + 1).ToString(CultureInfo.InvariantCulture) + " liegt mehr als 300 m vom PAK-Gleisnetz entfernt.";
                    return res;
                }
                wpSnaps.Add(primary);
                wpFallbackSnaps.Add(radiusCands.Count > 0 ? radiusCands : primary);
            }

            // 3) Run turn-aware, speed-weighted edge-state Dijkstra per leg (retry leg with radius fallback if strict ribbon lock disconnected)
            List<int> fullEdgePath = new List<int>();
            int prevEndEdge = -1;
            double prevLegRealExitBrg = -1.0;
            double prevLegEndFrac = 0.0;
            double firstStartFrac = 0.0;
            double lastEndFrac = 1.0;

            double[] distArr = new double[edges.Count];
            int[] prevArr = new int[edges.Count];
            bool[] settled = new bool[edges.Count];

            for (int leg = 0; leg < waypoints.Count - 1; leg++)
            {
                int bestTargetEdge = -1;
                List<int> bestLegEdges = null;
                Dictionary<int, PakSnapCand> usedStartCandMap = null;
                Dictionary<int, PakSnapCand> usedEndCandMap = null;
                double legCrowM = HaversineM(waypoints[leg].lat, waypoints[leg].lon, waypoints[leg + 1].lat, waypoints[leg + 1].lon);
                string detourRejectedMsg = "";
                bool didReverseLeg = false;
                int maxAttempts = (leg > 0 && waypoints[leg].allowReverse) ? 4 : 2;

                for (int attempt = 0; attempt < maxAttempts && bestTargetEdge < 0; attempt++)
                {
                    bool isRevAttempt = (attempt >= 2);
                    if (attempt == 1 && wpSnaps[leg + 1] == wpFallbackSnaps[leg + 1] && (leg > 0 || wpSnaps[0] == wpFallbackSnaps[0]))
                    {
                        continue;
                    }
                    if (attempt == 3 && wpSnaps[leg + 1] == wpFallbackSnaps[leg + 1])
                    {
                        break;
                    }
                    List<PakSnapCand> curStartSnaps = (attempt == 0 || attempt == 2) ? wpSnaps[leg] : wpFallbackSnaps[leg];
                    List<PakSnapCand> curEndSnaps = (attempt == 0 || attempt == 2) ? wpSnaps[leg + 1] : wpFallbackSnaps[leg + 1];

                    for (int i = 0; i < edges.Count; i++)
                    {
                        distArr[i] = double.PositiveInfinity;
                        prevArr[i] = -1;
                        settled[i] = false;
                    }

                    Dictionary<int, PakSnapCand> startCandMap = new Dictionary<int, PakSnapCand>();
                    Dictionary<int, PakSnapCand> endCandMap = new Dictionary<int, PakSnapCand>();
                    PakMinHeap heap = new PakMinHeap();

                    if (leg == 0)
                    {
                        foreach (PakSnapCand sc in curStartSnaps)
                        {
                            int[] pair;
                            if (!edgesByRibbon.TryGetValue(sc.ribbonIdx, out pair)) continue;
                            for (int k = 0; k < 2; k++)
                            {
                                int eid = pair[k];
                                double initC = sc.distM * 3.0;
                                if (initC < distArr[eid])
                                {
                                    distArr[eid] = initC;
                                    startCandMap[eid] = sc;
                                    heap.Push(eid, initC);
                                }
                            }
                        }
                    }
                    else
                    {
                        int seedEdge = isRevAttempt ? ((prevEndEdge % 2 == 0) ? (prevEndEdge + 1) : (prevEndEdge - 1)) : prevEndEdge;
                        distArr[seedEdge] = 0.0;
                        heap.Push(seedEdge, 0.0);
                    }

                    foreach (PakSnapCand ec in curEndSnaps)
                    {
                        int[] pair;
                        if (!edgesByRibbon.TryGetValue(ec.ribbonIdx, out pair)) continue;
                        for (int k = 0; k < 2; k++)
                        {
                            endCandMap[pair[k]] = ec;
                        }
                    }

                    double bestTotalCost = double.PositiveInfinity;
                    while (heap.Count > 0)
                    {
                        PakHeapItem top = heap.Pop();
                        int uId = top.stateId;
                        if (settled[uId]) continue;
                        if (top.cost >= bestTotalCost) break;
                        settled[uId] = true;

                        PakSnapCand endHit;
                        if (endCandMap.TryGetValue(uId, out endHit))
                        {
                            double tot = distArr[uId] + endHit.distM * 3.0;
                            if (tot < bestTotalCost)
                            {
                                bestTotalCost = tot;
                                bestTargetEdge = uId;
                            }
                        }

                        PakDirEdge u = edges[uId];
                        List<int> nextList;
                        if (!outEdgesByNode.TryGetValue(u.toNode, out nextList)) continue;

                        for (int n = 0; n < nextList.Count; n++)
                        {
                            int vId = nextList[n];
                            PakDirEdge v = edges[vId];
                            if (v.ribbonIdx == u.ribbonIdx) continue;
                            double turn = 0.0;
                            if (v.hasBearing)
                            {
                                double effExitBrg = -1.0;
                                if (u.hasBearing)
                                {
                                    effExitBrg = u.exitBrg;
                                }
                                else
                                {
                                    int p = prevArr[uId];
                                    int hops = 0;
                                    while (p >= 0 && !edges[p].hasBearing && hops < 6)
                                    {
                                        p = prevArr[p];
                                        hops++;
                                    }
                                    if (p >= 0 && edges[p].hasBearing) effExitBrg = edges[p].exitBrg;
                                    else if (leg > 0 && !isRevAttempt && prevLegRealExitBrg >= 0.0) effExitBrg = prevLegRealExitBrg;
                                }
                                if (effExitBrg >= 0.0)
                                {
                                    turn = TurnAngleDeg(effExitBrg, v.entryBrg);
                                    if (turn > 48.0) continue;
                                }
                            }

                            double spdDropPen = 0.0;
                            if (u.vmax >= 120 && v.vmax > 0 && v.vmax <= u.vmax - 40)
                            {
                                spdDropPen = Math.Min(80.0, (u.vmax - v.vmax) * 0.4);
                            }
                            double nd = distArr[uId] + v.costM + turn * 2.0 + spdDropPen;
                            if (nd < distArr[vId])
                            {
                                distArr[vId] = nd;
                                prevArr[vId] = uId;
                                heap.Push(vId, nd);
                            }
                        }
                    }

                    if (bestTargetEdge >= 0)
                    {
                        bestLegEdges = new List<int>();
                        int cur = bestTargetEdge;
                        while (cur >= 0)
                        {
                            bestLegEdges.Add(cur);
                            cur = prevArr[cur];
                        }
                        bestLegEdges.Reverse();

                        double legRouteM = 0.0;
                        if (bestLegEdges.Count == 1)
                        {
                            legRouteM = legCrowM;
                        }
                        else
                        {
                            for (int ei = 0; ei < bestLegEdges.Count; ei++)
                            {
                                int eid = bestLegEdges[ei];
                                double eLen = edges[eid].lenM;
                                if (ei == 0)
                                {
                                    PakSnapCand scTmp;
                                    if (leg == 0 && startCandMap.TryGetValue(eid, out scTmp))
                                    {
                                        double fStart = edges[eid].isRev ? (1.0 - scTmp.frac) : scTmp.frac;
                                        eLen *= Math.Max(0.0, Math.Min(1.0, 1.0 - fStart));
                                    }
                                    else if (leg > 0)
                                    {
                                        double fUsed = isRevAttempt ? prevLegEndFrac : (1.0 - prevLegEndFrac);
                                        eLen *= Math.Max(0.0, Math.Min(1.0, fUsed));
                                    }
                                }
                                else if (ei == bestLegEdges.Count - 1)
                                {
                                    PakSnapCand ecTmp;
                                    if (endCandMap.TryGetValue(bestTargetEdge, out ecTmp))
                                    {
                                        double fEnd = edges[bestTargetEdge].isRev ? (1.0 - ecTmp.frac) : ecTmp.frac;
                                        eLen *= Math.Max(0.0, Math.Min(1.0, fEnd));
                                    }
                                }
                                legRouteM += eLen;
                            }
                        }

                        if (IsTurnaroundDetourLeg(legRouteM, legCrowM))
                        {
                            detourRejectedMsg = "Umweg über Wendeschleife zwischen Wegpunkt " +
                                (leg + 1).ToString(CultureInfo.InvariantCulture) + " und " +
                                (leg + 2).ToString(CultureInfo.InvariantCulture) + " erkannt (" +
                                (legRouteM / 1000.0).ToString("0.0", CultureInfo.InvariantCulture) + " km bei " +
                                (legCrowM / 1000.0).ToString("0.0", CultureInfo.InvariantCulture) + " km Luftlinie — vermutlich Kopfmachen erforderlich).";
                            bestTargetEdge = -1;
                            bestLegEdges = null;
                        }
                        else
                        {
                            usedStartCandMap = startCandMap;
                            usedEndCandMap = endCandMap;
                            didReverseLeg = isRevAttempt;
                        }
                    }
                }

                if (bestTargetEdge < 0 || bestLegEdges == null)
                {
                    res.error = !string.IsNullOrEmpty(detourRejectedMsg)
                        ? detourRejectedMsg
                        : ("Kein durchgehender Fahrweg auf PAK-Gleisen zwischen Wegpunkt " +
                            (leg + 1).ToString(CultureInfo.InvariantCulture) + " und " + (leg + 2).ToString(CultureInfo.InvariantCulture) + " gefunden.");
                    return res;
                }

                if (leg == 0)
                {
                    PakSnapCand sc0;
                    if (usedStartCandMap.TryGetValue(bestLegEdges[0], out sc0))
                    {
                        firstStartFrac = edges[bestLegEdges[0]].isRev ? (1.0 - sc0.frac) : sc0.frac;
                    }
                }
                if (leg == waypoints.Count - 2)
                {
                    PakSnapCand ecLast;
                    if (usedEndCandMap.TryGetValue(bestTargetEdge, out ecLast))
                    {
                        lastEndFrac = edges[bestTargetEdge].isRev ? (1.0 - ecLast.frac) : ecLast.frac;
                    }
                }

                int stitchStartIdx = (leg == 0 || didReverseLeg) ? 0 : 1;
                for (int i = stitchStartIdx; i < bestLegEdges.Count; i++)
                {
                    fullEdgePath.Add(bestLegEdges[i]);
                }
                for (int i = bestLegEdges.Count - 1; i >= 0; i--)
                {
                    PakDirEdge le = edges[bestLegEdges[i]];
                    if (le.hasBearing)
                    {
                        prevLegRealExitBrg = le.exitBrg;
                        break;
                    }
                }
                prevEndEdge = bestTargetEdge;
                PakSnapCand ecCurEnd;
                if (usedEndCandMap != null && usedEndCandMap.TryGetValue(bestTargetEdge, out ecCurEnd))
                {
                    prevLegEndFrac = edges[bestTargetEdge].isRev ? (1.0 - ecCurEnd.frac) : ecCurEnd.frac;
                }
                else
                {
                    prevLegEndFrac = 1.0;
                }
            }

            if (fullEdgePath.Count == 0)
            {
                res.error = "Leerer Pfad.";
                return res;
            }

            // 4) Build trimmed polyline + exact km ranges per step
            List<PakStep> steps = new List<PakStep>(fullEdgePath.Count);
            double cumKm = 0.0;
            for (int i = 0; i < fullEdgePath.Count; i++)
            {
                PakDirEdge ed = edges[fullEdgePath[i]];
                PakRouteRibbon r = data.ribbons[ed.ribbonIdx];
                double sf = (i == 0) ? firstStartFrac : 0.0;
                double ef = (i == fullEdgePath.Count - 1) ? lastEndFrac : 1.0;
                if (ef < sf)
                {
                    if (fullEdgePath.Count == 1)
                    {
                        // Single ribbon clicked backwards: swap edge orientation cleanly
                        ed = edges[(ed.edgeId % 2 == 0) ? (ed.edgeId + 1) : (ed.edgeId - 1)];
                        sf = 1.0 - firstStartFrac;
                        ef = 1.0 - lastEndFrac;
                        if (ef < sf) ef = sf;
                    }
                    else
                    {
                        ef = 1.0;
                    }
                }

                List<double[]> tPts = ExtractTrimmedRibbonPoints(r, ed.isRev, sf, ef);
                double stepStartKm = cumKm;
                for (int k = 0; k < tPts.Count; k++)
                {
                    double la = tPts[k][0];
                    double lo = tPts[k][1];
                    if (res.polyline.Count == 0)
                    {
                        res.polyline.Add(new double[] { 0.0, R6(la), R6(lo) });
                    }
                    else
                    {
                        double[] prev = res.polyline[res.polyline.Count - 1];
                        double dm = HaversineM(prev[1], prev[2], la, lo);
                        if (dm >= 0.4 || (i == fullEdgePath.Count - 1 && k == tPts.Count - 1))
                        {
                            cumKm += dm / 1000.0;
                            res.polyline.Add(new double[] { Math.Round(cumKm, 4), R6(la), R6(lo) });
                        }
                    }
                }
                steps.Add(new PakStep
                {
                    ribbonIdx = ed.ribbonIdx,
                    isRev = ed.isRev,
                    startFrac = sf,
                    endFrac = ef,
                    startKm = stepStartKm,
                    endKm = cumKm
                });
            }

            // 5) Index signals, speeds, markers by ribbonId
            Dictionary<int, List<PakRouteSignal>> sigByRid = new Dictionary<int, List<PakRouteSignal>>();
            if (data.signals != null)
            {
                foreach (PakRouteSignal s in data.signals)
                {
                    List<PakRouteSignal> lst;
                    if (!sigByRid.TryGetValue(s.rid, out lst)) { lst = new List<PakRouteSignal>(); sigByRid[s.rid] = lst; }
                    lst.Add(s);
                }
            }
            Dictionary<int, List<PakRouteSpeed>> spdByRid = new Dictionary<int, List<PakRouteSpeed>>();
            if (data.speeds != null)
            {
                foreach (PakRouteSpeed sp in data.speeds)
                {
                    List<PakRouteSpeed> lst;
                    if (!spdByRid.TryGetValue(sp.rid, out lst)) { lst = new List<PakRouteSpeed>(); spdByRid[sp.rid] = lst; }
                    lst.Add(sp);
                }
            }
            Dictionary<int, List<PakRouteMarker>> mkByRid = new Dictionary<int, List<PakRouteMarker>>();
            if (data.markers != null)
            {
                foreach (PakRouteMarker mk in data.markers)
                {
                    List<PakRouteMarker> lst;
                    if (!mkByRid.TryGetValue(mk.rid, out lst)) { lst = new List<PakRouteMarker>(); mkByRid[mk.rid] = lst; }
                    lst.Add(mk);
                }
            }

            // 6) Extract entries along steps
            double minGrad = 999.0, maxGrad = -999.0;
            bool anyGrad = false;
            List<string> stationNamesSeen = new List<string>();
            Dictionary<string, List<PakRoutedEntry>> stationBuckets = new Dictionary<string, List<PakRoutedEntry>>(StringComparer.OrdinalIgnoreCase);
            Dictionary<string, double[]> tunnelSpanByName = new Dictionary<string, double[]>(StringComparer.OrdinalIgnoreCase); // [startKm, endKm, lat, lon, lenM]

            for (int si = 0; si < steps.Count; si++)
            {
                PakStep st = steps[si];
                PakRouteRibbon r = data.ribbons[st.ribbonIdx];
                double effGrad = st.isRev ? -r.grad : r.grad;
                if (effGrad < minGrad) minGrad = effGrad;
                if (effGrad > maxGrad) maxGrad = effGrad;
                anyGrad = true;

                double spanFrac = Math.Max(1e-6, st.endFrac - st.startFrac);
                double stepKmLen = Math.Max(0.0, st.endKm - st.startKm);

                // Markers (Platforms + Tunnels)
                List<PakRouteMarker> mks;
                if (mkByRid.TryGetValue(r.id, out mks))
                {
                    foreach (PakRouteMarker mk in mks)
                    {
                        double midKm = st.startKm + 0.5 * stepKmLen;
                        if (mk.type == "tunnel")
                        {
                            string tName = CleanPakTunnelName(mk.name);
                            double[] span;
                            if (!tunnelSpanByName.TryGetValue(tName, out span))
                            {
                                tunnelSpanByName[tName] = new double[] { st.startKm, st.endKm, mk.sLat, mk.sLon, mk.lenM };
                            }
                            else
                            {
                                if (st.startKm - span[1] <= 0.35)
                                {
                                    span[1] = st.endKm;
                                    span[4] += mk.lenM;
                                }
                            }
                        }
                        else if (mk.type == "platform")
                        {
                            string stName = CleanPakStationName(mk.name);
                            if (string.IsNullOrEmpty(stName)) continue;
                            List<PakRoutedEntry> bucket;
                            if (!stationBuckets.TryGetValue(stName, out bucket))
                            {
                                bucket = new List<PakRoutedEntry>();
                                stationBuckets[stName] = bucket;
                                stationNamesSeen.Add(stName);
                            }
                            bucket.Add(new PakRoutedEntry
                            {
                                km = Math.Round(midKm, 3),
                                lat = mk.lat,
                                lon = mk.lon,
                                ormLat = mk.lat,
                                ormLon = mk.lon,
                                grad = R1(effGrad),
                                kind = "station",
                                tag = "Bf",
                                label = stName,
                                detail = mk.name,
                                dir = "",
                                lengthM = mk.lenM,
                                source = "pak"
                            });
                        }
                    }
                }

                // Signals
                List<PakRouteSignal> sigs;
                if (sigByRid.TryGetValue(r.id, out sigs))
                {
                    foreach (PakRouteSignal sig in sigs)
                    {
                        double tAlongStep = st.isRev ? (1.0 - sig.t) : sig.t;
                        if (tAlongStep < st.startFrac - 0.002 || tAlongStep > st.endFrac + 0.002) continue;
                        bool isAsc = (sig.dir == "fwd" && !st.isRev) || (sig.dir == "rev" && st.isRev);
                        if (!includeBothDirs && !isAsc) continue;

                        string sTag;
                        bool isShunt, skip;
                        ClassifyPakSignal(sig.id, sig.disp, out sTag, out isShunt, out skip);
                        if (skip || (isShunt && !includeShuntSignals)) continue;

                        double localFrac = Math.Max(0.0, Math.Min(1.0, (tAlongStep - st.startFrac) / spanFrac));
                        double km = Math.Round(st.startKm + localFrac * stepKmLen, 3);
                        string rawDisp = Regex.Replace(sig.disp ?? "", @"<br\s*/?>", " ", RegexOptions.IgnoreCase);
                        string refCode = Regex.Replace(rawDisp.Replace("_", " "), @"\s+", " ").Trim();
                        string cleanSigId = Regex.Replace(sig.id ?? "", @"<br\s*/?>", " ", RegexOptions.IgnoreCase).Trim();
                        if (string.IsNullOrEmpty(refCode) && !string.IsNullOrEmpty(cleanSigId))
                        {
                            Match mRef = Regex.Match(cleanSigId, @"_(?:Esig|Asig|Zsig|BkSig|Sbk|Ls)_([A-Za-z0-9\-]+)$", RegexOptions.IgnoreCase);
                            if (mRef.Success) refCode = mRef.Groups[1].Value.Trim();
                        }
                        string lbl = string.IsNullOrEmpty(refCode) ? (sTag + " " + cleanSigId) : (sTag + " " + refCode);
                        res.entries.Add(new PakRoutedEntry
                        {
                            km = km,
                            lat = sig.lat,
                            lon = sig.lon,
                            ormLat = sig.lat,
                            ormLon = sig.lon,
                            vmax = 0.0,
                            grad = R1(effGrad),
                            kind = "marker",
                            tag = sTag,
                            label = lbl,
                            detail = cleanSigId + (sig.zs3 ? " · Zs 3" : ""),
                            dir = isAsc ? "asc" : "desc",
                            refCode = refCode,
                            ds100 = "",
                            lengthM = 0.0,
                            isHp = false,
                            isPortal = false,
                            isZs3 = sig.zs3,
                            sigId = sig.id,
                            cls = sig.cls,
                            source = "pak"
                        });
                        res.signalCount++;
                    }
                }
            }

            bool foundGntBoost = false;
            string foundGntLbl = "";
            for (int si = 0; si < steps.Count; si++)
            {
                PakStep stG = steps[si];
                PakRouteRibbon rG = data.ribbons[stG.ribbonIdx];
                List<PakRouteSpeed> spdsG;
                if (!spdByRid.TryGetValue(rG.id, out spdsG) || spdsG == null) continue;
                for (int ki = 0; ki < spdsG.Count; ki++)
                {
                    PakRouteSpeed spG = spdsG[ki];
                    if (spG.gntKmh >= 5 && (spG.kmh <= 0 || spG.gntKmh != spG.kmh))
                    {
                        foundGntBoost = true;
                        if (string.Equals(spG.gntType, "EPS", StringComparison.OrdinalIgnoreCase)) foundGntLbl = "EPS";
                        else if (string.IsNullOrEmpty(foundGntLbl)) foundGntLbl = "GNT";
                    }
                }
            }
            res.hasGntData = foundGntBoost;
            res.gntLabel = foundGntBoost ? foundGntLbl : "";

            // Emit directional Lf 7 speed changes (strictly EITHER regular OR GNT/EPS, never mixed)
            if (!useGntSpeeds)
            {
                EmitDirectionalSpeedEntries(data, steps, spdByRid, true, res);
                if (includeBothDirs)
                {
                    EmitDirectionalSpeedEntries(data, steps, spdByRid, false, res);
                }
            }
            else
            {
                EmitDirectionalGntSpeedEntries(data, steps, spdByRid, true, res);
                if (includeBothDirs)
                {
                    EmitDirectionalGntSpeedEntries(data, steps, spdByRid, false, res);
                }
            }

            // Consolidate stations (merge platforms within 0.5 km for same station name)
            foreach (string stName in stationNamesSeen)
            {
                List<PakRoutedEntry> bucket = stationBuckets[stName];
                if (bucket == null || bucket.Count == 0) continue;
                bucket.Sort(delegate(PakRoutedEntry a, PakRoutedEntry b) { return a.km.CompareTo(b.km); });
                int idx0 = 0;
                while (idx0 < bucket.Count)
                {
                    int idx1 = idx0;
                    double sumLat = bucket[idx0].lat, sumLon = bucket[idx0].lon, sumLen = bucket[idx0].lengthM;
                    string firstPlat = bucket[idx0].detail;
                    while (idx1 + 1 < bucket.Count && bucket[idx1 + 1].km - bucket[idx1].km <= 0.50)
                    {
                        idx1++;
                        sumLat += bucket[idx1].lat;
                        sumLon += bucket[idx1].lon;
                        sumLen += bucket[idx1].lengthM;
                    }
                    int cnt = (idx1 - idx0 + 1);
                    double avgKm = Math.Round(0.5 * (bucket[idx0].km + bucket[idx1].km), 3);
                    res.entries.Add(new PakRoutedEntry
                    {
                        km = avgKm,
                        lat = R6(sumLat / cnt),
                        lon = R6(sumLon / cnt),
                        ormLat = R6(sumLat / cnt),
                        ormLon = R6(sumLon / cnt),
                        grad = bucket[idx0].grad,
                        kind = "station",
                        tag = "Bf",
                        label = stName,
                        detail = cnt > 1 ? (cnt.ToString(CultureInfo.InvariantCulture) + " Gleise (" + firstPlat + ")") : firstPlat,
                        dir = "",
                        lengthM = R1(sumLen),
                        source = "pak"
                    });
                    res.stationCount++;
                    idx0 = idx1 + 1;
                }
            }

            // Emit consolidated tunnels
            foreach (KeyValuePair<string, double[]> kv in tunnelSpanByName)
            {
                double[] sp = kv.Value;
                res.entries.Add(new PakRoutedEntry
                {
                    km = Math.Round(sp[0], 3),
                    lat = sp[2],
                    lon = sp[3],
                    ormLat = sp[2],
                    ormLon = sp[3],
                    kind = "marker",
                    tag = "Tun",
                    label = kv.Key,
                    detail = "Länge " + Math.Round(sp[4]).ToString(CultureInfo.InvariantCulture) + " m",
                    dir = "",
                    lengthM = Math.Round(sp[4]),
                    isPortal = true,
                    source = "pak"
                });
                res.tunnelCount++;
            }

            res.entries.Sort(delegate(PakRoutedEntry a, PakRoutedEntry b)
            {
                int cmp = a.km.CompareTo(b.km);
                if (cmp != 0) return cmp;
                return string.Compare(a.tag, b.tag, StringComparison.OrdinalIgnoreCase);
            });

            if (stationNamesSeen.Count >= 1) res.fromNode = stationNamesSeen[0];
            if (stationNamesSeen.Count >= 2) res.toNode = stationNamesSeen[stationNamesSeen.Count - 1];

            NormalizeConsecutiveAsigs(res.entries);

            sw.Stop();
            res.ok = true;
            res.lengthKm = Math.Round(cumKm, 3);
            res.ribbonCount = steps.Count;
            res.minGrad = anyGrad ? R1(minGrad) : 0.0;
            res.maxGrad = anyGrad ? R1(maxGrad) : 0.0;
            res.elapsedMs = sw.ElapsedMilliseconds;
            return res;
        }

        private static string ExtractSignalStationPrefix(PakRoutedEntry e)
        {
            if (e == null) return "";
            string raw = !string.IsNullOrEmpty(e.sigId) ? e.sigId : (e.detail ?? "");
            int idx = raw.IndexOf('_');
            if (idx < 2 || idx > 6) return "";
            string pre = raw.Substring(0, idx).Trim();
            for (int i = 0; i < pre.Length; i++)
            {
                if (!char.IsLetter(pre[i])) return "";
            }
            return pre.ToUpperInvariant();
        }

        private static void NormalizeConsecutiveAsigs(List<PakRoutedEntry> entries)
        {
            if (entries == null || entries.Count < 2) return;
            string[] dirs = new string[] { "asc", "desc" };
            for (int di = 0; di < dirs.Length; di++)
            {
                string dir = dirs[di];
                bool isAsc = (di == 0);
                int start = isAsc ? 0 : (entries.Count - 1);
                int end = isAsc ? entries.Count : -1;
                int step = isAsc ? 1 : -1;

                PakRoutedEntry prevAsig = null;
                for (int i = start; i != end; i += step)
                {
                    PakRoutedEntry e = entries[i];
                    if (e == null) continue;
                    if (e.kind == "station")
                    {
                        prevAsig = null;
                        continue;
                    }
                    if (e.kind != "marker" || e.dir != dir || e.tag != "Asig") continue;
                    if (prevAsig != null)
                    {
                        string pPre = ExtractSignalStationPrefix(prevAsig);
                        string cPre = ExtractSignalStationPrefix(e);
                        bool samePrefix = (!string.IsNullOrEmpty(pPre) && string.Equals(pPre, cPre, StringComparison.OrdinalIgnoreCase));
                        if (samePrefix || Math.Abs(e.km - prevAsig.km) <= 1.8)
                        {
                            prevAsig.tag = "Zsig";
                            if ((prevAsig.label ?? "").StartsWith("Asig ", StringComparison.OrdinalIgnoreCase))
                            {
                                prevAsig.label = "Zsig " + prevAsig.label.Substring(5);
                            }
                            else if (string.Equals(prevAsig.label, "Asig", StringComparison.OrdinalIgnoreCase))
                            {
                                prevAsig.label = "Zsig";
                            }
                        }
                    }
                    prevAsig = e;
                }
            }
        }

        private static string FoldAsciiTokens(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            string spaced = Regex.Replace(s, @"([a-zäöüß])([A-ZÄÖÜ])", "$1 $2");
            spaced = Regex.Replace(spaced, @"\(.*?\)", " ");
            string low = spaced.ToLowerInvariant()
                .Replace("ä", "ae").Replace("ö", "oe").Replace("ü", "ue").Replace("ß", "ss")
                .Replace("hauptbahnhof", "hbf");
            low = Regex.Replace(low, @"\b(platform|bahnsteig|bstg|gleis|gl|pl)\b", " pl ");
            low = Regex.Replace(low, @"[^a-z0-9]+", " ").Trim();
            return low;
        }

        private static string NormBaseStationName(string s)
        {
            string cleaned = CleanPakStationName(Regex.Replace(s ?? "", @"([a-zäöüß])([A-ZÄÖÜ])", "$1 $2"));
            string f = FoldAsciiTokens(cleaned);
            f = Regex.Replace(f, @"\bpl\b.*$", "").Trim();
            f = Regex.Replace(f, @"\b(bf|bhf|hp|pbf|gbf|hgbf|rbf|vbf|a|b|d|i|v|ehem)\b", " ");
            f = Regex.Replace(f, @"\s+", " ").Trim();
            return f;
        }

        private static string ExtractPlatformNo(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            Match m = Regex.Match(s, @"\b(?:Platform|Bahnsteig|Bstg|Pl\.?|Gl\.?|Track|Gleis)\s+([A-Za-z0-9\-/]+)", RegexOptions.IgnoreCase);
            return m.Success ? m.Groups[1].Value.Trim() : "";
        }

        private static string FoldUmlautDigraphs(string s)
        {
            return (s ?? "").Replace("ae", "a").Replace("oe", "o").Replace("ue", "u");
        }

        private static bool IsSingleAdjacentTransposition(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
            if (a.Length != b.Length || a.Length < 6 || a[0] != b[0]) return false;
            int diffs = 0;
            for (int i = 0; i < a.Length; i++)
            {
                if (a[i] == b[i]) continue;
                if (diffs > 0 || i + 1 >= a.Length) return false;
                if (a[i] != b[i + 1] || a[i + 1] != b[i]) return false;
                diffs++;
                i++;
            }
            return diffs == 1;
        }

        private static bool IsWithinOneEdit(string a, string b)
        {
            if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
            int la = a.Length, lb = b.Length;
            if (Math.Min(la, lb) < 8 || Math.Abs(la - lb) > 1 || a[0] != b[0]) return false;
            if (la == lb)
            {
                int diffs = 0;
                for (int i = 0; i < la; i++)
                {
                    if (a[i] != b[i])
                    {
                        diffs++;
                        if (diffs > 1) return false;
                    }
                }
                return diffs == 1;
            }
            string sh = la < lb ? a : b;
            string lg = la < lb ? b : a;
            int si = 0, li = 0;
            bool skipped = false;
            while (si < sh.Length && li < lg.Length)
            {
                if (sh[si] == lg[li]) { si++; li++; continue; }
                if (skipped) return false;
                skipped = true;
                li++;
            }
            return true;
        }

        private static string[] FoldTokensKeepParens(string s)
        {
            if (string.IsNullOrEmpty(s)) return new string[0];
            string spaced = CleanPakStationName(Regex.Replace(s, @"([a-zäöüß])([A-ZÄÖÜ])", "$1 $2")).Replace("(", " ").Replace(")", " ");
            string low = FoldUmlautDigraphs(spaced.ToLowerInvariant()
                .Replace("ä", "a").Replace("ö", "o").Replace("ü", "u").Replace("ß", "ss")
                .Replace("hauptbahnhof", "hbf"));
            low = Regex.Replace(low, @"\b(platform|bahnsteig|bstg|gleis|gl|pl)\b.*$", " ");
            low = Regex.Replace(low, @"\b(bf|bhf|hbf|hp|pbf|gbf|hgbf|rbf|vbf|a|b|d|i|v|ehem)\b", " ");
            low = Regex.Replace(low, @"[^a-z0-9]+", " ").Trim();
            string[] parts = low.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> toks = new List<string>();
            for (int i = 0; i < parts.Length; i++)
            {
                if (parts[i].Length >= 2 && !toks.Contains(parts[i])) toks.Add(parts[i]);
            }
            toks.Sort(StringComparer.Ordinal);
            return toks.ToArray();
        }

        private static bool AreParenTokenSetsEqual(string rawA, string rawB)
        {
            if (string.IsNullOrEmpty(rawA) || string.IsNullOrEmpty(rawB)) return false;
            if (rawA.IndexOf('(') < 0 && rawB.IndexOf('(') < 0) return false;
            string[] ta = FoldTokensKeepParens(rawA);
            string[] tb = FoldTokensKeepParens(rawB);
            if (ta.Length < 2 || ta.Length != tb.Length) return false;
            for (int i = 0; i < ta.Length; i++)
            {
                if (!string.Equals(ta[i], tb[i], StringComparison.Ordinal)) return false;
            }
            return true;
        }

        private static string StripTrailingYardPhrase(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return Regex.Replace(s, @"\s+(?:(?:freight|wagon|goods|rail|container|port|marshalling|classification|log\s+storage)\s+)?yard$", "").Trim();
        }

        private static double ScorePrefixSuffix(string sA, string sB)
        {
            string shorter = sA.Length <= sB.Length ? sA : sB;
            string longer = sA.Length <= sB.Length ? sB : sA;
            if (longer.StartsWith(shorter + " ", StringComparison.Ordinal) && shorter.Length >= 4)
            {
                string suffix = longer.Substring(shorter.Length + 1).Trim();
                if (Regex.IsMatch(suffix, @"^(hbf|hauptbahnhof|bhf|tgv|station|bahnhof|fernbahnhof|regionalbahnhof|central|centraal)$", RegexOptions.IgnoreCase))
                {
                    return 88.0;
                }
                if (Regex.IsMatch(suffix, @"^(insel|stadt|mitte|zentrum|altstadt|ort|dorf|markt)$", RegexOptions.IgnoreCase))
                {
                    return 82.0;
                }
                if (shorter.Length >= 5 && Regex.IsMatch(suffix, @"^(?:an\s+der|am|im|in\s+der|bei|ob\s+der|vor\s+de[mr]|unter\s+de[mr]|auf\s+der|sur|sous|on|upon)\b", RegexOptions.IgnoreCase))
                {
                    return 82.0;
                }
                if (Regex.IsMatch(suffix, @"^(?:[a-z]+\s+){0,3}(?:freight\s+yard|wagon\s+yard|goods\s+yard|rail\s+yard|container\s+yard|port\s+yard|marshalling\s+yard|yard|gbf|hgbf|rbf|vbf|gueterbahnhof|rangierbahnhof|depot|sidings?|loading|abst|abstell\w*|industry|industrial(?:\s+estate)?|quarry|works|plant|factory|mill|port|terminal|entry|headshunt|refinery|chemical|steel|cement)$", RegexOptions.IgnoreCase))
                {
                    return 78.0;
                }
            }
            return 0.0;
        }

        private static double ScoreStationMatch(string aBase, string bBase)
        {
            if (string.IsNullOrEmpty(aBase) || string.IsNullOrEmpty(bBase)) return 0.0;
            if (string.Equals(aBase, bBase, StringComparison.Ordinal)) return 100.0;
            string aCompact = aBase.Replace(" ", "");
            string bCompact = bBase.Replace(" ", "");
            if (aCompact.Length >= 4 && bCompact.Length >= 4 && string.Equals(aCompact, bCompact, StringComparison.Ordinal)) return 95.0;

            string aUml = FoldUmlautDigraphs(aBase);
            string bUml = FoldUmlautDigraphs(bBase);
            if (string.Equals(aUml, bUml, StringComparison.Ordinal)) return 96.0;
            string aUmlC = aUml.Replace(" ", "");
            string bUmlC = bUml.Replace(" ", "");
            if (aUmlC.Length >= 4 && bUmlC.Length >= 4 && string.Equals(aUmlC, bUmlC, StringComparison.Ordinal)) return 93.0;
            if (IsSingleAdjacentTransposition(aUmlC, bUmlC)) return 86.0;
            if (IsWithinOneEdit(aUmlC, bUmlC)) return 89.0;

            string aYardCore = StripTrailingYardPhrase(aUml);
            string bYardCore = StripTrailingYardPhrase(bUml);
            if (aYardCore.Length >= 4 && (!string.Equals(aYardCore, aUml, StringComparison.Ordinal) || !string.Equals(bYardCore, bUml, StringComparison.Ordinal)) &&
                string.Equals(aYardCore, bYardCore, StringComparison.Ordinal))
            {
                return 86.0;
            }

            string shorter = aBase.Length <= bBase.Length ? aBase : bBase;
            string longer = aBase.Length <= bBase.Length ? bBase : aBase;
            if (longer.EndsWith(" " + shorter, StringComparison.Ordinal))
            {
                string prefix = longer.Substring(0, longer.Length - shorter.Length - 1).Trim();
                int prefWords = prefix.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Length;
                int shortWords = shorter.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries).Length;
                if (prefWords == 1 && (shortWords >= 2 || (shorter.Length >= 9 && !Regex.IsMatch(shorter, @"^(hauptbahnhof|bahnhof|station|fernbahnhof|regionalbahnhof)$"))))
                {
                    return 84.0;
                }
            }

            double ps = ScorePrefixSuffix(aBase, bBase);
            if (ps <= 0.0) ps = ScorePrefixSuffix(aUml, bUml);
            if (ps > 0.0) return ps;

            string shorterCompact = aCompact.Length <= bCompact.Length ? aCompact : bCompact;
            string longerCompact = aCompact.Length <= bCompact.Length ? bCompact : aCompact;
            if (shorterCompact.Length >= 12 && longerCompact.EndsWith(shorterCompact, StringComparison.Ordinal))
            {
                double ratio = (double)shorterCompact.Length / (double)longerCompact.Length;
                if (ratio >= 0.60) return Math.Max(80.0 * ratio, 74.0);
            }

            if (aCompact.Length >= 5 && bCompact.Length >= 5 && (aCompact.Contains(bCompact) || bCompact.Contains(aCompact)))
            {
                return 80.0 * Math.Min(aCompact.Length, bCompact.Length) / Math.Max(aCompact.Length, bCompact.Length);
            }
            string[] ta = aBase.Split(' ');
            string[] tb = bBase.Split(' ');
            int hits = 0;
            foreach (string x in ta)
            {
                if (x.Length < 3) continue;
                foreach (string y in tb)
                {
                    if (x == y) { hits++; break; }
                }
            }
            if (hits > 0) return 60.0 * hits / Math.Max(ta.Length, tb.Length);
            return 0.0;
        }

        public static bool ResolveStopToMarkerCoord(
            List<PakRouteMarker> markers,
            PakTimetableStop st,
            out double lat,
            out double lon,
            out string matchedName)
        {
            List<int> dummyRids;
            return ResolveStopToMarkerCoord(markers, st, out lat, out lon, out matchedName, out dummyRids);
        }

        public static bool ResolveStopToMarkerCoord(
            List<PakRouteMarker> markers,
            PakTimetableStop st,
            out double lat,
            out double lon,
            out string matchedName,
            out List<int> matchedRibbonIds)
        {
            lat = 0.0;
            lon = 0.0;
            matchedName = "";
            matchedRibbonIds = new List<int>();
            if (markers == null || markers.Count == 0 || st == null) return false;

            string rawName = st.name ?? "";
            string rawStation = !string.IsNullOrEmpty(st.station) ? st.station : rawName;
            string stopNormFull = FoldAsciiTokens(rawName);
            string stopPlat = ExtractPlatformNo(rawName);
            string stopBase = NormBaseStationName(rawName);
            if (string.IsNullOrEmpty(stopBase)) stopBase = NormBaseStationName(rawStation);
            if (string.IsNullOrEmpty(stopBase)) return false;
            bool isYardOrSidingStop = Regex.IsMatch(rawName + " " + rawStation, @"\b(gbf|hgbf|rbf|vbf|yard|siding|sidings|track|gleis|depot|abstell\w*|loading|chemical|factory|works|quarry|industry|industrial|harbour|harbor|port|terminal)\b", RegexOptions.IgnoreCase);

            // Pass 1: exact normalized platform/siding string match (collect all ribbons matching that exact track)
            if (!string.IsNullOrEmpty(stopNormFull))
            {
                List<PakRouteMarker> platExact = new List<PakRouteMarker>();
                List<PakRouteMarker> destExact = new List<PakRouteMarker>();
                List<PakRouteMarker> sidingExact = new List<PakRouteMarker>();
                foreach (PakRouteMarker m in markers)
                {
                    if (m.type == "tunnel") continue;
                    string mn = FoldAsciiTokens(m.name);
                    if (mn == stopNormFull)
                    {
                        if (m.type == "platform") platExact.Add(m);
                        else if (m.type == "siding") sidingExact.Add(m);
                        else destExact.Add(m);
                    }
                }
                List<PakRouteMarker> exactWin;
                if (isYardOrSidingStop)
                {
                    exactWin = sidingExact.Count > 0 ? sidingExact : (destExact.Count > 0 ? destExact : platExact);
                }
                else
                {
                    exactWin = platExact.Count > 0 ? platExact : (destExact.Count > 0 ? destExact : sidingExact);
                }
                if (exactWin.Count > 0)
                {
                    double wLatSum = 0.0, wLonSum = 0.0, wTot = 0.0;
                    PakRouteMarker repM = exactWin[0];
                    double repW = -1.0;
                    for (int i = 0; i < exactWin.Count; i++)
                    {
                        PakRouteMarker em = exactWin[i];
                        double w = Math.Max(5.0, em.lenM);
                        wLatSum += em.lat * w;
                        wLonSum += em.lon * w;
                        wTot += w;
                        if (em.lenM > repW) { repW = em.lenM; repM = em; }
                        if (em.rid >= 0 && !matchedRibbonIds.Contains(em.rid)) matchedRibbonIds.Add(em.rid);
                    }
                    lat = wTot > 0.0 ? R6(wLatSum / wTot) : repM.lat;
                    lon = wTot > 0.0 ? R6(wLonSum / wTot) : repM.lon;
                    matchedName = repM.name;
                    return true;
                }
            }

            // Pass 2: best station base + exact platform/track number match (collect all ribbons of the matched platform/track)
            if (!string.IsNullOrEmpty(stopPlat))
            {
                double bestSc = 0.0;
                PakRouteMarker bestM = null;
                List<PakRouteMarker> pass2Cands = new List<PakRouteMarker>();
                List<double> pass2Scores = new List<double>();
                foreach (PakRouteMarker m in markers)
                {
                    if (m.type == "tunnel") continue;
                    string mp = ExtractPlatformNo(m.name);
                    if (!string.Equals(mp, stopPlat, StringComparison.OrdinalIgnoreCase)) continue;
                    string mb = NormBaseStationName(m.name);
                    double sc = ScoreStationMatch(stopBase, mb);
                    if (sc < 92.0 && (AreParenTokenSetsEqual(rawName, m.name) || AreParenTokenSetsEqual(rawStation, m.name))) sc = 92.0;
                    if (sc >= 70.0)
                    {
                        double bonus = isYardOrSidingStop
                            ? ((m.type == "siding") ? 12.0 : ((m.type == "destination") ? 8.0 : 0.0))
                            : ((m.type == "platform") ? 15.0 : ((m.type == "destination") ? 5.0 : 0.0));
                        double totSc = sc + bonus;
                        pass2Cands.Add(m);
                        pass2Scores.Add(totSc);
                        if (totSc > bestSc)
                        {
                            bestSc = totSc;
                            bestM = m;
                        }
                    }
                }
                if (bestM != null)
                {
                    double wLatSum = 0.0, wLonSum = 0.0, wTot = 0.0;
                    for (int i = 0; i < pass2Cands.Count; i++)
                    {
                        PakRouteMarker pm = pass2Cands[i];
                        if (pass2Scores[i] >= bestSc - 5.0)
                        {
                            double w = Math.Max(5.0, pm.lenM);
                            wLatSum += pm.lat * w;
                            wLonSum += pm.lon * w;
                            wTot += w;
                            if (pm.rid >= 0 && !matchedRibbonIds.Contains(pm.rid))
                            {
                                matchedRibbonIds.Add(pm.rid);
                            }
                        }
                    }
                    lat = wTot > 0.0 ? R6(wLatSum / wTot) : bestM.lat;
                    lon = wTot > 0.0 ? R6(wLonSum / wTot) : bestM.lon;
                    matchedName = bestM.name;
                    return true;
                }
            }

            // Pass 3: station centroid across matching platform/destination/siding markers
            double sumLat = 0.0, sumLon = 0.0, sumW = 0.0;
            double topSc = 0.0;
            List<PakRouteMarker> topPlatforms = new List<PakRouteMarker>();
            List<PakRouteMarker> topDests = new List<PakRouteMarker>();
            double topDestSc = 0.0;
            List<PakRouteMarker> topSidings = new List<PakRouteMarker>();
            double topSidingSc = 0.0;
            foreach (PakRouteMarker m in markers)
            {
                if (m.type == "tunnel") continue;
                string mb = NormBaseStationName(m.name);
                double sc = ScoreStationMatch(stopBase, mb);
                if (sc < 92.0 && (AreParenTokenSetsEqual(rawName, m.name) || AreParenTokenSetsEqual(rawStation, m.name))) sc = 92.0;
                if (sc >= 65.0)
                {
                    if (m.type == "platform")
                    {
                        if (sc > topSc + 5.0) { topSc = sc; topPlatforms.Clear(); topPlatforms.Add(m); }
                        else if (Math.Abs(sc - topSc) <= 5.0) { topPlatforms.Add(m); }
                    }
                    else if (m.type == "siding")
                    {
                        if (sc > topSidingSc + 5.0) { topSidingSc = sc; topSidings.Clear(); topSidings.Add(m); }
                        else if (Math.Abs(sc - topSidingSc) <= 5.0) { topSidings.Add(m); }
                    }
                    else
                    {
                        if (sc > topDestSc + 5.0) { topDestSc = sc; topDests.Clear(); topDests.Add(m); }
                        else if (Math.Abs(sc - topDestSc) <= 5.0) { topDests.Add(m); }
                    }
                }
            }
            List<PakRouteMarker> topMarkers;
            if (isYardOrSidingStop)
            {
                if (topSidings.Count > 0 && topSidingSc >= Math.Max(topSc, topDestSc) - 5.0) topMarkers = topSidings;
                else if (topDests.Count > 0 && (topPlatforms.Count == 0 || topDestSc >= topSc - 5.0)) topMarkers = topDests;
                else topMarkers = topPlatforms.Count > 0 ? topPlatforms : (topDests.Count > 0 ? topDests : topSidings);
            }
            else
            {
                if (topDests.Count > 0 && (topPlatforms.Count == 0 || topDestSc >= topSc + 8.0)) topMarkers = topDests;
                else topMarkers = topPlatforms.Count > 0 ? topPlatforms : (topDests.Count > 0 ? topDests : topSidings);
            }
            if (topMarkers.Count > 0)
            {
                foreach (PakRouteMarker m in topMarkers)
                {
                    double w = Math.Max(5.0, m.lenM);
                    sumLat += m.lat * w;
                    sumLon += m.lon * w;
                    sumW += w;
                    if (string.IsNullOrEmpty(matchedName)) matchedName = m.name;
                    if (m.rid >= 0 && !matchedRibbonIds.Contains(m.rid)) matchedRibbonIds.Add(m.rid);
                }
                lat = R6(sumLat / sumW);
                lon = R6(sumLon / sumW);
                return true;
            }
            return false;
        }

        private static double ProjectCoordOnRouteKm(double lat, double lon, List<double[]> poly)
        {
            if (poly == null || poly.Count == 0) return 0.0;
            double bestD = 1e9;
            double bestKm = poly[0][0];
            for (int i = 0; i < poly.Count - 1; i++)
            {
                double d0 = HaversineM(lat, lon, poly[i][1], poly[i][2]);
                if (d0 < bestD) { bestD = d0; bestKm = poly[i][0]; }
                double midLa = 0.5 * (poly[i][1] + poly[i + 1][1]);
                double midLo = 0.5 * (poly[i][2] + poly[i + 1][2]);
                double dm = HaversineM(lat, lon, midLa, midLo);
                if (dm < bestD) { bestD = dm; bestKm = 0.5 * (poly[i][0] + poly[i + 1][0]); }
            }
            int last = poly.Count - 1;
            double dLast = HaversineM(lat, lon, poly[last][1], poly[last][2]);
            if (dLast < bestD) bestKm = poly[last][0];
            return Math.Round(bestKm, 3);
        }

        private static bool StopsContainAny(List<PakTimetableStop> stops, params string[] needles)
        {
            if (stops == null || needles == null) return false;
            for (int i = 0; i < stops.Count; i++)
            {
                string nm = stops[i].name ?? "";
                string st = stops[i].station ?? "";
                for (int k = 0; k < needles.Length; k++)
                {
                    if (nm.IndexOf(needles[k], StringComparison.OrdinalIgnoreCase) >= 0 ||
                        st.IndexOf(needles[k], StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        return true;
                    }
                }
            }
            return false;
        }

        private static PakTimetableService CloneServiceShell(PakTimetableService src)
        {
            return new PakTimetableService
            {
                id = src.id,
                name = src.name,
                title = src.title,
                serviceClass = src.serviceClass,
                stops = new List<PakTimetableStop>()
            };
        }

        private static PakTimetableService AugmentSbahnTunnelService(string routeKey, PakTimetableService service)
        {
            if (service == null || service.stops == null || service.stops.Count < 2) return service;
            if (ClassifyServiceTag(service) != "-sbahn") return service;

            string rk = NormalizeKey(routeKey);
            string firstName = service.stops[0].name ?? "";
            string lastName = service.stops[service.stops.Count - 1].name ?? "";

            if (rk == "stuttgartheilbronn")
            {
                if (StopsContainAny(service.stops, "Schwab", "Stadtmitte", "Feuersee")) return service;

                if (Regex.IsMatch(lastName, @"Stuttgart\s*Hbf", RegexOptions.IgnoreCase))
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    aug.stops.AddRange(service.stops);
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Stadtmitte Pl 1", station = "Stuttgart Stadtmitte", isTunnelExt = true, tunnelOffsetMin = 2.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Feuersee Pl. 1", station = "Stuttgart Feuersee", isTunnelExt = true, tunnelOffsetMin = 3.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Schwabstraße Pl. 1", station = "Stuttgart Schwabstraße", isTunnelExt = true, tunnelOffsetMin = 5.5 });
                    return aug;
                }

                if (Regex.IsMatch(firstName, @"Stuttgart\s*Hbf", RegexOptions.IgnoreCase))
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    PakTimetableStop s0 = service.stops[0];
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Schwabstraße Pl. 2", station = "Stuttgart Schwabstraße", isTunnelExt = true, tunnelOffsetMin = -5.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Feuersee Pl. 2", station = "Stuttgart Feuersee", isTunnelExt = true, tunnelOffsetMin = -3.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Stuttgart Stadtmitte Pl 2", station = "Stuttgart Stadtmitte", isTunnelExt = true, tunnelOffsetMin = -2.0 });
                    aug.stops.Add(new PakTimetableStop
                    {
                        name = "Stuttgart Hbf Pl 102",
                        station = "Stuttgart Hbf (tief)",
                        arr = s0.arr,
                        dep = s0.dep,
                        door = s0.door
                    });
                    for (int i = 1; i < service.stops.Count; i++) aug.stops.Add(service.stops[i]);
                    return aug;
                }
            }
            else if (rk == "frankfurtsbahn")
            {
                if (StopsContainAny(service.stops, "Taunusanlage")) return service;

                string title = service.title ?? "";
                if (Regex.IsMatch(title, @"^S7\b", RegexOptions.IgnoreCase) ||
                    Regex.IsMatch(lastName, @"Frankfurt\s*\(Main\)\s*Hbf\s+Pl", RegexOptions.IgnoreCase))
                {
                    return service;
                }

                if (lastName.IndexOf("Frankfurt Hbf Tief", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    aug.stops.AddRange(service.stops);
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Taunusanlage Pl 1", station = "Frankfurt Taunusanlage", isTunnelExt = true, tunnelOffsetMin = 2.0 });
                    return aug;
                }

                if (Regex.IsMatch(firstName, @"^Frankfurt\s*Hbf(\s*Tief)?\b", RegexOptions.IgnoreCase) &&
                    Regex.IsMatch(title, @"\b(Offenbach|Hanau|Rödermark|Roedermark|Dietzenbach|Frankfurt\s*Süd|Frankfurt\s*Sued|Mühlberg|Ostend|Taunusanlage|Hauptwache|Konstablerwache)\b", RegexOptions.IgnoreCase))
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    PakTimetableStop s0 = service.stops[0];
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Taunusanlage Pl 2", station = "Frankfurt Taunusanlage", isTunnelExt = true, tunnelOffsetMin = -2.0 });
                    aug.stops.Add(new PakTimetableStop
                    {
                        name = "Frankfurt Hbf Tief Pl 103",
                        station = "Frankfurt Hbf Tief",
                        arr = s0.arr,
                        dep = s0.dep,
                        door = s0.door
                    });
                    for (int i = 1; i < service.stops.Count; i++) aug.stops.Add(service.stops[i]);
                    return aug;
                }
            }
            else if (rk == "frankfurtfulda")
            {
                if (StopsContainAny(service.stops, "Marktplatz", "Ledermuseum", "Kaiserlei", "Taunusanlage", "Hauptwache")) return service;

                bool hasOffenbachOst = lastName.IndexOf("Offenbach Ost", StringComparison.OrdinalIgnoreCase) >= 0;
                bool trimLastUntimed = false;
                if (!hasOffenbachOst && service.stops.Count >= 3)
                {
                    PakTimetableStop sLast = service.stops[service.stops.Count - 1];
                    PakTimetableStop sPrev = service.stops[service.stops.Count - 2];
                    string prevName = !string.IsNullOrEmpty(sPrev.station) ? sPrev.station : (sPrev.name ?? "");
                    if (string.IsNullOrEmpty(sLast.arr) && string.IsNullOrEmpty(sLast.dep) &&
                        prevName.IndexOf("Offenbach Ost", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        hasOffenbachOst = true;
                        trimLastUntimed = true;
                    }
                }
                if (hasOffenbachOst)
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    int keepCount = trimLastUntimed ? (service.stops.Count - 1) : service.stops.Count;
                    for (int si = 0; si < keepCount; si++) aug.stops.Add(service.stops[si]);
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Marktplatz Pl 2", station = "Offenbach Marktplatz", isTunnelExt = true, tunnelOffsetMin = 2.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Ledermuseum Pl 2", station = "Offenbach Ledermuseum", isTunnelExt = true, tunnelOffsetMin = 3.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Kaiserlei Pl 2", station = "Offenbach Kaiserlei", isTunnelExt = true, tunnelOffsetMin = 5.5 });
                    aug.stops.Add(new PakTimetableStop { name = "FF-Mühlberg Pl 2", station = "FF-Mühlberg", isTunnelExt = true, tunnelOffsetMin = 8.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Ostendstrasse Pl 2", station = "Frankfurt Ostendstraße", isTunnelExt = true, tunnelOffsetMin = 10.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Konstablerwache Pl 2", station = "Frankfurt Konstablerwache", isTunnelExt = true, tunnelOffsetMin = 12.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Hauptwache Pl 2", station = "Frankfurt Hauptwache", isTunnelExt = true, tunnelOffsetMin = 13.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Taunusanlage Pl 2", station = "Frankfurt Taunusanlage", isTunnelExt = true, tunnelOffsetMin = 15.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Hbf Tief Pl 103", station = "Frankfurt Hbf Tief", isTunnelExt = true, tunnelOffsetMin = 17.5 });
                    return aug;
                }

                if (firstName.IndexOf("Offenbach", StringComparison.OrdinalIgnoreCase) >= 0 &&
                    lastName.IndexOf("Hanau", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    PakTimetableService aug = CloneServiceShell(service);
                    PakTimetableStop s0 = service.stops[0];
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Hbf Tief Pl 102", station = "Frankfurt Hbf Tief", isTunnelExt = true, tunnelOffsetMin = -17.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Taunusanlage Pl 1", station = "Frankfurt Taunusanlage", isTunnelExt = true, tunnelOffsetMin = -15.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Hauptwache Pl 1", station = "Frankfurt Hauptwache", isTunnelExt = true, tunnelOffsetMin = -13.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Konstablerwache Pl 1", station = "Frankfurt Konstablerwache", isTunnelExt = true, tunnelOffsetMin = -12.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Frankfurt Ostendstrasse Pl 1", station = "Frankfurt Ostendstraße", isTunnelExt = true, tunnelOffsetMin = -10.0 });
                    aug.stops.Add(new PakTimetableStop { name = "FF-Mühlberg Pl 1", station = "FF-Mühlberg", isTunnelExt = true, tunnelOffsetMin = -8.0 });
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Kaiserlei Pl 1", station = "Offenbach Kaiserlei", isTunnelExt = true, tunnelOffsetMin = -5.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Ledermuseum Pl 1", station = "Offenbach Ledermuseum", isTunnelExt = true, tunnelOffsetMin = -3.5 });
                    aug.stops.Add(new PakTimetableStop { name = "Offenbach Marktplatz Pl 1", station = "Offenbach Marktplatz", isTunnelExt = true, tunnelOffsetMin = -2.0 });
                    aug.stops.Add(new PakTimetableStop
                    {
                        name = "Offenbach Ost Pl 2",
                        station = "Offenbach Ost",
                        arr = s0.arr,
                        dep = s0.dep,
                        door = s0.door
                    });
                    for (int i = 1; i < service.stops.Count; i++) aug.stops.Add(service.stops[i]);
                    return aug;
                }
            }

            return service;
        }

        public static string FindNearestMarkerStationName(
            PakRouteData data,
            double lat,
            double lon,
            double maxDistM)
        {
            if (data == null || data.markers == null || data.markers.Count == 0) return "";
            if (Math.Abs(lat) <= 1.0 && Math.Abs(lon) <= 1.0) return "";

            double bestAnyDist = double.MaxValue;
            string bestAnyName = "";
            double bestPrefDist = double.MaxValue;
            string bestPrefName = "";

            for (int i = 0; i < data.markers.Count; i++)
            {
                PakRouteMarker m = data.markers[i];
                if (m == null || string.IsNullOrEmpty(m.name)) continue;
                if (Math.Abs(m.lat) <= 1.0 && Math.Abs(m.lon) <= 1.0) continue;
                double d = HaversineM(lat, lon, m.lat, m.lon);
                if (d > maxDistM) continue;
                string cleaned = CleanPakStationName(m.name);
                if (string.IsNullOrEmpty(cleaned)) continue;
                if (d < bestAnyDist)
                {
                    bestAnyDist = d;
                    bestAnyName = cleaned;
                }
                string mt = (m.type ?? "").ToLowerInvariant();
                if ((mt == "station" || mt == "platform") && d < bestPrefDist)
                {
                    bestPrefDist = d;
                    bestPrefName = cleaned;
                }
            }
            if (!string.IsNullOrEmpty(bestPrefName) && bestPrefDist <= bestAnyDist + 800.0)
            {
                return bestPrefName;
            }
            return bestAnyName;
        }

        public static PakRoutePathResult RouteServiceOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            PakTimetableService service,
            bool includeBothDirs,
            bool includeShuntSignals)
        {
            return RouteServiceOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, service, includeBothDirs, includeShuntSignals, 0.0, 0.0, false);
        }

        public static PakRoutePathResult RouteServiceOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            PakTimetableService service,
            bool includeBothDirs,
            bool includeShuntSignals,
            bool useGntSpeeds)
        {
            return RouteServiceOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, service, includeBothDirs, includeShuntSignals, 0.0, 0.0, useGntSpeeds);
        }

        private static string CoreStationForShunt(string raw)
        {
            string b = StripTrailingYardPhrase(FoldAsciiUmlauts(NormBaseStationName(raw ?? "")));
            b = Regex.Replace(b, @"\b(hbf|hauptbahnhof)\b", " ");
            return Regex.Replace(b, @"\s+", " ").Trim();
        }

        private static bool TryRouteWithEndpointRetries(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            List<PakWaypoint> wps,
            List<bool> wpUntimed,
            List<bool> wpBare,
            List<string> wpCoreBase,
            bool includeBothDirs,
            bool includeShuntSignals,
            bool useGntSpeeds,
            out PakRoutePathResult res,
            out List<PakWaypoint> usedWps)
        {
            usedWps = wps;
            res = RouteOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, wps, includeBothDirs, includeShuntSignals, useGntSpeeds);
            if (res.ok) return true;

            int n = wps.Count;
            if (n >= 3 && wpUntimed[n - 1] && !string.IsNullOrEmpty(res.error) &&
                (res.error.IndexOf("Wegpunkt " + (n - 1).ToString(CultureInfo.InvariantCulture) + " und " + n.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal) >= 0 ||
                 res.error.IndexOf("Wendeschleife", StringComparison.Ordinal) >= 0))
            {
                List<PakWaypoint> trimTail = wps.GetRange(0, n - 1);
                PakRoutePathResult rTail = RouteOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, trimTail, includeBothDirs, includeShuntSignals, useGntSpeeds);
                if (rTail.ok) { res = rTail; usedWps = trimTail; return true; }
            }

            if (n >= 4 && wpBare[0])
            {
                bool headDup = false;
                if (!string.IsNullOrEmpty(wpCoreBase[0]))
                {
                    for (int k = 2; k < n; k++)
                    {
                        if (string.Equals(wpCoreBase[0], wpCoreBase[k], StringComparison.Ordinal)) { headDup = true; break; }
                    }
                }
                double b01 = BearingDeg(wps[0].lat, wps[0].lon, wps[1].lat, wps[1].lon);
                double b12 = BearingDeg(wps[1].lat, wps[1].lon, wps[2].lat, wps[2].lon);
                double brgTurn = TurnAngleDeg(b01, b12);
                if (headDup || brgTurn > 120.0)
                {
                    List<PakWaypoint> trimHead = wps.GetRange(1, n - 1);
                    PakRoutePathResult rHead = RouteOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, trimHead, includeBothDirs, includeShuntSignals, useGntSpeeds);
                    if (rHead.ok) { res = rHead; usedWps = trimHead; return true; }

                    int hn = trimHead.Count;
                    if (hn >= 3 && wpUntimed[n - 1] && !string.IsNullOrEmpty(rHead.error) &&
                        (rHead.error.IndexOf("Wegpunkt " + (hn - 1).ToString(CultureInfo.InvariantCulture) + " und " + hn.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal) >= 0 ||
                         rHead.error.IndexOf("Wendeschleife", StringComparison.Ordinal) >= 0))
                    {
                        List<PakWaypoint> trimBoth = trimHead.GetRange(0, hn - 1);
                        PakRoutePathResult rBoth = RouteOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, trimBoth, includeBothDirs, includeShuntSignals, useGntSpeeds);
                        if (rBoth.ok) { res = rBoth; usedWps = trimBoth; return true; }
                    }
                }
            }
            return false;
        }

        public static PakRoutePathResult RouteServiceOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            PakTimetableService service,
            bool includeBothDirs,
            bool includeShuntSignals,
            double startLat,
            double startLon)
        {
            return RouteServiceOnPakGraph(pakRoutesDir, keyOrPak, explicitTswDir, service, includeBothDirs, includeShuntSignals, startLat, startLon, false);
        }

        public static PakRoutePathResult RouteServiceOnPakGraph(
            string pakRoutesDir,
            string keyOrPak,
            string explicitTswDir,
            PakTimetableService service,
            bool includeBothDirs,
            bool includeShuntSignals,
            double startLat,
            double startLon,
            bool useGntSpeeds)
        {
            PakRoutePathResult errRes = new PakRoutePathResult
            {
                ok = false,
                error = "",
                unmatchedStops = new List<string>(),
                resolvedWaypoints = new List<PakWaypoint>()
            };
            bool hasStartGps = (Math.Abs(startLat) > 1.0 || Math.Abs(startLon) > 1.0);
            if (service == null || service.stops == null || service.stops.Count == 0 || (service.stops.Count < 2 && !hasStartGps))
            {
                errRes.error = "Dienst hat weniger als 2 Halte.";
                return errRes;
            }

            PakRouteData data = LoadOrExtractRouteObject(pakRoutesDir, keyOrPak, explicitTswDir, false);
            if (data == null || !data.ok || data.ribbons == null || data.ribbons.Count == 0)
            {
                errRes.error = (data != null && !string.IsNullOrEmpty(data.error)) ? data.error : "PAK-Streckendaten nicht geladen.";
                return errRes;
            }

            PakTimetableService effService = AugmentSbahnTunnelService(data.key, service);

            List<int> stopIdxList = new List<int>();
            List<double> stopLatList = new List<double>();
            List<double> stopLonList = new List<double>();
            List<string> stopMatchedMarker = new List<string>();
            List<string> unmatched = new List<string>();
            List<PakWaypoint> wps = new List<PakWaypoint>();
            List<bool> wpUntimed = new List<bool>();
            List<bool> wpBare = new List<bool>();
            List<string> wpCoreBase = new List<string>();
            string lastWpBaseStation = "";
            bool lastWpIsYard = false;
            Regex yardShuntRx = new Regex(@"\b(gbf|hgbf|rbf|vbf|yard|siding|sidings|track|gleis|depot|abstell\w*)\b", RegexOptions.IgnoreCase);

            for (int i = 0; i < effService.stops.Count; i++)
            {
                PakTimetableStop st = effService.stops[i];
                double sLat, sLon;
                string mName;
                List<int> mRids;
                if (ResolveStopToMarkerCoord(data.markers, st, out sLat, out sLon, out mName, out mRids))
                {
                    stopIdxList.Add(i);
                    stopLatList.Add(sLat);
                    stopLonList.Add(sLon);
                    stopMatchedMarker.Add(mName);
                    string rawLbl = !string.IsNullOrEmpty(st.station) ? st.station : st.name;
                    string curBase = CoreStationForShunt(CleanPakStationName(rawLbl));
                    bool isYardCur = yardShuntRx.IsMatch((st.name ?? "") + " " + (st.station ?? ""));
                    bool isUntimedCur = string.IsNullOrEmpty(st.arr) && string.IsNullOrEmpty(st.dep) && !st.isTunnelExt;
                    bool isBareCur = !Regex.IsMatch(st.name ?? "", @"\d");
                    double distPrev = (wps.Count > 0) ? HaversineM(wps[wps.Count - 1].lat, wps[wps.Count - 1].lon, sLat, sLon) : double.MaxValue;
                    double shuntCap = ((isYardCur && lastWpIsYard) || isUntimedCur) ? 2800.0 : 1500.0;
                    bool sameStationShunt = (wps.Count > 0 && !string.IsNullOrEmpty(curBase) &&
                        string.Equals(curBase, lastWpBaseStation, StringComparison.Ordinal) && distPrev < shuntCap);
                    if (wps.Count == 0 || (distPrev >= 80.0 && !sameStationShunt))
                    {
                        wps.Add(new PakWaypoint { lat = sLat, lon = sLon, candidateRibbonIds = mRids, allowReverse = (!isUntimedCur) });
                        wpUntimed.Add(isUntimedCur);
                        wpBare.Add(isBareCur);
                        wpCoreBase.Add(curBase);
                        lastWpBaseStation = curBase;
                        lastWpIsYard = isYardCur;
                    }
                }
                else
                {
                    unmatched.Add(!string.IsNullOrEmpty(st.station) ? st.station : (st.name ?? ""));
                }
            }

            if (wps.Count == 1 && hasStartGps &&
                HaversineM(startLat, startLon, wps[0].lat, wps[0].lon) >= 150.0 &&
                (effService.stops.Count == 1 || stopIdxList[0] == effService.stops.Count - 1))
            {
                wps.Insert(0, new PakWaypoint { lat = startLat, lon = startLon, candidateRibbonIds = null, allowReverse = false });
                wpUntimed.Insert(0, false);
                wpBare.Insert(0, false);
                wpCoreBase.Insert(0, "");
            }

            if (wps.Count < 2)
            {
                errRes.error = "Zu wenige Fahrplan-Halte auf den PAK-Bahnsteigen gefunden (" + wps.Count.ToString(CultureInfo.InvariantCulture) + " von " + effService.stops.Count.ToString(CultureInfo.InvariantCulture) + ").";
                errRes.totalStops = effService.stops.Count;
                errRes.matchedStops = stopIdxList.Count;
                errRes.unmatchedStops = unmatched;
                errRes.resolvedWaypoints = wps;
                return errRes;
            }

            PakRoutePathResult res;
            List<PakWaypoint> usedWps;
            TryRouteWithEndpointRetries(pakRoutesDir, keyOrPak, explicitTswDir, wps, wpUntimed, wpBare, wpCoreBase, includeBothDirs, includeShuntSignals, useGntSpeeds, out res, out usedWps);
            res.serviceName = effService.name ?? "";
            res.serviceTitle = effService.title ?? "";
            res.serviceClass = effService.serviceClass ?? "passenger";
            res.totalStops = effService.stops.Count;
            res.matchedStops = stopIdxList.Count;
            res.unmatchedStops = unmatched;
            res.resolvedWaypoints = usedWps;
            if (!res.ok || res.entries == null) return res;

            // Default all stations along route to passing ("Durchfahrt")
            List<PakRoutedEntry> stEntries = new List<PakRoutedEntry>();
            for (int i = 0; i < res.entries.Count; i++)
            {
                PakRoutedEntry e = res.entries[i];
                if (e.kind == "station")
                {
                    e.isScheduledStop = false;
                    e.isPassingStation = true;
                    e.isFinalStop = false;
                    e.time = "";
                    e.arr = "";
                    e.dep = "";
                    e.door = "";
                    e.platform = ExtractPlatformNo(e.detail);
                    e.detail = "Durchfahrt";
                    stEntries.Add(e);
                }
            }

            // Strict monotonic 1-to-1 stop overlay
            int firstPlayableIdx = 0;
            while (firstPlayableIdx < effService.stops.Count - 1 && effService.stops[firstPlayableIdx].isTunnelExt)
            {
                firstPlayableIdx++;
            }
            int lastPlayableIdx = effService.stops.Count - 1;
            while (lastPlayableIdx > firstPlayableIdx && effService.stops[lastPlayableIdx].isTunnelExt)
            {
                lastPlayableIdx--;
            }

            HashSet<PakRoutedEntry> assigned = new HashSet<PakRoutedEntry>();
            double lastAssignedKm = -1.0;

            for (int mi = 0; mi < stopIdxList.Count; mi++)
            {
                int stIdx = stopIdxList[mi];
                PakTimetableStop st = effService.stops[stIdx];
                double sLat = stopLatList[mi];
                double sLon = stopLonList[mi];
                double projKm = ProjectCoordOnRouteKm(sLat, sLon, res.polyline);
                string stopBase = NormBaseStationName(!string.IsNullOrEmpty(st.station) ? st.station : st.name);

                PakRoutedEntry bestRow = null;
                double bestScore = 0.0;
                for (int ri = 0; ri < stEntries.Count; ri++)
                {
                    PakRoutedEntry row = stEntries[ri];
                    if (assigned.Contains(row)) continue;
                    if (row.km < lastAssignedKm - 0.15) continue;
                    if (Math.Abs(row.km - projKm) > 1.35) continue;
                    double nSc = ScoreStationMatch(NormBaseStationName(row.label), stopBase);
                    if (nSc < 60.0) continue;
                    double totalSc = nSc - Math.Abs(row.km - projKm) * 15.0;
                    if (totalSc > bestScore)
                    {
                        bestScore = totalSc;
                        bestRow = row;
                    }
                }

                if (bestRow == null)
                {
                    bestRow = new PakRoutedEntry
                    {
                        km = Math.Max(0.0, projKm),
                        lat = sLat,
                        lon = sLon,
                        ormLat = sLat,
                        ormLon = sLon,
                        kind = "station",
                        tag = "Bf",
                        label = CleanPakStationName(!string.IsNullOrEmpty(st.station) ? st.station : st.name),
                        dir = "",
                        source = "pak"
                    };
                    res.entries.Add(bestRow);
                    stEntries.Add(bestRow);
                    res.stationCount++;
                }

                assigned.Add(bestRow);
                lastAssignedKm = bestRow.km;

                string platNo = ExtractPlatformNo(st.name);
                if (string.IsNullOrEmpty(platNo) && stopMatchedMarker[mi].IndexOf("Track", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    platNo = ExtractPlatformNo(stopMatchedMarker[mi]);
                }
                string platTag = string.IsNullOrEmpty(platNo) ? "" : ("Gl. " + platNo);

                if (st.isTunnelExt)
                {
                    bestRow.isTunnelExt = true;
                    bestRow.tunnelOffsetMin = st.tunnelOffsetMin;
                    bestRow.isScheduledStop = true;
                    bestRow.isPassingStation = false;
                    bestRow.isFinalStop = false;
                    bestRow.tag = "HALT";
                    bestRow.arr = "";
                    bestRow.dep = "";
                    bestRow.door = "";
                    bestRow.platform = platTag;
                    bestRow.time = "";
                    List<string> tunParts = new List<string>();
                    if (!string.IsNullOrEmpty(platTag)) tunParts.Add(platTag);
                    tunParts.Add(st.tunnelOffsetMin > 0.0 ? "Weiterfahrt" : "Vorlauf");
                    bestRow.detail = string.Join(" · ", tunParts.ToArray());
                    continue;
                }

                bool isFinal = (stIdx == lastPlayableIdx);
                bool isStart = (stIdx == firstPlayableIdx);
                string doorTag = (st.door == "left") ? "◀ Tür L" : ((st.door == "right") ? "Tür R ▶" : "");
                string timeTxt = (!string.IsNullOrEmpty(st.arr) && !string.IsNullOrEmpty(st.dep) && st.arr != st.dep)
                    ? (st.arr + "/" + st.dep)
                    : (!string.IsNullOrEmpty(st.dep) ? st.dep : (st.arr ?? ""));

                bestRow.isScheduledStop = true;
                bestRow.isPassingStation = false;
                bestRow.isFinalStop = isFinal;
                bestRow.tag = isFinal ? "END" : "HALT";
                bestRow.arr = st.arr ?? "";
                bestRow.dep = st.dep ?? "";
                bestRow.door = st.door ?? "";
                bestRow.platform = platTag;
                bestRow.time = timeTxt;

                List<string> detParts = new List<string>();
                if (isFinal) detParts.Add("Endhalt");
                else if (isStart) detParts.Add("Abfahrt");
                if (!string.IsNullOrEmpty(platTag)) detParts.Add(platTag);
                if (!string.IsNullOrEmpty(doorTag)) detParts.Add(doorTag);
                bestRow.detail = detParts.Count > 0 ? string.Join(" · ", detParts.ToArray()) : "Planmäßiger Halt";
            }

            res.entries.Sort(delegate(PakRoutedEntry a, PakRoutedEntry b)
            {
                int cmp = a.km.CompareTo(b.km);
                if (cmp != 0) return cmp;
                return string.Compare(a.tag, b.tag, StringComparison.OrdinalIgnoreCase);
            });
            NormalizeConsecutiveAsigs(res.entries);
            int stCnt = res.stationCount;
            DeduplicateNearbyStations(res.entries, ref stCnt);
            res.stationCount = stCnt;

            if (effService.stops.Count >= 2)
            {
                string f0 = CleanPakStationName(!string.IsNullOrEmpty(effService.stops[0].station) ? effService.stops[0].station : effService.stops[0].name);
                PakTimetableStop lastSt = effService.stops[effService.stops.Count - 1];
                string f1 = CleanPakStationName(!string.IsNullOrEmpty(lastSt.station) ? lastSt.station : lastSt.name);
                if (!string.IsNullOrEmpty(f0)) res.fromNode = f0;
                if (!string.IsNullOrEmpty(f1)) res.toNode = f1;
            }
            return res;
        }

        private static int ScoreStationEntryPriority(PakRoutedEntry e)
        {
            if (e == null) return -1;
            int sc = 0;
            if (e.isFinalStop) sc += 1000;
            else if (e.isScheduledStop) sc += 500;
            if (!string.IsNullOrEmpty(e.time)) sc += 100;
            if (!string.IsNullOrEmpty(e.platform)) sc += 20;
            if (!string.IsNullOrEmpty(e.detail)) sc += Math.Min(15, e.detail.Length / 3);
            return sc;
        }

        private static void DeduplicateNearbyStations(List<PakRoutedEntry> entries, ref int stationCount)
        {
            if (entries == null || entries.Count < 2) return;
            for (int i = 1; i < entries.Count; i++)
            {
                PakRoutedEntry cur = entries[i];
                if (cur == null || cur.kind != "station") continue;
                string curNorm = NormBaseStationName(cur.label);
                if (string.IsNullOrEmpty(curNorm)) continue;

                int dupIdx = -1;
                for (int j = i - 1; j >= 0 && cur.km - entries[j].km <= 0.15; j--)
                {
                    PakRoutedEntry prev = entries[j];
                    if (prev == null || prev.kind != "station") continue;
                    string prevNorm = NormBaseStationName(prev.label);
                    if (string.Equals(prevNorm, curNorm, StringComparison.Ordinal))
                    {
                        dupIdx = j;
                        break;
                    }
                }
                if (dupIdx < 0) continue;

                PakRoutedEntry prevSt = entries[dupIdx];
                bool keepCur = ScoreStationEntryPriority(cur) > ScoreStationEntryPriority(prevSt);
                PakRoutedEntry keep = keepCur ? cur : prevSt;
                PakRoutedEntry drop = keepCur ? prevSt : cur;

                if (keep.lengthM <= 0.0 && drop.lengthM > 0.0) keep.lengthM = drop.lengthM;
                if (string.IsNullOrEmpty(keep.platform) && !string.IsNullOrEmpty(drop.platform)) keep.platform = drop.platform;
                if (string.IsNullOrEmpty(keep.door) && !string.IsNullOrEmpty(drop.door)) keep.door = drop.door;
                if (string.IsNullOrEmpty(keep.time) && !string.IsNullOrEmpty(drop.time)) keep.time = drop.time;
                if (string.IsNullOrEmpty(keep.arr) && !string.IsNullOrEmpty(drop.arr)) keep.arr = drop.arr;
                if (string.IsNullOrEmpty(keep.dep) && !string.IsNullOrEmpty(drop.dep)) keep.dep = drop.dep;
                if (drop.isFinalStop) keep.isFinalStop = true;
                if (drop.isScheduledStop) { keep.isScheduledStop = true; keep.isPassingStation = false; }

                int removeIdx = keepCur ? dupIdx : i;
                entries.RemoveAt(removeIdx);
                if (stationCount > 0) stationCount--;
                i = Math.Max(0, removeIdx - 1);
            }
        }

        private static PakGeoIndexEntry ExtractPakGeoIndexEntry(PakRouteListItem item, long sizeBytes, long lastWriteTicks)
        {
            if (item == null || string.IsNullOrEmpty(item.pakPath) || !File.Exists(item.pakPath)) return null;
            try
            {
                using (FileStream fs = OpenPakRead(item.pakPath))
                using (BinaryReader br = new BinaryReader(fs))
                {
                    byte[] encBuf;
                    string[] compNames;
                    Dictionary<string, int> map = ReadPakIndex(fs, br, out encBuf, out compNames);
                    if (map == null || encBuf == null) return null;

                    List<string> mapCandidates = new List<string>();
                    List<string> ttTiles = new List<string>();
                    List<string> tileKeys = new List<string>();
                    int minTx = int.MaxValue, maxTx = int.MinValue;
                    int minTy = int.MaxValue, maxTy = int.MinValue;

                    foreach (KeyValuePair<string, int> kv in map)
                    {
                        if (!kv.Key.EndsWith(".umap", StringComparison.OrdinalIgnoreCase)) continue;
                        if (kv.Key.IndexOf("/Tiles/TT_", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            ttTiles.Add(kv.Key);
                            Match m = Regex.Match(kv.Key, @"TT_x(-?\d+)_y(-?\d+)\.umap$", RegexOptions.IgnoreCase);
                            if (m.Success)
                            {
                                int tx, ty;
                                if (int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out tx) &&
                                    int.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out ty))
                                {
                                    if (tx < minTx) minTx = tx;
                                    if (tx > maxTx) maxTx = tx;
                                    if (ty < minTy) minTy = ty;
                                    if (ty > maxTy) maxTy = ty;
                                    tileKeys.Add(tx.ToString(CultureInfo.InvariantCulture) + "," + ty.ToString(CultureInfo.InvariantCulture));
                                }
                            }
                        }
                        else if ((kv.Key.IndexOf("/Map/", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                  kv.Key.IndexOf("/Maps/", StringComparison.OrdinalIgnoreCase) >= 0) &&
                                 kv.Key.IndexOf("/Tiles/", StringComparison.OrdinalIgnoreCase) < 0 &&
                                 kv.Key.IndexOf("Training", StringComparison.OrdinalIgnoreCase) < 0)
                        {
                            mapCandidates.Add(kv.Key);
                        }
                    }
                    if (tileKeys.Count == 0 || minTx == int.MaxValue) return null;

                    mapCandidates.Sort(delegate(string a, string b) { return a.Length.CompareTo(b.Length); });
                    ttTiles.Sort(StringComparer.OrdinalIgnoreCase);

                    double lat0 = 0.0, lon0 = 0.0;
                    bool hasOrigin = false;
                    foreach (string mp in mapCandidates)
                    {
                        string uexpKey = mp.Substring(0, mp.Length - 5) + ".uexp";
                        int uexpOff;
                        if (!map.TryGetValue(uexpKey, out uexpOff)) continue;
                        byte[] ua = ExtractPakEntry(fs, br, encBuf, map[mp], compNames);
                        byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                        if (ua != null && ue != null && TryReadWorldOriginFromAsset(ua, ue, out lat0, out lon0))
                        {
                            hasOrigin = true;
                            break;
                        }
                    }

                    if (!hasOrigin)
                    {
                        int checkedTiles = 0;
                        foreach (string tileUmap in ttTiles)
                        {
                            if (checkedTiles >= 15) break;
                            string basePath = tileUmap.Substring(0, tileUmap.Length - 5);
                            int uexpOff;
                            if (!map.TryGetValue(basePath + ".uexp", out uexpOff)) continue;
                            byte[] ua = ExtractPakEntry(fs, br, encBuf, map[tileUmap], compNames);
                            string[] names;
                            List<UAssetExport> exports;
                            if (!ParseUAssetHeader(ua, out names, out exports)) continue;
                            bool hasWs = false;
                            foreach (UAssetExport ex in exports)
                            {
                                if (ex.clsName.IndexOf("WorldSettings", StringComparison.OrdinalIgnoreCase) >= 0) { hasWs = true; break; }
                            }
                            if (!hasWs) continue;
                            checkedTiles++;
                            byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                            if (ue != null && TryReadWorldOriginFromAsset(ua, ue, out lat0, out lon0))
                            {
                                hasOrigin = true;
                                break;
                            }
                        }
                    }

                    if (!hasOrigin) return null;

                    int utmZone = (int)Math.Floor((lon0 + 180.0) / 6.0) + 1;
                    if (utmZone < 1) utmZone = 1;
                    if (utmZone > 60) utmZone = 60;
                    double E0, N0;
                    LatLonToUtmNoFalseEasting(lat0, lon0, utmZone, out E0, out N0);

                    double minLat = 90.0, maxLat = -90.0, minLon = 180.0, maxLon = -180.0;
                    int[] xBounds = new int[] { minTx, maxTx + 1 };
                    int[] yBounds = new int[] { minTy, maxTy + 1 };
                    foreach (int bx in xBounds)
                    {
                        foreach (int by in yBounds)
                        {
                            double la, lo;
                            UtmNoFalseEastingToLatLon(E0 + bx * 1000.0, N0 - by * 1000.0, utmZone, out la, out lo);
                            if (la < minLat) minLat = la;
                            if (la > maxLat) maxLat = la;
                            if (lo < minLon) minLon = lo;
                            if (lo > maxLon) maxLon = lo;
                        }
                    }

                    return new PakGeoIndexEntry
                    {
                        key = item.key,
                        name = item.name,
                        pakFile = item.pakFile,
                        pakPath = item.pakPath,
                        sizeBytes = sizeBytes,
                        lastWriteTicks = lastWriteTicks,
                        centralLat = R6(lat0),
                        centralLon = R6(lon0),
                        utmZone = utmZone,
                        minLat = R6(minLat),
                        maxLat = R6(maxLat),
                        minLon = R6(minLon),
                        maxLon = R6(maxLon),
                        tiles = tileKeys
                    };
                }
            }
            catch
            {
                return null;
            }
        }

        private static string DictStr(Dictionary<string, object> d, string k)
        {
            object v;
            if (d == null || !d.TryGetValue(k, out v) || v == null) return "";
            return Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
        }

        private static double DictDbl(Dictionary<string, object> d, string k, double defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(k, out v) || v == null) return defVal;
            double dv;
            return double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out dv) ? dv : defVal;
        }

        private static long DictLong(Dictionary<string, object> d, string k, long defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(k, out v) || v == null) return defVal;
            long lv;
            return long.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Integer, CultureInfo.InvariantCulture, out lv) ? lv : defVal;
        }

        public static List<PakGeoMatch> FindCandidatePaksByGps(string pakRoutesDir, string explicitTswDir, double lat, double lon)
        {
            List<PakGeoMatch> matches = new List<PakGeoMatch>();
            if (Math.Abs(lat) <= 1.0 && Math.Abs(lon) <= 1.0) return matches;

            List<PakRouteListItem> paks = ListLocalRoutePaks(pakRoutesDir, explicitTswDir);
            if (paks == null || paks.Count == 0) return matches;

            string indexPath = string.IsNullOrEmpty(pakRoutesDir)
                ? ""
                : Path.Combine(pakRoutesDir, "_pak_origins.json");

            List<PakGeoIndexEntry> activeEntries = new List<PakGeoIndexEntry>();

            lock (_geoIndexLock)
            {
                if (_geoIndexMem == null)
                {
                    _geoIndexMem = new Dictionary<string, PakGeoIndexEntry>(StringComparer.OrdinalIgnoreCase);
                    if (!string.IsNullOrEmpty(indexPath) && File.Exists(indexPath))
                    {
                        try
                        {
                            string raw = File.ReadAllText(indexPath, new UTF8Encoding(false));
                            JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                            Dictionary<string, object> root = jss.DeserializeObject(raw) as Dictionary<string, object>;
                            object arrObj;
                            if (root != null && root.TryGetValue("entries", out arrObj) && arrObj is object[])
                            {
                                foreach (object obj in (object[])arrObj)
                                {
                                    Dictionary<string, object> ed = obj as Dictionary<string, object>;
                                    if (ed == null) continue;
                                    string eKey = DictStr(ed, "key");
                                    if (string.IsNullOrEmpty(eKey)) continue;
                                    List<string> tList = new List<string>();
                                    object tObj;
                                    if (ed.TryGetValue("tiles", out tObj) && tObj is object[])
                                    {
                                        foreach (object ts in (object[])tObj)
                                        {
                                            if (ts != null) tList.Add(Convert.ToString(ts, CultureInfo.InvariantCulture));
                                        }
                                    }
                                    PakGeoIndexEntry ge = new PakGeoIndexEntry
                                    {
                                        key = eKey,
                                        name = DictStr(ed, "name"),
                                        pakFile = DictStr(ed, "pakFile"),
                                        pakPath = DictStr(ed, "pakPath"),
                                        sizeBytes = DictLong(ed, "sizeBytes", 0),
                                        lastWriteTicks = DictLong(ed, "lastWriteTicks", 0),
                                        centralLat = DictDbl(ed, "centralLat", 0.0),
                                        centralLon = DictDbl(ed, "centralLon", 0.0),
                                        utmZone = (int)DictLong(ed, "utmZone", 32),
                                        minLat = DictDbl(ed, "minLat", 90.0),
                                        maxLat = DictDbl(ed, "maxLat", -90.0),
                                        minLon = DictDbl(ed, "minLon", 180.0),
                                        maxLon = DictDbl(ed, "maxLon", -180.0),
                                        tiles = tList
                                    };
                                    if (ge.tiles.Count > 0) _geoIndexMem[eKey] = ge;
                                }
                            }
                        }
                        catch { }
                    }
                }

                bool dirty = false;
                foreach (PakRouteListItem item in paks)
                {
                    long sz = 0;
                    long ticks = 0;
                    if (!TryGetPakFileMeta(item.pakPath, out sz, out ticks)) continue;

                    PakGeoIndexEntry cached;
                    if (_geoIndexMem.TryGetValue(item.key, out cached) &&
                        cached != null &&
                        string.Equals(cached.pakFile, item.pakFile, StringComparison.OrdinalIgnoreCase) &&
                        cached.sizeBytes == sz &&
                        cached.lastWriteTicks == ticks &&
                        cached.tiles != null &&
                        cached.tiles.Count > 0)
                    {
                        cached.pakPath = item.pakPath;
                        activeEntries.Add(cached);
                        continue;
                    }

                    PakGeoIndexEntry fresh = ExtractPakGeoIndexEntry(item, sz, ticks);
                    if (fresh != null)
                    {
                        _geoIndexMem[item.key] = fresh;
                        activeEntries.Add(fresh);
                        dirty = true;
                    }
                }

                if (dirty && !string.IsNullOrEmpty(indexPath))
                {
                    try
                    {
                        Directory.CreateDirectory(pakRoutesDir);
                        Dictionary<string, object> payload = new Dictionary<string, object>();
                        payload["schemaVersion"] = 1;
                        payload["updatedAt"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
                        List<PakGeoIndexEntry> sorted = new List<PakGeoIndexEntry>(_geoIndexMem.Values);
                        sorted.Sort(delegate(PakGeoIndexEntry a, PakGeoIndexEntry b) { return string.Compare(a.key, b.key, StringComparison.OrdinalIgnoreCase); });
                        payload["entries"] = sorted;
                        JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                        string tmpPath = indexPath + ".tmp." + Guid.NewGuid().ToString("N").Substring(0, 6);
                        File.WriteAllText(tmpPath, jss.Serialize(payload), new UTF8Encoding(false));
                        File.Copy(tmpPath, indexPath, true);
                        try { File.Delete(tmpPath); } catch { }
                    }
                    catch { }
                }
            }

            foreach (PakGeoIndexEntry entry in activeEntries)
            {
                if (lat < entry.minLat - 0.08 || lat > entry.maxLat + 0.08) continue;
                if (lon < entry.minLon - 0.12 || lon > entry.maxLon + 0.12) continue;

                double E0, N0, qE, qN;
                LatLonToUtmNoFalseEasting(entry.centralLat, entry.centralLon, entry.utmZone, out E0, out N0);
                LatLonToUtmNoFalseEasting(lat, lon, entry.utmZone, out qE, out qN);
                double qx = (qE - E0) / 1000.0;
                double qy = -(qN - N0) / 1000.0;

                double minDistKm = double.MaxValue;
                foreach (string tk in entry.tiles)
                {
                    int comma = tk.IndexOf(',');
                    if (comma <= 0) continue;
                    int tx, ty;
                    if (!int.TryParse(tk.Substring(0, comma), NumberStyles.Integer, CultureInfo.InvariantCulture, out tx)) continue;
                    if (!int.TryParse(tk.Substring(comma + 1), NumberStyles.Integer, CultureInfo.InvariantCulture, out ty)) continue;
                    double dx = (tx + 0.5) - qx;
                    double dy = (ty + 0.5) - qy;
                    double distKm = Math.Sqrt(dx * dx + dy * dy);
                    if (distKm < minDistKm) minDistKm = distKm;
                }

                if (minDistKm <= 3.0)
                {
                    matches.Add(new PakGeoMatch
                    {
                        key = entry.key,
                        name = entry.name,
                        pakFile = entry.pakFile,
                        pakPath = entry.pakPath,
                        sizeBytes = entry.sizeBytes,
                        tileDistKm = Math.Round(minDistKm, 3),
                        exactTileHit = (minDistKm <= 1.2)
                    });
                }
            }

            matches.Sort(delegate(PakGeoMatch a, PakGeoMatch b)
            {
                double diff = Math.Abs(a.tileDistKm - b.tileDistKm);
                if (diff >= 0.5) return a.tileDistKm.CompareTo(b.tileDistKm);
                return b.sizeBytes.CompareTo(a.sizeBytes);
            });
            return matches;
        }

        private static string FoldAsciiUmlauts(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("ae", "a").Replace("oe", "o").Replace("ue", "u");
        }

        private static int ParseHhmmToMin(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) return -1;
            Match m = Regex.Match(s.Trim(), @"^(\d{1,2}):(\d{2})");
            if (!m.Success) return -1;
            int h, min;
            if (!int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out h)) return -1;
            if (!int.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out min)) return -1;
            if (h < 0 || h > 23 || min < 0 || min > 59) return -1;
            return h * 60 + min;
        }

        private static bool MatchesServiceCode(string candRaw, string liveRaw)
        {
            string cStr = (candRaw ?? "").ToLowerInvariant().Trim();
            string lStr = (liveRaw ?? "").ToLowerInvariant().Trim();
            if (string.IsNullOrEmpty(cStr) || string.IsNullOrEmpty(lStr)) return false;

            string cNorm = Regex.Replace(cStr, @"[^a-z0-9]+", "");
            string lNorm = Regex.Replace(lStr, @"[^a-z0-9]+", "");
            if (string.IsNullOrEmpty(cNorm) || string.IsNullOrEmpty(lNorm)) return false;
            if (cNorm == lNorm) return true;

            MatchCollection lMatches = Regex.Matches(lStr, @"\d+");
            MatchCollection cMatches = Regex.Matches(cStr, @"\d+");
            if (lMatches.Count > 0 && cMatches.Count > 0)
            {
                string lMain = lMatches[0].Value;
                foreach (Match lm in lMatches)
                {
                    if (lm.Value.Length >= 2) { lMain = lm.Value; break; }
                }
                string cMain = cMatches[0].Value;
                foreach (Match cm in cMatches)
                {
                    if (cm.Value.Length >= 2) { cMain = cm.Value; break; }
                }
                if (lMain != cMain) return false;

                Match lPrefM = Regex.Match(lStr, @"^[a-z]+");
                Match cPrefM = Regex.Match(cStr, @"^[a-z]+");
                string lPref = lPrefM.Success ? lPrefM.Value : "";
                string cPref = cPrefM.Success ? cPrefM.Value : "";
                if (!string.IsNullOrEmpty(lPref) && !string.IsNullOrEmpty(cPref) &&
                    lPref != cPref && !cStr.Contains(lPref) && !lStr.Contains(cPref))
                {
                    return false;
                }
                return true;
            }
            return false;
        }

        private static string ExtractLinePrefix(string svcName)
        {
            if (string.IsNullOrEmpty(svcName)) return "";
            Match m = Regex.Match(svcName.Trim(), @"^([A-Za-z]+\d*)");
            return m.Success ? m.Groups[1].Value.ToUpperInvariant() : "";
        }

        private static void EnrichOriginPlatformFromTimetable(List<PakTimetableService> allServices, PakTimetableService svc)
        {
            if (allServices == null || allServices.Count == 0 || svc == null || svc.stops == null || svc.stops.Count < 2) return;
            if (!string.IsNullOrEmpty(ExtractPlatformNo(svc.stops[0].name))) return;

            string raw0 = !string.IsNullOrEmpty(svc.stops[0].name) ? svc.stops[0].name : svc.stops[0].station;
            string raw1 = !string.IsNullOrEmpty(svc.stops[1].name) ? svc.stops[1].name : svc.stops[1].station;
            string s0Base = FoldAsciiUmlauts(NormBaseStationName(raw0));
            string s1Base = FoldAsciiUmlauts(NormBaseStationName(raw1));
            if (string.IsNullOrEmpty(s0Base) || string.IsNullOrEmpty(s1Base)) return;

            string s1Plat = ExtractPlatformNo(svc.stops[1].name);
            string svcLine = ExtractLinePrefix(svc.name);
            string svcCls = ClassifyServiceTag(svc);

            // Priority 1: exact same-direction through-service passing from s0Base -> s1Base
            Dictionary<string, int> p1Scores = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (PakTimetableService other in allServices)
            {
                if (other == null || other.stops == null || other.stops.Count < 2) continue;
                if (!string.Equals(ClassifyServiceTag(other), svcCls, StringComparison.Ordinal)) continue;
                int addScore = (!string.IsNullOrEmpty(svcLine) && string.Equals(ExtractLinePrefix(other.name), svcLine, StringComparison.Ordinal)) ? 3 : 1;
                for (int k = 0; k < other.stops.Count - 1; k++)
                {
                    string nK = other.stops[k].name ?? "";
                    if (string.IsNullOrEmpty(ExtractPlatformNo(nK))) continue;
                    string bK = FoldAsciiUmlauts(NormBaseStationName(nK));
                    if (!string.Equals(bK, s0Base, StringComparison.Ordinal)) continue;
                    string nNext = other.stops[k + 1].name ?? "";
                    string bNext = FoldAsciiUmlauts(NormBaseStationName(nNext));
                    if (!string.Equals(bNext, s1Base, StringComparison.Ordinal)) continue;
                    if (!string.IsNullOrEmpty(s1Plat) && !string.Equals(ExtractPlatformNo(nNext), s1Plat, StringComparison.OrdinalIgnoreCase)) continue;
                    int prev;
                    p1Scores.TryGetValue(nK, out prev);
                    p1Scores[nK] = prev + addScore;
                }
            }

            string bestPlatName = "";
            int bestScore = 0;
            foreach (KeyValuePair<string, int> kv in p1Scores)
            {
                if (kv.Value > bestScore)
                {
                    bestScore = kv.Value;
                    bestPlatName = kv.Key;
                }
            }

            // Priority 2: true turnback terminus match (excluding intermediate one-way tracks entered from s1Base)
            if (bestScore < 2 && !string.IsNullOrEmpty(svcLine))
            {
                HashSet<string> oneWayAwayPlats = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (PakTimetableService other in allServices)
                {
                    if (other == null || other.stops == null || other.stops.Count < 3) continue;
                    for (int j = 1; j < other.stops.Count - 1; j++)
                    {
                        string prevName = other.stops[j - 1].name ?? "";
                        if (!string.Equals(FoldAsciiUmlauts(NormBaseStationName(prevName)), s1Base, StringComparison.Ordinal)) continue;
                        string curName = other.stops[j].name ?? "";
                        string curPl = ExtractPlatformNo(curName);
                        if (string.IsNullOrEmpty(curPl)) continue;
                        string key = FoldAsciiUmlauts(NormBaseStationName(curName)) + "|" + curPl.ToLowerInvariant();
                        oneWayAwayPlats.Add(key);
                    }
                }

                Dictionary<string, int> p2Scores = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                foreach (PakTimetableService other in allServices)
                {
                    if (other == null || other.stops == null || other.stops.Count < 2) continue;
                    if (!string.Equals(ExtractLinePrefix(other.name), svcLine, StringComparison.Ordinal)) continue;
                    int k = other.stops.Count - 1;
                    string nK = other.stops[k].name ?? "";
                    string plK = ExtractPlatformNo(nK);
                    if (string.IsNullOrEmpty(plK)) continue;
                    if (!string.Equals(FoldAsciiUmlauts(NormBaseStationName(nK)), s0Base, StringComparison.Ordinal)) continue;
                    string nPrev = other.stops[k - 1].name ?? "";
                    if (!string.Equals(FoldAsciiUmlauts(NormBaseStationName(nPrev)), s1Base, StringComparison.Ordinal)) continue;
                    string key = s0Base + "|" + plK.ToLowerInvariant();
                    if (oneWayAwayPlats.Contains(key)) continue;
                    int prev;
                    p2Scores.TryGetValue(nK, out prev);
                    p2Scores[nK] = prev + 1;
                }

                bestScore = 0;
                bestPlatName = "";
                foreach (KeyValuePair<string, int> kv in p2Scores)
                {
                    if (kv.Value > bestScore)
                    {
                        bestScore = kv.Value;
                        bestPlatName = kv.Key;
                    }
                }
            }

            if (bestScore >= 2 && !string.IsNullOrEmpty(bestPlatName))
            {
                svc.stops[0].name = bestPlatName;
            }
        }

        public static PakServiceMatchResult MatchServiceFromLocalJson(
            string servicesJsonPath,
            string liveServiceName,
            string simTimeStr,
            List<string> aheadStations)
        {
            PakServiceMatchResult res = new PakServiceMatchResult { matched = false, stopIdx = -1 };
            if (string.IsNullOrEmpty(servicesJsonPath) || !File.Exists(servicesJsonPath))
            {
                res.error = "Fahrplan-JSON nicht gefunden.";
                return res;
            }

            string rawSvc0 = (liveServiceName ?? "").Trim();
            string rawSvc = Regex.IsMatch(rawSvc0, @"^(none|null|n/a|undefined|-|--)$", RegexOptions.IgnoreCase) ? "" : rawSvc0;
            if (Regex.IsMatch(rawSvc0, @"^(none|null|n/a|undefined|-|--)$", RegexOptions.IgnoreCase))
            {
                res.error = "Freies Spiel ohne Fahrplandienst.";
                return res;
            }

            List<PakTimetableService> services = new List<PakTimetableService>();
            try
            {
                string rawJson = File.ReadAllText(servicesJsonPath, new UTF8Encoding(false));
                JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                Dictionary<string, object> root = jss.DeserializeObject(rawJson) as Dictionary<string, object>;
                object svcsObj;
                if (root != null && root.TryGetValue("services", out svcsObj) && svcsObj is object[])
                {
                    foreach (object item in (object[])svcsObj)
                    {
                        Dictionary<string, object> sd = item as Dictionary<string, object>;
                        if (sd == null) continue;
                        List<PakTimetableStop> stops = new List<PakTimetableStop>();
                        object stopsObj;
                        if (sd.TryGetValue("stops", out stopsObj) && stopsObj is object[])
                        {
                            foreach (object stObj in (object[])stopsObj)
                            {
                                Dictionary<string, object> stDict = stObj as Dictionary<string, object>;
                                if (stDict == null) continue;
                                stops.Add(new PakTimetableStop
                                {
                                    name = DictStr(stDict, "name"),
                                    station = DictStr(stDict, "station"),
                                    arr = DictStr(stDict, "arr"),
                                    dep = DictStr(stDict, "dep"),
                                    door = DictStr(stDict, "door")
                                });
                            }
                        }
                        if (stops.Count < 1) continue;
                        services.Add(new PakTimetableService
                        {
                            id = DictStr(sd, "id"),
                            name = DictStr(sd, "name"),
                            title = DictStr(sd, "title"),
                            serviceClass = DictStr(sd, "serviceClass"),
                            stops = stops
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                res.error = ex.Message;
                return res;
            }

            if (services.Count == 0)
            {
                res.error = "Keine Dienste mit Halten.";
                return res;
            }

            int simMin = ParseHhmmToMin(simTimeStr);
            List<string> aheadNorms = new List<string>();
            if (aheadStations != null)
            {
                foreach (string a in aheadStations)
                {
                    string n = FoldAsciiUmlauts(NormBaseStationName(a));
                    if (n.Length >= 3 && !aheadNorms.Contains(n)) aheadNorms.Add(n);
                }
            }

            string svcNorm = Regex.Replace(rawSvc.ToLowerInvariant(), @"[^a-z0-9]+", "");
            if (svcNorm.Length >= 3)
            {
                List<PakTimetableService> cands = new List<PakTimetableService>();
                foreach (PakTimetableService s in services)
                {
                    if (MatchesServiceCode(s.name, rawSvc) ||
                        MatchesServiceCode(s.id, rawSvc) ||
                        MatchesServiceCode(s.title, rawSvc))
                    {
                        cands.Add(s);
                    }
                }

                if (cands.Count > 0)
                {
                    PakTimetableService bestSvc = null;
                    int bestIdx = 0;
                    double bestScore = double.MinValue;

                    foreach (PakTimetableService s in cands)
                    {
                        string n = Regex.Replace((s.name ?? "").ToLowerInvariant(), @"[^a-z0-9]+", "");
                        string sid = Regex.Replace((s.id ?? "").ToLowerInvariant(), @"[^a-z0-9]+", "");
                        double sc = 15.0;
                        if (sid == svcNorm || n == svcNorm) sc = 120.0;
                        else if ((!string.IsNullOrEmpty(sid) && (sid.StartsWith(svcNorm, StringComparison.Ordinal) || svcNorm.StartsWith(sid, StringComparison.Ordinal))) ||
                                 (!string.IsNullOrEmpty(n) && (n.StartsWith(svcNorm, StringComparison.Ordinal) || svcNorm.StartsWith(n, StringComparison.Ordinal))))
                        {
                            sc = 40.0;
                        }

                        int bIdx = 0;
                        int bDiff = 9999;
                        if (simMin >= 0)
                        {
                            for (int i = 0; i < s.stops.Count; i++)
                            {
                                string ts = !string.IsNullOrEmpty(s.stops[i].dep) ? s.stops[i].dep : s.stops[i].arr;
                                int tm = ParseHhmmToMin(ts);
                                if (tm < 0) continue;
                                int d = Math.Abs(simMin - tm);
                                if (d > 720) d = 1440 - d;
                                if (d < bDiff) { bDiff = d; bIdx = i; }
                            }
                            if (bDiff < 9999) sc += Math.Max(-140.0, 90.0 - bDiff * 3.0);

                            PakTimetableStop lastStop = s.stops[s.stops.Count - 1];
                            int lastMin = ParseHhmmToMin(!string.IsNullOrEmpty(lastStop.arr) ? lastStop.arr : lastStop.dep);
                            if (bIdx == s.stops.Count - 1 && lastMin >= 0)
                            {
                                int pastMin = simMin - lastMin;
                                if (pastMin < -720) pastMin += 1440;
                                if (pastMin > (s.stops.Count == 1 ? 15 : 2)) sc -= 60.0;
                            }
                            else if (bIdx < s.stops.Count - 1)
                            {
                                sc += 30.0;
                            }
                        }

                        if (aheadNorms.Count > 0)
                        {
                            int hits = 0;
                            for (int si = bIdx; si < s.stops.Count; si++)
                            {
                                string stRaw = !string.IsNullOrEmpty(s.stops[si].station) ? s.stops[si].station : s.stops[si].name;
                                string stBase = FoldAsciiUmlauts(NormBaseStationName(stRaw));
                                if (stBase.Length < 3) continue;
                                foreach (string ah in aheadNorms)
                                {
                                    if (ScoreStationMatch(stBase, ah) >= 65.0)
                                    {
                                        hits++;
                                        break;
                                    }
                                }
                            }
                            sc += Math.Min(3, hits) * 25.0;
                        }

                        if (sc > bestScore)
                        {
                            bestScore = sc;
                            bestSvc = s;
                            bestIdx = bIdx;
                        }
                    }

                    if (bestSvc != null)
                    {
                        EnrichOriginPlatformFromTimetable(services, bestSvc);
                        if (bestSvc.stops.Count == 1)
                        {
                            PakTimetableStop s0 = bestSvc.stops[0];
                            res.fromStation = "";
                            res.toStation = CleanPakStationName(!string.IsNullOrEmpty(s0.station) ? s0.station : s0.name);
                        }
                        else
                        {
                            PakTimetableStop s0 = bestSvc.stops[0];
                            PakTimetableStop sN = bestSvc.stops[bestSvc.stops.Count - 1];
                            res.fromStation = CleanPakStationName(!string.IsNullOrEmpty(s0.station) ? s0.station : s0.name);
                            res.toStation = CleanPakStationName(!string.IsNullOrEmpty(sN.station) ? sN.station : sN.name);
                        }
                        res.matched = true;
                        res.score = Math.Round(bestScore, 1);
                        res.stopIdx = bestIdx;
                        res.service = bestSvc;
                        return res;
                    }
                }

                if (Regex.IsMatch(svcNorm, @"\d"))
                {
                    res.error = "Dienstnummer '" + rawSvc + "' nicht im PAK-Fahrplan gefunden.";
                    return res;
                }
            }

            if (simMin >= 0 && aheadNorms.Count > 0)
            {
                PakTimetableService bestSvc = null;
                int bestIdx = -1;
                double bestScore = -999.0;

                foreach (PakTimetableService s in services)
                {
                    if (s == null || s.stops == null || s.stops.Count < 2) continue;
                    for (int i = 0; i < s.stops.Count; i++)
                    {
                        PakTimetableStop st = s.stops[i];
                        string stRaw = !string.IsNullOrEmpty(st.station) ? st.station : st.name;
                        string stBase = FoldAsciiUmlauts(NormBaseStationName(stRaw));
                        if (stBase.Length < 3) continue;

                        bool curMatch = false;
                        foreach (string ah in aheadNorms)
                        {
                            if (ScoreStationMatch(stBase, ah) >= 70.0) { curMatch = true; break; }
                        }
                        if (!curMatch) continue;

                        int tm = ParseHhmmToMin(!string.IsNullOrEmpty(st.dep) ? st.dep : st.arr);
                        if (tm < 0) continue;
                        int diff = Math.Abs(simMin - tm);
                        if (diff > 720) diff = 1440 - diff;
                        if (diff > 15) continue;

                        double dirBonus = 0.0;
                        if (i + 1 < s.stops.Count)
                        {
                            string nxRaw = !string.IsNullOrEmpty(s.stops[i + 1].station) ? s.stops[i + 1].station : s.stops[i + 1].name;
                            string nxBase = FoldAsciiUmlauts(NormBaseStationName(nxRaw));
                            bool nxMatch = false;
                            foreach (string ah in aheadNorms)
                            {
                                if (ScoreStationMatch(nxBase, ah) >= 70.0) { nxMatch = true; break; }
                            }
                            dirBonus = nxMatch ? 20.0 : -15.0;
                        }

                        double sc = (20.0 - diff) + dirBonus;
                        if (sc > bestScore)
                        {
                            bestScore = sc;
                            bestSvc = s;
                            bestIdx = i;
                        }
                    }
                }

                if (bestSvc != null)
                {
                    EnrichOriginPlatformFromTimetable(services, bestSvc);
                    PakTimetableStop s0 = bestSvc.stops[0];
                    PakTimetableStop sN = bestSvc.stops[bestSvc.stops.Count - 1];
                    res.matched = true;
                    res.score = Math.Round(bestScore, 1);
                    res.stopIdx = bestIdx;
                    res.service = bestSvc;
                    res.fromStation = CleanPakStationName(!string.IsNullOrEmpty(s0.station) ? s0.station : s0.name);
                    res.toStation = CleanPakStationName(!string.IsNullOrEmpty(sN.station) ? sN.station : sN.name);
                    return res;
                }
            }

            res.error = "Kein passender Dienst gefunden.";
            return res;
        }

        private static string SanitizeRouteId(string routeId)
        {
            if (string.IsNullOrEmpty(routeId)) return "unknown";
            StringBuilder sb = new StringBuilder(routeId.Length);
            for (int i = 0; i < routeId.Length; i++)
            {
                char ch = routeId[i];
                if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_')
                {
                    sb.Append(ch);
                }
                else
                {
                    sb.Append('-');
                }
            }
            string res = sb.ToString().Trim('-');
            return string.IsNullOrEmpty(res) ? "unknown" : res;
        }

        public static string FoldSlug(string txt, int maxLen)
        {
            if (string.IsNullOrEmpty(txt)) return "x";
            string t = txt.Trim();
            if (t.Length == 0) return "x";
            string s = t.ToLowerInvariant().Replace("ä", "ae").Replace("ö", "oe").Replace("ü", "ue").Replace("ß", "ss");
            s = Regex.Replace(s, @"[^a-z0-9]+", "-").Trim('-');
            if (maxLen > 0 && s.Length > maxLen)
            {
                s = s.Substring(0, maxLen).Trim('-');
            }
            return string.IsNullOrEmpty(s) ? "x" : s;
        }

        public static string ClassifyServiceTag(PakTimetableService svc)
        {
            if (svc == null) return "";
            string nm = svc.name ?? "";
            string tt = svc.title ?? "";
            if (Regex.IsMatch(nm, @"^\s*S\s*-?\s*\d+", RegexOptions.IgnoreCase) ||
                Regex.IsMatch(tt, @"^\s*S\s*-?\s*\d+", RegexOptions.IgnoreCase))
            {
                return "-sbahn";
            }
            if (string.Equals(svc.serviceClass, "freight", StringComparison.OrdinalIgnoreCase))
            {
                return "-frt";
            }
            if (Regex.IsMatch(nm, @"^\s*(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|EN|FLX|THA|EST|AVE|WB|IR)(?=$|[\s\-\d])", RegexOptions.IgnoreCase) ||
                Regex.IsMatch(tt, @"^\s*(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|EN|FLX|THA|EST|AVE|WB|IR)(?=$|[\s\-\d])", RegexOptions.IgnoreCase))
            {
                return "-fv";
            }
            return "";
        }

        public static double PointToPolylineDistM(double lat, double lon, List<double[]> poly)
        {
            if (poly == null || poly.Count == 0 || Math.Abs(lat) <= 1.0 && Math.Abs(lon) <= 1.0)
            {
                return double.MaxValue;
            }
            if (poly.Count == 1)
            {
                return HaversineM(lat, lon, poly[0][1], poly[0][2]);
            }
            double bestM = double.MaxValue;
            for (int i = 0; i < poly.Count - 1; i++)
            {
                double la1 = poly[i][1];
                double lo1 = poly[i][2];
                double la2 = poly[i + 1][1];
                double lo2 = poly[i + 1][2];
                double cosLat = Math.Cos(0.5 * (la1 + la2) * Math.PI / 180.0);
                double dx = (lo2 - lo1) * cosLat;
                double dy = la2 - la1;
                double len2 = dx * dx + dy * dy;
                double projLa = la1;
                double projLo = lo1;
                if (len2 > 1e-14)
                {
                    double px = (lon - lo1) * cosLat;
                    double py = lat - la1;
                    double t = (px * dx + py * dy) / len2;
                    if (t < 0.0) t = 0.0;
                    else if (t > 1.0) t = 1.0;
                    projLa = la1 + t * dy;
                    projLo = lo1 + t * (lo2 - lo1);
                }
                double dM = HaversineM(lat, lon, projLa, projLo);
                if (dM < bestM) bestM = dM;
            }
            return bestM;
        }

        private static List<PakTimetableService> DeserializeServicesFromJson(string servicesJsonPath)
        {
            List<PakTimetableService> services = new List<PakTimetableService>();
            if (string.IsNullOrEmpty(servicesJsonPath) || !File.Exists(servicesJsonPath)) return services;
            try
            {
                string rawJson = File.ReadAllText(servicesJsonPath, new UTF8Encoding(false));
                JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                Dictionary<string, object> root = jss.DeserializeObject(rawJson) as Dictionary<string, object>;
                object svcsObj;
                if (root != null && root.TryGetValue("services", out svcsObj) && svcsObj is object[])
                {
                    foreach (object item in (object[])svcsObj)
                    {
                        Dictionary<string, object> sd = item as Dictionary<string, object>;
                        if (sd == null) continue;
                        List<PakTimetableStop> stops = new List<PakTimetableStop>();
                        object stopsObj;
                        if (sd.TryGetValue("stops", out stopsObj) && stopsObj is object[])
                        {
                            foreach (object stObj in (object[])stopsObj)
                            {
                                Dictionary<string, object> stDict = stObj as Dictionary<string, object>;
                                if (stDict == null) continue;
                                stops.Add(new PakTimetableStop
                                {
                                    name = DictStr(stDict, "name"),
                                    station = DictStr(stDict, "station"),
                                    arr = DictStr(stDict, "arr"),
                                    dep = DictStr(stDict, "dep"),
                                    door = DictStr(stDict, "door")
                                });
                            }
                        }
                        if (stops.Count < 1) continue;
                        services.Add(new PakTimetableService
                        {
                            id = DictStr(sd, "id"),
                            name = DictStr(sd, "name"),
                            title = DictStr(sd, "title"),
                            serviceClass = DictStr(sd, "serviceClass"),
                            stops = stops
                        });
                    }
                }
            }
            catch { }
            return services;
        }

        private static int CountDistinctStops(PakTimetableService svc)
        {
            if (svc == null || svc.stops == null) return 0;
            HashSet<string> seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < svc.stops.Count; i++)
            {
                string raw = !string.IsNullOrEmpty(svc.stops[i].station) ? svc.stops[i].station : svc.stops[i].name;
                string bn = FoldAsciiUmlauts(NormBaseStationName(raw));
                if (!string.IsNullOrEmpty(bn)) seen.Add(bn);
            }
            return seen.Count;
        }

        private static int CompareCorridorRepresentatives(PakTimetableService a, PakTimetableService b)
        {
            Regex sidingEndRx = new Regex(@"\b(siding|sidings|stabling|abstell\w*)\b", RegexOptions.IgnoreCase);
            bool endSidA = (a != null && a.stops != null && a.stops.Count > 0) && sidingEndRx.IsMatch(a.stops[a.stops.Count - 1].name ?? "");
            bool endSidB = (b != null && b.stops != null && b.stops.Count > 0) && sidingEndRx.IsMatch(b.stops[b.stops.Count - 1].name ?? "");
            bool frtA = (a != null && (a.serviceClass ?? "").IndexOf("Freight", StringComparison.OrdinalIgnoreCase) >= 0);
            if (!frtA && endSidA != endSidB) return endSidA ? 1 : -1;

            int stopsA = (a != null && a.stops != null) ? a.stops.Count : 0;
            int stopsB = (b != null && b.stops != null) ? b.stops.Count : 0;
            if (stopsA != stopsB) return stopsB.CompareTo(stopsA);

            Regex shuntRx = new Regex(@"\b(shunt|shunter|shunting|rangier|depot|abstell|ecs|light|empty|beginshutdown|part\s*\d+)\b|train\s*prep|preperation|runaround|shunter", RegexOptions.IgnoreCase);
            bool shA = shuntRx.IsMatch((a != null ? a.name : "") ?? "") || shuntRx.IsMatch((a != null ? a.title : "") ?? "");
            bool shB = shuntRx.IsMatch((b != null ? b.name : "") ?? "") || shuntRx.IsMatch((b != null ? b.title : "") ?? "");
            if (shA != shB) return shA ? 1 : -1;

            int distA = CountDistinctStops(a);
            int distB = CountDistinctStops(b);
            if (distA != distB) return distB.CompareTo(distA);

            string na = (a != null && a.name != null) ? a.name : "";
            string nb = (b != null && b.name != null) ? b.name : "";
            if (na.Length != nb.Length) return na.Length.CompareTo(nb.Length);
            return string.Compare(na, nb, StringComparison.OrdinalIgnoreCase);
        }

        private static string CoreTownKey(string raw)
        {
            string f = FoldAsciiUmlauts(NormBaseStationName(raw ?? ""));
            f = Regex.Replace(f, @"\s+(?:(?:freight|wagon|lumber|goods|rail|container|port|marshalling|classification|log\s+storage)\s+yard|yard|chemical\s+entry|chemical\s+works|industrial\s+estate|works|factory|quarry|depot|abstell\w*)$", "").Trim();
            f = Regex.Replace(f, @"\b(hbf|hauptbahnhof)\b", " ");
            return Regex.Replace(f, @"\s+", " ").Trim();
        }

        public static List<PakCorridorPlan> PlanCorridorsFromLocalJson(
            string servicesJsonPath,
            string dlcId,
            bool includeFreight,
            bool includeDepotShunting)
        {
            List<PakCorridorPlan> plans = new List<PakCorridorPlan>();
            List<PakTimetableService> services = DeserializeServicesFromJson(servicesJsonPath);
            if (services.Count == 0) return plans;

            string cleanDlcId = SanitizeRouteId(dlcId ?? "");
            if (string.IsNullOrEmpty(cleanDlcId)) cleanDlcId = "pak";

            Regex portalOrNoneRx = new Regex(@"^(?:none$|portal\b)|(?:\s+portal\b|portal\s*-)", RegexOptions.IgnoreCase);
            Regex shuntNameRx = new Regex(@"\b(shunt|shunter|shunting|switching|rangier|depot|abstell|ecs|light\s*loco|empty\s+stock|beginshutdown|run\s*around|turnaround|berthing|stabling)\b|train\s*prep(?:aration|eration)?|preperation|shunt(?:er|run|waggons?|wagons?|_\d|\d)|^sh\d+_?p?$", RegexOptions.IgnoreCase);
            Regex depotEndRx = new Regex(@"\b(depot|siding|sidings|stabling|abstell|carriage\s+washer|wash\s+road|layover|headshunt|bunker\s+line|bw|tmd|fuel\s+siding|rail\s+yard|container\s+yard|port\s+yard|wagon\s+yard|lumber\s+yard)\b", RegexOptions.IgnoreCase);

            Dictionary<string, PakCorridorPlan> byKey = new Dictionary<string, PakCorridorPlan>(StringComparer.Ordinal);
            foreach (PakTimetableService svc in services)
            {
                if (svc == null || svc.stops == null || svc.stops.Count < 2) continue;
                PakTimetableStop s0 = svc.stops[0];
                PakTimetableStop sN = svc.stops[svc.stops.Count - 1];
                string raw0 = !string.IsNullOrEmpty(s0.station) ? s0.station : s0.name;
                string rawN = !string.IsNullOrEmpty(sN.station) ? sN.station : sN.name;
                string fromSt = CleanPakStationName(raw0);
                string toSt = CleanPakStationName(rawN);
                if (string.IsNullOrEmpty(fromSt) || string.IsNullOrEmpty(toSt)) continue;
                if (portalOrNoneRx.IsMatch(raw0 ?? "") || portalOrNoneRx.IsMatch(rawN ?? "") || portalOrNoneRx.IsMatch(fromSt) || portalOrNoneRx.IsMatch(toSt)) continue;

                string fromNorm = FoldAsciiUmlauts(NormBaseStationName(fromSt));
                string toNorm = FoldAsciiUmlauts(NormBaseStationName(toSt));
                string fromTown = CoreTownKey(fromSt);
                string toTown = CoreTownKey(toSt);
                if (!includeDepotShunting && (string.Equals(fromNorm, toNorm, StringComparison.Ordinal) ||
                    (!string.IsNullOrEmpty(fromTown) && string.Equals(fromTown, toTown, StringComparison.Ordinal)) ||
                    shuntNameRx.IsMatch(svc.id ?? "") || shuntNameRx.IsMatch(svc.name ?? "") || shuntNameRx.IsMatch(svc.title ?? "") ||
                    depotEndRx.IsMatch(raw0 ?? "") || depotEndRx.IsMatch(rawN ?? "")))
                {
                    continue;
                }

                string clsTag = ClassifyServiceTag(svc);
                if (!includeFreight && clsTag == "-frt") continue;

                string fromSlug = FoldSlug(fromSt, 22);
                string toSlug = FoldSlug(toSt, 22);
                string corrKey = fromSlug + "|" + toSlug + "|" + clsTag;

                PakCorridorPlan plan;
                if (!byKey.TryGetValue(corrKey, out plan))
                {
                    string segId = SanitizeRouteId("seg-pak-" + cleanDlcId + "-" + fromSlug + "-" + toSlug + clsTag);
                    string lineId = Regex.Replace(segId, @"^seg-", "tsw-");
                    plan = new PakCorridorPlan
                    {
                        dlcId = cleanDlcId,
                        corridorKey = corrKey,
                        segmentId = segId,
                        lineId = lineId,
                        fromStation = fromSt,
                        toStation = toSt,
                        clsTag = clsTag,
                        viaStation = "",
                        serviceCount = 0,
                        representative = svc,
                        memberServices = new List<PakTimetableService>()
                    };
                    byKey[corrKey] = plan;
                    plans.Add(plan);
                }
                plan.memberServices.Add(svc);
            }

            foreach (PakCorridorPlan p in plans)
            {
                p.serviceCount = p.memberServices.Count;
                p.memberServices.Sort(CompareCorridorRepresentatives);
                p.representative = p.memberServices[0];
                EnrichOriginPlatformFromTimetable(services, p.representative);
            }

            plans.Sort(delegate(PakCorridorPlan a, PakCorridorPlan b)
            {
                int frA = (a.clsTag == "-frt") ? 1 : 0;
                int frB = (b.clsTag == "-frt") ? 1 : 0;
                if (frA != frB) return frA.CompareTo(frB);
                int cCmp = b.serviceCount.CompareTo(a.serviceCount);
                if (cCmp != 0) return cCmp;
                return string.Compare(a.segmentId, b.segmentId, StringComparison.Ordinal);
            });

            return plans;
        }

        public static bool CheckServiceDivergence(
            PakRouteData data,
            PakTimetableService svc,
            List<double[]> poly,
            double thresholdM,
            out string viaStation,
            out double maxDistM)
        {
            viaStation = "";
            maxDistM = 0.0;
            if (data == null || data.markers == null || svc == null || svc.stops == null || svc.stops.Count < 3 || poly == null || poly.Count < 2)
            {
                return false;
            }
            PakTimetableStop s0 = svc.stops[0];
            PakTimetableStop sN = svc.stops[svc.stops.Count - 1];
            string fromNorm = FoldAsciiUmlauts(NormBaseStationName(CleanPakStationName(!string.IsNullOrEmpty(s0.station) ? s0.station : s0.name)));
            string toNorm = FoldAsciiUmlauts(NormBaseStationName(CleanPakStationName(!string.IsNullOrEmpty(sN.station) ? sN.station : sN.name)));
            for (int i = 1; i < svc.stops.Count - 1; i++)
            {
                PakTimetableStop st = svc.stops[i];
                string cleanVia = CleanPakStationName(!string.IsNullOrEmpty(st.station) ? st.station : st.name);
                if (string.IsNullOrEmpty(cleanVia)) continue;
                string viaNorm = FoldAsciiUmlauts(NormBaseStationName(cleanVia));
                if ((!string.IsNullOrEmpty(fromNorm) && string.Equals(viaNorm, fromNorm, StringComparison.Ordinal)) ||
                    (!string.IsNullOrEmpty(toNorm) && string.Equals(viaNorm, toNorm, StringComparison.Ordinal)))
                {
                    continue;
                }
                double sLat, sLon;
                string mName;
                List<int> mRids;
                if (!ResolveStopToMarkerCoord(data.markers, st, out sLat, out sLon, out mName, out mRids)) continue;
                double dM = PointToPolylineDistM(sLat, sLon, poly);
                if (dM < double.MaxValue && dM > maxDistM)
                {
                    maxDistM = dM;
                    viaStation = cleanVia;
                }
            }
            return (maxDistM > thresholdM && !string.IsNullOrEmpty(viaStation));
        }

        public static List<PakCorridorPlan> DetectBranchOutliers(
            PakRouteData data,
            PakCorridorPlan primaryPlan,
            List<double[]> primaryPolyline,
            double thresholdM)
        {
            List<PakCorridorPlan> outliers = new List<PakCorridorPlan>();
            if (data == null || primaryPlan == null || primaryPlan.memberServices == null || primaryPolyline == null || primaryPolyline.Count < 2)
            {
                return outliers;
            }

            Dictionary<string, List<PakTimetableService>> byVia = new Dictionary<string, List<PakTimetableService>>(StringComparer.Ordinal);
            Dictionary<string, string> labelBySlug = new Dictionary<string, string>(StringComparer.Ordinal);
            int movedCount = 0;

            for (int i = 0; i < primaryPlan.memberServices.Count; i++)
            {
                PakTimetableService member = primaryPlan.memberServices[i];
                if (object.ReferenceEquals(member, primaryPlan.representative)) continue;
                string viaSt;
                double maxD;
                if (!CheckServiceDivergence(data, member, primaryPolyline, thresholdM, out viaSt, out maxD)) continue;

                string viaSlug = FoldSlug(viaSt, 16);
                List<PakTimetableService> grp;
                if (!byVia.TryGetValue(viaSlug, out grp))
                {
                    grp = new List<PakTimetableService>();
                    byVia[viaSlug] = grp;
                    labelBySlug[viaSlug] = viaSt;
                }
                grp.Add(member);
                movedCount++;
            }

            foreach (KeyValuePair<string, List<PakTimetableService>> kv in byVia)
            {
                List<PakTimetableService> grp = kv.Value;
                grp.Sort(CompareCorridorRepresentatives);
                string viaSlug = kv.Key;
                string segId = SanitizeRouteId(primaryPlan.segmentId + "-via-" + viaSlug);
                string lineId = Regex.Replace(segId, @"^seg-", "tsw-");
                outliers.Add(new PakCorridorPlan
                {
                    dlcId = primaryPlan.dlcId,
                    corridorKey = primaryPlan.corridorKey + "|via:" + viaSlug,
                    segmentId = segId,
                    lineId = lineId,
                    fromStation = primaryPlan.fromStation,
                    toStation = primaryPlan.toStation,
                    clsTag = primaryPlan.clsTag,
                    viaStation = labelBySlug[viaSlug],
                    serviceCount = grp.Count,
                    representative = grp[0],
                    memberServices = grp
                });
            }

            if (movedCount > 0)
            {
                primaryPlan.serviceCount = Math.Max(1, primaryPlan.memberServices.Count - movedCount);
            }
            return outliers;
        }

        public static List<double[]> LoadSegmentPolylinePoints(string segJsonPath)
        {
            List<double[]> pts = new List<double[]>();
            if (string.IsNullOrEmpty(segJsonPath) || !File.Exists(segJsonPath)) return pts;
            try
            {
                string raw = File.ReadAllText(segJsonPath, new UTF8Encoding(false));
                JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                Dictionary<string, object> root = jss.DeserializeObject(raw) as Dictionary<string, object>;
                object entsObj;
                if (root == null || !root.TryGetValue("entries", out entsObj) || !(entsObj is object[])) return pts;
                foreach (object item in (object[])entsObj)
                {
                    Dictionary<string, object> ed = item as Dictionary<string, object>;
                    if (ed == null) continue;
                    double la = DictDbl(ed, "lat", 0.0);
                    double lo = DictDbl(ed, "lon", 0.0);
                    double km = DictDbl(ed, "km", double.NaN);
                    if (double.IsNaN(km) || (Math.Abs(la) <= 1.0 && Math.Abs(lo) <= 1.0)) continue;
                    pts.Add(new double[] { km, la, lo });
                }
                pts.Sort(delegate(double[] a, double[] b) { return a[0].CompareTo(b[0]); });
            }
            catch { }
            return pts;
        }

        public static bool ComputePakRouteBbox(
            PakRouteData data,
            out double minLat,
            out double minLon,
            out double maxLat,
            out double maxLon)
        {
            minLat = 90.0;
            maxLat = -90.0;
            minLon = 180.0;
            maxLon = -180.0;
            if (data == null || data.ribbons == null || data.ribbons.Count == 0) return false;
            bool any = false;
            for (int i = 0; i < data.ribbons.Count; i++)
            {
                PakRouteRibbon r = data.ribbons[i];
                if (r == null || r.pts == null) continue;
                for (int k = 0; k < r.pts.Count; k++)
                {
                    double[] pt = r.pts[k];
                    if (pt == null || pt.Length < 2) continue;
                    double la = pt[0];
                    double lo = pt[1];
                    if (Math.Abs(la) <= 1.0 && Math.Abs(lo) <= 1.0) continue;
                    if (la < minLat) minLat = la;
                    if (la > maxLat) maxLat = la;
                    if (lo < minLon) minLon = lo;
                    if (lo > maxLon) maxLon = lo;
                    any = true;
                }
            }
            if (!any) return false;
            if ((maxLat - minLat) > 2.5 || (maxLon - minLon) > 3.5) return false;
            return true;
        }

        public static List<double[]> ComputePakRouteStripBboxes(PakRouteData data, int maxSlices)
        {
            List<double[]> res = new List<double[]>();
            double minLat, minLon, maxLat, maxLon;
            if (!ComputePakRouteBbox(data, out minLat, out minLon, out maxLat, out maxLon)) return res;

            const double padLat = 0.014;
            const double padLon = 0.020;
            double[] fullBox = new double[] { minLat - padLat, minLon - padLon, maxLat + padLat, maxLon + padLon };

            double cosLat = Math.Max(0.2, Math.Cos((minLat + maxLat) * 0.5 * Math.PI / 180.0));
            double latSpanKm = (maxLat - minLat) * 111.0;
            double lonSpanKm = (maxLon - minLon) * 111.0 * cosLat;
            double fullAreaKm2 = (latSpanKm + 2.0 * padLat * 111.0) * (lonSpanKm + 2.0 * padLon * 111.0 * cosLat);

            if (fullAreaKm2 < 900.0 || maxSlices <= 1)
            {
                res.Add(fullBox);
                return res;
            }

            int bins = Math.Max(2, Math.Min(10, maxSlices));
            bool byLat = latSpanKm >= lonSpanKm;
            double axisSpan = Math.Max(1e-6, byLat ? (maxLat - minLat) : (maxLon - minLon));

            double[] bMinLa = new double[bins];
            double[] bMaxLa = new double[bins];
            double[] bMinLo = new double[bins];
            double[] bMaxLo = new double[bins];
            int[] bCnt = new int[bins];
            for (int i = 0; i < bins; i++)
            {
                bMinLa[i] = 90.0;
                bMaxLa[i] = -90.0;
                bMinLo[i] = 180.0;
                bMaxLo[i] = -180.0;
            }

            for (int i = 0; i < data.ribbons.Count; i++)
            {
                PakRouteRibbon r = data.ribbons[i];
                if (r == null || r.pts == null) continue;
                for (int k = 0; k < r.pts.Count; k++)
                {
                    double[] pt = r.pts[k];
                    if (pt == null || pt.Length < 2) continue;
                    double la = pt[0];
                    double lo = pt[1];
                    if (Math.Abs(la) <= 1.0 && Math.Abs(lo) <= 1.0) continue;
                    double frac = byLat ? ((la - minLat) / axisSpan) : ((lo - minLon) / axisSpan);
                    int bi = (int)Math.Floor(frac * bins);
                    if (bi < 0) bi = 0;
                    else if (bi >= bins) bi = bins - 1;
                    if (la < bMinLa[bi]) bMinLa[bi] = la;
                    if (la > bMaxLa[bi]) bMaxLa[bi] = la;
                    if (lo < bMinLo[bi]) bMinLo[bi] = lo;
                    if (lo > bMaxLo[bi]) bMaxLo[bi] = lo;
                    bCnt[bi]++;
                }
            }

            List<double[]> strips = new List<double[]>(bins);
            double sumAreaKm2 = 0.0;
            for (int i = 0; i < bins; i++)
            {
                if (bCnt[i] == 0) continue;
                double s = bMinLa[i] - padLat;
                double w = bMinLo[i] - padLon;
                double n = bMaxLa[i] + padLat;
                double e = bMaxLo[i] + padLon;
                strips.Add(new double[] { s, w, n, e });
                sumAreaKm2 += ((n - s) * 111.0) * ((e - w) * 111.0 * cosLat);
            }

            if (strips.Count >= 2 && sumAreaKm2 < fullAreaKm2 * 0.78)
            {
                return strips;
            }
            res.Add(fullBox);
            return res;
        }

        public static PakScenarioFallbackMatch MatchPrebuiltCorridorFallback(
            string routesDir,
            string segmentsDir,
            string dlcId,
            double lat,
            double lon,
            List<string> aheadStations)
        {
            return MatchPrebuiltCorridorFallback(routesDir, segmentsDir, dlcId, lat, lon, aheadStations, false);
        }

        public static PakScenarioFallbackMatch MatchPrebuiltCorridorFallback(
            string routesDir,
            string segmentsDir,
            string dlcId,
            double lat,
            double lon,
            List<string> aheadStations,
            bool wantGnt)
        {
            PakScenarioFallbackMatch best = new PakScenarioFallbackMatch { matched = false };
            if (string.IsNullOrEmpty(routesDir) || string.IsNullOrEmpty(segmentsDir) || string.IsNullOrEmpty(dlcId)) return best;
            string cleanDlc = SanitizeRouteId(dlcId);
            string netPath = Path.Combine(Path.Combine(routesDir, cleanDlc), "network.json");
            if (!File.Exists(netPath)) return best;

            List<string> aheadNorms = new List<string>();
            if (aheadStations != null)
            {
                foreach (string a in aheadStations)
                {
                    string n = FoldAsciiUmlauts(NormBaseStationName(a));
                    if (n.Length >= 3 && !aheadNorms.Contains(n)) aheadNorms.Add(n);
                }
            }

            try
            {
                JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
                Dictionary<string, object> netObj = jss.DeserializeObject(File.ReadAllText(netPath, new UTF8Encoding(false))) as Dictionary<string, object>;
                object linesObj;
                if (netObj == null || !netObj.TryGetValue("lines", out linesObj) || !(linesObj is object[])) return best;

                double bestScore = double.MinValue;
                PakScenarioFallbackMatch nearestNoAhead = null;
                double nearestNoAheadDist = double.MaxValue;

                foreach (object lItem in (object[])linesObj)
                {
                    Dictionary<string, object> ld = lItem as Dictionary<string, object>;
                    if (ld == null) continue;
                    object segsObj;
                    if (!ld.TryGetValue("segments", out segsObj) || !(segsObj is object[])) continue;
                    object[] segArr = (object[])segsObj;
                    if (segArr.Length != 1) continue;
                    Dictionary<string, object> sRef = segArr[0] as Dictionary<string, object>;
                    string segId = sRef != null ? DictStr(sRef, "segmentId") : "";
                    if (string.IsNullOrEmpty(segId)) continue;
                    bool isGntLine = segId.EndsWith("-gnt", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(DictStr(ld, "br"), "GNT", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(DictStr(ld, "br"), "EPS", StringComparison.OrdinalIgnoreCase);
                    if (!wantGnt && isGntLine) continue;

                    string segPath = Path.Combine(segmentsDir, segId + ".json");
                    if (!File.Exists(segPath)) continue;

                    Dictionary<string, object> segObj = jss.DeserializeObject(File.ReadAllText(segPath, new UTF8Encoding(false))) as Dictionary<string, object>;
                    if (segObj == null) continue;
                    object entsObj;
                    if (!segObj.TryGetValue("entries", out entsObj) || !(entsObj is object[])) continue;

                    List<double[]> poly = new List<double[]>();
                    List<double> stKms = new List<double>();
                    List<string> stNorms = new List<string>();
                    object[] entArr = (object[])entsObj;
                    for (int i = 0; i < entArr.Length; i++)
                    {
                        Dictionary<string, object> ed = entArr[i] as Dictionary<string, object>;
                        if (ed == null) continue;
                        double ekm = DictDbl(ed, "km", double.NaN);
                        double ela = DictDbl(ed, "lat", 0.0);
                        double elo = DictDbl(ed, "lon", 0.0);
                        if (!double.IsNaN(ekm) && (Math.Abs(ela) > 1.0 || Math.Abs(elo) > 1.0))
                        {
                            poly.Add(new double[] { ekm, ela, elo });
                        }
                        if (string.Equals(DictStr(ed, "kind"), "station", StringComparison.OrdinalIgnoreCase) && !double.IsNaN(ekm))
                        {
                            string sn = FoldAsciiUmlauts(NormBaseStationName(DictStr(ed, "label")));
                            if (sn.Length >= 3)
                            {
                                stKms.Add(ekm);
                                stNorms.Add(sn);
                            }
                        }
                    }
                    if (poly.Count < 2) continue;
                    poly.Sort(delegate(double[] a, double[] b) { return a[0].CompareTo(b[0]); });

                    double gpsDistM = PointToPolylineDistM(lat, lon, poly);
                    if (gpsDistM > 500.0) continue;

                    double playerKm = ProjectCoordOnRouteKm(lat, lon, poly);
                    double lenKm = DictDbl(segObj, "lengthKm", 0.0);
                    if (lenKm <= 0.0) lenKm = Math.Abs(poly[poly.Count - 1][0] - poly[0][0]);

                    int ascHits = 0;
                    int descHits = 0;
                    bool ascFirstHit = false;
                    bool descFirstHit = false;
                    if (aheadNorms.Count > 0)
                    {
                        double nearestAscKm = double.MaxValue;
                        double nearestDescKm = double.MinValue;
                        string nearestAscName = "";
                        string nearestDescName = "";
                        foreach (string ah in aheadNorms)
                        {
                            bool hitAsc = false;
                            bool hitDesc = false;
                            for (int si = 0; si < stNorms.Count; si++)
                            {
                                double skm = stKms[si];
                                if (ScoreStationMatch(stNorms[si], ah) >= 70.0)
                                {
                                    if (skm >= playerKm - 0.5) hitAsc = true;
                                    if (skm <= playerKm + 0.5) hitDesc = true;
                                }
                            }
                            if (hitAsc) ascHits++;
                            if (hitDesc) descHits++;
                        }
                        for (int si = 0; si < stNorms.Count; si++)
                        {
                            double skm = stKms[si];
                            if (skm >= playerKm - 0.3 && skm < nearestAscKm) { nearestAscKm = skm; nearestAscName = stNorms[si]; }
                            if (skm <= playerKm + 0.3 && skm > nearestDescKm) { nearestDescKm = skm; nearestDescName = stNorms[si]; }
                        }
                        if (!string.IsNullOrEmpty(nearestAscName) && ScoreStationMatch(nearestAscName, aheadNorms[0]) >= 70.0) ascFirstHit = true;
                        if (!string.IsNullOrEmpty(nearestDescName) && ScoreStationMatch(nearestDescName, aheadNorms[0]) >= 70.0) descFirstHit = true;
                    }

                    int bestHits = Math.Max(ascHits, descHits);
                    bool firstHit = (ascHits >= descHits) ? ascFirstHit : descFirstHit;
                    double pakBonus = segId.StartsWith("seg-pak-", StringComparison.OrdinalIgnoreCase) ? 10.0 : 0.0;
                    double frtPenalty = segId.IndexOf("-frt", StringComparison.OrdinalIgnoreCase) >= 0 ? -15.0 : 0.0;
                    double sc = 100.0 - gpsDistM * 0.15 + bestHits * 65.0 + (firstHit ? 15.0 : 0.0) + Math.Min(20.0, lenKm * 0.2) + pakBonus + frtPenalty + (wantGnt && isGntLine ? 45.0 : 0.0);

                    PakScenarioFallbackMatch cand = new PakScenarioFallbackMatch
                    {
                        matched = true,
                        dlcId = cleanDlc,
                        segmentId = segId,
                        lineId = DictStr(ld, "id"),
                        fromNode = DictStr(segObj, "fromNode"),
                        toNode = DictStr(segObj, "toNode"),
                        entryCount = entArr.Length,
                        lengthKm = Math.Round(lenKm, 3),
                        score = Math.Round(sc, 1),
                        gpsDistM = Math.Round(gpsDistM, 1),
                        aheadHits = bestHits
                    };

                    if (aheadNorms.Count > 0 && bestHits == 0)
                    {
                        if (gpsDistM <= 180.0 && gpsDistM < nearestNoAheadDist)
                        {
                            nearestNoAheadDist = gpsDistM;
                            nearestNoAhead = cand;
                        }
                        continue;
                    }

                    if (sc > bestScore)
                    {
                        bestScore = sc;
                        best = cand;
                    }
                }

                if (!best.matched && nearestNoAhead != null)
                {
                    return nearestNoAhead;
                }
            }
            catch { }
            return best;
        }
    }
}
