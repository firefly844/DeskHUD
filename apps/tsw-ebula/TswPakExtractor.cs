using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

namespace XeneonHud
{
    public class PakExtractedStop
    {
        public string name;
        public string station;
        public string arr;
        public string dep;
        public string door;
        public string kind;
    }

    public class PakExtractedService
    {
        public string id;
        public string name;
        public string title;
        public string serviceClass;
        public string startPoint;
        public string endPoint;
        public string startTime;
        public List<PakExtractedStop> stops;
    }

    public class PakRouteResult
    {
        public string key;
        public string pakFile;
        public string timetableAsset;
        public int totalServices;
        public int passengerCount;
        public int freightCount;
        public string outputFile;
    }

    public class PakScanReport
    {
        public bool ok;
        public string tswDir;
        public string error;
        public int paksScanned;
        public int routesExtracted;
        public int totalServices;
        public int passengerServices;
        public int freightServices;
        public long elapsedMs;
        public List<PakRouteResult> routes;
    }

    public static class TswPakExtractor
    {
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

        public static string[] FindPakFiles(string rootDir)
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
            br.ReadUInt32(); // flags
            byte histType = br.ReadByte();
            if (histType == 0) // Base
            {
                try
                {
                    ReadFStr(br); // namespace
                    ReadFStr(br); // key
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

        private static string FormatTicksHHMM(long ticks)
        {
            if (ticks <= 0) return "";
            long totalSec = ticks / 10000000L;
            if (totalSec < 0 || totalSec > 86400L * 14L) return "";
            long daySec = totalSec % 86400L;
            long hh = daySec / 3600L;
            long mm = (daySec % 3600L) / 60L;
            return hh.ToString("00") + ":" + mm.ToString("00");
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
                br.ReadBytes(16); // StructGuid
            }
            else if (propType == "BoolProperty")
            {
                boolVal = br.ReadByte() != 0;
            }
            else if (propType == "ByteProperty" || propType == "EnumProperty")
            {
                innerType = ReadFName(br, names);
            }
            else if (propType == "ArrayProperty" || propType == "SetProperty")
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

        private static string CleanStationName(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = Regex.Replace(raw, @"\s+(Platform|Bahnsteig|Bstg|Pl|Track|Gleis|Siding|Sidings|Stabling|Passing\s+Loop|Loop|Bay|Abst\.?|Abstellgleis|Abstellgruppe|Abstellbahnhof|Abstellbf|Nebengleis|Ladegleis|Ausziehgleis|Loading)\b.*$", "", RegexOptions.IgnoreCase).Trim();
            s = Regex.Replace(s, @"\s+\d+[A-Za-z]?(?:[\-/]\d+[A-Za-z]?)?$", "").Trim();
            return string.IsNullOrEmpty(s) ? raw.Trim() : s;
        }

        private static string StripPortalMarker(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = Regex.Replace(raw, @"^\s*portal\s*[-:\u2013\u2014]?\s*", "", RegexOptions.IgnoreCase);
            s = Regex.Replace(s, @"\s*[-:\u2013\u2014]?\s*portal\s*$", "", RegexOptions.IgnoreCase).Trim();
            if (string.IsNullOrEmpty(s) || string.Equals(s, "none", StringComparison.OrdinalIgnoreCase)) return "";
            return s;
        }

        private static bool IsPortalStop(string name)
        {
            if (string.IsNullOrEmpty(name)) return true;
            string low = name.ToLowerInvariant();
            return low.StartsWith("portal") || low.Contains(" portal") || low.Contains("portal -") || low == "none";
        }

        private static string NormStopCmp(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = Regex.Replace(raw, @"([a-zäöüß])([A-ZÄÖÜ])", "$1 $2");
            s = Regex.Replace(s, @"\(.*?\)", " ");
            s = CleanStationName(s).ToLowerInvariant()
                .Replace("ä", "a").Replace("ö", "o").Replace("ü", "u").Replace("ß", "ss")
                .Replace("ae", "a").Replace("oe", "o").Replace("ue", "u");
            s = Regex.Replace(s, @"\b(bf|bhf|hbf|hauptbahnhof|hp|pbf|gbf|hgbf|rbf|vbf)\b", " ");
            return Regex.Replace(s, @"[^a-z0-9]+", "");
        }

        private static bool StopsContainNorm(List<PakExtractedStop> stops, string norm, int startIdx)
        {
            if (stops == null || string.IsNullOrEmpty(norm) || norm.Length < 4) return false;
            for (int i = Math.Max(0, startIdx); i < stops.Count; i++)
            {
                string rawSt = !string.IsNullOrEmpty(stops[i].station) ? stops[i].station : stops[i].name;
                string sn = NormStopCmp(rawSt);
                if (string.IsNullOrEmpty(sn)) sn = NormStopCmp(stops[i].name);
                if (string.IsNullOrEmpty(sn)) continue;
                if (string.Equals(sn, norm, StringComparison.Ordinal)) return true;
                int minLen = Math.Min(sn.Length, norm.Length);
                if (minLen >= 5 && (sn.Contains(norm) || norm.Contains(sn))) return true;
            }
            return false;
        }

        private static PakExtractedStop ReadInstruction(BinaryReader br, string[] names)
        {
            PakExtractedStop st = new PakExtractedStop { name = "", station = "", arr = "", dep = "", door = "", kind = "" };
            string pn, pt, sn, it; int sz; bool bv;
            long arrTicks = 0, depTicks = 0;
            while (ReadPropertyTag(br, names, out pn, out pt, out sz, out sn, out it, out bv))
            {
                long valStart = br.BaseStream.Position;
                long valEnd = valStart + sz;
                if (valEnd > br.BaseStream.Length || sz < 0) break;

                if (pn == "InstructionType" && pt == "EnumProperty")
                {
                    st.kind = ReadFName(br, names);
                }
                else if (pn == "Destination" && pt == "StructProperty" && sn == "RouteLocation")
                {
                    string dpn, dpt, dsn, dit; int dsz; bool dbv;
                    while (ReadPropertyTag(br, names, out dpn, out dpt, out dsz, out dsn, out dit, out dbv))
                    {
                        long dvStart = br.BaseStream.Position;
                        if (dvStart + dsz > valEnd || dsz < 0) break;
                        if (dpn == "Name" && dpt == "NameProperty")
                        {
                            st.name = ReadFName(br, names);
                        }
                        br.BaseStream.Position = dvStart + dsz;
                    }
                }
                else if (pn == "DestinationDisplayName" && pt == "TextProperty")
                {
                    string disp = ReadFText(br, valEnd);
                    if (!string.IsNullOrEmpty(disp) && string.IsNullOrEmpty(st.station)) st.station = disp;
                }
                else if (pn == "SimulatedArrivalTime" && pt == "StructProperty" && sn == "Timespan" && sz >= 8)
                {
                    arrTicks = br.ReadInt64();
                }
                else if (pn == "SimulatedCompletionTime" && pt == "StructProperty" && sn == "Timespan" && sz >= 8)
                {
                    depTicks = br.ReadInt64();
                }
                else if ((pn == "PickupSide" || pn == "TargetPlatformFlags") && (pt == "EnumProperty" || pt == "ByteProperty"))
                {
                    string sVal = ReadFName(br, names).ToLowerInvariant();
                    if (sVal.Contains("left")) st.door = "left";
                    else if (sVal.Contains("right")) st.door = "right";
                }
                br.BaseStream.Position = valEnd;
            }
            st.arr = FormatTicksHHMM(arrTicks);
            st.dep = FormatTicksHHMM(depTicks);
            if (string.IsNullOrEmpty(st.station) && !string.IsNullOrEmpty(st.name))
            {
                st.station = CleanStationName(st.name);
            }
            return st;
        }

        private static PakExtractedService ReadService(BinaryReader br, string[] names, out bool? playerDrivableFlag, out bool usedPortalBoundary)
        {
            PakExtractedService svc = new PakExtractedService
            {
                id = "", name = "", title = "", serviceClass = "",
                startPoint = "", endPoint = "", startTime = "",
                stops = new List<PakExtractedStop>()
            };
            playerDrivableFlag = null;
            usedPortalBoundary = false;
            string pn, pt, sn, it; int sz; bool bv;
            long startTicks = 0;

            while (ReadPropertyTag(br, names, out pn, out pt, out sz, out sn, out it, out bv))
            {
                long valStart = br.BaseStream.Position;
                long valEnd = valStart + sz;
                if (valEnd > br.BaseStream.Length || sz < 0) break;

                if (pn == "Name" && pt == "NameProperty")
                {
                    svc.id = ReadFName(br, names);
                }
                else if ((pn == "FriendlyName" || pn == "ServiceName") && pt == "TextProperty")
                {
                    string t = ReadFText(br, valEnd);
                    if (!string.IsNullOrEmpty(t)) svc.title = t;
                }
                else if (pn == "ServiceNumber" && pt == "StrProperty")
                {
                    svc.name = ReadFStr(br);
                }
                else if (pn == "bIsPlayerDrivable" && pt == "BoolProperty")
                {
                    playerDrivableFlag = bv;
                }
                else if (pn == "MapPointA" && pt == "StrProperty")
                {
                    svc.startPoint = ReadFStr(br);
                }
                else if (pn == "MapPointB" && pt == "StrProperty")
                {
                    svc.endPoint = ReadFStr(br);
                }
                else if ((pn == "StartTime" || pn == "SimulatedStartTime") && pt == "StructProperty" && sn == "Timespan" && sz >= 8)
                {
                    long t = br.ReadInt64();
                    if (t > 0 && (startTicks == 0 || pn == "SimulatedStartTime")) startTicks = t;
                }
                else if (pn == "ServiceClass" && pt == "EnumProperty")
                {
                    svc.serviceClass = ReadFName(br, names);
                }
                else if (pn == "Instructions" && pt == "ArrayProperty" && it == "StructProperty")
                {
                    int count = br.ReadInt32();
                    string ipn, ipt, isn, iit; int isz; bool ibv;
                    if (count > 0 && count < 2000 && ReadPropertyTag(br, names, out ipn, out ipt, out isz, out isn, out iit, out ibv))
                    {
                        for (int i = 0; i < count; i++)
                        {
                            PakExtractedStop st = ReadInstruction(br, names);
                            bool isNoneLoc = string.IsNullOrEmpty(st.name) || st.name == "None";
                            if (isNoneLoc && st.kind.Contains("LoadUnload"))
                            {
                                if (svc.stops.Count > 0)
                                {
                                    PakExtractedStop prev = svc.stops[svc.stops.Count - 1];
                                    if (string.IsNullOrEmpty(prev.arr)) prev.arr = st.arr;
                                    if (!string.IsNullOrEmpty(st.dep)) prev.dep = st.dep;
                                    if (string.IsNullOrEmpty(prev.door)) prev.door = st.door;
                                    prev.kind = st.kind;
                                }
                                else
                                {
                                    svc.stops.Add(st);
                                }
                            }
                            else if (!isNoneLoc && (st.kind.Contains("LoadUnload") || st.kind.Contains("GoTo") || st.kind.Contains("StopAt") || st.kind.Contains("GoVia") || st.kind.Contains("Wait") || st.kind.Contains("Portal") || !string.IsNullOrEmpty(st.arr) || !string.IsNullOrEmpty(st.dep)))
                            {
                                if (svc.stops.Count > 0 && svc.stops[svc.stops.Count - 1].name == st.name)
                                {
                                    PakExtractedStop prev = svc.stops[svc.stops.Count - 1];
                                    if (string.IsNullOrEmpty(prev.arr)) prev.arr = st.arr;
                                    if (!string.IsNullOrEmpty(st.dep)) prev.dep = st.dep;
                                    if (string.IsNullOrEmpty(prev.door)) prev.door = st.door;
                                    if (st.kind.Contains("LoadUnload")) prev.kind = st.kind;
                                }
                                else
                                {
                                    svc.stops.Add(st);
                                }
                            }
                        }
                    }
                }
                br.BaseStream.Position = valEnd;
            }

            svc.startTime = FormatTicksHHMM(startTicks);
            if (svc.stops.Count > 0 && (svc.stops[0].name == "None" || string.IsNullOrEmpty(svc.stops[0].name)) && !string.IsNullOrEmpty(svc.startPoint))
            {
                string spNorm0 = NormStopCmp(svc.startPoint);
                bool spInRest = svc.stops.Count >= 2 && !string.IsNullOrEmpty(spNorm0) && StopsContainNorm(svc.stops, spNorm0, 1);
                if (!spInRest || IsPortalStop(svc.startPoint))
                {
                    svc.stops[0].name = svc.startPoint;
                    svc.stops[0].station = CleanStationName(svc.startPoint);
                }
                else
                {
                    string epNorm0 = NormStopCmp(svc.endPoint);
                    if (!string.IsNullOrEmpty(svc.endPoint) && !IsPortalStop(svc.endPoint) && !StopsContainNorm(svc.stops, epNorm0, 1))
                    {
                        svc.stops[0].name = svc.endPoint;
                        svc.stops[0].station = CleanStationName(svc.endPoint);
                    }
                }
            }
            // Strip empty / "None" stops unconditionally
            List<PakExtractedStop> nonEmptyStops = new List<PakExtractedStop>();
            foreach (PakExtractedStop st in svc.stops)
            {
                if (!string.IsNullOrEmpty(st.name) && !string.Equals(st.name, "None", StringComparison.OrdinalIgnoreCase))
                {
                    nonEmptyStops.Add(st);
                }
            }
            svc.stops = nonEmptyStops;

            // Strip pure off-map Portal entries unconditionally; track whether a portal was stripped
            bool hadPortalInStops = false;
            List<PakExtractedStop> realStops = new List<PakExtractedStop>();
            foreach (PakExtractedStop st in svc.stops)
            {
                if (IsPortalStop(st.name) || IsPortalStop(st.station))
                {
                    hadPortalInStops = true;
                }
                else
                {
                    realStops.Add(st);
                }
            }
            svc.stops = realStops;

            if (!string.IsNullOrEmpty(svc.startPoint) && !IsPortalStop(svc.startPoint))
            {
                string startNorm = NormStopCmp(svc.startPoint);
                if (svc.stops.Count == 0 || (startNorm.Length >= 4 && !StopsContainNorm(svc.stops, startNorm, 0)))
                {
                    svc.stops.Insert(0, new PakExtractedStop
                    {
                        name = svc.startPoint,
                        station = CleanStationName(svc.startPoint),
                        arr = svc.startTime,
                        dep = svc.startTime,
                        door = "",
                        kind = "Start"
                    });
                }
            }

            // Only append MapPointB when fewer than 2 real timetable stops exist (never tack stale UI pins onto complete services)
            if (svc.stops.Count < 2 && !string.IsNullOrEmpty(svc.endPoint) && !IsPortalStop(svc.endPoint))
            {
                string endNorm = NormStopCmp(svc.endPoint);
                if (svc.stops.Count == 0 || (endNorm.Length >= 4 && !StopsContainNorm(svc.stops, endNorm, 0)))
                {
                    svc.stops.Add(new PakExtractedStop
                    {
                        name = svc.endPoint,
                        station = CleanStationName(svc.endPoint),
                        arr = "",
                        dep = "",
                        door = "",
                        kind = "End"
                    });
                }
            }

            if (svc.stops.Count == 1 && playerDrivableFlag == true)
            {
                string singleNorm = (svc.stops[0].station ?? svc.stops[0].name ?? "").ToLowerInvariant().Replace(" ", "");
                string spCand = StripPortalMarker(svc.startPoint);
                string spNorm = spCand.ToLowerInvariant().Replace(" ", "");
                if (spNorm.Length >= 4 && !singleNorm.Contains(spNorm) && !spNorm.Contains(singleNorm))
                {
                    svc.stops.Insert(0, new PakExtractedStop
                    {
                        name = spCand,
                        station = CleanStationName(spCand),
                        arr = svc.startTime,
                        dep = svc.startTime,
                        door = "",
                        kind = "Start"
                    });
                    usedPortalBoundary = true;
                }
                else
                {
                    string epCand = StripPortalMarker(svc.endPoint);
                    string epNorm = epCand.ToLowerInvariant().Replace(" ", "");
                    if (epNorm.Length >= 4 && !singleNorm.Contains(epNorm) && !epNorm.Contains(singleNorm))
                    {
                        svc.stops.Add(new PakExtractedStop
                        {
                            name = epCand,
                            station = CleanStationName(epCand),
                            arr = "",
                            dep = "",
                            door = "",
                            kind = "End"
                        });
                        usedPortalBoundary = true;
                    }
                }
            }
            if (hadPortalInStops && svc.stops.Count <= 1)
            {
                usedPortalBoundary = true;
            }

            // Prefer exact TSW service ID (e.g. "KGAG-42218" / "RJ-72") if ServiceNumber is empty
            if (string.IsNullOrEmpty(svc.name))
            {
                svc.name = !string.IsNullOrEmpty(svc.id) ? svc.id : svc.title;
            }
            return svc;
        }

        private static List<PakExtractedService> ParseTimetableAsset(byte[] uasset, byte[] uexp)
        {
            List<PakExtractedService> result = new List<PakExtractedService>();
            if (uasset == null || uexp == null || uasset.Length < 64 || uexp.Length < 64) return result;
            if (BitConverter.ToUInt32(uasset, 0) != 0x9E2A83C1u) return result;

            string[] names;
            using (MemoryStream ams = new MemoryStream(uasset))
            using (BinaryReader abr = new BinaryReader(ams))
            {
                abr.ReadBytes(20);
                int cc = abr.ReadInt32();
                if (cc < 0 || cc > 5000) return result;
                abr.ReadBytes(cc * 20);
                abr.ReadInt32(); // totalHeaderSize
                ReadFStr(abr); // folder
                abr.ReadUInt32(); // pkgFlags
                int nameCnt = abr.ReadInt32();
                int nameOff = abr.ReadInt32();
                if (nameCnt <= 0 || nameCnt > 200000 || nameOff <= 0 || nameOff >= uasset.Length) return result;
                ams.Seek(nameOff, SeekOrigin.Begin);
                names = new string[nameCnt];
                for (int i = 0; i < nameCnt; i++)
                {
                    names[i] = ReadFStr(abr);
                    abr.ReadUInt32();
                }
            }

            int idxServices = Array.IndexOf(names, "Services");
            int idxArrayProp = Array.IndexOf(names, "ArrayProperty");
            if (idxServices < 0 || idxArrayProp < 0) return result;
            bool hasDrivablePropInAsset = Array.IndexOf(names, "bIsPlayerDrivable") >= 0;
            Regex aiOnlyRx = new Regex(@"(?:^|[_\s\-])AI(?:[_\s\-]|$|Only|Service|Traffic)|Portal\s+to\s+Portal", RegexOptions.IgnoreCase);

            for (int pos = 0; pos <= uexp.Length - 32; pos++)
            {
                if (BitConverter.ToInt32(uexp, pos) == idxServices &&
                    BitConverter.ToInt32(uexp, pos + 4) == 0 &&
                    BitConverter.ToInt32(uexp, pos + 8) == idxArrayProp &&
                    BitConverter.ToInt32(uexp, pos + 12) == 0)
                {
                    try
                    {
                        using (MemoryStream ms = new MemoryStream(uexp))
                        using (BinaryReader br = new BinaryReader(ms))
                        {
                            ms.Seek(pos, SeekOrigin.Begin);
                            string pn, pt, sn, it; int sz; bool bv;
                            if (ReadPropertyTag(br, names, out pn, out pt, out sz, out sn, out it, out bv) && it == "StructProperty")
                            {
                                int count = br.ReadInt32();
                                string ipn, ipt, isn, iit; int isz; bool ibv;
                                if (count > 0 && count < 6000 && ReadPropertyTag(br, names, out ipn, out ipt, out isz, out isn, out iit, out ibv) && isn == "RouteTimetableServiceDefinition")
                                {
                                    List<PakExtractedService> batchAll = new List<PakExtractedService>();
                                    List<PakExtractedService> batchDrivable = new List<PakExtractedService>();
                                    bool anyExplicitDrivable = false;
                                    for (int i = 0; i < count; i++)
                                    {
                                        bool? drvFlag;
                                        bool usedPortalBoundary;
                                        PakExtractedService svc = ReadService(br, names, out drvFlag, out usedPortalBoundary);
                                        if (drvFlag.HasValue) anyExplicitDrivable = true;
                                        if (string.IsNullOrEmpty(svc.name) || svc.stops.Count == 0) continue;
                                        if (aiOnlyRx.IsMatch(svc.id ?? "") || aiOnlyRx.IsMatch(svc.name ?? "") || aiOnlyRx.IsMatch(svc.title ?? "")) continue;
                                        if (usedPortalBoundary && drvFlag != true) continue;

                                        bool isFrtSvc = (svc.serviceClass ?? "").IndexOf("Freight", StringComparison.OrdinalIgnoreCase) >= 0;
                                        bool oneStopAllowed = (svc.stops.Count == 1)
                                            && (drvFlag == true || (!hasDrivablePropInAsset && drvFlag != false))
                                            && (isFrtSvc || Regex.IsMatch(svc.name, @"\d"));
                                        if (svc.stops.Count >= 2 || oneStopAllowed)
                                        {
                                            batchAll.Add(svc);
                                            if (drvFlag == true) batchDrivable.Add(svc);
                                        }
                                    }
                                    result.AddRange((hasDrivablePropInAsset || anyExplicitDrivable) ? batchDrivable : batchAll);
                                    pos = (int)br.BaseStream.Position - 1;
                                }
                            }
                        }
                    }
                    catch { }
                }
            }
            return result;
        }

        private static byte[] ExtractPakEntry(FileStream fs, BinaryReader br, byte[] encBuf, int encOffset, string[] compNames)
        {
            using (MemoryStream ems = new MemoryStream(encBuf))
            using (BinaryReader ebr = new BinaryReader(ems))
            {
                ems.Seek(encOffset, SeekOrigin.Begin);
                uint flags = ebr.ReadUInt32();
                uint compMethod = (flags >> 23) & 0x3F;
                bool isOffset32 = ((flags >> 31) & 1) != 0;
                bool isUncomp32 = ((flags >> 30) & 1) != 0;
                bool isSize32 = ((flags >> 29) & 1) != 0;
                bool isEncrypted = ((flags >> 22) & 1) != 0;
                if (isEncrypted) return null;

                long offset = isOffset32 ? (long)ebr.ReadUInt32() : ebr.ReadInt64();
                long uncompSize = isUncomp32 ? (long)ebr.ReadUInt32() : ebr.ReadInt64();
                if (uncompSize <= 0 || uncompSize > 90 * 1024 * 1024) return null;

                fs.Seek(offset, SeekOrigin.Begin);
                br.ReadInt64(); // dummy offset
                br.ReadInt64(); // compSize
                long hUncomp = br.ReadInt64();
                int hCompMethod = br.ReadInt32();
                br.ReadBytes(20); // sha1
                List<long[]> blocks = new List<long[]>();
                if (hCompMethod != 0)
                {
                    int bCnt = br.ReadInt32();
                    if (bCnt <= 0 || bCnt > 20000) return null;
                    for (int i = 0; i < bCnt; i++)
                    {
                        long s = br.ReadInt64();
                        long e = br.ReadInt64();
                        blocks.Add(new long[] { s, e });
                    }
                }
                byte hFlags = br.ReadByte();
                if ((hFlags & 1) != 0) return null; // encrypted entry
                br.ReadUInt32(); // blockSize

                if (hCompMethod == 0)
                {
                    return br.ReadBytes((int)hUncomp);
                }

                // Only standard Zlib (built-in .NET DeflateStream)
                string mName = (hCompMethod >= 1 && hCompMethod <= compNames.Length) ? compNames[hCompMethod - 1] : "";
                if (!mName.Equals("Zlib", StringComparison.OrdinalIgnoreCase)) return null;

                using (MemoryStream outMs = new MemoryStream((int)hUncomp))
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
                    return outMs.ToArray();
                }
            }
        }

        public static string DetectTswDir()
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
                                // ...\Train Sim World 7\WindowsNoEditor\TS2Prototype\Binaries\Win64\TrainSimWorld.exe
                                DirectoryInfo d = new DirectoryInfo(Path.GetDirectoryName(exe));
                                while (d != null && !Directory.Exists(Path.Combine(d.FullName, "WindowsNoEditor\\TS2Prototype\\Content\\DLC")))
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

        public static string ResolvePakDir(string explicitDir)
        {
            string root;
            return ResolveDlcDir(explicitDir, out root);
        }

        private static string NormalizeKey(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return Regex.Replace(s.ToLowerInvariant(), @"[^a-z0-9]+", "");
        }

        public static Dictionary<string, object> ExtractSinglePakTimetable(string pakPath, string outputServicesDir)
        {
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["ok"] = false;
            if (string.IsNullOrEmpty(pakPath) || !File.Exists(pakPath))
            {
                result["error"] = "PAK-Datei nicht gefunden.";
                return result;
            }

            string pakName = Path.GetFileName(pakPath);
            JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
            UTF8Encoding utf8 = new UTF8Encoding(false);

            try
            {
                using (FileStream fs = OpenPakRead(pakPath))
                using (BinaryReader br = new BinaryReader(fs))
                {
                    if (fs.Length < 256)
                    {
                        result["error"] = "PAK zu klein.";
                        return result;
                    }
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
                    if (magicPos < 1)
                    {
                        result["error"] = "Kein gültiger UE4-PAK-Footer.";
                        return result;
                    }
                    if (tail[magicPos - 1] != 0)
                    {
                        result["error"] = "PAK-Index ist verschlüsselt.";
                        return result;
                    }

                    int ver = BitConverter.ToInt32(tail, magicPos + 4);
                    if (ver < 10 || ver > 11)
                    {
                        result["error"] = "Nicht unterstützte PAK-Version: " + ver;
                        return result;
                    }
                    long idxOff = BitConverter.ToInt64(tail, magicPos + 8);
                    long idxSz = BitConverter.ToInt64(tail, magicPos + 16);
                    if (idxOff <= 0 || idxSz <= 0 || idxOff + idxSz > fs.Length)
                    {
                        result["error"] = "Ungültiger PAK-Index-Offset.";
                        return result;
                    }

                    string[] compNames = new string[5];
                    for (int c = 0; c < 5; c++)
                    {
                        int cOff = magicPos + 44 + c * 32;
                        if (cOff + 32 <= tail.Length)
                        {
                            compNames[c] = Encoding.ASCII.GetString(tail, cOff, 32).Trim('\0');
                        }
                        else compNames[c] = "";
                    }

                    fs.Seek(idxOff, SeekOrigin.Begin);
                    ReadFStr(br); // mount
                    br.ReadInt32(); // entryCount
                    br.ReadUInt64(); // pathHashSeed
                    if (br.ReadInt32() != 0) { br.ReadInt64(); br.ReadInt64(); br.ReadBytes(20); }
                    long fdOff = 0, fdSz = 0;
                    if (br.ReadInt32() != 0)
                    {
                        fdOff = br.ReadInt64();
                        fdSz = br.ReadInt64();
                        br.ReadBytes(20);
                    }
                    int encSize = br.ReadInt32();
                    if (fdOff <= 0 || fdSz <= 0 || encSize <= 0 || encSize > 64 * 1024 * 1024)
                    {
                        result["error"] = "Ungültiger PAK-Directory-Index.";
                        return result;
                    }
                    byte[] encBuf = br.ReadBytes(encSize);

                    fs.Seek(fdOff, SeekOrigin.Begin);
                    byte[] fdBuf = br.ReadBytes((int)fdSz);

                    Dictionary<string, int> uassets = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                    Dictionary<string, int> testUassets = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                    Dictionary<string, int> uexps = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

                    using (MemoryStream fdMs = new MemoryStream(fdBuf))
                    using (BinaryReader fdBr = new BinaryReader(fdMs))
                    {
                        int dirCnt = fdBr.ReadInt32();
                        for (int d = 0; d < dirCnt; d++)
                        {
                            string dName = ReadFStr(fdBr);
                            int fCnt = fdBr.ReadInt32();
                            bool isTimetableDir = Regex.IsMatch(dName, @"/Timetable[^/]*/", RegexOptions.IgnoreCase) &&
                                                  dName.IndexOf("/FRM", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                  dName.IndexOf("DataTrack", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                  dName.IndexOf("Scenario", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                  dName.IndexOf("Formation", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                  dName.IndexOf("Consist", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                  dName.IndexOf("TestTimetable", StringComparison.OrdinalIgnoreCase) < 0;
                            bool isServiceModeDir = dName.IndexOf("/Scenarios/ServiceMode/", StringComparison.OrdinalIgnoreCase) >= 0 &&
                                                    dName.IndexOf("/FRM", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                    dName.IndexOf("DataTrack", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                    dName.IndexOf("Formation", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                    dName.IndexOf("Consist", StringComparison.OrdinalIgnoreCase) < 0 &&
                                                    dName.IndexOf("TestTimetable", StringComparison.OrdinalIgnoreCase) < 0;
                            bool isTtDir = isTimetableDir || isServiceModeDir;
                            bool isDirectTtFolder = (isTimetableDir && Regex.IsMatch(dName, @"/Timetable[^/]*/$", RegexOptions.IgnoreCase)) ||
                                                    (isServiceModeDir && dName.EndsWith("/Scenarios/ServiceMode/", StringComparison.OrdinalIgnoreCase));
                            bool isDirectTtSubfolder = isTimetableDir && Regex.IsMatch(dName, @"/Timetable[^/]*/[^/]+/$", RegexOptions.IgnoreCase);
                            string directSubfolderName = "";
                            if (isDirectTtSubfolder)
                            {
                                string dTrim = dName.TrimEnd('/');
                                int lastSlash = dTrim.LastIndexOf('/');
                                directSubfolderName = lastSlash >= 0 ? dTrim.Substring(lastSlash + 1) : dTrim;
                            }

                            for (int k = 0; k < fCnt; k++)
                            {
                                string fName = ReadFStr(fdBr);
                                int encOff = fdBr.ReadInt32();
                                if (!isTtDir) continue;
                                string fBase = Path.GetFileNameWithoutExtension(fName);
                                bool matchesSubfolderName = isDirectTtSubfolder &&
                                                            !string.IsNullOrEmpty(directSubfolderName) &&
                                                            string.Equals(fBase, directSubfolderName, StringComparison.OrdinalIgnoreCase);
                                bool isTtName = isDirectTtFolder
                                    || matchesSubfolderName
                                    || fName.IndexOf("Timetable", StringComparison.OrdinalIgnoreCase) >= 0
                                    || fName.IndexOf("_TT", StringComparison.OrdinalIgnoreCase) >= 0
                                    || fName.IndexOf("-TT", StringComparison.OrdinalIgnoreCase) >= 0
                                    || fName.StartsWith("TT_", StringComparison.OrdinalIgnoreCase)
                                    || fName.IndexOf("TT_", StringComparison.OrdinalIgnoreCase) >= 0;
                                if (!isTtName) continue;
                                if (fName.IndexOf("DataTrack", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                                if (fName.IndexOf("Layer", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                                if (fName.IndexOf("Formation", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                                if (fName.IndexOf("Consist", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                                if (fName.StartsWith("GEN8_", StringComparison.OrdinalIgnoreCase)) continue;

                                string baseFull = dName + fBase;
                                if (fName.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase))
                                {
                                    if (fName.IndexOf("Test", StringComparison.OrdinalIgnoreCase) >= 0) testUassets[baseFull] = encOff;
                                    else uassets[baseFull] = encOff;
                                }
                                else if (fName.EndsWith(".uexp", StringComparison.OrdinalIgnoreCase)) uexps[baseFull] = encOff;
                            }
                        }
                    }

                    if (uassets.Count == 0 && testUassets.Count == 0)
                    {
                        result["error"] = "Kein Fahrplan-Asset in dieser PAK gefunden.";
                        return result;
                    }

                    List<PakExtractedService> pakServices = new List<PakExtractedService>();
                    string primaryTtName = "";
                    foreach (KeyValuePair<string, int> kv in uassets)
                    {
                        int uexpOff;
                        if (!uexps.TryGetValue(kv.Key, out uexpOff)) continue;
                        byte[] ua = ExtractPakEntry(fs, br, encBuf, kv.Value, compNames);
                        byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                        if (ua == null || ue == null) continue;
                        List<PakExtractedService> parsed = ParseTimetableAsset(ua, ue);
                        if (parsed.Count > 0)
                        {
                            if (string.IsNullOrEmpty(primaryTtName)) primaryTtName = Path.GetFileName(kv.Key);
                            pakServices.AddRange(parsed);
                        }
                    }

                    if (pakServices.Count == 0 && testUassets.Count > 0)
                    {
                        foreach (KeyValuePair<string, int> kv in testUassets)
                        {
                            int uexpOff;
                            if (!uexps.TryGetValue(kv.Key, out uexpOff)) continue;
                            byte[] ua = ExtractPakEntry(fs, br, encBuf, kv.Value, compNames);
                            byte[] ue = ExtractPakEntry(fs, br, encBuf, uexpOff, compNames);
                            if (ua == null || ue == null) continue;
                            List<PakExtractedService> parsed = ParseTimetableAsset(ua, ue);
                            if (parsed.Count > 0)
                            {
                                if (string.IsNullOrEmpty(primaryTtName)) primaryTtName = Path.GetFileName(kv.Key);
                                pakServices.AddRange(parsed);
                            }
                        }
                    }

                    if (pakServices.Count == 0)
                    {
                        result["error"] = "Fahrplan-Asset enthält keine auswertbaren Dienste.";
                        return result;
                    }

                    string rawKey = Path.GetFileNameWithoutExtension(pakName);
                    rawKey = Regex.Replace(rawKey, @"^TS2Prototype-WindowsNoEditor-", "", RegexOptions.IgnoreCase);
                    string routeKey = NormalizeKey(rawKey);
                    if (string.IsNullOrEmpty(routeKey)) routeKey = NormalizeKey(primaryTtName);

                    int passCnt = 0, frtCnt = 0;
                    List<Dictionary<string, object>> outList = new List<Dictionary<string, object>>(pakServices.Count);
                    foreach (PakExtractedService s in pakServices)
                    {
                        bool isFrt = (s.serviceClass ?? "").IndexOf("Freight", StringComparison.OrdinalIgnoreCase) >= 0;
                        if (isFrt) frtCnt++; else passCnt++;

                        List<Dictionary<string, object>> stList = new List<Dictionary<string, object>>(s.stops.Count);
                        foreach (PakExtractedStop st in s.stops)
                        {
                            stList.Add(new Dictionary<string, object>
                            {
                                { "name", st.name ?? "" },
                                { "station", st.station ?? "" },
                                { "arr", st.arr ?? "" },
                                { "dep", st.dep ?? "" },
                                { "door", st.door ?? "" }
                            });
                        }
                        outList.Add(new Dictionary<string, object>
                        {
                            { "id", s.id ?? "" },
                            { "name", s.name ?? "" },
                            { "title", s.title ?? "" },
                            { "serviceClass", isFrt ? "freight" : "passenger" },
                            { "startPoint", s.startPoint ?? "" },
                            { "endPoint", s.endPoint ?? "" },
                            { "stops", stList }
                        });
                    }

                    string outFileName = "local-" + routeKey + ".json";
                    Dictionary<string, object> payload = new Dictionary<string, object>
                    {
                        { "source", "local-tsw-pak" },
                        { "key", routeKey },
                        { "pakFile", pakName },
                        { "timetableAsset", primaryTtName },
                        { "serviceCount", outList.Count },
                        { "services", outList }
                    };
                    if (!string.IsNullOrEmpty(outputServicesDir))
                    {
                        Directory.CreateDirectory(outputServicesDir);
                        string outPath = Path.Combine(outputServicesDir, outFileName);
                        File.WriteAllText(outPath, json.Serialize(payload), utf8);
                    }

                    result["ok"] = true;
                    result["key"] = routeKey;
                    result["pakFile"] = pakName;
                    result["timetableAsset"] = primaryTtName;
                    result["totalServices"] = outList.Count;
                    result["passengerCount"] = passCnt;
                    result["freightCount"] = frtCnt;
                    result["outputFile"] = outFileName;
                    result["services"] = outList;
                    return result;
                }
            }
            catch (Exception ex)
            {
                result["error"] = ex.Message;
                return result;
            }
        }

        public static PakScanReport ScanAllLocalPaks(string outputServicesDir, string explicitTswDir)
        {
            Stopwatch sw = Stopwatch.StartNew();
            PakScanReport rep = new PakScanReport { ok = false, routes = new List<PakRouteResult>() };

            string tswDir;
            string dlcDir = ResolveDlcDir(explicitTswDir, out tswDir);
            rep.tswDir = !string.IsNullOrEmpty(tswDir) ? tswDir : (explicitTswDir ?? "");
            if (string.IsNullOrEmpty(dlcDir))
            {
                rep.error = !string.IsNullOrWhiteSpace(explicitTswDir)
                    ? ("PAK-Ordner nicht gefunden oder enthält keine .pak-Dateien: " + explicitTswDir)
                    : "Train Sim World Installationsordner nicht gefunden.";
                return rep;
            }

            Directory.CreateDirectory(outputServicesDir);
            JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
            UTF8Encoding utf8 = new UTF8Encoding(false);

            string[] paks = FindPakFiles(dlcDir);

            Dictionary<string, object> localIndex = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);

            foreach (string pakPath in paks)
            {
                long pakLen;
                long pakTicks;
                if (!TryGetPakFileMeta(pakPath, out pakLen, out pakTicks) || pakLen < 10L * 1024L * 1024L) continue;
                rep.paksScanned++;

                Dictionary<string, object> one = ExtractSinglePakTimetable(pakPath, outputServicesDir);
                if (one == null || !Convert.ToBoolean(one["ok"])) continue;

                string routeKey = Convert.ToString(one["key"]);
                string pakName = Convert.ToString(one["pakFile"]);
                string primaryTtName = Convert.ToString(one["timetableAsset"]);
                string outFileName = Convert.ToString(one["outputFile"]);
                int tot = Convert.ToInt32(one["totalServices"]);
                int passCnt = Convert.ToInt32(one["passengerCount"]);
                int frtCnt = Convert.ToInt32(one["freightCount"]);

                localIndex[routeKey] = outFileName;
                string ttNorm = NormalizeKey(Regex.Replace(primaryTtName, @"Timetable$", "", RegexOptions.IgnoreCase));
                if (!string.IsNullOrEmpty(ttNorm) && !localIndex.ContainsKey(ttNorm)) localIndex[ttNorm] = outFileName;

                rep.routes.Add(new PakRouteResult
                {
                    key = routeKey,
                    pakFile = pakName,
                    timetableAsset = primaryTtName,
                    totalServices = tot,
                    passengerCount = passCnt,
                    freightCount = frtCnt,
                    outputFile = outFileName
                });
                rep.routesExtracted++;
                rep.totalServices += tot;
                rep.passengerServices += passCnt;
                rep.freightServices += frtCnt;
            }

            File.WriteAllText(Path.Combine(outputServicesDir, "_local_index.json"), json.Serialize(localIndex), utf8);
            try
            {
                string parentDir = Path.GetDirectoryName(outputServicesDir);
                string grandParentDir = !string.IsNullOrEmpty(parentDir) ? Path.GetDirectoryName(parentDir) : "";
                string pakRoutesDir = !string.IsNullOrEmpty(grandParentDir) ? Path.Combine(grandParentDir, "pak-routes") : "";
                if (!string.IsNullOrEmpty(pakRoutesDir) && Directory.Exists(pakRoutesDir))
                {
                    BuildSupplementalTimetableMap(outputServicesDir, pakRoutesDir);
                }
            }
            catch { }
            sw.Stop();
            rep.elapsedMs = sw.ElapsedMilliseconds;
            rep.ok = true;
            return rep;
        }

        private static string NormalizeSuppStationKey(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = Regex.Replace(raw, @"\(.*?\)", " ");
            s = Regex.Replace(s, @"\s+(Platform|Bahnsteig|Bstg|Pl\.?|Track|Gleis|Siding|Sidings|Loop|Bay|Stabling)\b.*$", "", RegexOptions.IgnoreCase).Trim();
            s = s.ToLowerInvariant()
                .Replace("ä", "ae").Replace("ö", "oe").Replace("ü", "ue").Replace("ß", "ss")
                .Replace("hauptbahnhof", "hbf");
            s = Regex.Replace(s, @"[^a-z0-9]+", "");
            if (s.Length < 4 || s.StartsWith("portal")) return "";
            return s;
        }

        private static HashSet<string> CollectServiceFileStations(string jsonPath, JavaScriptSerializer json)
        {
            HashSet<string> set = new HashSet<string>(StringComparer.Ordinal);
            try
            {
                string raw = File.ReadAllText(jsonPath, new UTF8Encoding(false));
                Dictionary<string, object> obj = json.Deserialize<Dictionary<string, object>>(raw);
                if (obj == null || !obj.ContainsKey("services")) return set;
                object[] svcs = obj["services"] as object[];
                if (svcs == null)
                {
                    System.Collections.ArrayList al = obj["services"] as System.Collections.ArrayList;
                    if (al != null) svcs = al.ToArray();
                }
                if (svcs == null) return set;
                for (int i = 0; i < svcs.Length; i++)
                {
                    Dictionary<string, object> svc = svcs[i] as Dictionary<string, object>;
                    if (svc == null || !svc.ContainsKey("stops")) continue;
                    object[] stops = svc["stops"] as object[];
                    if (stops == null)
                    {
                        System.Collections.ArrayList sal = svc["stops"] as System.Collections.ArrayList;
                        if (sal != null) stops = sal.ToArray();
                    }
                    if (stops == null) continue;
                    for (int j = 0; j < stops.Length; j++)
                    {
                        Dictionary<string, object> st = stops[j] as Dictionary<string, object>;
                        if (st == null) continue;
                        string n1 = st.ContainsKey("station") ? Convert.ToString(st["station"]) : "";
                        string n2 = st.ContainsKey("name") ? Convert.ToString(st["name"]) : "";
                        string k = NormalizeSuppStationKey(!string.IsNullOrEmpty(n1) ? n1 : n2);
                        if (!string.IsNullOrEmpty(k)) set.Add(k);
                    }
                }
            }
            catch { }
            return set;
        }

        public static Dictionary<string, List<string>> BuildSupplementalTimetableMap(string servicesDir, string pakRoutesDir)
        {
            Dictionary<string, List<string>> map = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(servicesDir) || !Directory.Exists(servicesDir)) return map;

            JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            UTF8Encoding utf8 = new UTF8Encoding(false);

            HashSet<string> primaryRouteKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (!string.IsNullOrEmpty(pakRoutesDir) && Directory.Exists(pakRoutesDir))
            {
                string originsPath = Path.Combine(pakRoutesDir, "_pak_origins.json");
                if (File.Exists(originsPath))
                {
                    try
                    {
                        string oRaw = File.ReadAllText(originsPath, utf8);
                        Dictionary<string, object> oObj = json.Deserialize<Dictionary<string, object>>(oRaw);
                        if (oObj != null && oObj.ContainsKey("entries"))
                        {
                            System.Collections.IEnumerable entries = oObj["entries"] as System.Collections.IEnumerable;
                            if (entries != null)
                            {
                                foreach (object item in entries)
                                {
                                    Dictionary<string, object> ed = item as Dictionary<string, object>;
                                    if (ed != null && ed.ContainsKey("key"))
                                    {
                                        string pk = NormalizeKey(Convert.ToString(ed["key"]));
                                        if (!string.IsNullOrEmpty(pk)) primaryRouteKeys.Add(pk);
                                    }
                                }
                            }
                        }
                    }
                    catch { }
                }
                string[] pakJsons = Directory.GetFiles(pakRoutesDir, "*.json");
                for (int i = 0; i < pakJsons.Length; i++)
                {
                    string fn = Path.GetFileName(pakJsons[i]);
                    if (fn.StartsWith("_")) continue;
                    string pk = NormalizeKey(Path.GetFileNameWithoutExtension(fn));
                    if (!string.IsNullOrEmpty(pk)) primaryRouteKeys.Add(pk);
                }
            }

            string[] localFiles = Directory.GetFiles(servicesDir, "local-*.json");
            Array.Sort(localFiles, StringComparer.OrdinalIgnoreCase);

            Dictionary<string, HashSet<string>> primaryStations = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
            List<KeyValuePair<string, string>> addonFiles = new List<KeyValuePair<string, string>>();

            for (int i = 0; i < localFiles.Length; i++)
            {
                string fp = localFiles[i];
                string fn = Path.GetFileName(fp);
                string baseName = Path.GetFileNameWithoutExtension(fn);
                string rk = NormalizeKey(baseName.StartsWith("local-", StringComparison.OrdinalIgnoreCase) ? baseName.Substring(6) : baseName);
                if (string.IsNullOrEmpty(rk)) continue;

                if (primaryRouteKeys.Contains(rk))
                {
                    HashSet<string> sts = CollectServiceFileStations(fp, json);
                    if (sts.Count > 0) primaryStations[rk] = sts;
                }
                else
                {
                    addonFiles.Add(new KeyValuePair<string, string>(rk, fp));
                }
            }

            for (int i = 0; i < addonFiles.Count; i++)
            {
                string addonPath = addonFiles[i].Value;
                string addonFn = Path.GetFileName(addonPath);
                HashSet<string> aSts = CollectServiceFileStations(addonPath, json);
                if (aSts.Count < 3) continue;

                string bestRoute = null;
                double bestRatio = 0.0;
                int bestHits = 0;

                foreach (KeyValuePair<string, HashSet<string>> kv in primaryStations)
                {
                    HashSet<string> pSts = kv.Value;
                    int hits = 0;
                    foreach (string s in aSts)
                    {
                        if (pSts.Contains(s)) hits++;
                    }
                    if (hits < 3) continue;
                    int denom = Math.Min(aSts.Count, pSts.Count);
                    if (denom <= 0) continue;
                    double ratio = (double)hits / (double)denom;
                    if (ratio >= 0.40 && (ratio > bestRatio + 0.01 || (Math.Abs(ratio - bestRatio) <= 0.01 && hits > bestHits)))
                    {
                        bestRatio = ratio;
                        bestHits = hits;
                        bestRoute = kv.Key;
                    }
                }

                if (!string.IsNullOrEmpty(bestRoute))
                {
                    List<string> list;
                    if (!map.TryGetValue(bestRoute, out list))
                    {
                        list = new List<string>();
                        map[bestRoute] = list;
                    }
                    if (!list.Contains(addonFn)) list.Add(addonFn);
                }
            }

            foreach (KeyValuePair<string, List<string>> kv in map)
            {
                kv.Value.Sort(StringComparer.OrdinalIgnoreCase);
            }

            try
            {
                File.WriteAllText(Path.Combine(servicesDir, "_supplemental_map.json"), json.Serialize(map), utf8);
            }
            catch { }
            return map;
        }
    }
}
