using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace XeneonHud
{
    public class GeoTrackPoint
    {
        public long tsMs;
        public double lat;
        public double lon;
        public double hdg;
        public double spd;
        public double km;
        public double odo;
        public string dir;
    }

    public class MergedTrackNode
    {
        public double km;
        public double lat;
        public double lon;
        public double hdg;
        public int samples;
    }

    public class SignalAnchor
    {
        public string id;
        public string kind;       // signal | station
        public string tag;        // Esig | Asig | Zsig | Bk | Sbk | Bf | Bbf | Hp
        public string label;
        public string refCode;
        public string dir;        // asc | desc | ""
        public double km;
        public double ormLat;
        public double ormLon;
        public double tswLat;
        public double tswLon;
        public double dLat;
        public double dLon;
        public double shiftM;
        public double confidence; // 1.0 primary signal, 0.6 station fallback, 0.1 outlier
        public int samples;
        public string source;
        public string variantId;
    }

    public class TrackVariant
    {
        public string variantId;
        public string direction;  // asc | desc | ""
        public double minKm;
        public double maxKm;
        public int samples;
        public List<MergedTrackNode> nodes;
    }

    public class PrunedEntryRecord
    {
        public string entryKey;
        public string kind;
        public string tag;
        public string dir;
        public double km;
        public double ormLat;
        public double ormLon;
        public bool hiddenInTsw;
        public bool verified;
        public string updatedAt;
    }

    public class VerifiedTswEntry
    {
        public string id;
        public string kind;
        public string tag;
        public string label;
        public string detail;
        public string dir;
        public double km;
        public double lat;
        public double lon;
        public double vmax;
        public string refCode;
        public string variantId;
    }

    public class GpsSessionRecord
    {
        public string sessionId;
        public string startedAt;
        public string updatedAt;
        public string direction;
        public string loco;
        public string service;
        public double minKm;
        public double maxKm;
        public double maxSpeedKmh;
        public int pointCount;
        public bool interrupted;
        public GeoTrackPoint lastPoint;
        public List<GeoTrackPoint> points;
    }

    public class SpeedChangeSpec
    {
        public double distM;
        public double vmax;
        public bool isLa;
        public bool isZs3;
        public string label;
    }

    public class DrivenKmInterval
    {
        public double minKm;
        public double maxKm;
        public string dir;
        public int nodeCount;
    }

    public class ObservedPruneItem
    {
        public string kind;
        public string tag;
        public string dir;
        public double km;
        public double lat;
        public double lon;
        public double vmax;
    }

    public class PruneEntrySpec
    {
        public int index;
        public string kind;
        public string tag;
        public string label;
        public string dir;
        public double km;
        public double lat;
        public double lon;
        public double vmax;
        public bool alreadyVerified;
        public bool currentlyHidden;
    }

    public class PruneEntryDecision
    {
        public int index;
        public bool eligible;
        public bool inDrivenCoverage;
        public bool matchedTsw;
        public bool hiddenInTsw;
        public bool verified;
        public bool changed;
        public double lateralDistM;
        public string reason;
    }

    public class ManualElementEdit
    {
        public string editId;
        public string op;          // add | edit | delete | restore | add_deleted
        public string targetKey;
        public double origKm;
        public double origOrmLat;
        public double origOrmLon;
        public string origKind;
        public string origTag;
        public string origDir;
        public string origLabel;
        public double km;
        public double lat;
        public double lon;
        public double vmax;
        public bool hasVmax;
        public string kind;
        public string tag;
        public string label;
        public string detail;
        public string dir;
        public string refCode;
        public string ds100;
        public double platformLenM;
        public double sidingLenM;
        public double lengthM;
        public double grad;
        public bool isHp;
        public bool isPortal;
        public bool isZs3;
        public string updatedAt;
    }

    public class DiscoveredSegmentRecord
    {
        public string segmentId;
        public string fromNode;
        public string toNode;
        public double lengthKm;
        public string createdAt;
        public string updatedAt;
        public List<MergedTrackNode> trackPoints;
        public List<SegmentEntrySpec> entries;
    }

    public class RouteGpsStore
    {
        public int schemaVersion;
        public string routeId;
        public string routeName;
        public string dlcId;
        public string segmentId;
        public string updatedAt;
        public List<GpsSessionRecord> sessions;
        public List<MergedTrackNode> mergedTrack;
        public List<TrackVariant> trackVariants;
        public List<SignalAnchor> signalAnchors;
        public List<PrunedEntryRecord> prunedEntries;
        public List<VerifiedTswEntry> tswOnlyEntries;
        public List<ManualElementEdit> manualEdits;
        public List<DiscoveredSegmentRecord> discoveredSegments;
    }

    public class SegmentEntrySpec
    {
        public double km;
        public double lat;
        public double lon;
        public double ormLat;
        public double ormLon;
        public double vmax;
        public bool hasVmax;
        public string kind;
        public string label;
        public string detail;
        public string tag;
        public double grad;
        public string dir;
        public string stationType;
        public double bfNegM;
        public double bfPosM;
        public bool hasZsig;
        public string ds100;
        public double platformLenM;
        public double sidingLenM;
        public string refCode;
        public bool isHp;
        public bool isPortal;
        public bool isZs3;
        public bool noZs3;
        public bool isGnt;
        public double gntRegVmax;
        public double lengthM;
        public bool showVmax;
        public bool hiddenInTsw;
        public bool verified;
        public bool tswOnly;
        public string segmentId;
        public string entryKey;
        public string manualEditId;
        public bool manualAdded;
        public bool manualEdited;
        public bool manualDeleted;
        public bool manualRestored;
        public string platform;
        public bool isScheduledStop;
        public bool isPassingStation;
        public bool isFinalStop;
        public bool isTunnelExt;
        public double tunnelOffsetMin;
    }

    public class VzgAnchorSpec
    {
        public double t;
        public double v;
    }

    public class VzgSegmentSpec
    {
        public double tMin;
        public double tMax;
        public int sign;
        public bool keep;
        public List<VzgAnchorSpec> anchors;
    }

    public class ProtZoneSpec
    {
        public double fromKm;
        public double toKm;
        public string system;
    }

    public class SegmentStitchInput
    {
        public string segmentId;
        public string dir;
        public string fromNode;
        public string toNode;
        public double lengthKm;
        public RouteGpsStore dlcStore;
        public List<SegmentEntrySpec> entries;
        public List<VzgSegmentSpec> vzgSegments;
        public List<ProtZoneSpec> protZones;
    }

    public class SegmentSpanMeta
    {
        public string segmentId;
        public string dir;
        public double startKm;
        public double endKm;
        public double lengthKm;
        public string fromNode;
        public string toNode;
    }

    public class StitchedRouteResult
    {
        public double totalKm;
        public bool calibrated;
        public List<string> calibratedDirs;
        public List<SegmentEntrySpec> entries;
        public List<VzgSegmentSpec> vzgSegments;
        public List<ProtZoneSpec> protZones;
        public List<SegmentSpanMeta> segmentSpans;
    }

    public class NetworkNodeSpec
    {
        public string id;
        public string label;
        public double lat;
        public double lon;
        public double radiusM;
    }

    public class AutoDiscoveryResult
    {
        public bool isDraftActive;
        public bool returnedToKnown;
        public bool insideStationNode;
        public string departureNodeId;
        public string returnNodeId;
        public double offNetworkTravelM;
        public double maxLateralDistM;
        public int draftPointCount;
    }

    public class OffsetTransformResult
    {
        public string id;
        public string kind;
        public string label;
        public double km;
        public double ormLat;
        public double ormLon;
        public double tswLat;
        public double tswLon;
        public double dLat;
        public double dLon;
        public double shiftM;
        public bool snappedToTrack;
        public double trackDistM;
        public string anchorLeft;
        public string anchorRight;
        public string method;
    }

    public class PendingMergeOptions
    {
        public bool includeTracks;
        public bool includeAnchors;
        public bool includeTswOnly;
        public bool includePruned;
        public bool includeDiscovered;
        public bool forceNewTrackVariant;

        public PendingMergeOptions()
        {
            includeTracks = true;
            includeAnchors = true;
            includeTswOnly = true;
            includePruned = true;
            includeDiscovered = true;
            forceNewTrackVariant = false;
        }
    }

    public static class TswGeoMapper
    {
        private static readonly object _fileLock = new object();

        public static string SanitizeRouteId(string routeId)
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

        public static string GetCalibrationKey(string dlcId, string segmentId)
        {
            string d = SanitizeRouteId(dlcId);
            if (string.IsNullOrEmpty(segmentId)) return d;
            string s = SanitizeRouteId(segmentId);
            if (string.IsNullOrEmpty(s) || s == "unknown") return d;
            return d + "__" + s;
        }

        public static string GetTrackFilePath(string tracksDir, string routeId)
        {
            return Path.Combine(tracksDir, SanitizeRouteId(routeId) + ".gps.json.gz");
        }

        public static string GetScopedTrackFilePath(string tracksDir, string dlcId, string segmentId)
        {
            return Path.Combine(tracksDir, GetCalibrationKey(dlcId, segmentId) + ".gps.json.gz");
        }

        public static string ResolveExistingTrackFilePath(string tracksDir, string routeId)
        {
            string gzPath = GetTrackFilePath(tracksDir, routeId);
            if (File.Exists(gzPath)) return gzPath;
            string rawPath = Path.Combine(tracksDir, SanitizeRouteId(routeId) + ".gps.json");
            if (File.Exists(rawPath)) return rawPath;
            return gzPath;
        }

        public static string ResolveExistingScopedTrackFilePath(string tracksDir, string dlcId, string segmentId)
        {
            string key = GetCalibrationKey(dlcId, segmentId);
            string gzPath = Path.Combine(tracksDir, key + ".gps.json.gz");
            if (File.Exists(gzPath)) return gzPath;
            string rawPath = Path.Combine(tracksDir, key + ".gps.json");
            if (File.Exists(rawPath)) return rawPath;
            return gzPath;
        }

        public static double HaversineM(double lat1, double lon1, double lat2, double lon2)
        {
            double cosL = Math.Cos(((lat1 + lat2) * 0.5) * Math.PI / 180.0);
            double dy = (lat2 - lat1) * 111132.0;
            double dx = (lon2 - lon1) * 111320.0 * cosL;
            return Math.Sqrt(dx * dx + dy * dy);
        }

        private static RouteGpsStore CreateEmptyStore(string routeId, string routeName)
        {
            RouteGpsStore s = new RouteGpsStore();
            s.schemaVersion = 3;
            s.routeId = routeId ?? "";
            s.routeName = routeName ?? "";
            s.dlcId = "";
            s.segmentId = "";
            s.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            s.sessions = new List<GpsSessionRecord>();
            s.mergedTrack = new List<MergedTrackNode>();
            s.trackVariants = new List<TrackVariant>();
            s.signalAnchors = new List<SignalAnchor>();
            s.prunedEntries = new List<PrunedEntryRecord>();
            s.tswOnlyEntries = new List<VerifiedTswEntry>();
            s.manualEdits = new List<ManualElementEdit>();
            s.discoveredSegments = new List<DiscoveredSegmentRecord>();
            return s;
        }

        private static string GetDictStr(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null) return Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
            return "";
        }

        private static double GetDictDbl(Dictionary<string, object> d, string key, double defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            double res;
            if (double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out res))
            {
                if (!double.IsNaN(res) && !double.IsInfinity(res)) return res;
            }
            return defVal;
        }

        private static int GetDictInt(Dictionary<string, object> d, string key, int defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            int res;
            if (int.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out res)) return res;
            double dRes;
            if (double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out dRes)) return (int)Math.Round(dRes);
            return defVal;
        }

        private static bool GetDictBool(Dictionary<string, object> d, string key, bool defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            if (v is bool) return (bool)v;
            bool res;
            if (bool.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), out res)) return res;
            return defVal;
        }

        private static double ObjToDbl(object v, double defVal)
        {
            if (v == null) return defVal;
            double res;
            if (double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out res))
            {
                if (!double.IsNaN(res) && !double.IsInfinity(res)) return res;
            }
            return defVal;
        }

        private static long ObjToLong(object v, long defVal)
        {
            if (v == null) return defVal;
            long res;
            if (long.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out res)) return res;
            double dRes;
            if (double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Any, CultureInfo.InvariantCulture, out dRes)) return (long)Math.Round(dRes);
            return defVal;
        }

        private static string ReadMaybeGzipUtf8(string filePath)
        {
            byte[] rawBytes = File.ReadAllBytes(filePath);
            if (rawBytes == null || rawBytes.Length == 0) return "";
            if (rawBytes.Length >= 2 && rawBytes[0] == 0x1F && rawBytes[1] == 0x8B)
            {
                using (MemoryStream ms = new MemoryStream(rawBytes))
                using (GZipStream gz = new GZipStream(ms, CompressionMode.Decompress))
                using (StreamReader sr = new StreamReader(gz, Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            return Encoding.UTF8.GetString(rawBytes);
        }

        private static GeoTrackPoint ParseTupleOrDictPoint(object ptItem, string defaultDir)
        {
            ArrayList arr = ptItem as ArrayList;
            if (arr != null && arr.Count >= 7)
            {
                GeoTrackPoint pt = new GeoTrackPoint();
                pt.tsMs = ObjToLong(arr[0], 0);
                pt.lat = ObjToDbl(arr[1], 0.0);
                pt.lon = ObjToDbl(arr[2], 0.0);
                pt.hdg = ObjToDbl(arr[3], 0.0);
                pt.spd = ObjToDbl(arr[4], 0.0);
                pt.km = ObjToDbl(arr[5], 0.0);
                pt.odo = ObjToDbl(arr[6], 0.0);
                pt.dir = (arr.Count >= 8 && arr[7] != null) ? Convert.ToString(arr[7], CultureInfo.InvariantCulture) : defaultDir;
                return pt;
            }
            object[] objArr = ptItem as object[];
            if (objArr != null && objArr.Length >= 7)
            {
                GeoTrackPoint pt = new GeoTrackPoint();
                pt.tsMs = ObjToLong(objArr[0], 0);
                pt.lat = ObjToDbl(objArr[1], 0.0);
                pt.lon = ObjToDbl(objArr[2], 0.0);
                pt.hdg = ObjToDbl(objArr[3], 0.0);
                pt.spd = ObjToDbl(objArr[4], 0.0);
                pt.km = ObjToDbl(objArr[5], 0.0);
                pt.odo = ObjToDbl(objArr[6], 0.0);
                pt.dir = (objArr.Length >= 8 && objArr[7] != null) ? Convert.ToString(objArr[7], CultureInfo.InvariantCulture) : defaultDir;
                return pt;
            }
            Dictionary<string, object> pDict = ptItem as Dictionary<string, object>;
            if (pDict != null)
            {
                GeoTrackPoint pt = new GeoTrackPoint();
                pt.tsMs = (long)GetDictDbl(pDict, "tsMs", 0.0);
                pt.lat = GetDictDbl(pDict, "lat", 0.0);
                pt.lon = GetDictDbl(pDict, "lon", 0.0);
                pt.hdg = GetDictDbl(pDict, "hdg", 0.0);
                pt.spd = GetDictDbl(pDict, "spd", 0.0);
                pt.km = GetDictDbl(pDict, "km", 0.0);
                pt.odo = GetDictDbl(pDict, "odo", 0.0);
                string d = GetDictStr(pDict, "dir");
                pt.dir = string.IsNullOrEmpty(d) ? defaultDir : d;
                return pt;
            }
            return null;
        }

        public static RouteGpsStore LoadStore(string filePath)
        {
            lock (_fileLock)
            {
                string actualPath = filePath;
                if (!string.IsNullOrEmpty(actualPath) && !File.Exists(actualPath) && actualPath.EndsWith(".gz", StringComparison.OrdinalIgnoreCase))
                {
                    string fallback = actualPath.Substring(0, actualPath.Length - 3);
                    if (File.Exists(fallback)) actualPath = fallback;
                }
                if (string.IsNullOrEmpty(actualPath) || !File.Exists(actualPath))
                {
                    return CreateEmptyStore("", "");
                }

                string raw = ReadMaybeGzipUtf8(actualPath);
                if (string.IsNullOrWhiteSpace(raw))
                {
                    return CreateEmptyStore("", "");
                }

                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(raw);
                if (root == null) return CreateEmptyStore("", "");

                RouteGpsStore store = CreateEmptyStore(GetDictStr(root, "routeId"), GetDictStr(root, "routeName"));
                store.schemaVersion = GetDictInt(root, "schemaVersion", 2);
                store.dlcId = GetDictStr(root, "dlcId");
                store.segmentId = GetDictStr(root, "segmentId");
                string upd = GetDictStr(root, "updatedAt");
                if (!string.IsNullOrEmpty(upd)) store.updatedAt = upd;

                object sessObj;
                if (root.TryGetValue("sessions", out sessObj) && sessObj is IEnumerable && !(sessObj is string))
                {
                    foreach (object item in (IEnumerable)sessObj)
                    {
                        Dictionary<string, object> sd = item as Dictionary<string, object>;
                        if (sd == null) continue;
                        GpsSessionRecord rec = new GpsSessionRecord();
                        rec.sessionId = GetDictStr(sd, "sessionId");
                        rec.startedAt = GetDictStr(sd, "startedAt");
                        rec.updatedAt = GetDictStr(sd, "updatedAt");
                        rec.direction = GetDictStr(sd, "direction");
                        rec.loco = GetDictStr(sd, "loco");
                        rec.service = GetDictStr(sd, "service");
                        rec.minKm = GetDictDbl(sd, "minKm", double.PositiveInfinity);
                        rec.maxKm = GetDictDbl(sd, "maxKm", double.NegativeInfinity);
                        rec.maxSpeedKmh = GetDictDbl(sd, "maxSpeedKmh", 0.0);
                        rec.pointCount = GetDictInt(sd, "pointCount", 0);
                        rec.interrupted = GetDictBool(sd, "interrupted", false);
                        rec.points = new List<GeoTrackPoint>();

                        object lpObj;
                        if (sd.TryGetValue("lastPoint", out lpObj) && lpObj != null)
                        {
                            rec.lastPoint = ParseTupleOrDictPoint(lpObj, rec.direction);
                        }

                        object ptsObj;
                        if (sd.TryGetValue("points", out ptsObj) && ptsObj is IEnumerable && !(ptsObj is string))
                        {
                            foreach (object ptItem in (IEnumerable)ptsObj)
                            {
                                GeoTrackPoint pt = ParseTupleOrDictPoint(ptItem, rec.direction);
                                if (pt != null) rec.points.Add(pt);
                            }
                        }
                        if (rec.lastPoint == null && rec.points.Count > 0)
                        {
                            rec.lastPoint = rec.points[rec.points.Count - 1];
                        }
                        if (rec.pointCount <= 0 && rec.points.Count > 0)
                        {
                            rec.pointCount = rec.points.Count;
                        }
                        store.sessions.Add(rec);
                    }
                }

                object mtObj;
                if (root.TryGetValue("mergedTrack", out mtObj) && mtObj is IEnumerable && !(mtObj is string))
                {
                    foreach (object item in (IEnumerable)mtObj)
                    {
                        ArrayList arr = item as ArrayList;
                        if (arr != null && arr.Count >= 4)
                        {
                            MergedTrackNode n = new MergedTrackNode();
                            n.km = ObjToDbl(arr[0], 0.0);
                            n.lat = ObjToDbl(arr[1], 0.0);
                            n.lon = ObjToDbl(arr[2], 0.0);
                            n.hdg = ObjToDbl(arr[3], 0.0);
                            n.samples = arr.Count >= 5 ? (int)Math.Max(1, ObjToLong(arr[4], 1)) : 1;
                            store.mergedTrack.Add(n);
                            continue;
                        }
                        object[] objArr = item as object[];
                        if (objArr != null && objArr.Length >= 4)
                        {
                            MergedTrackNode n = new MergedTrackNode();
                            n.km = ObjToDbl(objArr[0], 0.0);
                            n.lat = ObjToDbl(objArr[1], 0.0);
                            n.lon = ObjToDbl(objArr[2], 0.0);
                            n.hdg = ObjToDbl(objArr[3], 0.0);
                            n.samples = objArr.Length >= 5 ? (int)Math.Max(1, ObjToLong(objArr[4], 1)) : 1;
                            store.mergedTrack.Add(n);
                            continue;
                        }
                        Dictionary<string, object> md = item as Dictionary<string, object>;
                        if (md == null) continue;
                        MergedTrackNode nm = new MergedTrackNode();
                        nm.km = GetDictDbl(md, "km", 0.0);
                        nm.lat = GetDictDbl(md, "lat", 0.0);
                        nm.lon = GetDictDbl(md, "lon", 0.0);
                        nm.hdg = GetDictDbl(md, "hdg", 0.0);
                        nm.samples = GetDictInt(md, "samples", 1);
                        store.mergedTrack.Add(nm);
                    }
                }

                object ancObj;
                if (root.TryGetValue("signalAnchors", out ancObj) && ancObj is IEnumerable && !(ancObj is string))
                {
                    foreach (object item in (IEnumerable)ancObj)
                    {
                        Dictionary<string, object> ad = item as Dictionary<string, object>;
                        if (ad == null) continue;
                        SignalAnchor a = new SignalAnchor();
                        a.id = GetDictStr(ad, "id");
                        a.kind = GetDictStr(ad, "kind");
                        a.tag = GetDictStr(ad, "tag");
                        a.label = GetDictStr(ad, "label");
                        a.refCode = GetDictStr(ad, "refCode");
                        a.dir = GetDictStr(ad, "dir");
                        a.km = GetDictDbl(ad, "km", 0.0);
                        a.ormLat = GetDictDbl(ad, "ormLat", 0.0);
                        a.ormLon = GetDictDbl(ad, "ormLon", 0.0);
                        a.tswLat = GetDictDbl(ad, "tswLat", 0.0);
                        a.tswLon = GetDictDbl(ad, "tswLon", 0.0);
                        a.dLat = GetDictDbl(ad, "dLat", a.tswLat - a.ormLat);
                        a.dLon = GetDictDbl(ad, "dLon", a.tswLon - a.ormLon);
                        a.shiftM = GetDictDbl(ad, "shiftM", HaversineM(a.ormLat, a.ormLon, a.tswLat, a.tswLon));
                        a.confidence = GetDictDbl(ad, "confidence", 1.0);
                        a.samples = GetDictInt(ad, "samples", 1);
                        a.source = GetDictStr(ad, "source");
                        a.variantId = GetDictStr(ad, "variantId");
                        store.signalAnchors.Add(a);
                    }
                }

                object tvObj;
                if (root.TryGetValue("trackVariants", out tvObj) && tvObj is IEnumerable && !(tvObj is string))
                {
                    foreach (object item in (IEnumerable)tvObj)
                    {
                        Dictionary<string, object> vd = item as Dictionary<string, object>;
                        if (vd == null) continue;
                        TrackVariant tv = new TrackVariant();
                        tv.variantId = GetDictStr(vd, "variantId");
                        tv.direction = GetDictStr(vd, "direction");
                        tv.minKm = GetDictDbl(vd, "minKm", 0.0);
                        tv.maxKm = GetDictDbl(vd, "maxKm", 0.0);
                        tv.samples = GetDictInt(vd, "samples", 0);
                        tv.nodes = new List<MergedTrackNode>();
                        object nodesObj;
                        if (vd.TryGetValue("nodes", out nodesObj) && nodesObj is IEnumerable && !(nodesObj is string))
                        {
                            foreach (object nItem in (IEnumerable)nodesObj)
                            {
                                ArrayList arr = nItem as ArrayList;
                                if (arr != null && arr.Count >= 4)
                                {
                                    MergedTrackNode mn = new MergedTrackNode();
                                    mn.km = ObjToDbl(arr[0], 0.0);
                                    mn.lat = ObjToDbl(arr[1], 0.0);
                                    mn.lon = ObjToDbl(arr[2], 0.0);
                                    mn.hdg = ObjToDbl(arr[3], 0.0);
                                    mn.samples = arr.Count >= 5 ? (int)Math.Max(1, ObjToLong(arr[4], 1)) : 1;
                                    tv.nodes.Add(mn);
                                    continue;
                                }
                                object[] objArr = nItem as object[];
                                if (objArr != null && objArr.Length >= 4)
                                {
                                    MergedTrackNode mn = new MergedTrackNode();
                                    mn.km = ObjToDbl(objArr[0], 0.0);
                                    mn.lat = ObjToDbl(objArr[1], 0.0);
                                    mn.lon = ObjToDbl(objArr[2], 0.0);
                                    mn.hdg = ObjToDbl(objArr[3], 0.0);
                                    mn.samples = objArr.Length >= 5 ? (int)Math.Max(1, ObjToLong(objArr[4], 1)) : 1;
                                    tv.nodes.Add(mn);
                                }
                            }
                        }
                        if (!string.IsNullOrEmpty(tv.variantId) && tv.nodes.Count > 0)
                        {
                            store.trackVariants.Add(tv);
                        }
                    }
                }

                object prObj;
                if (root.TryGetValue("prunedEntries", out prObj) && prObj is IEnumerable && !(prObj is string))
                {
                    foreach (object item in (IEnumerable)prObj)
                    {
                        Dictionary<string, object> pd = item as Dictionary<string, object>;
                        if (pd == null) continue;
                        PrunedEntryRecord pr = new PrunedEntryRecord();
                        pr.entryKey = GetDictStr(pd, "entryKey");
                        pr.kind = GetDictStr(pd, "kind");
                        pr.tag = GetDictStr(pd, "tag");
                        pr.dir = GetDictStr(pd, "dir");
                        pr.km = GetDictDbl(pd, "km", 0.0);
                        pr.ormLat = GetDictDbl(pd, "ormLat", 0.0);
                        pr.ormLon = GetDictDbl(pd, "ormLon", 0.0);
                        pr.hiddenInTsw = GetDictBool(pd, "hiddenInTsw", false);
                        pr.verified = GetDictBool(pd, "verified", false);
                        pr.updatedAt = GetDictStr(pd, "updatedAt");
                        store.prunedEntries.Add(pr);
                    }
                }

                object toObj;
                if (root.TryGetValue("tswOnlyEntries", out toObj) && toObj is IEnumerable && !(toObj is string))
                {
                    foreach (object item in (IEnumerable)toObj)
                    {
                        Dictionary<string, object> td = item as Dictionary<string, object>;
                        if (td == null) continue;
                        VerifiedTswEntry ve = new VerifiedTswEntry();
                        ve.id = GetDictStr(td, "id");
                        ve.kind = GetDictStr(td, "kind");
                        ve.tag = GetDictStr(td, "tag");
                        ve.label = GetDictStr(td, "label");
                        ve.detail = GetDictStr(td, "detail");
                        ve.dir = GetDictStr(td, "dir");
                        ve.km = GetDictDbl(td, "km", 0.0);
                        ve.lat = GetDictDbl(td, "lat", 0.0);
                        ve.lon = GetDictDbl(td, "lon", 0.0);
                        ve.vmax = GetDictDbl(td, "vmax", 0.0);
                        ve.refCode = GetDictStr(td, "refCode");
                        ve.variantId = GetDictStr(td, "variantId");
                        store.tswOnlyEntries.Add(ve);
                    }
                }

                object meObj;
                if (root.TryGetValue("manualEdits", out meObj) && meObj is IEnumerable && !(meObj is string))
                {
                    foreach (object item in (IEnumerable)meObj)
                    {
                        Dictionary<string, object> md = item as Dictionary<string, object>;
                        if (md == null) continue;
                        ManualElementEdit me = new ManualElementEdit();
                        me.editId = GetDictStr(md, "editId");
                        me.op = GetDictStr(md, "op");
                        me.targetKey = GetDictStr(md, "targetKey");
                        me.origKm = GetDictDbl(md, "origKm", 0.0);
                        me.origOrmLat = GetDictDbl(md, "origOrmLat", 0.0);
                        me.origOrmLon = GetDictDbl(md, "origOrmLon", 0.0);
                        me.origKind = GetDictStr(md, "origKind");
                        me.origTag = GetDictStr(md, "origTag");
                        me.origDir = GetDictStr(md, "origDir");
                        me.origLabel = GetDictStr(md, "origLabel");
                        me.km = GetDictDbl(md, "km", 0.0);
                        me.lat = GetDictDbl(md, "lat", 0.0);
                        me.lon = GetDictDbl(md, "lon", 0.0);
                        me.vmax = GetDictDbl(md, "vmax", 0.0);
                        me.hasVmax = GetDictBool(md, "hasVmax", me.vmax > 0.0);
                        me.kind = GetDictStr(md, "kind");
                        me.tag = GetDictStr(md, "tag");
                        me.label = GetDictStr(md, "label");
                        me.detail = GetDictStr(md, "detail");
                        me.dir = GetDictStr(md, "dir");
                        me.refCode = GetDictStr(md, "refCode");
                        me.ds100 = GetDictStr(md, "ds100");
                        me.platformLenM = GetDictDbl(md, "platformLenM", 0.0);
                        me.sidingLenM = GetDictDbl(md, "sidingLenM", 0.0);
                        me.lengthM = GetDictDbl(md, "lengthM", 0.0);
                        me.grad = GetDictDbl(md, "grad", 0.0);
                        me.isHp = GetDictBool(md, "isHp", false);
                        me.isPortal = GetDictBool(md, "isPortal", false);
                        me.isZs3 = GetDictBool(md, "isZs3", false);
                        me.updatedAt = GetDictStr(md, "updatedAt");
                        if (!string.IsNullOrEmpty(me.op)) store.manualEdits.Add(me);
                    }
                }

                ArrayList dsArr = root.ContainsKey("discoveredSegments") ? (root["discoveredSegments"] as ArrayList) : null;
                if (dsArr != null)
                {
                    foreach (object dsObj in dsArr)
                    {
                        Dictionary<string, object> dd = dsObj as Dictionary<string, object>;
                        if (dd == null) continue;
                        DiscoveredSegmentRecord rec = new DiscoveredSegmentRecord();
                        rec.segmentId = GetDictStr(dd, "segmentId");
                        rec.fromNode = GetDictStr(dd, "fromNode");
                        rec.toNode = GetDictStr(dd, "toNode");
                        rec.lengthKm = GetDictDbl(dd, "lengthKm", 0.0);
                        rec.createdAt = GetDictStr(dd, "createdAt");
                        rec.updatedAt = GetDictStr(dd, "updatedAt");
                        rec.trackPoints = new List<MergedTrackNode>();
                        rec.entries = new List<SegmentEntrySpec>();

                        ArrayList tpArr = dd.ContainsKey("trackPoints") ? (dd["trackPoints"] as ArrayList) : null;
                        if (tpArr != null)
                        {
                            foreach (object tpObj in tpArr)
                            {
                                double tKm = 0.0, tLat = 0.0, tLon = 0.0;
                                ArrayList tArr = tpObj as ArrayList;
                                Dictionary<string, object> tDict = tpObj as Dictionary<string, object>;
                                if (tArr != null && tArr.Count >= 3)
                                {
                                    tKm = ObjToDbl(tArr[0], 0.0);
                                    tLat = ObjToDbl(tArr[1], 0.0);
                                    tLon = ObjToDbl(tArr[2], 0.0);
                                }
                                else if (tDict != null)
                                {
                                    tKm = GetDictDbl(tDict, "km", 0.0);
                                    tLat = GetDictDbl(tDict, "lat", 0.0);
                                    tLon = GetDictDbl(tDict, "lon", 0.0);
                                }
                                if (Math.Abs(tLat) > 1.0 && Math.Abs(tLon) > 1.0)
                                {
                                    MergedTrackNode mn = new MergedTrackNode();
                                    mn.km = tKm;
                                    mn.lat = tLat;
                                    mn.lon = tLon;
                                    mn.samples = 1;
                                    rec.trackPoints.Add(mn);
                                }
                            }
                        }

                        ArrayList entArr = dd.ContainsKey("entries") ? (dd["entries"] as ArrayList) : null;
                        if (entArr != null)
                        {
                            foreach (object entObj in entArr)
                            {
                                Dictionary<string, object> ed = entObj as Dictionary<string, object>;
                                if (ed == null) continue;
                                SegmentEntrySpec se = new SegmentEntrySpec();
                                se.km = GetDictDbl(ed, "km", 0.0);
                                se.lat = GetDictDbl(ed, "lat", 0.0);
                                se.lon = GetDictDbl(ed, "lon", 0.0);
                                se.kind = GetDictStr(ed, "kind");
                                se.tag = GetDictStr(ed, "tag");
                                se.label = GetDictStr(ed, "label");
                                se.detail = GetDictStr(ed, "detail");
                                se.dir = GetDictStr(ed, "dir");
                                se.verified = GetDictBool(ed, "verified", true);
                                rec.entries.Add(se);
                            }
                        }

                        if (!string.IsNullOrEmpty(rec.segmentId) || rec.trackPoints.Count >= 2)
                        {
                            store.discoveredSegments.Add(rec);
                        }
                    }
                }

                return store;
            }
        }

        private static void AppendJsonEscaped(StringBuilder sb, string text)
        {
            sb.Append('"');
            if (!string.IsNullOrEmpty(text))
            {
                for (int i = 0; i < text.Length; i++)
                {
                    char c = text[i];
                    if (c == '"') sb.Append("\\\"");
                    else if (c == '\\') sb.Append("\\\\");
                    else if (c == '\b') sb.Append("\\b");
                    else if (c == '\f') sb.Append("\\f");
                    else if (c == '\n') sb.Append("\\n");
                    else if (c == '\r') sb.Append("\\r");
                    else if (c == '\t') sb.Append("\\t");
                    else if (c < 32) sb.AppendFormat(CultureInfo.InvariantCulture, "\\u{0:x4}", (int)c);
                    else sb.Append(c);
                }
            }
            sb.Append('"');
        }

        private static string FmtDbl(double v, int decimals)
        {
            if (double.IsNaN(v) || double.IsInfinity(v)) return "0";
            return Math.Round(v, decimals).ToString("0." + new string('#', decimals), CultureInfo.InvariantCulture);
        }

        public static void SaveStore(string filePath, RouteGpsStore store)
        {
            if (string.IsNullOrEmpty(filePath) || store == null) return;
            lock (_fileLock)
            {
                string dir = Path.GetDirectoryName(filePath);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }

                store.schemaVersion = 3;
                store.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);

                StringBuilder sb = new StringBuilder(32768);
                sb.Append("{\n");
                sb.Append("  \"schemaVersion\": ").Append(store.schemaVersion).Append(",\n");
                sb.Append("  \"routeId\": "); AppendJsonEscaped(sb, store.routeId); sb.Append(",\n");
                sb.Append("  \"routeName\": "); AppendJsonEscaped(sb, store.routeName); sb.Append(",\n");
                if (!string.IsNullOrEmpty(store.dlcId))
                {
                    sb.Append("  \"dlcId\": "); AppendJsonEscaped(sb, store.dlcId); sb.Append(",\n");
                }
                if (!string.IsNullOrEmpty(store.segmentId))
                {
                    sb.Append("  \"segmentId\": "); AppendJsonEscaped(sb, store.segmentId); sb.Append(",\n");
                }
                sb.Append("  \"updatedAt\": "); AppendJsonEscaped(sb, store.updatedAt); sb.Append(",\n");

                // 1) signalAnchors (6 decimals ≈ 11 cm)
                sb.Append("  \"signalAnchors\": [");
                if (store.signalAnchors != null && store.signalAnchors.Count > 0)
                {
                    sb.Append("\n");
                    for (int i = 0; i < store.signalAnchors.Count; i++)
                    {
                        SignalAnchor a = store.signalAnchors[i];
                        sb.Append("    {");
                        sb.Append("\"id\": "); AppendJsonEscaped(sb, a.id);
                        sb.Append(", \"kind\": "); AppendJsonEscaped(sb, a.kind);
                        sb.Append(", \"tag\": "); AppendJsonEscaped(sb, a.tag);
                        sb.Append(", \"label\": "); AppendJsonEscaped(sb, a.label);
                        sb.Append(", \"refCode\": "); AppendJsonEscaped(sb, a.refCode);
                        sb.Append(", \"dir\": "); AppendJsonEscaped(sb, a.dir);
                        sb.Append(", \"km\": ").Append(FmtDbl(a.km, 3));
                        sb.Append(", \"ormLat\": ").Append(FmtDbl(a.ormLat, 6));
                        sb.Append(", \"ormLon\": ").Append(FmtDbl(a.ormLon, 6));
                        sb.Append(", \"tswLat\": ").Append(FmtDbl(a.tswLat, 6));
                        sb.Append(", \"tswLon\": ").Append(FmtDbl(a.tswLon, 6));
                        sb.Append(", \"dLat\": ").Append(FmtDbl(a.dLat, 6));
                        sb.Append(", \"dLon\": ").Append(FmtDbl(a.dLon, 6));
                        sb.Append(", \"shiftM\": ").Append(FmtDbl(a.shiftM, 1));
                        sb.Append(", \"confidence\": ").Append(FmtDbl(a.confidence, 2));
                        sb.Append(", \"samples\": ").Append(a.samples);
                        sb.Append(", \"source\": "); AppendJsonEscaped(sb, a.source);
                        if (!string.IsNullOrEmpty(a.variantId))
                        {
                            sb.Append(", \"variantId\": "); AppendJsonEscaped(sb, a.variantId);
                        }
                        sb.Append("}");
                        if (i < store.signalAnchors.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 2) mergedTrack as compact tuple arrays [km, lat, lon, hdg, samples] (Douglas-Peucker simplified, 6 decimals)
                sb.Append("  \"mergedTrack\": [");
                if (store.mergedTrack != null && store.mergedTrack.Count > 0)
                {
                    sb.Append("\n");
                    for (int i = 0; i < store.mergedTrack.Count; i++)
                    {
                        MergedTrackNode n = store.mergedTrack[i];
                        sb.Append("    [")
                          .Append(FmtDbl(n.km, 3)).Append(",")
                          .Append(FmtDbl(n.lat, 6)).Append(",")
                          .Append(FmtDbl(n.lon, 6)).Append(",")
                          .Append(FmtDbl(n.hdg, 1)).Append(",")
                          .Append(n.samples).Append("]");
                        if (i < store.mergedTrack.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 3) sessions: compact metadata + single lastPoint tuple [tsMs, lat, lon, hdg, spd, km, odo] (no bloated raw points!)
                sb.Append("  \"sessions\": [");
                if (store.sessions != null && store.sessions.Count > 0)
                {
                    sb.Append("\n");
                    for (int i = 0; i < store.sessions.Count; i++)
                    {
                        GpsSessionRecord rec = store.sessions[i];
                        int ptCnt = rec.pointCount > 0 ? rec.pointCount : (rec.points != null ? rec.points.Count : 0);
                        GeoTrackPoint lp = rec.lastPoint;
                        if (lp == null && rec.points != null && rec.points.Count > 0)
                        {
                            lp = rec.points[rec.points.Count - 1];
                        }
                        double safeMinKm = (double.IsInfinity(rec.minKm) || double.IsNaN(rec.minKm)) ? 0.0 : rec.minKm;
                        double safeMaxKm = (double.IsInfinity(rec.maxKm) || double.IsNaN(rec.maxKm)) ? 0.0 : rec.maxKm;
                        sb.Append("    {");
                        sb.Append("\"sessionId\": "); AppendJsonEscaped(sb, rec.sessionId);
                        sb.Append(", \"startedAt\": "); AppendJsonEscaped(sb, rec.startedAt);
                        sb.Append(", \"updatedAt\": "); AppendJsonEscaped(sb, rec.updatedAt);
                        sb.Append(", \"direction\": "); AppendJsonEscaped(sb, rec.direction);
                        sb.Append(", \"loco\": "); AppendJsonEscaped(sb, rec.loco);
                        sb.Append(", \"service\": "); AppendJsonEscaped(sb, rec.service);
                        sb.Append(", \"minKm\": ").Append(FmtDbl(safeMinKm, 3));
                        sb.Append(", \"maxKm\": ").Append(FmtDbl(safeMaxKm, 3));
                        sb.Append(", \"maxSpeedKmh\": ").Append(FmtDbl(rec.maxSpeedKmh, 1));
                        sb.Append(", \"pointCount\": ").Append(ptCnt);
                        sb.Append(", \"interrupted\": ").Append(rec.interrupted ? "true" : "false");
                        if (lp != null)
                        {
                            sb.Append(", \"lastPoint\": [")
                              .Append(lp.tsMs).Append(",")
                              .Append(FmtDbl(lp.lat, 6)).Append(",")
                              .Append(FmtDbl(lp.lon, 6)).Append(",")
                              .Append(FmtDbl(lp.hdg, 1)).Append(",")
                              .Append(FmtDbl(lp.spd, 1)).Append(",")
                              .Append(FmtDbl(lp.km, 3)).Append(",")
                              .Append(FmtDbl(lp.odo, 4)).Append("]");
                        }
                        sb.Append("}");
                        if (i < store.sessions.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 4) trackVariants (parallel tracks kept separate — never averaged across >9m separation)
                sb.Append("  \"trackVariants\": [");
                if (store.trackVariants != null && store.trackVariants.Count > 0)
                {
                    sb.Append("\n");
                    for (int vi = 0; vi < store.trackVariants.Count; vi++)
                    {
                        TrackVariant tv = store.trackVariants[vi];
                        sb.Append("    {");
                        sb.Append("\"variantId\": "); AppendJsonEscaped(sb, tv.variantId);
                        sb.Append(", \"direction\": "); AppendJsonEscaped(sb, tv.direction);
                        sb.Append(", \"minKm\": ").Append(FmtDbl(tv.minKm, 3));
                        sb.Append(", \"maxKm\": ").Append(FmtDbl(tv.maxKm, 3));
                        sb.Append(", \"samples\": ").Append(tv.samples);
                        sb.Append(", \"nodes\": [");
                        if (tv.nodes != null && tv.nodes.Count > 0)
                        {
                            for (int ni = 0; ni < tv.nodes.Count; ni++)
                            {
                                MergedTrackNode tn = tv.nodes[ni];
                                sb.Append("[")
                                  .Append(FmtDbl(tn.km, 3)).Append(",")
                                  .Append(FmtDbl(tn.lat, 6)).Append(",")
                                  .Append(FmtDbl(tn.lon, 6)).Append(",")
                                  .Append(FmtDbl(tn.hdg, 1)).Append(",")
                                  .Append(tn.samples).Append("]");
                                if (ni < tv.nodes.Count - 1) sb.Append(",");
                            }
                        }
                        sb.Append("]}");
                        if (vi < store.trackVariants.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 5) prunedEntries (DLC-scoped hiddenInTsw / verified status)
                sb.Append("  \"prunedEntries\": [");
                if (store.prunedEntries != null && store.prunedEntries.Count > 0)
                {
                    sb.Append("\n");
                    for (int pi = 0; pi < store.prunedEntries.Count; pi++)
                    {
                        PrunedEntryRecord pr = store.prunedEntries[pi];
                        sb.Append("    {");
                        sb.Append("\"entryKey\": "); AppendJsonEscaped(sb, pr.entryKey);
                        sb.Append(", \"kind\": "); AppendJsonEscaped(sb, pr.kind);
                        sb.Append(", \"tag\": "); AppendJsonEscaped(sb, pr.tag);
                        sb.Append(", \"dir\": "); AppendJsonEscaped(sb, pr.dir);
                        sb.Append(", \"km\": ").Append(FmtDbl(pr.km, 3));
                        sb.Append(", \"ormLat\": ").Append(FmtDbl(pr.ormLat, 6));
                        sb.Append(", \"ormLon\": ").Append(FmtDbl(pr.ormLon, 6));
                        sb.Append(", \"hiddenInTsw\": ").Append(pr.hiddenInTsw ? "true" : "false");
                        sb.Append(", \"verified\": ").Append(pr.verified ? "true" : "false");
                        sb.Append(", \"updatedAt\": "); AppendJsonEscaped(sb, pr.updatedAt);
                        sb.Append("}");
                        if (pi < store.prunedEntries.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 6) tswOnlyEntries (verified TSW-only signals missing in ORM)
                sb.Append("  \"tswOnlyEntries\": [");
                if (store.tswOnlyEntries != null && store.tswOnlyEntries.Count > 0)
                {
                    sb.Append("\n");
                    for (int ti = 0; ti < store.tswOnlyEntries.Count; ti++)
                    {
                        VerifiedTswEntry ve = store.tswOnlyEntries[ti];
                        sb.Append("    {");
                        sb.Append("\"id\": "); AppendJsonEscaped(sb, ve.id);
                        sb.Append(", \"kind\": "); AppendJsonEscaped(sb, ve.kind);
                        sb.Append(", \"tag\": "); AppendJsonEscaped(sb, ve.tag);
                        sb.Append(", \"label\": "); AppendJsonEscaped(sb, ve.label);
                        sb.Append(", \"detail\": "); AppendJsonEscaped(sb, ve.detail);
                        sb.Append(", \"dir\": "); AppendJsonEscaped(sb, ve.dir);
                        sb.Append(", \"km\": ").Append(FmtDbl(ve.km, 3));
                        sb.Append(", \"lat\": ").Append(FmtDbl(ve.lat, 6));
                        sb.Append(", \"lon\": ").Append(FmtDbl(ve.lon, 6));
                        sb.Append(", \"vmax\": ").Append(FmtDbl(ve.vmax, 0));
                        sb.Append(", \"refCode\": "); AppendJsonEscaped(sb, ve.refCode);
                        if (!string.IsNullOrEmpty(ve.variantId))
                        {
                            sb.Append(", \"variantId\": "); AppendJsonEscaped(sb, ve.variantId);
                        }
                        sb.Append("}");
                        if (ti < store.tswOnlyEntries.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");

                // 7) manualEdits (persistent DLC/segment-scoped CRUD overrides surviving ORM reimports)
                sb.Append("  \"manualEdits\": [");
                if (store.manualEdits != null && store.manualEdits.Count > 0)
                {
                    sb.Append("\n");
                    for (int mi = 0; mi < store.manualEdits.Count; mi++)
                    {
                        ManualElementEdit me = store.manualEdits[mi];
                        sb.Append("    {");
                        sb.Append("\"editId\": "); AppendJsonEscaped(sb, me.editId);
                        sb.Append(", \"op\": "); AppendJsonEscaped(sb, me.op);
                        sb.Append(", \"targetKey\": "); AppendJsonEscaped(sb, me.targetKey);
                        sb.Append(", \"origKm\": ").Append(FmtDbl(me.origKm, 3));
                        sb.Append(", \"origOrmLat\": ").Append(FmtDbl(me.origOrmLat, 6));
                        sb.Append(", \"origOrmLon\": ").Append(FmtDbl(me.origOrmLon, 6));
                        sb.Append(", \"origKind\": "); AppendJsonEscaped(sb, me.origKind);
                        sb.Append(", \"origTag\": "); AppendJsonEscaped(sb, me.origTag);
                        sb.Append(", \"origDir\": "); AppendJsonEscaped(sb, me.origDir);
                        sb.Append(", \"origLabel\": "); AppendJsonEscaped(sb, me.origLabel);
                        sb.Append(", \"km\": ").Append(FmtDbl(me.km, 3));
                        sb.Append(", \"lat\": ").Append(FmtDbl(me.lat, 6));
                        sb.Append(", \"lon\": ").Append(FmtDbl(me.lon, 6));
                        sb.Append(", \"vmax\": ").Append(FmtDbl(me.vmax, 0));
                        sb.Append(", \"hasVmax\": ").Append(me.hasVmax ? "true" : "false");
                        sb.Append(", \"kind\": "); AppendJsonEscaped(sb, me.kind);
                        sb.Append(", \"tag\": "); AppendJsonEscaped(sb, me.tag);
                        sb.Append(", \"label\": "); AppendJsonEscaped(sb, me.label);
                        sb.Append(", \"detail\": "); AppendJsonEscaped(sb, me.detail);
                        sb.Append(", \"dir\": "); AppendJsonEscaped(sb, me.dir);
                        sb.Append(", \"refCode\": "); AppendJsonEscaped(sb, me.refCode);
                        sb.Append(", \"ds100\": "); AppendJsonEscaped(sb, me.ds100);
                        sb.Append(", \"platformLenM\": ").Append(FmtDbl(me.platformLenM, 1));
                        sb.Append(", \"sidingLenM\": ").Append(FmtDbl(me.sidingLenM, 1));
                        sb.Append(", \"lengthM\": ").Append(FmtDbl(me.lengthM, 1));
                        sb.Append(", \"grad\": ").Append(FmtDbl(me.grad, 1));
                        sb.Append(", \"isHp\": ").Append(me.isHp ? "true" : "false");
                        sb.Append(", \"isPortal\": ").Append(me.isPortal ? "true" : "false");
                        sb.Append(", \"isZs3\": ").Append(me.isZs3 ? "true" : "false");
                        sb.Append(", \"updatedAt\": "); AppendJsonEscaped(sb, me.updatedAt);
                        sb.Append("}");
                        if (mi < store.manualEdits.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("],\n");
                sb.Append("  \"discoveredSegments\": [");
                if (store.discoveredSegments != null && store.discoveredSegments.Count > 0)
                {
                    sb.Append("\n");
                    for (int di = 0; di < store.discoveredSegments.Count; di++)
                    {
                        DiscoveredSegmentRecord ds = store.discoveredSegments[di];
                        sb.Append("    {\"segmentId\": "); AppendJsonEscaped(sb, ds.segmentId);
                        sb.Append(", \"fromNode\": "); AppendJsonEscaped(sb, ds.fromNode);
                        sb.Append(", \"toNode\": "); AppendJsonEscaped(sb, ds.toNode);
                        sb.Append(", \"lengthKm\": ").Append(FmtDbl(ds.lengthKm, 3));
                        sb.Append(", \"createdAt\": "); AppendJsonEscaped(sb, ds.createdAt);
                        sb.Append(", \"updatedAt\": "); AppendJsonEscaped(sb, ds.updatedAt);
                        sb.Append(", \"trackPoints\": [");
                        if (ds.trackPoints != null)
                        {
                            for (int ti = 0; ti < ds.trackPoints.Count; ti++)
                            {
                                MergedTrackNode tn = ds.trackPoints[ti];
                                sb.Append("[").Append(FmtDbl(tn.km, 3)).Append(",").Append(FmtDbl(tn.lat, 6)).Append(",").Append(FmtDbl(tn.lon, 6)).Append("]");
                                if (ti < ds.trackPoints.Count - 1) sb.Append(",");
                            }
                        }
                        sb.Append("], \"entries\": [");
                        if (ds.entries != null)
                        {
                            for (int ei = 0; ei < ds.entries.Count; ei++)
                            {
                                SegmentEntrySpec se = ds.entries[ei];
                                sb.Append("{\"km\": ").Append(FmtDbl(se.km, 3));
                                sb.Append(", \"lat\": ").Append(FmtDbl(se.lat, 6));
                                sb.Append(", \"lon\": ").Append(FmtDbl(se.lon, 6));
                                sb.Append(", \"kind\": "); AppendJsonEscaped(sb, se.kind);
                                sb.Append(", \"tag\": "); AppendJsonEscaped(sb, se.tag);
                                sb.Append(", \"label\": "); AppendJsonEscaped(sb, se.label);
                                sb.Append(", \"detail\": "); AppendJsonEscaped(sb, se.detail);
                                sb.Append(", \"dir\": "); AppendJsonEscaped(sb, se.dir);
                                sb.Append(", \"verified\": ").Append(se.verified ? "true" : "false").Append("}");
                                if (ei < ds.entries.Count - 1) sb.Append(",");
                            }
                        }
                        sb.Append("]}");
                        if (di < store.discoveredSegments.Count - 1) sb.Append(",");
                        sb.Append("\n");
                    }
                    sb.Append("  ");
                }
                sb.Append("]\n");
                sb.Append("}\n");

                string tmpPath = filePath + ".tmp";
                UTF8Encoding utf8NoBom = new UTF8Encoding(false);
                if (filePath.EndsWith(".gz", StringComparison.OrdinalIgnoreCase))
                {
                    byte[] payload = utf8NoBom.GetBytes(sb.ToString());
                    using (FileStream fs = new FileStream(tmpPath, FileMode.Create, FileAccess.Write, FileShare.None))
                    using (GZipStream gz = new GZipStream(fs, CompressionMode.Compress))
                    {
                        gz.Write(payload, 0, payload.Length);
                    }
                    if (File.Exists(filePath)) File.Delete(filePath);
                    File.Move(tmpPath, filePath);
                    string legacyRaw = filePath.Substring(0, filePath.Length - 3);
                    if (File.Exists(legacyRaw))
                    {
                        try { File.Delete(legacyRaw); } catch { }
                    }
                }
                else
                {
                    File.WriteAllText(tmpPath, sb.ToString(), utf8NoBom);
                    if (File.Exists(filePath)) File.Delete(filePath);
                    File.Move(tmpPath, filePath);
                }
            }
        }

        private static GpsSessionRecord CreateNewSession(string sessionId, string direction, string loco, string service, string nowIso)
        {
            GpsSessionRecord rec = new GpsSessionRecord();
            rec.sessionId = sessionId;
            rec.startedAt = nowIso;
            rec.updatedAt = nowIso;
            rec.direction = string.IsNullOrEmpty(direction) ? "asc" : direction;
            rec.loco = loco ?? "";
            rec.service = service ?? "";
            rec.minKm = double.PositiveInfinity;
            rec.maxKm = double.NegativeInfinity;
            rec.maxSpeedKmh = 0.0;
            rec.pointCount = 0;
            rec.interrupted = false;
            rec.points = new List<GeoTrackPoint>();
            return rec;
        }

        private static double PointToSegmentDistM(MergedTrackNode p, MergedTrackNode a, MergedTrackNode b)
        {
            double cosL = Math.Cos(((a.lat + b.lat) * 0.5) * Math.PI / 180.0);
            double mLat = 111132.0;
            double mLon = 111320.0 * cosL;
            double ax = (a.lon - p.lon) * mLon;
            double ay = (a.lat - p.lat) * mLat;
            double bx = (b.lon - p.lon) * mLon;
            double by = (b.lat - p.lat) * mLat;
            double dx = bx - ax;
            double dy = by - ay;
            double lenSq = dx * dx + dy * dy;
            double t = 0.0;
            if (lenSq > 0.001)
            {
                t = Math.Max(0.0, Math.Min(1.0, -(ax * dx + ay * dy) / lenSq));
            }
            double px = ax + t * dx;
            double py = ay + t * dy;
            return Math.Sqrt(px * px + py * py);
        }

        public static List<MergedTrackNode> SimplifyDouglasPeucker(List<MergedTrackNode> nodes, double toleranceM, List<SignalAnchor> protectedAnchors)
        {
            List<MergedTrackNode> result = new List<MergedTrackNode>();
            if (nodes == null || nodes.Count == 0) return result;
            if (nodes.Count <= 2)
            {
                result.AddRange(nodes);
                return result;
            }

            // Split into contiguous runs whenever gap > 250m so missing sections never bridge straight across
            int runStart = 0;
            for (int idx = 1; idx <= nodes.Count; idx++)
            {
                bool isEnd = (idx == nodes.Count);
                bool hasGap = !isEnd && HaversineM(nodes[idx - 1].lat, nodes[idx - 1].lon, nodes[idx].lat, nodes[idx].lon) > 250.0;
                if (!isEnd && !hasGap) continue;

                int runEnd = idx - 1;
                int runLen = runEnd - runStart + 1;
                if (runLen <= 2)
                {
                    for (int k = runStart; k <= runEnd; k++) result.Add(nodes[k]);
                }
                else
                {
                    bool[] keep = new bool[runLen];
                    keep[0] = true;
                    keep[runLen - 1] = true;

                    if (protectedAnchors != null && protectedAnchors.Count > 0)
                    {
                        for (int k = 1; k < runLen - 1; k++)
                        {
                            double nKm = nodes[runStart + k].km;
                            for (int a = 0; a < protectedAnchors.Count; a++)
                            {
                                SignalAnchor anc = protectedAnchors[a];
                                if (anc != null && anc.confidence >= 0.5 && Math.Abs(anc.km - nKm) <= 0.02)
                                {
                                    keep[k] = true;
                                    break;
                                }
                            }
                        }
                    }

                    Stack<int> sStart = new Stack<int>();
                    Stack<int> sEnd = new Stack<int>();
                    sStart.Push(0);
                    sEnd.Push(runLen - 1);
                    while (sStart.Count > 0)
                    {
                        int i0 = sStart.Pop();
                        int i1 = sEnd.Pop();
                        if (i1 - i0 <= 1) continue;
                        double maxD = -1.0;
                        int maxIdx = -1;
                        MergedTrackNode na = nodes[runStart + i0];
                        MergedTrackNode nb = nodes[runStart + i1];
                        for (int m = i0 + 1; m < i1; m++)
                        {
                            double d = PointToSegmentDistM(nodes[runStart + m], na, nb);
                            if (d > maxD)
                            {
                                maxD = d;
                                maxIdx = m;
                            }
                        }
                        if (maxD > toleranceM && maxIdx > i0 && maxIdx < i1)
                        {
                            keep[maxIdx] = true;
                            sStart.Push(i0); sEnd.Push(maxIdx);
                            sStart.Push(maxIdx); sEnd.Push(i1);
                        }
                    }

                    // Cap max edge length inside contiguous runs (~220m) so track-snap & lateral distance guards never mistake straight LZB lines for GPS dropouts
                    int lastKeptK = 0;
                    for (int k = 1; k < runLen; k++)
                    {
                        if (keep[k])
                        {
                            lastKeptK = k;
                            continue;
                        }
                        double segDistM = HaversineM(nodes[runStart + lastKeptK].lat, nodes[runStart + lastKeptK].lon, nodes[runStart + k].lat, nodes[runStart + k].lon);
                        if (segDistM >= 220.0)
                        {
                            int pickK = (k - 1 > lastKeptK) ? (k - 1) : k;
                            keep[pickK] = true;
                            lastKeptK = pickK;
                        }
                    }

                    for (int k = 0; k < runLen; k++)
                    {
                        if (keep[k]) result.Add(nodes[runStart + k]);
                    }
                }
                runStart = idx;
            }
            return result;
        }

        public static double MinDistanceToPolylineM(double lat, double lon, List<MergedTrackNode> polyline)
        {
            if (polyline == null || polyline.Count == 0 || Math.Abs(lat) <= 1.0 || Math.Abs(lon) <= 1.0)
            {
                return double.MaxValue;
            }
            if (polyline.Count == 1)
            {
                return HaversineM(lat, lon, polyline[0].lat, polyline[0].lon);
            }
            MergedTrackNode p = new MergedTrackNode();
            p.lat = lat;
            p.lon = lon;
            double best = double.MaxValue;
            for (int i = 0; i < polyline.Count - 1; i++)
            {
                MergedTrackNode a = polyline[i];
                MergedTrackNode b = polyline[i + 1];
                if (HaversineM(a.lat, a.lon, b.lat, b.lon) > 500.0)
                {
                    double da = HaversineM(lat, lon, a.lat, a.lon);
                    if (da < best) best = da;
                    continue;
                }
                double d = PointToSegmentDistM(p, a, b);
                if (d < best) best = d;
            }
            double dLast = HaversineM(lat, lon, polyline[polyline.Count - 1].lat, polyline[polyline.Count - 1].lon);
            if (dLast < best) best = dLast;
            return best;
        }

        private static string InferVariantIdForPoint(RouteGpsStore store, double lat, double lon, string dir)
        {
            if (store == null || store.trackVariants == null || store.trackVariants.Count == 0) return "";
            if (Math.Abs(lat) <= 1.0 || Math.Abs(lon) <= 1.0) return "";
            string normDir = NormalizePruneDir(dir);
            string bestVar = "";
            double bestD = double.MaxValue;
            for (int i = 0; i < store.trackVariants.Count; i++)
            {
                TrackVariant tv = store.trackVariants[i];
                if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;
                string tvDir = NormalizePruneDir(tv.direction);
                if (!string.IsNullOrEmpty(normDir) && !string.IsNullOrEmpty(tvDir) && normDir != tvDir) continue;
                double d = MinDistanceToPolylineM(lat, lon, tv.nodes);
                if (d < bestD)
                {
                    bestD = d;
                    bestVar = tv.variantId ?? "";
                }
            }
            return bestD <= 15.0 ? bestVar : "";
        }

        public static Dictionary<string, object> AppendSessionPoints(
            string filePath,
            string routeId,
            string routeName,
            string sessionId,
            string direction,
            string loco,
            string service,
            List<GeoTrackPoint> newPoints)
        {
            return AppendSessionPoints(filePath, routeId, routeName, "", "", sessionId, direction, loco, service, newPoints);
        }

        public static Dictionary<string, object> AppendSessionPoints(
            string filePath,
            string routeId,
            string routeName,
            string dlcId,
            string segmentId,
            string sessionId,
            string direction,
            string loco,
            string service,
            List<GeoTrackPoint> newPoints)
        {
            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (!string.IsNullOrEmpty(routeId)) store.routeId = routeId;
                if (!string.IsNullOrEmpty(routeName)) store.routeName = routeName;
                if (!string.IsNullOrEmpty(dlcId)) store.dlcId = dlcId;
                if (!string.IsNullOrEmpty(segmentId)) store.segmentId = segmentId;
                if (store.sessions == null) store.sessions = new List<GpsSessionRecord>();
                if (store.trackVariants == null) store.trackVariants = new List<TrackVariant>();

                string normDir = (direction == "desc") ? "desc" : "asc";
                string baseSid = string.IsNullOrEmpty(sessionId)
                    ? ("s-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture))
                    : sessionId;
                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);

                GpsSessionRecord active = null;
                for (int i = store.sessions.Count - 1; i >= 0; i--)
                {
                    GpsSessionRecord cand = store.sessions[i];
                    if (cand.sessionId == baseSid || cand.sessionId.StartsWith(baseSid + "-s", StringComparison.Ordinal))
                    {
                        active = cand;
                        break;
                    }
                }
                if (active == null)
                {
                    active = CreateNewSession(baseSid, normDir, loco, service, nowIso);
                    store.sessions.Add(active);
                }

                List<GeoTrackPoint> acceptedNew = new List<GeoTrackPoint>();
                int appended = 0;
                int splitCount = 0;
                if (newPoints != null)
                {
                    for (int i = 0; i < newPoints.Count; i++)
                    {
                        GeoTrackPoint np = newPoints[i];
                        if (np == null || Math.Abs(np.lat) <= 1.0 || Math.Abs(np.lon) <= 1.0) continue;

                        GeoTrackPoint last = active.lastPoint;
                        if (last == null && active.points != null && active.points.Count > 0)
                        {
                            last = active.points[active.points.Count - 1];
                        }
                        if (last != null)
                        {
                            long dtMs = np.tsMs - last.tsMs;
                            double jumpM = HaversineM(last.lat, last.lon, np.lat, np.lon);

                            // Split automatically on derailment/teleport jump or long pause (>30s)
                            double dtSec = Math.Max(0.1, dtMs / 1000.0);
                            double maxExpectedM = Math.Max(250.0, (Math.Max(last.spd, np.spd) / 3.6) * dtSec * 2.5 + 150.0);
                            if (jumpM > maxExpectedM || dtMs > 30000)
                            {
                                if (jumpM > maxExpectedM) active.interrupted = true;
                                splitCount++;
                                string splitId = baseSid + "-s" + (store.sessions.Count + 1);
                                active = CreateNewSession(splitId, normDir, loco, service, nowIso);
                                store.sessions.Add(active);
                            }
                            else
                            {
                                double dh = Math.Abs(np.hdg - last.hdg) % 360.0;
                                double hdgDiff = dh > 180.0 ? (360.0 - dh) : dh;
                                if (jumpM < 2.5 && hdgDiff < 3.0)
                                {
                                    continue;
                                }
                            }
                        }

                        GeoTrackPoint cp = new GeoTrackPoint();
                        cp.tsMs = np.tsMs;
                        cp.lat = Math.Round(np.lat, 6);
                        cp.lon = Math.Round(np.lon, 6);
                        cp.hdg = Math.Round(np.hdg, 1);
                        cp.spd = Math.Round(np.spd, 1);
                        cp.km = Math.Round(np.km, 3);
                        cp.odo = Math.Round(np.odo, 4);
                        cp.dir = string.IsNullOrEmpty(np.dir) ? normDir : np.dir;

                        acceptedNew.Add(cp);
                        active.lastPoint = cp;
                        active.pointCount++;
                        active.updatedAt = nowIso;
                        if (!string.IsNullOrEmpty(loco)) active.loco = loco;
                        if (!string.IsNullOrEmpty(service)) active.service = service;
                        if (double.IsInfinity(active.minKm) || cp.km < active.minKm) active.minKm = cp.km;
                        if (double.IsInfinity(active.maxKm) || cp.km > active.maxKm) active.maxKm = cp.km;
                        if (cp.spd > active.maxSpeedKmh) active.maxSpeedKmh = cp.spd;
                        appended++;
                    }
                }

                string activeVariantId = "";
                if (appended > 0)
                {
                    // Seed v1 from existing legacy mergedTrack so parallel drives never overwrite/average it
                    if (store.trackVariants.Count == 0 && store.mergedTrack != null && store.mergedTrack.Count > 0)
                    {
                        TrackVariant legacyVar = new TrackVariant();
                        legacyVar.variantId = "v1";
                        legacyVar.direction = normDir;
                        legacyVar.nodes = new List<MergedTrackNode>(store.mergedTrack);
                        double lMin = double.PositiveInfinity;
                        double lMax = double.NegativeInfinity;
                        int lSamp = 0;
                        for (int k = 0; k < legacyVar.nodes.Count; k++)
                        {
                            MergedTrackNode ln = legacyVar.nodes[k];
                            if (ln.km < lMin) lMin = ln.km;
                            if (ln.km > lMax) lMax = ln.km;
                            lSamp += Math.Max(1, ln.samples);
                        }
                        legacyVar.minKm = double.IsInfinity(lMin) ? 0.0 : Math.Round(lMin, 3);
                        legacyVar.maxKm = double.IsInfinity(lMax) ? 0.0 : Math.Round(lMax, 3);
                        legacyVar.samples = lSamp;
                        store.trackVariants.Add(legacyVar);
                    }

                    activeVariantId = UpdateTrackVariants(store, normDir, acceptedNew);
                    RebuildMergedTrackFromVariants(store);
                    // Prune bulky raw point lists after successful merge (keep lastPoint + metadata for jump detection!)
                    for (int i = 0; i < store.sessions.Count; i++)
                    {
                        if (store.sessions[i].points != null) store.sessions[i].points.Clear();
                    }
                    SaveStore(filePath, store);
                }

                int totalRaw = 0;
                double covMin = double.PositiveInfinity;
                double covMax = double.NegativeInfinity;
                for (int i = 0; i < store.sessions.Count; i++)
                {
                    GpsSessionRecord sr = store.sessions[i];
                    totalRaw += (sr.pointCount > 0 ? sr.pointCount : (sr.points != null ? sr.points.Count : 0));
                    if (!double.IsInfinity(sr.minKm) && sr.minKm < covMin) covMin = sr.minKm;
                    if (!double.IsInfinity(sr.maxKm) && sr.maxKm > covMax) covMax = sr.maxKm;
                }

                Dictionary<string, object> summary = new Dictionary<string, object>();
                summary["ok"] = true;
                summary["routeId"] = store.routeId;
                summary["sessionId"] = active.sessionId;
                summary["appended"] = appended;
                summary["splits"] = splitCount;
                summary["totalRawPoints"] = totalRaw;
                summary["mergedPoints"] = store.mergedTrack != null ? store.mergedTrack.Count : 0;
                summary["sessionCount"] = store.sessions.Count;
                summary["coveredMinKm"] = double.IsInfinity(covMin) ? 0.0 : Math.Round(covMin, 3);
                summary["coveredMaxKm"] = double.IsInfinity(covMax) ? 0.0 : Math.Round(covMax, 3);
                summary["anchorCount"] = store.signalAnchors != null ? store.signalAnchors.Count : 0;
                summary["anchorCount"] = store.signalAnchors != null ? store.signalAnchors.Count : 0;
                summary["trackVariantCount"] = store.trackVariants != null ? store.trackVariants.Count : 0;
                summary["activeVariantId"] = activeVariantId;
                return summary;
            }
        }

        private static List<MergedTrackNode> MergePointsIntoNodeList(
            List<MergedTrackNode> existingNodes,
            List<GeoTrackPoint> extraPoints,
            string defaultDir,
            double maxInlierRadiusM,
            List<SignalAnchor> protectedAnchors)
        {
            Dictionary<long, List<GeoTrackPoint>> bins = new Dictionary<long, List<GeoTrackPoint>>();
            Dictionary<long, MergedTrackNode> baseByBin = new Dictionary<long, MergedTrackNode>();

            if (existingNodes != null && existingNodes.Count > 0)
            {
                for (int i = 0; i < existingNodes.Count; i++)
                {
                    MergedTrackNode mn = existingNodes[i];
                    if (Math.Abs(mn.lat) <= 1.0 || Math.Abs(mn.lon) <= 1.0) continue;
                    long bk = (long)Math.Round(mn.km * 100.0);
                    baseByBin[bk] = mn;
                    List<GeoTrackPoint> list;
                    if (!bins.TryGetValue(bk, out list))
                    {
                        list = new List<GeoTrackPoint>();
                        bins[bk] = list;
                    }
                    int rep = Math.Min(10, Math.Max(1, mn.samples));
                    for (int r = 0; r < rep; r++)
                    {
                        GeoTrackPoint gp = new GeoTrackPoint();
                        gp.km = mn.km; gp.lat = mn.lat; gp.lon = mn.lon; gp.hdg = mn.hdg;
                        gp.dir = string.IsNullOrEmpty(defaultDir) ? "asc" : defaultDir;
                        list.Add(gp);
                    }
                }
            }

            if (extraPoints != null)
            {
                for (int j = 0; j < extraPoints.Count; j++)
                {
                    GeoTrackPoint pt = extraPoints[j];
                    if (pt == null || Math.Abs(pt.lat) <= 1.0 || Math.Abs(pt.lon) <= 1.0) continue;
                    long bk = (long)Math.Round(pt.km * 100.0);
                    MergedTrackNode baseNode;
                    if (maxInlierRadiusM > 0.0 && baseByBin.TryGetValue(bk, out baseNode))
                    {
                        if (HaversineM(baseNode.lat, baseNode.lon, pt.lat, pt.lon) > maxInlierRadiusM) continue;
                    }
                    List<GeoTrackPoint> list;
                    if (!bins.TryGetValue(bk, out list))
                    {
                        list = new List<GeoTrackPoint>();
                        bins[bk] = list;
                    }
                    list.Add(pt);
                }
            }

            List<long> sortedKeys = new List<long>(bins.Keys);
            sortedKeys.Sort();

            double effRadius = maxInlierRadiusM > 0.0 ? maxInlierRadiusM : 120.0;
            List<MergedTrackNode> merged = new List<MergedTrackNode>(sortedKeys.Count);
            for (int k = 0; k < sortedKeys.Count; k++)
            {
                long bk = sortedKeys[k];
                List<GeoTrackPoint> pts = bins[bk];
                int n = pts.Count;
                if (n == 0) continue;

                double sumLat = 0.0;
                double sumLon = 0.0;
                double sumSin = 0.0;
                double sumCos = 0.0;
                int inliers = 0;

                if (n == 1)
                {
                    sumLat = pts[0].lat;
                    sumLon = pts[0].lon;
                    double hdgAsc = (pts[0].dir == "desc") ? ((pts[0].hdg + 180.0) % 360.0) : pts[0].hdg;
                    double rad = hdgAsc * Math.PI / 180.0;
                    sumSin = Math.Sin(rad);
                    sumCos = Math.Cos(rad);
                    inliers = 1;
                }
                else
                {
                    List<double> lats = new List<double>(n);
                    List<double> lons = new List<double>(n);
                    for (int i = 0; i < n; i++)
                    {
                        lats.Add(pts[i].lat);
                        lons.Add(pts[i].lon);
                    }
                    lats.Sort();
                    lons.Sort();
                    double medLat = lats[n / 2];
                    double medLon = lons[n / 2];

                    for (int i = 0; i < n; i++)
                    {
                        GeoTrackPoint p = pts[i];
                        if (HaversineM(medLat, medLon, p.lat, p.lon) <= effRadius)
                        {
                            sumLat += p.lat;
                            sumLon += p.lon;
                            double hdgAsc = (p.dir == "desc") ? ((p.hdg + 180.0) % 360.0) : p.hdg;
                            double rad = hdgAsc * Math.PI / 180.0;
                            sumSin += Math.Sin(rad);
                            sumCos += Math.Cos(rad);
                            inliers++;
                        }
                    }
                    if (inliers == 0)
                    {
                        sumLat = medLat;
                        sumLon = medLon;
                        inliers = 1;
                    }
                }

                double avgHdg = (Math.Atan2(sumSin, sumCos) * 180.0 / Math.PI + 360.0) % 360.0;
                MergedTrackNode node = new MergedTrackNode();
                node.km = Math.Round(bk / 100.0, 3);
                node.lat = Math.Round(sumLat / inliers, 6);
                node.lon = Math.Round(sumLon / inliers, 6);
                node.hdg = Math.Round(avgHdg, 1);
                node.samples = inliers;
                merged.Add(node);
            }
            return SimplifyDouglasPeucker(merged, 0.5, protectedAnchors);
        }

        private static double ExtensionCrossTrackDistM(List<MergedTrackNode> tvNodes, List<GeoTrackPoint> runPts, bool extendUpperEnd)
        {
            if (tvNodes == null || tvNodes.Count == 0 || runPts == null || runPts.Count == 0) return double.MaxValue;

            MergedTrackNode anchor = extendUpperEnd ? tvNodes[tvNodes.Count - 1] : tvNodes[0];

            // Pick the run point closest in km to the touching variant endpoint
            GeoTrackPoint nearPt = runPts[0];
            double bestKmDiff = Math.Abs(nearPt.km - anchor.km);
            for (int i = 1; i < runPts.Count; i++)
            {
                double kd = Math.Abs(runPts[i].km - anchor.km);
                if (kd < bestKmDiff)
                {
                    bestKmDiff = kd;
                    nearPt = runPts[i];
                }
            }

            double endDistM = HaversineM(anchor.lat, anchor.lon, nearPt.lat, nearPt.lon);
            if (endDistM > 350.0) return double.MaxValue;
            if (endDistM <= 9.0) return endDistM;

            // Compute local tangent vector pointing away from the touching endpoint toward the continuation
            double ux = 0.0;
            double uy = 0.0;
            bool hasVec = false;
            double cosLat = Math.Cos(anchor.lat * Math.PI / 180.0);
            double mLat = 111132.0;
            double mLon = 111320.0 * cosLat;

            if (tvNodes.Count >= 2)
            {
                MergedTrackNode prevNode = anchor;
                if (extendUpperEnd)
                {
                    for (int i = tvNodes.Count - 2; i >= 0; i--)
                    {
                        prevNode = tvNodes[i];
                        if (HaversineM(prevNode.lat, prevNode.lon, anchor.lat, anchor.lon) >= 15.0) break;
                    }
                    ux = (anchor.lon - prevNode.lon) * mLon;
                    uy = (anchor.lat - prevNode.lat) * mLat;
                }
                else
                {
                    for (int i = 1; i < tvNodes.Count; i++)
                    {
                        prevNode = tvNodes[i];
                        if (HaversineM(prevNode.lat, prevNode.lon, anchor.lat, anchor.lon) >= 15.0) break;
                    }
                    ux = (prevNode.lon - anchor.lon) * mLon;
                    uy = (prevNode.lat - anchor.lat) * mLat;
                }
                double uLen = Math.Sqrt(ux * ux + uy * uy);
                if (uLen > 0.5)
                {
                    ux /= uLen;
                    uy /= uLen;
                    hasVec = true;
                }
            }

            if (!hasVec)
            {
                double hdgRad = anchor.hdg * Math.PI / 180.0;
                double dirSign = extendUpperEnd ? 1.0 : -1.0;
                ux = Math.Sin(hdgRad) * dirSign;
                uy = Math.Cos(hdgRad) * dirSign;
            }

            double vx = (nearPt.lon - anchor.lon) * mLon;
            double vy = (nearPt.lat - anchor.lat) * mLat;
            double crossTrackM = Math.Abs(vx * uy - vy * ux);
            double alongM = extendUpperEnd ? (vx * ux + vy * uy) : -(vx * ux + vy * uy);
            // Must roughly follow the continuation corridor (allow curved deviation up to sagitta bound)
            if (alongM < -60.0) return double.MaxValue;
            return crossTrackM;
        }

        private static double ScoreTrackVariantMatchM(TrackVariant tv, List<GeoTrackPoint> runPts, double rMin, double rMax)
        {
            if (tv == null || tv.nodes == null || tv.nodes.Count == 0 || runPts == null || runPts.Count == 0) return double.MaxValue;

            double ovStart = Math.Max(rMin, tv.minKm);
            double ovEnd = Math.Min(rMax, tv.maxKm);
            double overlapKm = ovEnd - ovStart;
            double kmGap = 0.0;
            if (rMin > tv.maxKm) kmGap = rMin - tv.maxKm;
            else if (rMax < tv.minKm) kmGap = tv.minKm - rMax;

            int interiorCount = 0;
            for (int i = 0; i < runPts.Count; i++)
            {
                double rk = runPts[i].km;
                if (rk >= tv.minKm + 0.12 && rk <= tv.maxKm - 0.12) interiorCount++;
            }
            bool isTinyInside = ((rMax - rMin) <= 0.03) && rMin >= tv.minKm - 0.02 && rMax <= tv.maxKm + 0.02;
            bool fullyContained = (rMin >= tv.minKm + 0.05 && rMax <= tv.maxKm - 0.05) || isTinyInside;
            bool deepOverlap = fullyContained || (interiorCount >= 3) || (overlapKm >= 0.22);

            if (!deepOverlap && kmGap > 0.30) return double.MaxValue;

            if (deepOverlap)
            {
                List<double> latDists = new List<double>();
                for (int pi = 0; pi < runPts.Count; pi++)
                {
                    GeoTrackPoint gp = runPts[pi];
                    if (!isTinyInside && (gp.km < ovStart + 0.04 || gp.km > ovEnd - 0.04)) continue;
                    double d = MinDistanceToPolylineM(gp.lat, gp.lon, tv.nodes);
                    if (d < 1e9) latDists.Add(d);
                }
                if (latDists.Count == 0)
                {
                    for (int pi = 0; pi < runPts.Count; pi++)
                    {
                        GeoTrackPoint gp = runPts[pi];
                        if (!isTinyInside && (gp.km < ovStart - 0.01 || gp.km > ovEnd + 0.01)) continue;
                        double d = MinDistanceToPolylineM(gp.lat, gp.lon, tv.nodes);
                        if (d < 1e9) latDists.Add(d);
                    }
                }
                if (latDists.Count == 0) return double.MaxValue;
                latDists.Sort();
                return latDists[latDists.Count / 2];
            }

            // Boundary / continuation run (handles flush-boundary +/-50m km jitter without false endpoint clamping)
            bool extendUpper = ((rMin + rMax) * 0.5) >= ((tv.minKm + tv.maxKm) * 0.5);
            double extDist = ExtensionCrossTrackDistM(tv.nodes, runPts, extendUpper);
            if (extDist <= 9.0) return extDist;

            // If small overlap exists on short segments, check interior polyline distance (<= 9.0m merges, > 9.0m stays parallel)
            if (overlapKm >= 0.05)
            {
                List<double> shDists = new List<double>();
                for (int pi = 0; pi < runPts.Count; pi++)
                {
                    GeoTrackPoint gp = runPts[pi];
                    if (gp.km < ovStart || gp.km > ovEnd) continue;
                    double d = MinDistanceToPolylineM(gp.lat, gp.lon, tv.nodes);
                    if (d < 1e9) shDists.Add(d);
                }
                if (shDists.Count > 0)
                {
                    shDists.Sort();
                    return shDists[shDists.Count / 2];
                }
            }
            return extDist;
        }

        private static List<GeoTrackPoint> NodesToGeoTrackPoints(List<MergedTrackNode> nodes, string dir)
        {
            List<GeoTrackPoint> pts = new List<GeoTrackPoint>(nodes != null ? nodes.Count : 0);
            if (nodes == null) return pts;
            for (int i = 0; i < nodes.Count; i++)
            {
                MergedTrackNode n = nodes[i];
                if (n == null) continue;
                GeoTrackPoint gp = new GeoTrackPoint();
                gp.km = n.km;
                gp.lat = n.lat;
                gp.lon = n.lon;
                gp.hdg = n.hdg;
                gp.dir = dir;
                pts.Add(gp);
            }
            return pts;
        }

        private static void UpdateVariantRange(TrackVariant tv)
        {
            if (tv == null || tv.nodes == null || tv.nodes.Count == 0) return;
            double nMin = double.PositiveInfinity;
            double nMax = double.NegativeInfinity;
            for (int i = 0; i < tv.nodes.Count; i++)
            {
                double nk = tv.nodes[i].km;
                if (nk < nMin) nMin = nk;
                if (nk > nMax) nMax = nk;
            }
            if (!double.IsInfinity(nMin)) tv.minKm = Math.Round(nMin, 3);
            if (!double.IsInfinity(nMax)) tv.maxKm = Math.Round(nMax, 3);
        }

        private static string UpdateTrackVariants(RouteGpsStore store, string normDir, List<GeoTrackPoint> acceptedNew)
        {
            if (store == null || acceptedNew == null || acceptedNew.Count == 0) return "";
            if (store.trackVariants == null) store.trackVariants = new List<TrackVariant>();

            // Split accepted points into contiguous track runs (break on spatial jumps >250m)
            List<List<GeoTrackPoint>> runs = new List<List<GeoTrackPoint>>();
            List<GeoTrackPoint> curRun = new List<GeoTrackPoint>();
            for (int i = 0; i < acceptedNew.Count; i++)
            {
                GeoTrackPoint pt = acceptedNew[i];
                if (pt == null) continue;
                if (curRun.Count > 0)
                {
                    GeoTrackPoint prev = curRun[curRun.Count - 1];
                    if (HaversineM(prev.lat, prev.lon, pt.lat, pt.lon) > 250.0 || Math.Abs(pt.km - prev.km) > 0.35)
                    {
                        runs.Add(curRun);
                        curRun = new List<GeoTrackPoint>();
                    }
                }
                curRun.Add(pt);
            }
            if (curRun.Count > 0) runs.Add(curRun);

            string lastVarId = "";
            for (int r = 0; r < runs.Count; r++)
            {
                List<GeoTrackPoint> runPts = runs[r];
                if (runPts.Count == 0) continue;
                double rMin = double.PositiveInfinity;
                double rMax = double.NegativeInfinity;
                for (int i = 0; i < runPts.Count; i++)
                {
                    if (runPts[i].km < rMin) rMin = runPts[i].km;
                    if (runPts[i].km > rMax) rMax = runPts[i].km;
                }

                TrackVariant bestVar = null;
                double bestDist = double.MaxValue;
                for (int vi = 0; vi < store.trackVariants.Count; vi++)
                {
                    TrackVariant tv = store.trackVariants[vi];
                    if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;
                    string tvDir = NormalizePruneDir(tv.direction);
                    if (!string.IsNullOrEmpty(normDir) && !string.IsNullOrEmpty(tvDir) && tvDir != normDir) continue;

                    double candDist = ScoreTrackVariantMatchM(tv, runPts, rMin, rMax);
                    // Strict parallel-track separation guard: >9.0m creates/keeps distinct TrackVariant, <=9.0m merges or extends cleanly
                    if (candDist <= 9.0 && candDist < bestDist)
                    {
                        bestDist = candDist;
                        bestVar = tv;
                    }
                }

                if (bestVar == null && runPts.Count <= 2 && Math.Abs(rMax - rMin) < 0.025)
                {
                    GeoTrackPoint refPt = runPts[0];
                    double bestStandstillDist = 15.0;
                    for (int vi = 0; vi < store.trackVariants.Count; vi++)
                    {
                        TrackVariant tv = store.trackVariants[vi];
                        if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;
                        string tvDir = NormalizePruneDir(tv.direction);
                        if (!string.IsNullOrEmpty(normDir) && !string.IsNullOrEmpty(tvDir) && tvDir != normDir) continue;
                        double dNode = MinDistanceToPolylineM(refPt.lat, refPt.lon, tv.nodes);
                        if (dNode <= bestStandstillDist)
                        {
                            bestStandstillDist = dNode;
                            bestVar = tv;
                        }
                    }
                }

                if (bestVar != null)
                {
                    bestVar.nodes = MergePointsIntoNodeList(bestVar.nodes, runPts, normDir, 9.0, store.signalAnchors);
                    bestVar.samples += runPts.Count;
                    UpdateVariantRange(bestVar);
                    lastVarId = bestVar.variantId;
                }
                else
                {
                    TrackVariant nv = new TrackVariant();
                    nv.variantId = "v" + (store.trackVariants.Count + 1).ToString(CultureInfo.InvariantCulture);
                    nv.direction = normDir;
                    nv.nodes = MergePointsIntoNodeList(null, runPts, normDir, 120.0, store.signalAnchors);
                    nv.samples = runPts.Count;
                    UpdateVariantRange(nv);
                    if (nv.minKm == 0.0 && nv.maxKm == 0.0 && (rMin != 0.0 || rMax != 0.0))
                    {
                        nv.minKm = Math.Round(rMin, 3);
                        nv.maxKm = Math.Round(rMax, 3);
                    }
                    store.trackVariants.Add(nv);
                    lastVarId = nv.variantId;
                }
            }
            return lastVarId;
        }

        public static Dictionary<string, object> ConsolidateTrackVariants(string filePath)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["before"] = 0;
            res["after"] = 0;
            res["mergedTrack"] = 0;
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath)) return res;

            RouteGpsStore store = LoadStore(filePath);
            if (store.trackVariants == null || store.trackVariants.Count <= 1)
            {
                int c = store.trackVariants != null ? store.trackVariants.Count : 0;
                res["before"] = c;
                res["after"] = c;
                res["mergedTrack"] = store.mergedTrack != null ? store.mergedTrack.Count : 0;
                return res;
            }

            int beforeCount = store.trackVariants.Count;
            res["before"] = beforeCount;

            store.trackVariants.Sort(delegate(TrackVariant a, TrackVariant b)
            {
                string da = NormalizePruneDir(a != null ? a.direction : "");
                string db = NormalizePruneDir(b != null ? b.direction : "");
                int dc = string.CompareOrdinal(da, db);
                if (dc != 0) return dc;
                double ma = a != null ? a.minKm : 0.0;
                double mb = b != null ? b.minKm : 0.0;
                int mc = ma.CompareTo(mb);
                if (mc != 0) return mc;
                return (a != null ? a.maxKm : 0.0).CompareTo(b != null ? b.maxKm : 0.0);
            });

            bool changed = true;
            while (changed)
            {
                changed = false;
                for (int i = 0; i < store.trackVariants.Count && !changed; i++)
                {
                    TrackVariant tvA = store.trackVariants[i];
                    if (tvA == null || tvA.nodes == null || tvA.nodes.Count == 0) continue;
                    string dirA = NormalizePruneDir(tvA.direction);
                    for (int j = i + 1; j < store.trackVariants.Count; j++)
                    {
                        TrackVariant tvB = store.trackVariants[j];
                        if (tvB == null || tvB.nodes == null || tvB.nodes.Count == 0) continue;
                        string dirB = NormalizePruneDir(tvB.direction);
                        if (!string.IsNullOrEmpty(dirA) && !string.IsNullOrEmpty(dirB) && dirA != dirB) continue;

                        List<GeoTrackPoint> ptsB = NodesToGeoTrackPoints(tvB.nodes, !string.IsNullOrEmpty(dirA) ? dirA : dirB);
                        double dAB = ScoreTrackVariantMatchM(tvA, ptsB, tvB.minKm, tvB.maxKm);
                        if (dAB > 9.0)
                        {
                            List<GeoTrackPoint> ptsA = NodesToGeoTrackPoints(tvA.nodes, !string.IsNullOrEmpty(dirB) ? dirB : dirA);
                            dAB = ScoreTrackVariantMatchM(tvB, ptsA, tvA.minKm, tvA.maxKm);
                        }
                        if (dAB <= 9.0)
                        {
                            string effDir = !string.IsNullOrEmpty(dirA) ? dirA : dirB;
                            tvA.nodes = MergePointsIntoNodeList(tvA.nodes, ptsB, effDir, 9.0, store.signalAnchors);
                            tvA.samples += tvB.samples;
                            UpdateVariantRange(tvA);
                            store.trackVariants.RemoveAt(j);
                            changed = true;
                            break;
                        }
                    }
                }
            }

            for (int i = 0; i < store.trackVariants.Count; i++)
            {
                store.trackVariants[i].variantId = "v" + (i + 1).ToString(CultureInfo.InvariantCulture);
            }
            RebuildMergedTrackFromVariants(store);
            if (store.trackVariants.Count != beforeCount)
            {
                SaveStore(filePath, store);
            }
            res["after"] = store.trackVariants.Count;
            res["mergedTrack"] = store.mergedTrack != null ? store.mergedTrack.Count : 0;
            return res;
        }

        private static void RebuildMergedTrackFromVariants(RouteGpsStore store)
        {
            if (store == null) return;
            if (store.trackVariants == null || store.trackVariants.Count == 0)
            {
                MergeIntoMergedTrack(store, null);
                return;
            }

            List<TrackVariant> ordered = new List<TrackVariant>(store.trackVariants);
            ordered.Sort(delegate(TrackVariant a, TrackVariant b)
            {
                return b.samples.CompareTo(a.samples);
            });

            List<MergedTrackNode> combined = new List<MergedTrackNode>();
            List<double> coveredKms = new List<double>();
            for (int vi = 0; vi < ordered.Count; vi++)
            {
                TrackVariant tv = ordered[vi];
                if (tv == null || tv.nodes == null) continue;
                for (int ni = 0; ni < tv.nodes.Count; ni++)
                {
                    MergedTrackNode n = tv.nodes[ni];
                    if (vi == 0)
                    {
                        combined.Add(n);
                        coveredKms.Add(n.km);
                    }
                    else
                    {
                        bool alreadyCovered = false;
                        for (int ci = 0; ci < coveredKms.Count; ci++)
                        {
                            if (Math.Abs(coveredKms[ci] - n.km) <= 0.03)
                            {
                                alreadyCovered = true;
                                break;
                            }
                        }
                        if (!alreadyCovered)
                        {
                            combined.Add(n);
                            coveredKms.Add(n.km);
                        }
                    }
                }
            }
            combined.Sort(delegate(MergedTrackNode a, MergedTrackNode b) { return a.km.CompareTo(b.km); });
            store.mergedTrack = SimplifyDouglasPeucker(combined, 0.5, store.signalAnchors);
        }

        private static void MergeIntoMergedTrack(RouteGpsStore store, List<GeoTrackPoint> extraPoints)
        {
            if (store == null) return;
            if (store.trackVariants != null && store.trackVariants.Count > 0 && (extraPoints == null || extraPoints.Count == 0))
            {
                RebuildMergedTrackFromVariants(store);
                return;
            }
            List<GeoTrackPoint> legacyPts = new List<GeoTrackPoint>();
            if (store.sessions != null)
            {
                for (int i = 0; i < store.sessions.Count; i++)
                {
                    GpsSessionRecord rec = store.sessions[i];
                    if (rec.points != null) legacyPts.AddRange(rec.points);
                }
            }
            if (extraPoints != null) legacyPts.AddRange(extraPoints);
            store.mergedTrack = MergePointsIntoNodeList(store.mergedTrack, legacyPts, "asc", 120.0, store.signalAnchors);
        }

        public static Dictionary<string, object> MergeAnchors(
            string filePath,
            string routeId,
            string routeName,
            List<SignalAnchor> incomingAnchors)
        {
            return MergeAnchors(filePath, routeId, routeName, "", "", incomingAnchors);
        }

        private static Dictionary<string, object> MergeAnchorsIntoStore(RouteGpsStore store, List<SignalAnchor> incomingAnchors)
        {
            if (store.signalAnchors == null) store.signalAnchors = new List<SignalAnchor>();

            if (incomingAnchors != null)
            {
                for (int i = 0; i < incomingAnchors.Count; i++)
                {
                    SignalAnchor inc = incomingAnchors[i];
                    if (inc == null) continue;
                    if (Math.Abs(inc.ormLat) <= 1.0 || Math.Abs(inc.ormLon) <= 1.0) continue;
                    if (Math.Abs(inc.tswLat) <= 1.0 || Math.Abs(inc.tswLon) <= 1.0) continue;

                    double shM = HaversineM(inc.ormLat, inc.ormLon, inc.tswLat, inc.tswLon);
                    if (shM > 3500.0) continue;

                    string incKind = (inc.kind == "station") ? "station" : "signal";
                    string incDir = (inc.dir ?? "").Trim().ToLowerInvariant();
                    string incVar = !string.IsNullOrEmpty(inc.variantId) ? inc.variantId : InferVariantIdForPoint(store, inc.tswLat, inc.tswLon, incDir);
                    SignalAnchor match = null;
                    bool idCollidedLaterally = false;
                    for (int j = 0; j < store.signalAnchors.Count; j++)
                    {
                        SignalAnchor ex = store.signalAnchors[j];
                        if (ex.kind != incKind) continue;
                        double latDistM = HaversineM(ex.tswLat, ex.tswLon, inc.tswLat, inc.tswLon);
                        if (!string.IsNullOrEmpty(inc.id) && ex.id == inc.id)
                        {
                            // Parallel-track anchor protection: NEVER overwrite an anchor on another variant or >12m away laterally
                            bool sameOrOpenVar = string.IsNullOrEmpty(incVar) || string.IsNullOrEmpty(ex.variantId) || string.Equals(incVar, ex.variantId, StringComparison.OrdinalIgnoreCase);
                            if (sameOrOpenVar && latDistM <= 12.0)
                            {
                                match = ex;
                                break;
                            }
                            idCollidedLaterally = true;
                            continue;
                        }
                        string exDir = (ex.dir ?? "").Trim().ToLowerInvariant();
                        bool dirOk = string.IsNullOrEmpty(incDir) || string.IsNullOrEmpty(exDir) || incDir == exDir;
                        bool varOk = string.IsNullOrEmpty(incVar) || string.IsNullOrEmpty(ex.variantId) || incVar == ex.variantId;
                        if (dirOk && varOk && Math.Abs(ex.km - inc.km) <= 0.12 && latDistM <= 12.0)
                        {
                            match = ex;
                            break;
                        }
                    }

                    if (match != null)
                    {
                        int n = Math.Max(1, match.samples);
                        int incW = Math.Max(1, inc.samples);
                        match.tswLat = Math.Round((match.tswLat * n + inc.tswLat * incW) / (n + incW), 7);
                        match.tswLon = Math.Round((match.tswLon * n + inc.tswLon * incW) / (n + incW), 7);
                        match.samples = n + incW;
                        if (inc.ormLat != 0.0 && match.ormLat == 0.0)
                        {
                            match.ormLat = Math.Round(inc.ormLat, 7);
                            match.ormLon = Math.Round(inc.ormLon, 7);
                        }
                        match.dLat = Math.Round(match.tswLat - match.ormLat, 7);
                        match.dLon = Math.Round(match.tswLon - match.ormLon, 7);
                        match.shiftM = Math.Round(HaversineM(match.ormLat, match.ormLon, match.tswLat, match.tswLon), 1);
                        match.confidence = (incKind == "signal") ? 1.0 : 0.6;
                        if (!string.IsNullOrEmpty(inc.label)) match.label = inc.label;
                        if (!string.IsNullOrEmpty(inc.tag)) match.tag = inc.tag;
                        if (!string.IsNullOrEmpty(inc.refCode)) match.refCode = inc.refCode;
                        if (!string.IsNullOrEmpty(inc.source)) match.source = inc.source;
                        if (!string.IsNullOrEmpty(incVar) && string.IsNullOrEmpty(match.variantId)) match.variantId = incVar;
                    }
                    else
                    {
                        SignalAnchor na = new SignalAnchor();
                        string baseId = !string.IsNullOrEmpty(inc.id) ? inc.id : string.Format(CultureInfo.InvariantCulture, "{0}:{1}:{2:0.00}", incKind, incDir, inc.km);
                        if (idCollidedLaterally)
                        {
                            string vTag = !string.IsNullOrEmpty(incVar) ? incVar : ("v" + (store.signalAnchors.Count + 1).ToString(CultureInfo.InvariantCulture));
                            baseId = baseId + "__" + vTag;
                        }
                        na.id = baseId;
                        na.kind = incKind;
                        na.tag = inc.tag ?? "";
                        na.label = inc.label ?? "";
                        na.refCode = inc.refCode ?? "";
                        na.dir = incDir;
                        na.km = Math.Round(inc.km, 3);
                        na.ormLat = Math.Round(inc.ormLat, 7);
                        na.ormLon = Math.Round(inc.ormLon, 7);
                        na.tswLat = Math.Round(inc.tswLat, 7);
                        na.tswLon = Math.Round(inc.tswLon, 7);
                        na.dLat = Math.Round(na.tswLat - na.ormLat, 7);
                        na.dLon = Math.Round(na.tswLon - na.ormLon, 7);
                        na.shiftM = Math.Round(shM, 1);
                        na.confidence = (incKind == "signal") ? 1.0 : 0.6;
                        na.samples = Math.Max(1, inc.samples);
                        na.source = !string.IsNullOrEmpty(inc.source) ? inc.source : "tsw-calib";
                        na.variantId = incVar;
                        store.signalAnchors.Add(na);
                    }
                }
            }

            // Sort monotonically by km and run local spatial consistency outlier filter
            store.signalAnchors.Sort(delegate(SignalAnchor a, SignalAnchor b) { return a.km.CompareTo(b.km); });

            int validSig = 0;
            int validSt = 0;
            for (int i = 0; i < store.signalAnchors.Count; i++)
            {
                SignalAnchor cur = store.signalAnchors[i];
                List<SignalAnchor> nbrs = new List<SignalAnchor>();
                for (int j = 0; j < store.signalAnchors.Count; j++)
                {
                    if (i == j) continue;
                    SignalAnchor nb = store.signalAnchors[j];
                    if (Math.Abs(nb.km - cur.km) <= 15.0)
                    {
                        nbrs.Add(nb);
                    }
                }
                if (nbrs.Count < 3)
                {
                    nbrs.Clear();
                    for (int j = 0; j < store.signalAnchors.Count; j++)
                    {
                        if (i == j) continue;
                        SignalAnchor nb = store.signalAnchors[j];
                        if (Math.Abs(nb.km - cur.km) <= 35.0)
                        {
                            nbrs.Add(nb);
                        }
                    }
                }
                nbrs.Sort(delegate(SignalAnchor a, SignalAnchor b)
                {
                    int aPri = (a.kind == "signal") ? 0 : 1;
                    int bPri = (b.kind == "signal") ? 0 : 1;
                    if (aPri != bPri) return aPri.CompareTo(bPri);
                    return Math.Abs(a.km - cur.km).CompareTo(Math.Abs(b.km - cur.km));
                });
                if (nbrs.Count > 5) nbrs.RemoveRange(5, nbrs.Count - 5);

                bool isOutlier = false;
                if (nbrs.Count >= 3)
                {
                    List<double> dLats = new List<double>(nbrs.Count);
                    List<double> dLons = new List<double>(nbrs.Count);
                    double maxNbrSpanKm = 0.0;
                    for (int n = 0; n < nbrs.Count; n++)
                    {
                        dLats.Add(nbrs[n].dLat);
                        dLons.Add(nbrs[n].dLon);
                        double dKm = Math.Abs(nbrs[n].km - cur.km);
                        if (dKm > maxNbrSpanKm) maxNbrSpanKm = dKm;
                    }
                    dLats.Sort();
                    dLons.Sort();
                    int mid = dLats.Count / 2;
                    double medDLat = (dLats.Count % 2 == 1) ? dLats[mid] : ((dLats[mid - 1] + dLats[mid]) * 0.5);
                    double medDLon = (dLons.Count % 2 == 1) ? dLons[mid] : ((dLons[mid - 1] + dLons[mid]) * 0.5);
                    double cosL = Math.Cos(cur.ormLat * Math.PI / 180.0);
                    double errM = Math.Sqrt(Math.Pow((cur.dLat - medDLat) * 111132.0, 2) + Math.Pow((cur.dLon - medDLon) * 111320.0 * cosL, 2));
                    double maxAllowedErrM = Math.Max(450.0, maxNbrSpanKm * 25.0);
                    if (errM > maxAllowedErrM)
                    {
                        isOutlier = true;
                    }
                }

                cur.confidence = isOutlier ? 0.1 : ((cur.kind == "signal") ? 1.0 : 0.6);
                if (cur.confidence >= 0.5)
                {
                    if (cur.kind == "signal") validSig++;
                    else validSt++;
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["anchorCount"] = store.signalAnchors.Count;
            res["validSignalAnchors"] = validSig;
            res["validStationAnchors"] = validSt;
            return res;
        }

        public static Dictionary<string, object> MergeAnchors(
            string filePath,
            string routeId,
            string routeName,
            string dlcId,
            string segmentId,
            List<SignalAnchor> incomingAnchors)
        {
            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (!string.IsNullOrEmpty(routeId)) store.routeId = routeId;
                if (!string.IsNullOrEmpty(routeName)) store.routeName = routeName;
                if (!string.IsNullOrEmpty(dlcId)) store.dlcId = dlcId;
                if (!string.IsNullOrEmpty(segmentId)) store.segmentId = segmentId;
                Dictionary<string, object> res = MergeAnchorsIntoStore(store, incomingAnchors);
                SaveStore(filePath, store);
                return res;
            }
        }

        public static List<SignalAnchor> BuildEffectiveAnchorList(List<SignalAnchor> allAnchors)
        {
            List<SignalAnchor> eff = new List<SignalAnchor>();
            if (allAnchors == null || allAnchors.Count == 0) return eff;

            // 1) Collect valid primary signal anchors, sorted by km, deduplicated within 0.03 km
            List<SignalAnchor> sigs = new List<SignalAnchor>();
            List<SignalAnchor> stations = new List<SignalAnchor>();
            for (int i = 0; i < allAnchors.Count; i++)
            {
                SignalAnchor a = allAnchors[i];
                if (a == null || a.confidence < 0.5) continue;
                if (Math.Abs(a.ormLat) <= 1.0 || Math.Abs(a.tswLat) <= 1.0) continue;
                if (a.kind == "signal") sigs.Add(a);
                else if (a.kind == "station") stations.Add(a);
            }
            sigs.Sort(delegate(SignalAnchor a, SignalAnchor b) { return a.km.CompareTo(b.km); });
            stations.Sort(delegate(SignalAnchor a, SignalAnchor b) { return a.km.CompareTo(b.km); });

            for (int i = 0; i < sigs.Count; i++)
            {
                SignalAnchor s = sigs[i];
                if (eff.Count > 0 && Math.Abs(s.km - eff[eff.Count - 1].km) < 0.03)
                {
                    SignalAnchor prev = eff[eff.Count - 1];
                    int w1 = Math.Max(1, prev.samples);
                    int w2 = Math.Max(1, s.samples);
                    int wTot = w1 + w2;
                    prev.km = (prev.km * w1 + s.km * w2) / wTot;
                    prev.ormLat = (prev.ormLat * w1 + s.ormLat * w2) / wTot;
                    prev.ormLon = (prev.ormLon * w1 + s.ormLon * w2) / wTot;
                    prev.tswLat = (prev.tswLat * w1 + s.tswLat * w2) / wTot;
                    prev.tswLon = (prev.tswLon * w1 + s.tswLon * w2) / wTot;
                    prev.dLat = prev.tswLat - prev.ormLat;
                    prev.dLon = prev.tswLon - prev.ormLon;
                    prev.shiftM = HaversineM(prev.ormLat, prev.ormLon, prev.tswLat, prev.tswLon);
                    prev.samples = wTot;
                }
                else
                {
                    SignalAnchor clone = new SignalAnchor();
                    clone.id = s.id;
                    clone.kind = s.kind;
                    clone.tag = s.tag;
                    clone.label = s.label;
                    clone.refCode = s.refCode;
                    clone.dir = s.dir;
                    clone.km = s.km;
                    clone.ormLat = s.ormLat;
                    clone.ormLon = s.ormLon;
                    clone.tswLat = s.tswLat;
                    clone.tswLon = s.tswLon;
                    clone.dLat = s.tswLat - s.ormLat;
                    clone.dLon = s.tswLon - s.ormLon;
                    clone.shiftM = s.shiftM;
                    clone.confidence = s.confidence;
                    clone.samples = s.samples;
                    clone.source = s.source;
                    eff.Add(clone);
                }
            }

            // 2) Insert station anchors ONLY in gaps >= 1.2 km from any primary signal anchor
            for (int i = 0; i < stations.Count; i++)
            {
                SignalAnchor st = stations[i];
                bool nearSig = false;
                for (int j = 0; j < sigs.Count; j++)
                {
                    if (Math.Abs(sigs[j].km - st.km) <= 1.2)
                    {
                        nearSig = true;
                        break;
                    }
                }
                if (!nearSig)
                {
                    SignalAnchor clone = new SignalAnchor();
                    clone.id = st.id;
                    clone.kind = st.kind;
                    clone.tag = st.tag;
                    clone.label = st.label;
                    clone.refCode = st.refCode;
                    clone.dir = st.dir;
                    clone.km = st.km;
                    clone.ormLat = st.ormLat;
                    clone.ormLon = st.ormLon;
                    clone.tswLat = st.tswLat;
                    clone.tswLon = st.tswLon;
                    clone.dLat = st.tswLat - st.ormLat;
                    clone.dLon = st.tswLon - st.ormLon;
                    clone.shiftM = st.shiftM;
                    clone.confidence = st.confidence;
                    clone.samples = st.samples;
                    clone.source = st.source;
                    eff.Add(clone);
                }
            }

            eff.Sort(delegate(SignalAnchor a, SignalAnchor b) { return a.km.CompareTo(b.km); });
            return eff;
        }

        private static string FormatAnchorName(SignalAnchor a)
        {
            if (a == null) return "";
            string lbl = !string.IsNullOrEmpty(a.label) ? a.label : a.tag;
            return string.Format(CultureInfo.InvariantCulture, "{0} (km {1:0.00})", lbl, a.km);
        }

        private static OffsetTransformResult TransformOrmPointWithAnchors(
            RouteGpsStore store,
            List<SignalAnchor> anc,
            string id,
            string kind,
            string label,
            double ormLat,
            double ormLon,
            double? optKm,
            bool snapToTrack)
        {
            OffsetTransformResult res = new OffsetTransformResult();
            res.id = id ?? "";
            res.kind = kind ?? "";
            res.label = label ?? "";
            res.ormLat = Math.Round(ormLat, 7);
            res.ormLon = Math.Round(ormLon, 7);
            res.tswLat = res.ormLat;
            res.tswLon = res.ormLon;
            res.dLat = 0.0;
            res.dLon = 0.0;
            res.shiftM = 0.0;
            res.snappedToTrack = false;
            res.trackDistM = -1.0;
            res.anchorLeft = "";
            res.anchorRight = "";

            if (anc == null || anc.Count == 0 || Math.Abs(ormLat) <= 1.0 || Math.Abs(ormLon) <= 1.0)
            {
                res.km = optKm.HasValue ? Math.Round(optKm.Value, 3) : 0.0;
                res.method = "no_anchors";
                return res;
            }

            bool hasKm = optKm.HasValue && !double.IsNaN(optKm.Value) && !double.IsInfinity(optKm.Value);
            double km = hasKm ? optKm.Value : 0.0;
            SignalAnchor leftA = anc[0];
            SignalAnchor rightA = anc[anc.Count - 1];
            bool isClamped = false;

            if (anc.Count == 1)
            {
                leftA = anc[0];
                rightA = anc[0];
                if (!hasKm) km = anc[0].km;
                isClamped = true;
            }
            else if (hasKm)
            {
                if (km <= anc[0].km)
                {
                    leftA = anc[0];
                    rightA = anc[0];
                    isClamped = true;
                }
                else if (km >= anc[anc.Count - 1].km)
                {
                    leftA = anc[anc.Count - 1];
                    rightA = anc[anc.Count - 1];
                    isClamped = true;
                }
                else
                {
                    for (int i = 0; i < anc.Count - 1; i++)
                    {
                        if (km >= anc[i].km && km <= anc[i + 1].km)
                        {
                            leftA = anc[i];
                            rightA = anc[i + 1];
                            break;
                        }
                    }
                }
            }
            else
            {
                // Project (ormLat, ormLon) onto ORM anchor polyline to derive local km and bracketing anchors
                double cosLat = Math.Cos(ormLat * Math.PI / 180.0);
                double mLat = 111132.0;
                double mLon = 111320.0 * cosLat;
                double bestDist = double.MaxValue;
                double bestT = 0.0;
                int bestIdx = 0;

                for (int i = 0; i < anc.Count - 1; i++)
                {
                    SignalAnchor a = anc[i];
                    SignalAnchor b = anc[i + 1];
                    double ax = (a.ormLon - ormLon) * mLon;
                    double ay = (a.ormLat - ormLat) * mLat;
                    double bx = (b.ormLon - ormLon) * mLon;
                    double by = (b.ormLat - ormLat) * mLat;
                    double dx = bx - ax;
                    double dy = by - ay;
                    double lenSq = dx * dx + dy * dy;
                    double t = 0.0;
                    if (lenSq > 1.0)
                    {
                        t = Math.Max(0.0, Math.Min(1.0, -(ax * dx + ay * dy) / lenSq));
                    }
                    double px = ax + t * dx;
                    double py = ay + t * dy;
                    double dM = Math.Sqrt(px * px + py * py);
                    if (dM < bestDist)
                    {
                        bestDist = dM;
                        bestT = t;
                        bestIdx = i;
                    }
                }
                leftA = anc[bestIdx];
                rightA = anc[bestIdx + 1];
                km = leftA.km + bestT * (rightA.km - leftA.km);
                if (bestIdx == 0 && bestT <= 0.0001) isClamped = true;
                if (bestIdx == anc.Count - 2 && bestT >= 0.9999) isClamped = true;
            }

            double dLat;
            double dLon;
            string method;
            if (isClamped || leftA == rightA)
            {
                dLat = leftA.dLat;
                dLon = leftA.dLon;
                method = "boundary_clamp";
            }
            else
            {
                double span = Math.Max(0.001, rightA.km - leftA.km);
                double t = Math.Max(0.0, Math.Min(1.0, (km - leftA.km) / span));
                dLat = leftA.dLat + t * (rightA.dLat - leftA.dLat);
                dLon = leftA.dLon + t * (rightA.dLon - leftA.dLon);
                method = (leftA.kind == "station" && rightA.kind == "station") ? "station_fallback" : "signal_interp";
            }

            double predLat = ormLat + dLat;
            double predLon = ormLon + dLon;
            double finalLat = predLat;
            double finalLon = predLon;

            // Optional orthogonal snap onto persistent 20 Hz mergedTrack
            if (snapToTrack && store != null && store.mergedTrack != null && store.mergedTrack.Count >= 2)
            {
                List<MergedTrackNode> mt = store.mergedTrack;
                double cosLat = Math.Cos(predLat * Math.PI / 180.0);
                double mLat = 111132.0;
                double mLon = 111320.0 * cosLat;
                double bestTrackDist = double.MaxValue;
                double snapLat = predLat;
                double snapLon = predLon;

                bool useKmWindow = hasKm || anc.Count >= 1;
                for (int pass = 0; pass < 2; pass++)
                {
                    bool filterKm = (pass == 0 && useKmWindow);
                    for (int i = 0; i < mt.Count - 1; i++)
                    {
                        MergedTrackNode a = mt[i];
                        MergedTrackNode b = mt[i + 1];
                        if (filterKm)
                        {
                            double segMinKm = Math.Min(a.km, b.km);
                            double segMaxKm = Math.Max(a.km, b.km);
                            if (segMaxKm < km - 1.5 || segMinKm > km + 1.5) continue;
                        }
                        double ax = (a.lon - predLon) * mLon;
                        double ay = (a.lat - predLat) * mLat;
                        double bx = (b.lon - predLon) * mLon;
                        double by = (b.lat - predLat) * mLat;
                        double dx = bx - ax;
                        double dy = by - ay;
                        double lenSq = dx * dx + dy * dy;
                        // Guard against missing-gap jumps (>500m)
                        if (lenSq > 500.0 * 500.0) continue;
                        double t = 0.0;
                        if (lenSq > 0.1)
                        {
                            t = Math.Max(0.0, Math.Min(1.0, -(ax * dx + ay * dy) / lenSq));
                        }
                        double px = ax + t * dx;
                        double py = ay + t * dy;
                        double dM = Math.Sqrt(px * px + py * py);
                        if (dM < bestTrackDist)
                        {
                            bestTrackDist = dM;
                            snapLat = a.lat + t * (b.lat - a.lat);
                            snapLon = a.lon + t * (b.lon - a.lon);
                        }
                    }
                    if (bestTrackDist < double.MaxValue) break;
                }

                if (bestTrackDist < double.MaxValue)
                {
                    res.trackDistM = Math.Round(bestTrackDist, 1);
                    if (bestTrackDist <= 120.0)
                    {
                        finalLat = snapLat;
                        finalLon = snapLon;
                        res.snappedToTrack = true;
                        method += "+track_snap";
                    }
                }
            }

            res.km = Math.Round(km, 3);
            res.tswLat = Math.Round(finalLat, 7);
            res.tswLon = Math.Round(finalLon, 7);
            res.dLat = Math.Round(res.tswLat - res.ormLat, 7);
            res.dLon = Math.Round(res.tswLon - res.ormLon, 7);
            res.shiftM = Math.Round(HaversineM(res.ormLat, res.ormLon, res.tswLat, res.tswLon), 1);
            res.anchorLeft = FormatAnchorName(leftA);
            res.anchorRight = FormatAnchorName(rightA);
            res.method = method;
            return res;
        }

        public static OffsetTransformResult TransformOrmPoint(
            RouteGpsStore store,
            string id,
            string kind,
            string label,
            double ormLat,
            double ormLon,
            double? optKm,
            bool snapToTrack)
        {
            List<SignalAnchor> anc = BuildEffectiveAnchorList(store != null ? store.signalAnchors : null);
            return TransformOrmPointWithAnchors(store, anc, id, kind, label, ormLat, ormLon, optKm, snapToTrack);
        }

        public static List<OffsetTransformResult> TransformBatch(
            RouteGpsStore store,
            List<Dictionary<string, object>> points,
            bool snapToTrack)
        {
            List<OffsetTransformResult> results = new List<OffsetTransformResult>();
            if (points == null || points.Count == 0) return results;
            List<SignalAnchor> anc = BuildEffectiveAnchorList(store != null ? store.signalAnchors : null);
            for (int i = 0; i < points.Count; i++)
            {
                Dictionary<string, object> pd = points[i];
                if (pd == null) continue;
                string id = GetDictStr(pd, "id");
                string kind = GetDictStr(pd, "kind");
                string label = GetDictStr(pd, "label");
                double lat = GetDictDbl(pd, "lat", 0.0);
                double lon = GetDictDbl(pd, "lon", 0.0);
                double rawKm = GetDictDbl(pd, "km", double.NaN);
                double? optKm = double.IsNaN(rawKm) ? (double?)null : rawKm;
                results.Add(TransformOrmPointWithAnchors(store, anc, id, kind, label, lat, lon, optKm, snapToTrack));
            }
            return results;
        }

        public static List<Dictionary<string, object>> ListTrackSummaries(string tracksDir)
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            if (string.IsNullOrEmpty(tracksDir) || !Directory.Exists(tracksDir)) return list;

            List<string> allFiles = new List<string>();
            allFiles.AddRange(Directory.GetFiles(tracksDir, "*.gps.json.gz", SearchOption.TopDirectoryOnly));
            allFiles.AddRange(Directory.GetFiles(tracksDir, "*.gps.json", SearchOption.TopDirectoryOnly));
            allFiles.Sort(StringComparer.OrdinalIgnoreCase);

            HashSet<string> seenRouteIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < allFiles.Count; i++)
            {
                string fPath = allFiles[i];
                if (fPath.EndsWith(".gps.json", StringComparison.OrdinalIgnoreCase) && File.Exists(fPath + ".gz"))
                {
                    continue;
                }
                try
                {
                    RouteGpsStore st = LoadStore(fPath);
                    string rKey = !string.IsNullOrEmpty(st.routeId) ? st.routeId : Path.GetFileName(fPath);
                    if (seenRouteIds.Contains(rKey)) continue;
                    seenRouteIds.Add(rKey);

                    int totalPts = 0;
                    double minKm = double.PositiveInfinity;
                    double maxKm = double.NegativeInfinity;
                    List<string> dirs = new List<string>();
                    if (st.sessions != null)
                    {
                        for (int j = 0; j < st.sessions.Count; j++)
                        {
                            GpsSessionRecord sr = st.sessions[j];
                            totalPts += (sr.pointCount > 0 ? sr.pointCount : (sr.points != null ? sr.points.Count : 0));
                            if (!double.IsInfinity(sr.minKm) && sr.minKm < minKm) minKm = sr.minKm;
                            if (!double.IsInfinity(sr.maxKm) && sr.maxKm > maxKm) maxKm = sr.maxKm;
                            if (!string.IsNullOrEmpty(sr.direction) && !dirs.Contains(sr.direction)) dirs.Add(sr.direction);
                        }
                    }
                    int sigAnc = 0;
                    int stAnc = 0;
                    if (st.signalAnchors != null)
                    {
                        for (int j = 0; j < st.signalAnchors.Count; j++)
                        {
                            if (st.signalAnchors[j].confidence < 0.5) continue;
                            if (st.signalAnchors[j].kind == "signal") sigAnc++;
                            else if (st.signalAnchors[j].kind == "station") stAnc++;
                        }
                    }
                    FileInfo fi = new FileInfo(fPath);
                    Dictionary<string, object> row = new Dictionary<string, object>();
                    row["routeId"] = st.routeId;
                    row["routeName"] = st.routeName;
                    row["updatedAt"] = st.updatedAt;
                    row["file"] = Path.GetFileName(fPath);
                    row["fileSizeKb"] = Math.Round(fi.Length / 1024.0, 1);
                    row["sessionCount"] = st.sessions != null ? st.sessions.Count : 0;
                    row["directions"] = dirs;
                    row["rawPoints"] = totalPts;
                    row["mergedPoints"] = st.mergedTrack != null ? st.mergedTrack.Count : 0;
                    row["signalAnchors"] = sigAnc;
                    row["stationAnchors"] = stAnc;
                    row["coveredMinKm"] = double.IsInfinity(minKm) ? 0.0 : Math.Round(minKm, 2);
                    row["coveredMaxKm"] = double.IsInfinity(maxKm) ? 0.0 : Math.Round(maxKm, 2);
                    list.Add(row);
                }
                catch { }
            }
            return list;
        }

        private static bool TryGetCp1252Byte(char ch, out byte b)
        {
            if (ch <= 0xFF)
            {
                b = (byte)ch;
                return true;
            }
            switch (ch)
            {
                case '\u20AC': b = 0x80; return true;
                case '\u201A': b = 0x82; return true;
                case '\u0192': b = 0x83; return true;
                case '\u201E': b = 0x84; return true;
                case '\u2026': b = 0x85; return true;
                case '\u2020': b = 0x86; return true;
                case '\u2021': b = 0x87; return true;
                case '\u02C6': b = 0x88; return true;
                case '\u2030': b = 0x89; return true;
                case '\u0160': b = 0x8A; return true;
                case '\u2039': b = 0x8B; return true;
                case '\u0152': b = 0x8C; return true;
                case '\u017D': b = 0x8E; return true;
                case '\u2018': b = 0x91; return true;
                case '\u2019': b = 0x92; return true;
                case '\u201C': b = 0x93; return true;
                case '\u201D': b = 0x94; return true;
                case '\u2022': b = 0x95; return true;
                case '\u2013': b = 0x96; return true;
                case '\u2014': b = 0x97; return true;
                case '\u02DC': b = 0x98; return true;
                case '\u2122': b = 0x99; return true;
                case '\u0161': b = 0x9A; return true;
                case '\u203A': b = 0x9B; return true;
                case '\u0153': b = 0x9C; return true;
                case '\u017E': b = 0x9E; return true;
                case '\u0178': b = 0x9F; return true;
                default: b = 0; return false;
            }
        }

        public static string FixMojibakeUtf8(string text)
        {
            if (string.IsNullOrEmpty(text)) return text;
            bool maybe = false;
            for (int i = 0; i < text.Length - 1; i++)
            {
                char c = text[i];
                if (c == '\u00C3' || c == '\u00C2' || c == '\u00E2' || c == '\u00F0')
                {
                    maybe = true;
                    break;
                }
            }
            if (!maybe) return text;

            UTF8Encoding strictUtf8 = new UTF8Encoding(false, true);
            StringBuilder sb = new StringBuilder(text.Length);
            int idx = 0;
            while (idx < text.Length)
            {
                byte b0;
                if (TryGetCp1252Byte(text[idx], out b0) && b0 >= 0xC2 && b0 <= 0xF4)
                {
                    int seqLen = (b0 <= 0xDF) ? 2 : ((b0 <= 0xEF) ? 3 : 4);
                    if (idx + seqLen <= text.Length)
                    {
                        byte[] buf = new byte[seqLen];
                        buf[0] = b0;
                        bool okBytes = true;
                        for (int k = 1; k < seqLen; k++)
                        {
                            byte bk;
                            if (!TryGetCp1252Byte(text[idx + k], out bk) || bk < 0x80 || bk > 0xBF)
                            {
                                okBytes = false;
                                break;
                            }
                            buf[k] = bk;
                        }
                        if (okBytes)
                        {
                            try
                            {
                                string decoded = strictUtf8.GetString(buf);
                                if (!string.IsNullOrEmpty(decoded) && decoded.IndexOf('\uFFFD') < 0)
                                {
                                    sb.Append(decoded);
                                    idx += seqLen;
                                    continue;
                                }
                            }
                            catch { }
                        }
                    }
                }
                sb.Append(text[idx]);
                idx++;
            }
            return sb.ToString();
        }

        public static bool IsTswIncompatibleEntry(string tag, string label, string detail)
        {
            string combined = ((tag ?? "") + " " + (label ?? "") + " " + (detail ?? "")).Trim();
            if (string.IsNullOrEmpty(combined)) return false;
            if (Regex.IsMatch(combined, @"\bEl\s*[456]v?\b", RegexOptions.IgnoreCase)) return true;
            if (Regex.IsMatch(combined, @"(?:bügel|buegel)\s*(?:ab|an)|stromabnehmer\s*(?:senken|heben)", RegexOptions.IgnoreCase)) return true;
            return false;
        }

        public static List<SpeedChangeSpec> FilterShortSpeedRaises(
            List<SpeedChangeSpec> changes,
            double curLimitKmh,
            double trainLenM,
            bool cap160)
        {
            List<SpeedChangeSpec> result = new List<SpeedChangeSpec>();
            if (changes == null || changes.Count == 0) return result;

            List<SpeedChangeSpec> sorted = new List<SpeedChangeSpec>(changes);
            sorted.Sort(delegate(SpeedChangeSpec a, SpeedChangeSpec b) { return a.distM.CompareTo(b.distM); });

            double effTrainLen = trainLenM > 10.0 ? trainLenM : 150.0;
            bool[] drop = new bool[sorted.Count];

            // Pass 1: track effective running Vmax & suppress short raises <= trainLenM before a drop
            double prevEff = curLimitKmh > 0.0 ? curLimitKmh : 0.0;
            for (int i = 0; i < sorted.Count; i++)
            {
                SpeedChangeSpec cur = sorted[i];
                if (cur == null || cur.vmax <= 0.0) { drop[i] = true; continue; }
                if (cur.isLa)
                {
                    prevEff = cur.vmax;
                    continue;
                }
                if (cap160 && cur.vmax > 160.0)
                {
                    drop[i] = true;
                    prevEff = cur.vmax;
                    continue;
                }

                bool isRaise = (prevEff > 0.0 && cur.vmax > prevEff);
                if (isRaise)
                {
                    for (int j = i + 1; j < sorted.Count; j++)
                    {
                        SpeedChangeSpec nxt = sorted[j];
                        if (nxt == null || nxt.vmax <= 0.0) continue;
                        double gapM = nxt.distM - cur.distM;
                        if (gapM > effTrainLen) break;
                        if (nxt.vmax < cur.vmax)
                        {
                            drop[i] = true;
                            if (Math.Round(nxt.vmax) == Math.Round(prevEff))
                            {
                                drop[j] = true;
                            }
                            break;
                        }
                    }
                }
                if (!drop[i])
                {
                    prevEff = cur.vmax;
                }
            }

            // Pass 2: collect kept entries & collapse consecutive identical values
            double lastKeptVmax = curLimitKmh > 0.0 ? curLimitKmh : 0.0;
            for (int i = 0; i < sorted.Count; i++)
            {
                if (drop[i]) continue;
                SpeedChangeSpec sp = sorted[i];
                if (!sp.isLa && lastKeptVmax > 0.0 && Math.Round(sp.vmax) == Math.Round(lastKeptVmax)) continue;
                result.Add(sp);
                lastKeptVmax = sp.vmax;
            }
            return result;
        }

        private static string NormalizePruneDir(string dir)
        {
            if (string.IsNullOrEmpty(dir)) return "";
            string d = dir.Trim().ToLowerInvariant();
            if (d == "asc" || d == "desc") return d;
            return "";
        }

        public static List<DrivenKmInterval> ComputeDrivenIntervals(RouteGpsStore store, double edgeMarginKm)
        {
            List<DrivenKmInterval> outIntervals = new List<DrivenKmInterval>();
            if (store == null) return outIntervals;

            double margin = edgeMarginKm >= 0.0 ? edgeMarginKm : 0.15;
            List<MergedTrackNode> track = store.mergedTrack ?? new List<MergedTrackNode>();

            // Prefer directional session ranges when recorded
            Dictionary<string, List<DrivenKmInterval>> byDir = new Dictionary<string, List<DrivenKmInterval>>();
            byDir["asc"] = new List<DrivenKmInterval>();
            byDir["desc"] = new List<DrivenKmInterval>();

            if (store.sessions != null)
            {
                for (int i = 0; i < store.sessions.Count; i++)
                {
                    GpsSessionRecord sr = store.sessions[i];
                    if (sr == null) continue;
                    int ptCnt = sr.pointCount > 0 ? sr.pointCount : (sr.points != null ? sr.points.Count : 0);
                    double lo = Math.Min(sr.minKm, sr.maxKm);
                    double hi = Math.Max(sr.minKm, sr.maxKm);
                    if (ptCnt < 10 || (hi - lo) < 0.4) continue;

                    string d = NormalizePruneDir(sr.direction);
                    if (string.IsNullOrEmpty(d)) continue;

                    DrivenKmInterval iv = new DrivenKmInterval();
                    iv.minKm = lo;
                    iv.maxKm = hi;
                    iv.dir = d;
                    iv.nodeCount = ptCnt;
                    byDir[d].Add(iv);
                }
            }

            foreach (KeyValuePair<string, List<DrivenKmInterval>> kv in byDir)
            {
                List<DrivenKmInterval> raw = kv.Value;
                if (raw.Count == 0) continue;
                raw.Sort(delegate(DrivenKmInterval a, DrivenKmInterval b)
                {
                    int c = a.minKm.CompareTo(b.minKm);
                    return c != 0 ? c : a.maxKm.CompareTo(b.maxKm);
                });

                List<DrivenKmInterval> merged = new List<DrivenKmInterval>();
                for (int i = 0; i < raw.Count; i++)
                {
                    DrivenKmInterval cur = raw[i];
                    if (merged.Count == 0)
                    {
                        merged.Add(cur);
                    }
                    else
                    {
                        DrivenKmInterval prev = merged[merged.Count - 1];
                        if (cur.minKm <= prev.maxKm + 0.25)
                        {
                            if (cur.maxKm > prev.maxKm) prev.maxKm = cur.maxKm;
                            prev.nodeCount += cur.nodeCount;
                        }
                        else
                        {
                            merged.Add(cur);
                        }
                    }
                }

                for (int i = 0; i < merged.Count; i++)
                {
                    DrivenKmInterval m = merged[i];
                    // If mergedTrack is present, confirm at least 2 track nodes fall near/in the interval
                    // (do NOT break on Douglas-Peucker straight-segment spans of several km)
                    if (track.Count > 0)
                    {
                        int nearNodes = 0;
                        for (int k = 0; k < track.Count; k++)
                        {
                            if (track[k].km >= m.minKm - 0.5 && track[k].km <= m.maxKm + 0.5) nearNodes++;
                        }
                        if (nearNodes < 2) continue;
                    }
                    double tLo = m.minKm + margin;
                    double tHi = m.maxKm - margin;
                    if (tHi - tLo < 0.2) continue;
                    DrivenKmInterval trimmed = new DrivenKmInterval();
                    trimmed.minKm = Math.Round(tLo, 4);
                    trimmed.maxKm = Math.Round(tHi, 4);
                    trimmed.dir = kv.Key;
                    trimmed.nodeCount = m.nodeCount;
                    outIntervals.Add(trimmed);
                }
            }

            // Fallback when sessions are empty/legacy, using mergedTrack nodes (split only on > 8 km gaps)
            if (outIntervals.Count == 0 && track.Count >= 4)
            {
                List<MergedTrackNode> sorted = new List<MergedTrackNode>(track);
                sorted.Sort(delegate(MergedTrackNode a, MergedTrackNode b) { return a.km.CompareTo(b.km); });
                double runStart = sorted[0].km;
                double runEnd = sorted[0].km;
                int runNodes = 1;
                for (int i = 1; i < sorted.Count; i++)
                {
                    if (sorted[i].km - runEnd > 8.0)
                    {
                        if (runNodes >= 4 && (runEnd - runStart) >= 0.4)
                        {
                            double tLo = runStart + margin;
                            double tHi = runEnd - margin;
                            if (tHi - tLo >= 0.2)
                            {
                                DrivenKmInterval fb = new DrivenKmInterval();
                                fb.minKm = Math.Round(tLo, 4);
                                fb.maxKm = Math.Round(tHi, 4);
                                fb.dir = "";
                                fb.nodeCount = runNodes;
                                outIntervals.Add(fb);
                            }
                        }
                        runStart = sorted[i].km;
                        runEnd = sorted[i].km;
                        runNodes = 1;
                    }
                    else
                    {
                        runEnd = sorted[i].km;
                        runNodes++;
                    }
                }
                if (runNodes >= 4 && (runEnd - runStart) >= 0.4)
                {
                    double tLo = runStart + margin;
                    double tHi = runEnd - margin;
                    if (tHi - tLo >= 0.2)
                    {
                        DrivenKmInterval fb = new DrivenKmInterval();
                        fb.minKm = Math.Round(tLo, 4);
                        fb.maxKm = Math.Round(tHi, 4);
                        fb.dir = "";
                        fb.nodeCount = runNodes;
                        outIntervals.Add(fb);
                    }
                }
            }

            return outIntervals;
        }

        private static bool IsSignalPruneTag(string tag)
        {
            if (string.IsNullOrEmpty(tag)) return false;
            return tag == "Esig" || tag == "Asig" || tag == "Zsig" || tag == "Bk" || tag == "Sbk" || tag == "Ls";
        }

        private static bool IsSpeedPruneTag(string tag)
        {
            if (string.IsNullOrEmpty(tag)) return true;
            return tag == "Lf 7" || tag == "Lf";
        }

        private static bool KmInIntervals(List<DrivenKmInterval> list, string reqDir, double km)
        {
            for (int i = 0; i < list.Count; i++)
            {
                DrivenKmInterval iv = list[i];
                if (km < iv.minKm || km > iv.maxKm) continue;
                if (string.IsNullOrEmpty(reqDir)) return true;
                if (iv.dir == reqDir || string.IsNullOrEmpty(iv.dir)) return true;
            }
            return false;
        }

        public static string BuildPruneEntryKey(string kind, string tag, string dir, double km, double ormLat, double ormLon)
        {
            string k = (kind ?? "").Trim().ToLowerInvariant();
            string t = (tag ?? "").Trim();
            string d = NormalizePruneDir(dir);
            if (Math.Abs(ormLat) > 1.0 && Math.Abs(ormLon) > 1.0)
            {
                return string.Format(CultureInfo.InvariantCulture, "{0}|{1}|{2}|{3:0.00}|{4:0.0000}|{5:0.0000}", k, t, d, km, ormLat, ormLon);
            }
            return string.Format(CultureInfo.InvariantCulture, "{0}|{1}|{2}|{3:0.00}", k, t, d, km);
        }

        private static Dictionary<string, object> SavePrunedAndTswIntoStore(
            RouteGpsStore store,
            List<PrunedEntryRecord> prunedUpdates,
            List<VerifiedTswEntry> tswEntries)
        {
            if (store.prunedEntries == null) store.prunedEntries = new List<PrunedEntryRecord>();
            if (store.tswOnlyEntries == null) store.tswOnlyEntries = new List<VerifiedTswEntry>();

            string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            int prunedSaved = 0;
            int tswSaved = 0;

            if (prunedUpdates != null)
            {
                for (int i = 0; i < prunedUpdates.Count; i++)
                {
                    PrunedEntryRecord inc = prunedUpdates[i];
                    if (inc == null) continue;
                    string key = !string.IsNullOrEmpty(inc.entryKey)
                        ? inc.entryKey
                        : BuildPruneEntryKey(inc.kind, inc.tag, inc.dir, inc.km, inc.ormLat, inc.ormLon);
                    PrunedEntryRecord match = null;
                    for (int j = 0; j < store.prunedEntries.Count; j++)
                    {
                        PrunedEntryRecord ex = store.prunedEntries[j];
                        if (ex.entryKey == key) { match = ex; break; }
                        if (ex.kind == inc.kind && NormalizePruneDir(ex.dir) == NormalizePruneDir(inc.dir) && Math.Abs(ex.km - inc.km) <= 0.04)
                        {
                            if (Math.Abs(ex.ormLat) <= 1.0 || Math.Abs(inc.ormLat) <= 1.0 || HaversineM(ex.ormLat, ex.ormLon, inc.ormLat, inc.ormLon) <= 15.0)
                            {
                                match = ex;
                                break;
                            }
                        }
                    }
                    if (match != null)
                    {
                        match.hiddenInTsw = inc.hiddenInTsw;
                        match.verified = inc.verified;
                        match.updatedAt = nowIso;
                    }
                    else
                    {
                        PrunedEntryRecord nr = new PrunedEntryRecord();
                        nr.entryKey = key;
                        nr.kind = inc.kind ?? "";
                        nr.tag = inc.tag ?? "";
                        nr.dir = NormalizePruneDir(inc.dir);
                        nr.km = Math.Round(inc.km, 3);
                        nr.ormLat = Math.Round(inc.ormLat, 6);
                        nr.ormLon = Math.Round(inc.ormLon, 6);
                        nr.hiddenInTsw = inc.hiddenInTsw;
                        nr.verified = inc.verified;
                        nr.updatedAt = nowIso;
                        store.prunedEntries.Add(nr);
                    }
                    prunedSaved++;
                }
            }

            if (tswEntries != null)
            {
                for (int i = 0; i < tswEntries.Count; i++)
                {
                    VerifiedTswEntry inc = tswEntries[i];
                    if (inc == null) continue;
                    string incDir = NormalizePruneDir(inc.dir);
                    string incVar = !string.IsNullOrEmpty(inc.variantId) ? inc.variantId : InferVariantIdForPoint(store, inc.lat, inc.lon, incDir);
                    VerifiedTswEntry match = null;
                    bool tswIdCollided = false;
                    for (int j = 0; j < store.tswOnlyEntries.Count; j++)
                    {
                        VerifiedTswEntry ex = store.tswOnlyEntries[j];
                        bool sameOrOpenVar = string.IsNullOrEmpty(incVar) || string.IsNullOrEmpty(ex.variantId) || string.Equals(incVar, ex.variantId, StringComparison.OrdinalIgnoreCase);
                        if (!string.IsNullOrEmpty(inc.id) && ex.id == inc.id)
                        {
                            if (sameOrOpenVar) { match = ex; break; }
                            tswIdCollided = true;
                            continue;
                        }
                        if (sameOrOpenVar && ex.kind == inc.kind && NormalizePruneDir(ex.dir) == incDir && Math.Abs(ex.km - inc.km) <= 0.05)
                        {
                            if (Math.Abs(ex.lat) <= 1.0 || Math.Abs(inc.lat) <= 1.0 || HaversineM(ex.lat, ex.lon, inc.lat, inc.lon) <= 12.0)
                            {
                                match = ex;
                                break;
                            }
                        }
                    }
                    if (match != null)
                    {
                        if (Math.Abs(inc.lat) > 1.0) { match.lat = Math.Round(inc.lat, 6); match.lon = Math.Round(inc.lon, 6); }
                        if (!string.IsNullOrEmpty(inc.label)) match.label = inc.label;
                        if (!string.IsNullOrEmpty(inc.tag)) match.tag = inc.tag;
                        if (!string.IsNullOrEmpty(inc.detail)) match.detail = inc.detail;
                        if (inc.vmax > 0.0) match.vmax = inc.vmax;
                        if (!string.IsNullOrEmpty(incVar) && string.IsNullOrEmpty(match.variantId)) match.variantId = incVar;
                    }
                    else
                    {
                        VerifiedTswEntry nv = new VerifiedTswEntry();
                        string baseTswId = !string.IsNullOrEmpty(inc.id) ? inc.id : string.Format(CultureInfo.InvariantCulture, "tsw:{0}:{1}:{2:0.00}", inc.kind, incDir, inc.km);
                        if (tswIdCollided && !string.IsNullOrEmpty(incVar))
                        {
                            baseTswId = baseTswId + "__" + incVar;
                        }
                        nv.id = baseTswId;
                        nv.kind = inc.kind ?? "";
                        nv.tag = inc.tag ?? "";
                        nv.label = inc.label ?? "";
                        nv.detail = inc.detail ?? "";
                        nv.dir = incDir;
                        nv.km = Math.Round(inc.km, 3);
                        nv.lat = Math.Round(inc.lat, 6);
                        nv.lon = Math.Round(inc.lon, 6);
                        nv.vmax = inc.vmax;
                        nv.refCode = inc.refCode ?? "";
                        nv.variantId = incVar;
                        store.tswOnlyEntries.Add(nv);
                    }
                    tswSaved++;
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = true;
            res["prunedRecords"] = store.prunedEntries.Count;
            res["prunedUpdated"] = prunedSaved;
            res["tswOnlyCount"] = store.tswOnlyEntries.Count;
            res["tswUpdated"] = tswSaved;
            return res;
        }

        public static Dictionary<string, object> SavePrunedAndTswEntries(
            string filePath,
            string routeId,
            string routeName,
            string dlcId,
            string segmentId,
            List<PrunedEntryRecord> prunedUpdates,
            List<VerifiedTswEntry> tswEntries)
        {
            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (!string.IsNullOrEmpty(routeId)) store.routeId = routeId;
                if (!string.IsNullOrEmpty(routeName)) store.routeName = routeName;
                if (!string.IsNullOrEmpty(dlcId)) store.dlcId = dlcId;
                if (!string.IsNullOrEmpty(segmentId)) store.segmentId = segmentId;
                Dictionary<string, object> res = SavePrunedAndTswIntoStore(store, prunedUpdates, tswEntries);
                SaveStore(filePath, store);
                return res;
            }
        }

        private static List<MergedTrackNode> SelectDrivenPolylineForPrune(
            RouteGpsStore store,
            string targetDir,
            List<ObservedPruneItem> obsSignals,
            List<ObservedPruneItem> obsSpeeds,
            List<MergedTrackNode> explicitDriven)
        {
            if (explicitDriven != null && explicitDriven.Count > 0) return explicitDriven;
            if (store == null) return null;

            if (store.trackVariants != null && store.trackVariants.Count > 0)
            {
                List<TrackVariant> cands = new List<TrackVariant>();
                for (int i = 0; i < store.trackVariants.Count; i++)
                {
                    TrackVariant tv = store.trackVariants[i];
                    if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;
                    string vd = NormalizePruneDir(tv.direction);
                    if (string.IsNullOrEmpty(targetDir) || string.IsNullOrEmpty(vd) || vd == targetDir) cands.Add(tv);
                }
                if (cands.Count == 1) return cands[0].nodes;
                if (cands.Count > 1)
                {
                    // Match against live GPS observations if available so we strictly prune ONLY the driven variant
                    List<ObservedPruneItem> gpsObs = new List<ObservedPruneItem>();
                    if (obsSignals != null)
                    {
                        for (int i = 0; i < obsSignals.Count; i++)
                        {
                            if (Math.Abs(obsSignals[i].lat) > 1.0 && Math.Abs(obsSignals[i].lon) > 1.0) gpsObs.Add(obsSignals[i]);
                        }
                    }
                    if (obsSpeeds != null)
                    {
                        for (int i = 0; i < obsSpeeds.Count; i++)
                        {
                            if (Math.Abs(obsSpeeds[i].lat) > 1.0 && Math.Abs(obsSpeeds[i].lon) > 1.0) gpsObs.Add(obsSpeeds[i]);
                        }
                    }
                    if (gpsObs.Count > 0)
                    {
                        TrackVariant bestTv = cands[0];
                        double bestMed = double.MaxValue;
                        for (int vi = 0; vi < cands.Count; vi++)
                        {
                            List<double> ds = new List<double>();
                            for (int oi = 0; oi < gpsObs.Count; oi++)
                            {
                                double d = MinDistanceToPolylineM(gpsObs[oi].lat, gpsObs[oi].lon, cands[vi].nodes);
                                if (d < 1e9) ds.Add(d);
                            }
                            if (ds.Count > 0)
                            {
                                ds.Sort();
                                double med = ds[ds.Count / 2];
                                if (med < bestMed) { bestMed = med; bestTv = cands[vi]; }
                            }
                        }
                        return bestTv.nodes;
                    }
                    return cands[0].nodes;
                }
            }
            return store.mergedTrack;
        }

        public static List<PruneEntryDecision> EvaluateGhostPrune(
            RouteGpsStore store,
            List<PruneEntrySpec> entries,
            List<ObservedPruneItem> liveObserved,
            string targetDir,
            double explicitMinKm,
            double explicitMaxKm,
            double sigTolKm,
            double spdTolKm,
            double edgeMarginKm)
        {
            return EvaluateGhostPrune(store, entries, liveObserved, targetDir, explicitMinKm, explicitMaxKm, sigTolKm, spdTolKm, edgeMarginKm, null, 0.0);
        }

        public static List<PruneEntryDecision> EvaluateGhostPrune(
            RouteGpsStore store,
            List<PruneEntrySpec> entries,
            List<ObservedPruneItem> liveObserved,
            string targetDir,
            double explicitMinKm,
            double explicitMaxKm,
            double sigTolKm,
            double spdTolKm,
            double edgeMarginKm,
            List<MergedTrackNode> drivenTrackNodes,
            double maxLateralM)
        {
            List<PruneEntryDecision> decisions = new List<PruneEntryDecision>();
            if (entries == null || entries.Count == 0) return decisions;

            double effSigTol = sigTolKm > 0.0 ? sigTolKm : 0.25;
            double effSpdTol = spdTolKm > 0.0 ? spdTolKm : 0.30;
            double effMargin = edgeMarginKm >= 0.0 ? edgeMarginKm : 0.15;
            string tDir = NormalizePruneDir(targetDir);

            List<DrivenKmInterval> intervals = ComputeDrivenIntervals(store, effMargin);
            if (!double.IsNaN(explicitMinKm) && !double.IsNaN(explicitMaxKm))
            {
                double lo = Math.Min(explicitMinKm, explicitMaxKm) + effMargin;
                double hi = Math.Max(explicitMinKm, explicitMaxKm) - effMargin;
                if (hi - lo >= 0.2)
                {
                    DrivenKmInterval expIv = new DrivenKmInterval();
                    expIv.minKm = Math.Round(lo, 4);
                    expIv.maxKm = Math.Round(hi, 4);
                    expIv.dir = tDir;
                    expIv.nodeCount = 10;
                    intervals.Add(expIv);
                }
            }

            List<ObservedPruneItem> obsSignals = new List<ObservedPruneItem>();
            List<ObservedPruneItem> obsSpeeds = new List<ObservedPruneItem>();
            if (liveObserved != null)
            {
                for (int i = 0; i < liveObserved.Count; i++)
                {
                    ObservedPruneItem o = liveObserved[i];
                    if (o == null) continue;
                    ObservedPruneItem copy = new ObservedPruneItem();
                    copy.kind = (o.kind ?? "").Trim().ToLowerInvariant();
                    copy.tag = o.tag ?? "";
                    copy.dir = NormalizePruneDir(o.dir);
                    copy.km = o.km;
                    copy.lat = o.lat;
                    copy.lon = o.lon;
                    copy.vmax = o.vmax;
                    if (copy.kind == "speed") obsSpeeds.Add(copy);
                    else obsSignals.Add(copy);
                }
            }

            if (store != null && store.signalAnchors != null)
            {
                for (int i = 0; i < store.signalAnchors.Count; i++)
                {
                    SignalAnchor a = store.signalAnchors[i];
                    if (a == null || a.kind != "signal" || a.confidence < 0.5) continue;
                    ObservedPruneItem ao = new ObservedPruneItem();
                    ao.kind = "signal";
                    ao.tag = a.tag ?? "";
                    ao.dir = NormalizePruneDir(a.dir);
                    ao.km = a.km;
                    ao.lat = Math.Abs(a.tswLat) > 1.0 ? a.tswLat : a.ormLat;
                    ao.lon = Math.Abs(a.tswLon) > 1.0 ? a.tswLon : a.ormLon;
                    ao.vmax = 0.0;
                    obsSignals.Add(ao);
                }
            }

            bool hasVerifiedSig = false;
            bool hasVerifiedSpd = false;
            for (int i = 0; i < entries.Count; i++)
            {
                PruneEntrySpec es = entries[i];
                if (es == null || !es.alreadyVerified) continue;
                string k = (es.kind ?? "").Trim().ToLowerInvariant();
                if (k == "marker" && IsSignalPruneTag(es.tag)) hasVerifiedSig = true;
                else if (k == "speed" && IsSpeedPruneTag(es.tag)) hasVerifiedSpd = true;
            }

            bool hasSigEvidence = obsSignals.Count > 0 || hasVerifiedSig;
            bool hasSpdEvidence = obsSpeeds.Count > 0 || hasVerifiedSpd;

            List<MergedTrackNode> effDrivenPoly = (maxLateralM > 0.0)
                ? SelectDrivenPolylineForPrune(store, tDir, obsSignals, obsSpeeds, drivenTrackNodes)
                : null;
            List<SignalAnchor> effAnchorsForPrune = (maxLateralM > 0.0 && store != null)
                ? BuildEffectiveAnchorList(store.signalAnchors)
                : null;

            for (int i = 0; i < entries.Count; i++)
            {
                PruneEntrySpec e = entries[i];
                PruneEntryDecision d = new PruneEntryDecision();
                d.lateralDistM = -1.0;
                if (e == null)
                {
                    d.index = i;
                    d.reason = "null_entry";
                    decisions.Add(d);
                    continue;
                }

                d.index = e.index;
                string kLow = (e.kind ?? "").Trim().ToLowerInvariant();
                bool isSig = (kLow == "marker" && IsSignalPruneTag(e.tag));
                bool isSpd = (kLow == "speed" && IsSpeedPruneTag(e.tag));

                if (!isSig && !isSpd)
                {
                    d.eligible = false;
                    d.inDrivenCoverage = false;
                    d.matchedTsw = false;
                    d.hiddenInTsw = e.currentlyHidden;
                    d.verified = e.alreadyVerified;
                    d.changed = false;
                    d.reason = "protected_infrastructure";
                    decisions.Add(d);
                    continue;
                }

                d.eligible = true;
                string eDir = NormalizePruneDir(e.dir);

                bool inCov = false;
                if (eDir == "asc")
                {
                    inCov = (string.IsNullOrEmpty(tDir) || tDir == "asc") && KmInIntervals(intervals, "asc", e.km);
                }
                else if (eDir == "desc")
                {
                    inCov = (string.IsNullOrEmpty(tDir) || tDir == "desc") && KmInIntervals(intervals, "desc", e.km);
                }
                else
                {
                    // Undirected entries require BOTH asc & desc driven coverage so a one-way run never prunes opposite-direction objects
                    bool covAsc = false;
                    bool covDesc = false;
                    for (int ivIdx = 0; ivIdx < intervals.Count; ivIdx++)
                    {
                        DrivenKmInterval iv = intervals[ivIdx];
                        if (e.km < iv.minKm || e.km > iv.maxKm) continue;
                        if (iv.dir == "asc") covAsc = true;
                        else if (iv.dir == "desc") covDesc = true;
                    }
                    inCov = covAsc && covDesc;
                }
                d.inDrivenCoverage = inCov;

                bool hasEntryCoords = Math.Abs(e.lat) > 1.0 && Math.Abs(e.lon) > 1.0;
                if (inCov && maxLateralM > 0.0 && effDrivenPoly != null && effDrivenPoly.Count > 0 && hasEntryCoords)
                {
                    double latD = MinDistanceToPolylineM(e.lat, e.lon, effDrivenPoly);
                    if (effAnchorsForPrune != null && effAnchorsForPrune.Count > 0)
                    {
                        OffsetTransformResult tr = TransformOrmPointWithAnchors(store, effAnchorsForPrune, e.label, e.kind, e.label, e.lat, e.lon, e.km, false);
                        if (tr.method != "no_anchors")
                        {
                            double ancD = MinDistanceToPolylineM(tr.tswLat, tr.tswLon, effDrivenPoly);
                            if (ancD < latD) latD = ancD;
                        }
                    }
                    d.lateralDistM = Math.Round(latD, 1);
                    if (latD > maxLateralM)
                    {
                        // Parallel track guard: signals on neighboring tracks (>10-15m away) are NEVER pruned or cross-verified!
                        d.matchedTsw = false;
                        d.verified = e.alreadyVerified;
                        d.hiddenInTsw = e.currentlyHidden;
                        d.changed = false;
                        d.reason = "outside_lateral_corridor";
                        decisions.Add(d);
                        continue;
                    }
                }

                bool matched = e.alreadyVerified;
                if (!matched)
                {
                    if (isSig && hasSigEvidence)
                    {
                        for (int oi = 0; oi < obsSignals.Count; oi++)
                        {
                            ObservedPruneItem o = obsSignals[oi];
                            if (!string.IsNullOrEmpty(o.dir) && !string.IsNullOrEmpty(eDir) && o.dir != eDir) continue;
                            bool obsHasCoords = Math.Abs(o.lat) > 1.0 && Math.Abs(o.lon) > 1.0;
                            if (maxLateralM > 0.0 && hasEntryCoords && obsHasCoords)
                            {
                                double pairDistM = HaversineM(o.lat, o.lon, e.lat, e.lon);
                                double kmGapM = Math.Abs(o.km - e.km) * 1000.0;
                                // Even at identical km, reject matches whose lateral offset exceeds track corridor
                                double perpCheck = Math.Sqrt(Math.Max(0.0, pairDistM * pairDistM - kmGapM * kmGapM));
                                if (kmGapM <= effSigTol * 1000.0 && perpCheck > Math.Max(maxLateralM * 2.0, 25.0)) continue;
                            }
                            bool nearKm = Math.Abs(o.km - e.km) <= effSigTol;
                            bool nearGps = false;
                            if (!nearKm && hasEntryCoords && obsHasCoords)
                            {
                                nearGps = HaversineM(o.lat, o.lon, e.lat, e.lon) <= (effSigTol * 1000.0);
                            }
                            if (nearKm || nearGps)
                            {
                                matched = true;
                                break;
                            }
                        }
                    }
                    else if (isSpd && hasSpdEvidence)
                    {
                        for (int oi = 0; oi < obsSpeeds.Count; oi++)
                        {
                            ObservedPruneItem o = obsSpeeds[oi];
                            if (!string.IsNullOrEmpty(o.dir) && !string.IsNullOrEmpty(eDir) && o.dir != eDir) continue;
                            if (o.vmax > 0.0 && e.vmax > 0.0 && Math.Abs(o.vmax - e.vmax) > 15.0) continue;
                            bool obsHasCoords = Math.Abs(o.lat) > 1.0 && Math.Abs(o.lon) > 1.0;
                            if (maxLateralM > 0.0 && hasEntryCoords && obsHasCoords)
                            {
                                double pairDistM = HaversineM(o.lat, o.lon, e.lat, e.lon);
                                double kmGapM = Math.Abs(o.km - e.km) * 1000.0;
                                double perpCheck = Math.Sqrt(Math.Max(0.0, pairDistM * pairDistM - kmGapM * kmGapM));
                                if (kmGapM <= effSpdTol * 1000.0 && perpCheck > Math.Max(maxLateralM * 2.0, 25.0)) continue;
                            }
                            bool nearKm = Math.Abs(o.km - e.km) <= effSpdTol;
                            bool nearGps = false;
                            if (!nearKm && hasEntryCoords && obsHasCoords)
                            {
                                nearGps = HaversineM(o.lat, o.lon, e.lat, e.lon) <= (effSpdTol * 1000.0);
                            }
                            if (nearKm || nearGps)
                            {
                                matched = true;
                                break;
                            }
                        }
                    }
                }

                d.matchedTsw = matched;
                bool hasEvidence = isSig ? hasSigEvidence : hasSpdEvidence;
                if (matched)
                {
                    d.verified = true;
                    d.hiddenInTsw = false;
                    d.changed = e.currentlyHidden || !e.alreadyVerified;
                    d.reason = e.currentlyHidden ? "restored_matched" : "matched_tsw";
                }
                else if (inCov && hasEvidence)
                {
                    d.verified = false;
                    d.hiddenInTsw = true;
                    d.changed = !e.currentlyHidden;
                    d.reason = "pruned_unmatched";
                }
                else
                {
                    d.verified = e.alreadyVerified;
                    d.hiddenInTsw = e.currentlyHidden;
                    d.changed = false;
                    d.reason = inCov ? "no_tsw_evidence" : "outside_coverage";
                }
                decisions.Add(d);
            }

            return decisions;
        }

        private static string NormalizeNodeLabel(string lbl)
        {
            if (string.IsNullOrEmpty(lbl)) return "";
            string s = Regex.Replace(lbl, @"\s*\([^)]*\)", "").Trim().ToLowerInvariant();
            s = Regex.Replace(s, @"\s+", " ");
            return s;
        }

        private static string FlipEntryDir(string dir, bool flip)
        {
            string d = NormalizePruneDir(dir);
            if (!flip || string.IsNullOrEmpty(d)) return d;
            return (d == "asc") ? "desc" : "asc";
        }

        private static bool IsBoundaryNodeCandidate(SegmentEntrySpec e)
        {
            if (e == null) return false;
            if (e.kind == "station") return true;
            if (e.kind == "marker" && (e.tag == "Abzw" || e.tag == "Üst" || e.tag == "Bf" || e.tag == "Bbf")) return true;
            return false;
        }

        private static SegmentEntrySpec CloneEntrySpec(SegmentEntrySpec s)
        {
            SegmentEntrySpec c = new SegmentEntrySpec();
            c.km = s.km;
            c.lat = s.lat;
            c.lon = s.lon;
            c.ormLat = s.ormLat;
            c.ormLon = s.ormLon;
            c.vmax = s.vmax;
            c.hasVmax = s.hasVmax;
            c.kind = s.kind ?? "";
            c.label = s.label ?? "";
            c.detail = s.detail ?? "";
            c.tag = s.tag ?? "";
            c.grad = s.grad;
            c.dir = s.dir ?? "";
            c.stationType = s.stationType ?? "";
            c.bfNegM = s.bfNegM;
            c.bfPosM = s.bfPosM;
            c.hasZsig = s.hasZsig;
            c.ds100 = s.ds100 ?? "";
            c.platformLenM = s.platformLenM;
            c.sidingLenM = s.sidingLenM;
            c.refCode = s.refCode ?? "";
            c.isHp = s.isHp;
            c.isPortal = s.isPortal;
            c.isZs3 = s.isZs3;
            c.noZs3 = s.noZs3;
            c.isGnt = s.isGnt;
            c.gntRegVmax = s.gntRegVmax;
            c.lengthM = s.lengthM;
            c.showVmax = s.showVmax;
            c.hiddenInTsw = s.hiddenInTsw;
            c.verified = s.verified;
            c.tswOnly = s.tswOnly;
            c.segmentId = s.segmentId ?? "";
            c.entryKey = s.entryKey ?? "";
            c.manualEditId = s.manualEditId ?? "";
            c.manualAdded = s.manualAdded;
            c.manualEdited = s.manualEdited;
            c.manualDeleted = s.manualDeleted;
            c.manualRestored = s.manualRestored;
            c.platform = s.platform ?? "";
            c.isScheduledStop = s.isScheduledStop;
            c.isPassingStation = s.isPassingStation;
            c.isFinalStop = s.isFinalStop;
            c.isTunnelExt = s.isTunnelExt;
            c.tunnelOffsetMin = s.tunnelOffsetMin;
            return c;
        }

        public static Dictionary<string, object> SaveManualEdit(
            string filePath,
            string routeId,
            string routeName,
            string dlcId,
            string segmentId,
            ManualElementEdit edit)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (string.IsNullOrEmpty(filePath) || edit == null) return res;

            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (!string.IsNullOrEmpty(routeId)) store.routeId = routeId;
                if (!string.IsNullOrEmpty(routeName)) store.routeName = routeName;
                if (!string.IsNullOrEmpty(dlcId)) store.dlcId = dlcId;
                if (!string.IsNullOrEmpty(segmentId)) store.segmentId = segmentId;
                if (store.manualEdits == null) store.manualEdits = new List<ManualElementEdit>();

                string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                string op = (edit.op ?? "edit").Trim().ToLowerInvariant();
                if (string.IsNullOrEmpty(edit.editId))
                {
                    edit.editId = "me-" + DateTime.UtcNow.ToString("yyyyMMddHHmmssfff", CultureInfo.InvariantCulture) + "-" + (store.manualEdits.Count + 1).ToString(CultureInfo.InvariantCulture);
                }
                edit.op = op;
                edit.dir = NormalizePruneDir(edit.dir);
                edit.origDir = NormalizePruneDir(edit.origDir);
                edit.updatedAt = nowIso;

                ManualElementEdit targetAdd = null;
                if (!string.IsNullOrEmpty(edit.targetKey))
                {
                    for (int i = 0; i < store.manualEdits.Count; i++)
                    {
                        ManualElementEdit ex = store.manualEdits[i];
                        if (ex != null && ex.editId == edit.targetKey && (ex.op == "add" || ex.op == "add_deleted"))
                        {
                            targetAdd = ex;
                            break;
                        }
                    }
                }

                if (targetAdd != null)
                {
                    if (op == "delete")
                    {
                        targetAdd.op = "add_deleted";
                        targetAdd.updatedAt = nowIso;
                    }
                    else if (op == "restore")
                    {
                        targetAdd.op = "add";
                        targetAdd.updatedAt = nowIso;
                    }
                    else if (op == "edit")
                    {
                        targetAdd.km = Math.Round(edit.km, 3);
                        targetAdd.lat = Math.Round(edit.lat, 6);
                        targetAdd.lon = Math.Round(edit.lon, 6);
                        targetAdd.vmax = edit.vmax;
                        targetAdd.hasVmax = edit.hasVmax || edit.vmax > 0.0;
                        targetAdd.kind = edit.kind ?? targetAdd.kind;
                        targetAdd.tag = edit.tag ?? targetAdd.tag;
                        targetAdd.label = edit.label ?? targetAdd.label;
                        targetAdd.detail = edit.detail ?? targetAdd.detail;
                        targetAdd.dir = edit.dir;
                        targetAdd.refCode = edit.refCode ?? "";
                        targetAdd.ds100 = edit.ds100 ?? "";
                        targetAdd.platformLenM = edit.platformLenM;
                        targetAdd.sidingLenM = edit.sidingLenM;
                        targetAdd.lengthM = edit.lengthM;
                        targetAdd.grad = edit.grad;
                        targetAdd.isHp = edit.isHp;
                        targetAdd.isPortal = edit.isPortal;
                        targetAdd.isZs3 = edit.isZs3;
                        targetAdd.updatedAt = nowIso;
                    }
                    edit.editId = targetAdd.editId;
                }
                else if (op == "add" || op == "add_deleted")
                {
                    ManualElementEdit existingSame = null;
                    for (int i = 0; i < store.manualEdits.Count; i++)
                    {
                        if (store.manualEdits[i] != null && store.manualEdits[i].editId == edit.editId)
                        {
                            existingSame = store.manualEdits[i];
                            break;
                        }
                    }
                    if (existingSame != null)
                    {
                        store.manualEdits.Remove(existingSame);
                    }
                    store.manualEdits.Add(edit);
                }
                else
                {
                    if (string.IsNullOrEmpty(edit.targetKey))
                    {
                        edit.targetKey = BuildPruneEntryKey(edit.origKind, edit.origTag, edit.origDir, edit.origKm, edit.origOrmLat, edit.origOrmLon);
                    }
                    ManualElementEdit existingTarget = null;
                    for (int i = store.manualEdits.Count - 1; i >= 0; i--)
                    {
                        ManualElementEdit ex = store.manualEdits[i];
                        if (ex != null && ex.op != "add" && ex.op != "add_deleted" && ex.targetKey == edit.targetKey)
                        {
                            existingTarget = ex;
                            break;
                        }
                    }
                    if (existingTarget != null)
                    {
                        edit.editId = existingTarget.editId;
                        store.manualEdits.Remove(existingTarget);
                    }
                    store.manualEdits.Add(edit);
                }

                SaveStore(filePath, store);
                res["ok"] = true;
                res["editId"] = edit.editId;
                res["manualEditCount"] = store.manualEdits.Count;
                return res;
            }
        }

        public static Dictionary<string, object> RemoveManualEdit(string filePath, string editId)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            res["removed"] = false;
            if (string.IsNullOrEmpty(filePath) || string.IsNullOrEmpty(editId)) return res;

            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (store.manualEdits == null) store.manualEdits = new List<ManualElementEdit>();
                int removed = 0;
                for (int i = store.manualEdits.Count - 1; i >= 0; i--)
                {
                    if (store.manualEdits[i] != null && store.manualEdits[i].editId == editId)
                    {
                        store.manualEdits.RemoveAt(i);
                        removed++;
                    }
                }
                if (removed > 0) SaveStore(filePath, store);
                res["ok"] = true;
                res["removed"] = (removed > 0);
                res["manualEditCount"] = store.manualEdits.Count;
                return res;
            }
        }

        private static SegmentEntrySpec FindManualEditTarget(List<SegmentEntrySpec> entries, ManualElementEdit me)
        {
            if (entries == null || me == null) return null;
            if (!string.IsNullOrEmpty(me.targetKey))
            {
                for (int i = 0; i < entries.Count; i++)
                {
                    SegmentEntrySpec e = entries[i];
                    if (e != null && e.entryKey == me.targetKey) return e;
                }
            }
            string oKind = (me.origKind ?? "").Trim().ToLowerInvariant();
            string oDir = NormalizePruneDir(me.origDir);
            string oNormLbl = NormalizeNodeLabel(me.origLabel);
            SegmentEntrySpec best = null;
            double bestGap = 9999.0;
            for (int i = 0; i < entries.Count; i++)
            {
                SegmentEntrySpec e = entries[i];
                if (e == null) continue;
                string eKind = (e.kind ?? "").Trim().ToLowerInvariant();
                if (!string.IsNullOrEmpty(oKind) && eKind != oKind) continue;
                string eDir = NormalizePruneDir(e.dir);
                if (!string.IsNullOrEmpty(oDir) && !string.IsNullOrEmpty(eDir) && oDir != eDir) continue;

                double dk = Math.Abs(e.km - me.origKm);
                if (dk > 0.12) continue;
                double eOrmLat = Math.Abs(e.ormLat) > 1.0 ? e.ormLat : e.lat;
                double eOrmLon = Math.Abs(e.ormLon) > 1.0 ? e.ormLon : e.lon;
                bool coordNear = (Math.Abs(me.origOrmLat) > 1.0 && Math.Abs(eOrmLat) > 1.0 && HaversineM(me.origOrmLat, me.origOrmLon, eOrmLat, eOrmLon) <= 30.0);
                bool lblMatch = (!string.IsNullOrEmpty(oNormLbl) && NormalizeNodeLabel(e.label) == oNormLbl);
                if ((dk <= 0.06 && (coordNear || Math.Abs(me.origOrmLat) <= 1.0)) || lblMatch)
                {
                    if (dk < bestGap) { bestGap = dk; best = e; }
                }
            }
            return best;
        }

        public static void ApplyManualEditsToEntries(List<SegmentEntrySpec> entries, RouteGpsStore store, string segmentId)
        {
            if (entries == null) return;
            for (int i = 0; i < entries.Count; i++)
            {
                SegmentEntrySpec e = entries[i];
                if (e == null) continue;
                if (!string.IsNullOrEmpty(segmentId) && string.IsNullOrEmpty(e.segmentId)) e.segmentId = segmentId;
                double oLat = Math.Abs(e.ormLat) > 1.0 ? e.ormLat : e.lat;
                double oLon = Math.Abs(e.ormLon) > 1.0 ? e.ormLon : e.lon;
                if (Math.Abs(e.ormLat) <= 1.0 && Math.Abs(oLat) > 1.0) e.ormLat = oLat;
                if (Math.Abs(e.ormLon) <= 1.0 && Math.Abs(oLon) > 1.0) e.ormLon = oLon;
                if (string.IsNullOrEmpty(e.entryKey))
                {
                    e.entryKey = BuildPruneEntryKey(e.kind, e.tag, e.dir, e.km, oLat, oLon);
                }
            }

            if (store == null || store.manualEdits == null || store.manualEdits.Count == 0) return;

            for (int mi = 0; mi < store.manualEdits.Count; mi++)
            {
                ManualElementEdit me = store.manualEdits[mi];
                if (me == null || string.IsNullOrEmpty(me.op)) continue;
                string op = me.op.Trim().ToLowerInvariant();
                if (op == "add" || op == "add_deleted")
                {
                    SegmentEntrySpec ne = new SegmentEntrySpec();
                    ne.km = Math.Round(me.km, 3);
                    ne.lat = Math.Round(me.lat, 6);
                    ne.lon = Math.Round(me.lon, 6);
                    ne.ormLat = ne.lat;
                    ne.ormLon = ne.lon;
                    ne.vmax = me.vmax;
                    ne.hasVmax = me.hasVmax || me.vmax > 0.0;
                    ne.kind = !string.IsNullOrEmpty(me.kind) ? me.kind : "marker";
                    ne.tag = !string.IsNullOrEmpty(me.tag) ? me.tag : "Inf";
                    ne.label = me.label ?? "";
                    ne.detail = me.detail ?? "";
                    ne.dir = NormalizePruneDir(me.dir);
                    ne.refCode = me.refCode ?? "";
                    ne.ds100 = me.ds100 ?? "";
                    ne.platformLenM = me.platformLenM;
                    ne.sidingLenM = me.sidingLenM;
                    ne.lengthM = me.lengthM;
                    ne.grad = me.grad;
                    ne.isHp = me.isHp;
                    ne.isPortal = me.isPortal;
                    ne.isZs3 = me.isZs3;
                    if (ne.kind == "station") ne.stationType = ne.isHp ? "Hp" : "Bf";
                    ne.segmentId = segmentId ?? "";
                    ne.entryKey = me.editId ?? "";
                    ne.manualEditId = me.editId ?? "";
                    ne.manualAdded = true;
                    ne.manualDeleted = (op == "add_deleted");
                    ne.hiddenInTsw = (op == "add_deleted");
                    ne.verified = (op == "add");
                    entries.Add(ne);
                    continue;
                }

                SegmentEntrySpec target = FindManualEditTarget(entries, me);
                if (target == null) continue;
                target.manualEditId = me.editId ?? "";
                if (op == "delete")
                {
                    target.hiddenInTsw = true;
                    target.manualDeleted = true;
                    target.manualRestored = false;
                }
                else if (op == "restore")
                {
                    target.hiddenInTsw = false;
                    target.manualDeleted = false;
                    target.manualRestored = true;
                    target.verified = true;
                }
                else if (op == "edit")
                {
                    if (me.km >= -50.0 && me.km <= 5000.0) target.km = Math.Round(me.km, 3);
                    if (Math.Abs(me.lat) > 1.0 && Math.Abs(me.lon) > 1.0)
                    {
                        target.lat = Math.Round(me.lat, 6);
                        target.lon = Math.Round(me.lon, 6);
                    }
                    if (!string.IsNullOrEmpty(me.kind)) target.kind = me.kind;
                    if (!string.IsNullOrEmpty(me.tag)) target.tag = me.tag;
                    if (!string.IsNullOrEmpty(me.label)) target.label = me.label;
                    if (me.detail != null) target.detail = me.detail;
                    target.dir = NormalizePruneDir(me.dir);
                    if (me.hasVmax || me.vmax > 0.0) { target.vmax = me.vmax; target.hasVmax = true; }
                    if (me.refCode != null) target.refCode = me.refCode;
                    if (me.ds100 != null) target.ds100 = me.ds100;
                    if (me.platformLenM > 0.0) target.platformLenM = me.platformLenM;
                    if (me.sidingLenM > 0.0) target.sidingLenM = me.sidingLenM;
                    if (me.lengthM >= 0.0 && me.lengthM > 0.0) target.lengthM = me.lengthM;
                    target.grad = me.grad;
                    target.isHp = me.isHp;
                    target.isPortal = me.isPortal;
                    target.isZs3 = me.isZs3;
                    target.hiddenInTsw = false;
                    target.manualDeleted = false;
                    target.manualEdited = true;
                    target.verified = true;
                }
            }

            entries.Sort(delegate(SegmentEntrySpec a, SegmentEntrySpec b)
            {
                int kc = a.km.CompareTo(b.km);
                if (kc != 0) return kc;
                int ap = (a.kind == "station") ? 0 : 1;
                int bp = (b.kind == "station") ? 0 : 1;
                if (ap != bp) return ap.CompareTo(bp);
                return string.CompareOrdinal(a.label ?? "", b.label ?? "");
            });
        }

        public static StitchedRouteResult StitchSegments(List<SegmentStitchInput> segments)
        {
            StitchedRouteResult result = new StitchedRouteResult();
            result.entries = new List<SegmentEntrySpec>();
            result.vzgSegments = new List<VzgSegmentSpec>();
            result.protZones = new List<ProtZoneSpec>();
            result.segmentSpans = new List<SegmentSpanMeta>();
            result.calibratedDirs = new List<string>();
            if (segments == null || segments.Count == 0) return result;

            double cumKm = 0.0;
            bool anyCalibrated = false;
            HashSet<string> calDirsSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            SegmentEntrySpec prevBoundaryNode = null;
            double prevBoundaryKm = -9999.0;

            for (int si = 0; si < segments.Count; si++)
            {
                SegmentStitchInput seg = segments[si];
                if (seg == null) continue;
                string segDir = NormalizePruneDir(seg.dir);
                bool isDesc = (segDir == "desc");
                if (string.IsNullOrEmpty(segDir)) segDir = "asc";

                double segLen = seg.lengthKm;
                if (segLen <= 0.0 && seg.entries != null)
                {
                    for (int ei = 0; ei < seg.entries.Count; ei++)
                    {
                        if (seg.entries[ei] != null && seg.entries[ei].km > segLen) segLen = seg.entries[ei].km;
                    }
                }
                if (segLen < 0.0) segLen = 0.0;

                RouteGpsStore store = seg.dlcStore;
                List<SignalAnchor> effAnc = (store != null) ? BuildEffectiveAnchorList(store.signalAnchors) : null;
                bool segCal = (effAnc != null && effAnc.Count >= 1) || (store != null && store.mergedTrack != null && store.mergedTrack.Count >= 4);
                if (segCal) anyCalibrated = true;
                if (store != null && store.sessions != null)
                {
                    for (int ssi = 0; ssi < store.sessions.Count; ssi++)
                    {
                        string sd = NormalizePruneDir(store.sessions[ssi].direction);
                        if (!string.IsNullOrEmpty(sd)) calDirsSet.Add(isDesc ? (sd == "asc" ? "desc" : "asc") : sd);
                    }
                }
                if (store != null && store.trackVariants != null)
                {
                    for (int tvi = 0; tvi < store.trackVariants.Count; tvi++)
                    {
                        string td = NormalizePruneDir(store.trackVariants[tvi].direction);
                        if (!string.IsNullOrEmpty(td)) calDirsSet.Add(isDesc ? (td == "asc" ? "desc" : "asc") : td);
                    }
                }

                SegmentSpanMeta span = new SegmentSpanMeta();
                span.segmentId = seg.segmentId ?? "";
                span.dir = segDir;
                span.startKm = Math.Round(cumKm, 3);
                span.endKm = Math.Round(cumKm + segLen, 3);
                span.lengthKm = Math.Round(segLen, 3);
                span.fromNode = isDesc ? (seg.toNode ?? "") : (seg.fromNode ?? "");
                span.toNode = isDesc ? (seg.fromNode ?? "") : (seg.toNode ?? "");
                result.segmentSpans.Add(span);

                SegmentEntrySpec newSegEndBoundary = null;
                double newSegEndLocalKm = -1.0;

                List<SegmentEntrySpec> segLocal = new List<SegmentEntrySpec>();
                if (seg.entries != null)
                {
                    for (int ei = 0; ei < seg.entries.Count; ei++)
                    {
                        SegmentEntrySpec src = seg.entries[ei];
                        if (src == null) continue;
                        SegmentEntrySpec e = CloneEntrySpec(src);
                        e.segmentId = seg.segmentId ?? "";

                        double origSegKm = src.km;
                        string origSegDir = NormalizePruneDir(src.dir);
                        double origOrmLat = (Math.Abs(src.ormLat) > 1.0) ? src.ormLat : src.lat;
                        double origOrmLon = (Math.Abs(src.ormLon) > 1.0) ? src.ormLon : src.lon;
                        if (Math.Abs(e.ormLat) <= 1.0 && Math.Abs(origOrmLat) > 1.0) e.ormLat = origOrmLat;
                        if (Math.Abs(e.ormLon) <= 1.0 && Math.Abs(origOrmLon) > 1.0) e.ormLon = origOrmLon;
                        if (string.IsNullOrEmpty(e.entryKey))
                        {
                            e.entryKey = BuildPruneEntryKey(src.kind, src.tag, origSegDir, origSegKm, origOrmLat, origOrmLon);
                        }

                        // Apply DLC-specific calibration overlay & pruning BEFORE directional reversal & manual overrides
                        if (store != null && effAnc != null && effAnc.Count > 0 && Math.Abs(origOrmLat) > 1.0 && Math.Abs(origOrmLon) > 1.0)
                        {
                            OffsetTransformResult tr = TransformOrmPointWithAnchors(store, effAnc, src.label, src.kind, src.label, origOrmLat, origOrmLon, origSegKm, true);
                            if (tr.method != "no_anchors")
                            {
                                e.lat = Math.Round(tr.tswLat, 6);
                                e.lon = Math.Round(tr.tswLon, 6);
                            }
                        }
                        if (store != null && store.prunedEntries != null && store.prunedEntries.Count > 0)
                        {
                            string pKey = e.entryKey;
                            for (int pi = 0; pi < store.prunedEntries.Count; pi++)
                            {
                                PrunedEntryRecord pr = store.prunedEntries[pi];
                                if (pr == null) continue;
                                bool keyHit = (pr.entryKey == pKey);
                                bool locHit = !keyHit && pr.kind == src.kind && NormalizePruneDir(pr.dir) == origSegDir && Math.Abs(pr.km - origSegKm) <= 0.04
                                    && (Math.Abs(pr.ormLat) <= 1.0 || Math.Abs(origOrmLat) <= 1.0 || HaversineM(pr.ormLat, pr.ormLon, origOrmLat, origOrmLon) <= 20.0);
                                if (keyHit || locHit)
                                {
                                    e.hiddenInTsw = pr.hiddenInTsw;
                                    e.verified = pr.verified;
                                    break;
                                }
                            }
                        }
                        segLocal.Add(e);
                    }
                }

                // Inject DLC-verified TSW-only signals BEFORE manual overrides so even TSW-only signals can be edited/deleted/restored
                if (store != null && store.tswOnlyEntries != null)
                {
                    for (int ti = 0; ti < store.tswOnlyEntries.Count; ti++)
                    {
                        VerifiedTswEntry ve = store.tswOnlyEntries[ti];
                        if (ve == null) continue;
                        SegmentEntrySpec tsE = new SegmentEntrySpec();
                        tsE.km = Math.Round(Math.Max(0.0, ve.km), 3);
                        tsE.lat = Math.Round(ve.lat, 6);
                        tsE.lon = Math.Round(ve.lon, 6);
                        tsE.ormLat = tsE.lat;
                        tsE.ormLon = tsE.lon;
                        tsE.vmax = ve.vmax;
                        tsE.hasVmax = (ve.vmax > 0.0);
                        tsE.kind = ve.kind ?? "marker";
                        tsE.tag = ve.tag ?? "";
                        tsE.label = ve.label ?? "";
                        tsE.detail = ve.detail ?? "";
                        tsE.dir = NormalizePruneDir(ve.dir);
                        tsE.refCode = ve.refCode ?? "";
                        tsE.verified = true;
                        tsE.hiddenInTsw = false;
                        tsE.tswOnly = true;
                        tsE.segmentId = seg.segmentId ?? "";
                        tsE.entryKey = !string.IsNullOrEmpty(ve.id) ? ve.id : BuildPruneEntryKey(tsE.kind, tsE.tag, tsE.dir, tsE.km, tsE.ormLat, tsE.ormLon);
                        segLocal.Add(tsE);
                    }
                }

                // Apply persistent manual overrides (add / edit / delete / restore) in canonical segment coordinates
                ApplyManualEditsToEntries(segLocal, store, seg.segmentId);

                for (int ei = 0; ei < segLocal.Count; ei++)
                {
                    SegmentEntrySpec e = segLocal[ei];
                    if (e == null) continue;
                    double origSegKm = e.km;
                    string origSegDir = NormalizePruneDir(e.dir);
                    double localKm = isDesc ? Math.Max(0.0, Math.Min(segLen, segLen - origSegKm)) : Math.Max(0.0, origSegKm);
                    e.km = Math.Round(cumKm + localKm, 3);
                    e.dir = FlipEntryDir(origSegDir, isDesc);

                    // Deduplicate connecting boundary stations / Abzw / Üst at stitched seam (never collapse opposite-direction asymmetric Hp platforms!)
                    bool deduped = false;
                    if (si > 0 && prevBoundaryNode != null && localKm <= 0.25 && IsBoundaryNodeCandidate(e))
                    {
                        string prevDir = NormalizePruneDir(prevBoundaryNode.dir);
                        bool dirConflict = !string.IsNullOrEmpty(e.dir) && !string.IsNullOrEmpty(prevDir) && e.dir != prevDir;
                        string nCur = NormalizeNodeLabel(e.label);
                        string nPrev = NormalizeNodeLabel(prevBoundaryNode.label);
                        bool nameMatch = !string.IsNullOrEmpty(nCur) && nCur == nPrev;
                        bool coordMatch = Math.Abs(e.km - prevBoundaryKm) <= 0.22
                            && Math.Abs(e.lat) > 1.0 && Math.Abs(prevBoundaryNode.lat) > 1.0
                            && HaversineM(e.lat, e.lon, prevBoundaryNode.lat, prevBoundaryNode.lon) <= 180.0;
                        if (!dirConflict && (nameMatch || coordMatch))
                        {
                            if (string.IsNullOrEmpty(prevBoundaryNode.ds100) && !string.IsNullOrEmpty(e.ds100)) prevBoundaryNode.ds100 = e.ds100;
                            if (prevBoundaryNode.platformLenM <= 0 && e.platformLenM > 0) prevBoundaryNode.platformLenM = e.platformLenM;
                            if (prevBoundaryNode.sidingLenM <= 0 && e.sidingLenM > 0) prevBoundaryNode.sidingLenM = e.sidingLenM;
                            if (prevBoundaryNode.bfNegM <= 0 && e.bfNegM > 0) prevBoundaryNode.bfNegM = e.bfNegM;
                            if (prevBoundaryNode.bfPosM <= 0 && e.bfPosM > 0) prevBoundaryNode.bfPosM = e.bfPosM;
                            if (!prevBoundaryNode.hasZsig && e.hasZsig) prevBoundaryNode.hasZsig = true;
                            if (!prevBoundaryNode.hasVmax && e.hasVmax) { prevBoundaryNode.vmax = e.vmax; prevBoundaryNode.hasVmax = true; }
                            deduped = true;
                        }
                    }

                    if (!deduped)
                    {
                        result.entries.Add(e);
                        if (IsBoundaryNodeCandidate(e) && localKm >= segLen - 0.25)
                        {
                            if (newSegEndBoundary == null || localKm >= newSegEndLocalKm)
                            {
                                newSegEndBoundary = e;
                                newSegEndLocalKm = localKm;
                            }
                        }
                    }
                }

                // Guardrail: translate segment-local vzgSegments onto cumulative stitched km (flip sign & t on desc; mark keep=true!)
                if (seg.vzgSegments != null)
                {
                    for (int vi = 0; vi < seg.vzgSegments.Count; vi++)
                    {
                        VzgSegmentSpec vs = seg.vzgSegments[vi];
                        if (vs == null || vs.anchors == null || vs.anchors.Count < 2) continue;
                        VzgSegmentSpec outVs = new VzgSegmentSpec();
                        outVs.sign = isDesc ? -(vs.sign < 0 ? -1 : 1) : (vs.sign < 0 ? -1 : 1);
                        outVs.keep = true;
                        outVs.anchors = new List<VzgAnchorSpec>(vs.anchors.Count);
                        for (int ai = 0; ai < vs.anchors.Count; ai++)
                        {
                            VzgAnchorSpec a = vs.anchors[ai];
                            if (a == null) continue;
                            VzgAnchorSpec na = new VzgAnchorSpec();
                            double lt = isDesc ? Math.Max(0.0, Math.Min(segLen, segLen - a.t)) : Math.Max(0.0, a.t);
                            na.t = Math.Round(cumKm + lt, 4);
                            na.v = Math.Round(a.v, 4);
                            outVs.anchors.Add(na);
                        }
                        outVs.anchors.Sort(delegate(VzgAnchorSpec x, VzgAnchorSpec y) { return x.t.CompareTo(y.t); });
                        if (outVs.anchors.Count >= 2)
                        {
                            outVs.tMin = outVs.anchors[0].t;
                            outVs.tMax = outVs.anchors[outVs.anchors.Count - 1].t;
                            result.vzgSegments.Add(outVs);
                        }
                    }
                }

                // Shift/mirror protection zones (LZB / GNT / ETCS)
                if (seg.protZones != null)
                {
                    for (int pzi = 0; pzi < seg.protZones.Count; pzi++)
                    {
                        ProtZoneSpec pz = seg.protZones[pzi];
                        if (pz == null) continue;
                        double f0 = isDesc ? Math.Max(0.0, Math.Min(segLen, segLen - pz.toKm)) : Math.Max(0.0, pz.fromKm);
                        double t0 = isDesc ? Math.Max(0.0, Math.Min(segLen, segLen - pz.fromKm)) : Math.Max(0.0, pz.toKm);
                        ProtZoneSpec npz = new ProtZoneSpec();
                        npz.fromKm = Math.Round(cumKm + Math.Min(f0, t0), 3);
                        npz.toKm = Math.Round(cumKm + Math.Max(f0, t0), 3);
                        npz.system = pz.system ?? "LZB";
                        result.protZones.Add(npz);
                    }
                }

                prevBoundaryNode = newSegEndBoundary;
                prevBoundaryKm = Math.Round(cumKm + segLen, 3);
                cumKm += segLen;
            }

            result.entries.Sort(delegate(SegmentEntrySpec a, SegmentEntrySpec b)
            {
                int kc = a.km.CompareTo(b.km);
                if (kc != 0) return kc;
                int ap = (a.kind == "station") ? 0 : 1;
                int bp = (b.kind == "station") ? 0 : 1;
                if (ap != bp) return ap.CompareTo(bp);
                return string.CompareOrdinal(a.label ?? "", b.label ?? "");
            });

            result.totalKm = Math.Round(cumKm, 3);
            result.calibrated = anyCalibrated;
            foreach (string d in calDirsSet) result.calibratedDirs.Add(d);
            result.calibratedDirs.Sort(StringComparer.OrdinalIgnoreCase);
            return result;
        }

        public static AutoDiscoveryResult EvaluateAutoDiscovery(
            List<GeoTrackPoint> recentPoints,
            List<MergedTrackNode> knownGeometry,
            List<NetworkNodeSpec> knownNodes,
            double lateralThresholdM,
            double minTravelM)
        {
            AutoDiscoveryResult res = new AutoDiscoveryResult();
            double effLat = lateralThresholdM > 0.0 ? lateralThresholdM : 80.0;
            double effTravel = minTravelM > 0.0 ? minTravelM : 150.0;
            if (recentPoints == null || recentPoints.Count == 0) return res;

            bool triggered = false;
            double offTravel = 0.0;
            GeoTrackPoint prevOffPt = null;
            string lastKnownNodeId = "";

            for (int i = 0; i < recentPoints.Count; i++)
            {
                GeoTrackPoint pt = recentPoints[i];
                if (pt == null || Math.Abs(pt.lat) <= 1.0 || Math.Abs(pt.lon) <= 1.0) continue;

                NetworkNodeSpec insideNode = null;
                if (knownNodes != null)
                {
                    for (int ni = 0; ni < knownNodes.Count; ni++)
                    {
                        NetworkNodeSpec kn = knownNodes[ni];
                        if (kn == null) continue;
                        double nr = kn.radiusM > 0.0 ? kn.radiusM : 350.0;
                        if (HaversineM(pt.lat, pt.lon, kn.lat, kn.lon) <= nr)
                        {
                            insideNode = kn;
                            break;
                        }
                    }
                }

                if (insideNode != null)
                {
                    // Inside station node radius: never accumulate off-network travel (parallel station tracks belong to TrackVariants!)
                    if (triggered)
                    {
                        res.returnedToKnown = true;
                        res.returnNodeId = insideNode.id ?? "";
                    }
                    else
                    {
                        offTravel = 0.0;
                        prevOffPt = null;
                    }
                    lastKnownNodeId = insideNode.id ?? "";
                    res.insideStationNode = (i == recentPoints.Count - 1);
                    continue;
                }

                double distKnownM = (knownGeometry != null && knownGeometry.Count > 0)
                    ? MinDistanceToPolylineM(pt.lat, pt.lon, knownGeometry)
                    : 0.0;

                if (distKnownM > effLat)
                {
                    if (distKnownM > res.maxLateralDistM) res.maxLateralDistM = Math.Round(distKnownM, 1);
                    if (prevOffPt != null)
                    {
                        double stepM = HaversineM(prevOffPt.lat, prevOffPt.lon, pt.lat, pt.lon);
                        if (stepM <= 500.0) offTravel += stepM;
                    }
                    prevOffPt = pt;
                    res.draftPointCount++;
                    if (offTravel >= effTravel)
                    {
                        triggered = true;
                        if (string.IsNullOrEmpty(res.departureNodeId)) res.departureNodeId = lastKnownNodeId;
                    }
                }
                else
                {
                    if (triggered)
                    {
                        res.returnedToKnown = true;
                    }
                    else
                    {
                        offTravel = 0.0;
                        prevOffPt = null;
                        res.draftPointCount = 0;
                    }
                }
            }

            res.isDraftActive = triggered;
            res.offNetworkTravelM = Math.Round(offTravel, 1);
            return res;
        }

        private static bool UpsertDiscoveredSegmentIntoStore(RouteGpsStore store, DiscoveredSegmentRecord incoming, ref string resolvedSegId)
        {
            if (store == null || incoming == null) return false;
            if (store.discoveredSegments == null) store.discoveredSegments = new List<DiscoveredSegmentRecord>();

            string nowIso = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            if (incoming.trackPoints != null && incoming.trackPoints.Count >= 3)
            {
                incoming.trackPoints = SimplifyDouglasPeucker(incoming.trackPoints, 0.5, null);
            }

            string normInFrom = NormalizeNodeLabel(incoming.fromNode);
            string normInTo = NormalizeNodeLabel(incoming.toNode);
            bool hasInPts = incoming.trackPoints != null && incoming.trackPoints.Count >= 2;
            MergedTrackNode inStart = hasInPts ? incoming.trackPoints[0] : null;
            MergedTrackNode inEnd = hasInPts ? incoming.trackPoints[incoming.trackPoints.Count - 1] : null;

            DiscoveredSegmentRecord match = null;
            for (int i = 0; i < store.discoveredSegments.Count; i++)
            {
                DiscoveredSegmentRecord ex = store.discoveredSegments[i];
                if (ex == null) continue;
                if (!string.IsNullOrEmpty(incoming.segmentId) && ex.segmentId == incoming.segmentId)
                {
                    match = ex;
                    break;
                }
                string exFrom = NormalizeNodeLabel(ex.fromNode);
                string exTo = NormalizeNodeLabel(ex.toNode);
                bool namePairMatch = !string.IsNullOrEmpty(normInFrom) && !string.IsNullOrEmpty(normInTo)
                    && ((normInFrom == exFrom && normInTo == exTo) || (normInFrom == exTo && normInTo == exFrom));
                bool endpointMatch = false;
                if (hasInPts && ex.trackPoints != null && ex.trackPoints.Count >= 2)
                {
                    MergedTrackNode exS = ex.trackPoints[0];
                    MergedTrackNode exE = ex.trackPoints[ex.trackPoints.Count - 1];
                    double dSame = Math.Max(HaversineM(inStart.lat, inStart.lon, exS.lat, exS.lon), HaversineM(inEnd.lat, inEnd.lon, exE.lat, exE.lon));
                    double dRev = Math.Max(HaversineM(inStart.lat, inStart.lon, exE.lat, exE.lon), HaversineM(inEnd.lat, inEnd.lon, exS.lat, exS.lon));
                    endpointMatch = (dSame <= 120.0) || (dRev <= 120.0);
                }
                if (namePairMatch || endpointMatch)
                {
                    match = ex;
                    break;
                }
            }

            bool merged = false;
            if (match != null)
            {
                merged = true;
                if (incoming.trackPoints != null && (match.trackPoints == null || incoming.trackPoints.Count >= match.trackPoints.Count))
                {
                    match.trackPoints = incoming.trackPoints;
                    if (incoming.lengthKm > 0.0) match.lengthKm = Math.Round(incoming.lengthKm, 3);
                }
                if (incoming.entries != null)
                {
                    if (match.entries == null) match.entries = new List<SegmentEntrySpec>();
                    for (int j = 0; j < incoming.entries.Count; j++)
                    {
                        SegmentEntrySpec ne = incoming.entries[j];
                        if (ne == null) continue;
                        bool exists = false;
                        for (int k = 0; k < match.entries.Count; k++)
                        {
                            SegmentEntrySpec ee = match.entries[k];
                            if (ee != null && ee.tag == ne.tag && ee.label == ne.label && HaversineM(ee.lat, ee.lon, ne.lat, ne.lon) <= 50.0)
                            {
                                exists = true;
                                break;
                            }
                        }
                        if (!exists) match.entries.Add(ne);
                    }
                }
                match.updatedAt = nowIso;
                resolvedSegId = match.segmentId ?? "";
            }
            else
            {
                if (string.IsNullOrEmpty(incoming.createdAt)) incoming.createdAt = nowIso;
                incoming.updatedAt = nowIso;
                store.discoveredSegments.Add(incoming);
                resolvedSegId = incoming.segmentId ?? "";
            }
            return merged;
        }

        public static Dictionary<string, object> SaveDiscoveredSegment(
            string filePath,
            string routeId,
            string routeName,
            string dlcId,
            string segmentId,
            DiscoveredSegmentRecord incoming)
        {
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["ok"] = false;
            if (string.IsNullOrEmpty(filePath) || incoming == null) return result;

            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                if (string.IsNullOrEmpty(store.routeId) && !string.IsNullOrEmpty(routeId)) store.routeId = routeId;
                if (string.IsNullOrEmpty(store.routeName) && !string.IsNullOrEmpty(routeName)) store.routeName = routeName;
                if (string.IsNullOrEmpty(store.dlcId) && !string.IsNullOrEmpty(dlcId)) store.dlcId = dlcId;
                if (string.IsNullOrEmpty(store.segmentId) && !string.IsNullOrEmpty(segmentId)) store.segmentId = segmentId;

                string resolvedSegId = "";
                bool merged = UpsertDiscoveredSegmentIntoStore(store, incoming, ref resolvedSegId);
                store.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStore(filePath, store);
                result["ok"] = true;
                result["segmentId"] = resolvedSegId;
                result["merged"] = merged;
                result["discoveredCount"] = store.discoveredSegments != null ? store.discoveredSegments.Count : 0;
                result["file"] = Path.GetFileName(filePath);
            }
            return result;
        }

        private static int GetNextVariantNumber(RouteGpsStore store)
        {
            int maxNum = 0;
            if (store != null && store.trackVariants != null)
            {
                for (int i = 0; i < store.trackVariants.Count; i++)
                {
                    TrackVariant tv = store.trackVariants[i];
                    if (tv == null || string.IsNullOrEmpty(tv.variantId)) continue;
                    string s = tv.variantId.Trim();
                    if ((s.StartsWith("v") || s.StartsWith("V")) && s.Length > 1)
                    {
                        int n;
                        if (int.TryParse(s.Substring(1), NumberStyles.Integer, CultureInfo.InvariantCulture, out n) && n > maxNum)
                        {
                            maxNum = n;
                        }
                    }
                }
                if (store.trackVariants.Count > maxNum) maxNum = store.trackVariants.Count;
            }
            return maxNum + 1;
        }

        private static bool IsStoreEmptyOfPendingData(RouteGpsStore store)
        {
            if (store == null) return true;
            if (store.trackVariants != null && store.trackVariants.Count > 0) return false;
            if (store.mergedTrack != null && store.mergedTrack.Count > 0) return false;
            if (store.signalAnchors != null && store.signalAnchors.Count > 0) return false;
            if (store.prunedEntries != null && store.prunedEntries.Count > 0) return false;
            if (store.tswOnlyEntries != null && store.tswOnlyEntries.Count > 0) return false;
            if (store.discoveredSegments != null && store.discoveredSegments.Count > 0) return false;
            if (store.manualEdits != null && store.manualEdits.Count > 0) return false;
            return true;
        }

        public static Dictionary<string, object> MergePendingStoreIntoFinal(string pendingPath, string finalPath)
        {
            return MergePendingStoreIntoFinal(pendingPath, finalPath, new PendingMergeOptions());
        }

        public static Dictionary<string, object> MergePendingStoreIntoFinal(
            string pendingPath,
            string finalPath,
            PendingMergeOptions opts)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (string.IsNullOrEmpty(pendingPath) || !File.Exists(pendingPath) || string.IsNullOrEmpty(finalPath))
            {
                return res;
            }
            if (opts == null) opts = new PendingMergeOptions();

            lock (_fileLock)
            {
                RouteGpsStore pending = LoadStore(pendingPath);
                RouteGpsStore finalStore = LoadStore(finalPath);

                if (string.IsNullOrEmpty(finalStore.routeId) && !string.IsNullOrEmpty(pending.routeId)) finalStore.routeId = pending.routeId;
                if (string.IsNullOrEmpty(finalStore.routeName) && !string.IsNullOrEmpty(pending.routeName)) finalStore.routeName = pending.routeName;
                if (string.IsNullOrEmpty(finalStore.dlcId) && !string.IsNullOrEmpty(pending.dlcId)) finalStore.dlcId = pending.dlcId;
                if (string.IsNullOrEmpty(finalStore.segmentId) && !string.IsNullOrEmpty(pending.segmentId)) finalStore.segmentId = pending.segmentId;

                Dictionary<string, string> variantIdMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                List<string> createdVariantIds = new List<string>();
                string singleCreatedVarId = "";

                // 1) Sessions & Track variants
                if (opts.includeTracks)
                {
                    if (finalStore.sessions == null) finalStore.sessions = new List<GpsSessionRecord>();
                    if (pending.sessions != null)
                    {
                        HashSet<string> knownSess = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                        for (int i = 0; i < finalStore.sessions.Count; i++)
                        {
                            if (finalStore.sessions[i] != null && !string.IsNullOrEmpty(finalStore.sessions[i].sessionId))
                            {
                                knownSess.Add(finalStore.sessions[i].sessionId);
                            }
                        }
                        for (int i = 0; i < pending.sessions.Count; i++)
                        {
                            GpsSessionRecord ps = pending.sessions[i];
                            if (ps == null || string.IsNullOrEmpty(ps.sessionId) || !knownSess.Add(ps.sessionId)) continue;
                            ps.points = new List<GeoTrackPoint>();
                            finalStore.sessions.Add(ps);
                        }
                    }

                    if (finalStore.trackVariants == null) finalStore.trackVariants = new List<TrackVariant>();
                    if (pending.trackVariants != null && pending.trackVariants.Count > 0)
                    {
                        if (opts.forceNewTrackVariant)
                        {
                            int nextVarNum = GetNextVariantNumber(finalStore);
                            for (int i = 0; i < pending.trackVariants.Count; i++)
                            {
                                TrackVariant pv = pending.trackVariants[i];
                                if (pv == null || pv.nodes == null || pv.nodes.Count == 0) continue;
                                string newVid = "v" + (nextVarNum++).ToString(CultureInfo.InvariantCulture);
                                TrackVariant nv = new TrackVariant();
                                nv.variantId = newVid;
                                nv.direction = NormalizePruneDir(pv.direction);
                                nv.samples = pv.samples > 0 ? pv.samples : pv.nodes.Count;
                                nv.nodes = new List<MergedTrackNode>(pv.nodes.Count);
                                for (int ni = 0; ni < pv.nodes.Count; ni++)
                                {
                                    MergedTrackNode pn = pv.nodes[ni];
                                    if (pn == null) continue;
                                    MergedTrackNode cn = new MergedTrackNode();
                                    cn.km = pn.km;
                                    cn.lat = pn.lat;
                                    cn.lon = pn.lon;
                                    cn.hdg = pn.hdg;
                                    cn.samples = pn.samples;
                                    nv.nodes.Add(cn);
                                }
                                UpdateVariantRange(nv);
                                finalStore.trackVariants.Add(nv);
                                createdVariantIds.Add(newVid);
                                if (!string.IsNullOrEmpty(pv.variantId))
                                {
                                    variantIdMap[pv.variantId] = newVid;
                                }
                                singleCreatedVarId = newVid;
                            }
                        }
                        else
                        {
                            for (int i = 0; i < pending.trackVariants.Count; i++)
                            {
                                TrackVariant pv = pending.trackVariants[i];
                                if (pv == null || pv.nodes == null || pv.nodes.Count == 0) continue;
                                string pvDir = NormalizePruneDir(pv.direction);
                                List<GeoTrackPoint> pts = NodesToGeoTrackPoints(pv.nodes, pvDir);
                                string mappedId = UpdateTrackVariants(finalStore, pvDir, pts);
                                if (!string.IsNullOrEmpty(pv.variantId) && !string.IsNullOrEmpty(mappedId))
                                {
                                    variantIdMap[pv.variantId] = mappedId;
                                }
                            }
                        }
                        RebuildMergedTrackFromVariants(finalStore);
                    }
                    pending.sessions = new List<GpsSessionRecord>();
                    pending.trackVariants = new List<TrackVariant>();
                    pending.mergedTrack = new List<MergedTrackNode>();
                }

                // 2) Signal & station anchors
                if (opts.includeAnchors)
                {
                    if (pending.signalAnchors != null && pending.signalAnchors.Count > 0)
                    {
                        if (opts.forceNewTrackVariant && createdVariantIds.Count > 0)
                        {
                            for (int i = 0; i < pending.signalAnchors.Count; i++)
                            {
                                SignalAnchor a = pending.signalAnchors[i];
                                if (a == null) continue;
                                if (!string.IsNullOrEmpty(a.variantId) && variantIdMap.ContainsKey(a.variantId))
                                {
                                    a.variantId = variantIdMap[a.variantId];
                                }
                                else if (createdVariantIds.Count == 1)
                                {
                                    a.variantId = singleCreatedVarId;
                                }
                            }
                        }
                        MergeAnchorsIntoStore(finalStore, pending.signalAnchors);
                    }
                    pending.signalAnchors = new List<SignalAnchor>();
                }

                // 3) Pruned entries & TSW-only entries (signals + Lf 7 speeds)
                List<PrunedEntryRecord> prList = opts.includePruned ? pending.prunedEntries : null;
                List<VerifiedTswEntry> tswList = opts.includeTswOnly ? pending.tswOnlyEntries : null;
                if (tswList != null && opts.forceNewTrackVariant && createdVariantIds.Count > 0)
                {
                    for (int i = 0; i < tswList.Count; i++)
                    {
                        VerifiedTswEntry te = tswList[i];
                        if (te == null) continue;
                        if (!string.IsNullOrEmpty(te.variantId) && variantIdMap.ContainsKey(te.variantId))
                        {
                            te.variantId = variantIdMap[te.variantId];
                        }
                        else if (createdVariantIds.Count == 1)
                        {
                            te.variantId = singleCreatedVarId;
                        }
                    }
                }
                if ((prList != null && prList.Count > 0) || (tswList != null && tswList.Count > 0))
                {
                    SavePrunedAndTswIntoStore(finalStore, prList, tswList);
                }
                if (opts.includePruned) pending.prunedEntries = new List<PrunedEntryRecord>();
                if (opts.includeTswOnly) pending.tswOnlyEntries = new List<VerifiedTswEntry>();

                // 4) Discovered off-network segments
                if (opts.includeDiscovered)
                {
                    if (pending.discoveredSegments != null && pending.discoveredSegments.Count > 0)
                    {
                        for (int i = 0; i < pending.discoveredSegments.Count; i++)
                        {
                            string tmpSegId = "";
                            UpsertDiscoveredSegmentIntoStore(finalStore, pending.discoveredSegments[i], ref tmpSegId);
                        }
                    }
                    pending.discoveredSegments = new List<DiscoveredSegmentRecord>();
                }

                // 5) Preserve existing final manualEdits and merge any missing pending manualEdits
                if (finalStore.manualEdits == null) finalStore.manualEdits = new List<ManualElementEdit>();
                if (pending.manualEdits != null && pending.manualEdits.Count > 0)
                {
                    HashSet<string> knownEdits = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    for (int i = 0; i < finalStore.manualEdits.Count; i++)
                    {
                        if (finalStore.manualEdits[i] != null && !string.IsNullOrEmpty(finalStore.manualEdits[i].editId))
                        {
                            knownEdits.Add(finalStore.manualEdits[i].editId);
                        }
                    }
                    for (int i = 0; i < pending.manualEdits.Count; i++)
                    {
                        ManualElementEdit pe = pending.manualEdits[i];
                        if (pe != null && !string.IsNullOrEmpty(pe.editId) && knownEdits.Add(pe.editId))
                        {
                            finalStore.manualEdits.Add(pe);
                        }
                    }
                    pending.manualEdits = new List<ManualElementEdit>();
                }

                finalStore.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStore(finalPath, finalStore);

                bool pendingDeleted = false;
                if (IsStoreEmptyOfPendingData(pending))
                {
                    try { File.Delete(pendingPath); } catch { }
                    pendingDeleted = !File.Exists(pendingPath);
                }
                else
                {
                    pending.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                    SaveStore(pendingPath, pending);
                }

                res["ok"] = true;
                res["pendingDeleted"] = pendingDeleted;
                res["mergedPoints"] = finalStore.mergedTrack != null ? finalStore.mergedTrack.Count : 0;
                res["trackVariantCount"] = finalStore.trackVariants != null ? finalStore.trackVariants.Count : 0;
                res["anchorCount"] = finalStore.signalAnchors != null ? finalStore.signalAnchors.Count : 0;
                res["prunedRecords"] = finalStore.prunedEntries != null ? finalStore.prunedEntries.Count : 0;
                res["tswOnlyCount"] = finalStore.tswOnlyEntries != null ? finalStore.tswOnlyEntries.Count : 0;
                res["discoveredSegments"] = finalStore.discoveredSegments != null ? finalStore.discoveredSegments.Count : 0;
                res["forcedNewVariant"] = opts.forceNewTrackVariant;
                res["createdVariantIds"] = createdVariantIds.ToArray();
            }
            return res;
        }

        public static Dictionary<string, object> RemovePendingItem(string pendingPath, string category, string itemKey)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            res["removed"] = 0;
            res["fileDeleted"] = false;
            if (string.IsNullOrEmpty(pendingPath) || !File.Exists(pendingPath)) return res;

            string cat = (category ?? "").Trim().ToLowerInvariant();
            string key = (itemKey ?? "").Trim();
            if (string.IsNullOrEmpty(cat) || string.IsNullOrEmpty(key)) return res;

            lock (_fileLock)
            {
                RouteGpsStore pending = LoadStore(pendingPath);
                int removed = 0;

                if (cat == "variant" && pending.trackVariants != null)
                {
                    for (int i = pending.trackVariants.Count - 1; i >= 0; i--)
                    {
                        TrackVariant tv = pending.trackVariants[i];
                        if (tv != null && string.Equals(tv.variantId, key, StringComparison.OrdinalIgnoreCase))
                        {
                            pending.trackVariants.RemoveAt(i);
                            removed++;
                        }
                    }
                    if (removed > 0)
                    {
                        if (pending.trackVariants.Count > 0)
                        {
                            RebuildMergedTrackFromVariants(pending);
                        }
                        else
                        {
                            pending.mergedTrack = new List<MergedTrackNode>();
                        }
                    }
                }
                else if (cat == "anchor" && pending.signalAnchors != null)
                {
                    for (int i = pending.signalAnchors.Count - 1; i >= 0; i--)
                    {
                        SignalAnchor a = pending.signalAnchors[i];
                        if (a != null && string.Equals(a.id, key, StringComparison.OrdinalIgnoreCase))
                        {
                            pending.signalAnchors.RemoveAt(i);
                            removed++;
                        }
                    }
                }
                else if ((cat == "tswonly" || cat == "tsw_only") && pending.tswOnlyEntries != null)
                {
                    for (int i = pending.tswOnlyEntries.Count - 1; i >= 0; i--)
                    {
                        VerifiedTswEntry t = pending.tswOnlyEntries[i];
                        if (t != null && string.Equals(t.id, key, StringComparison.OrdinalIgnoreCase))
                        {
                            pending.tswOnlyEntries.RemoveAt(i);
                            removed++;
                        }
                    }
                }
                else if (cat == "pruned" && pending.prunedEntries != null)
                {
                    for (int i = pending.prunedEntries.Count - 1; i >= 0; i--)
                    {
                        PrunedEntryRecord p = pending.prunedEntries[i];
                        if (p != null && string.Equals(p.entryKey, key, StringComparison.OrdinalIgnoreCase))
                        {
                            pending.prunedEntries.RemoveAt(i);
                            removed++;
                        }
                    }
                }
                else if (cat == "discovered" && pending.discoveredSegments != null)
                {
                    for (int i = pending.discoveredSegments.Count - 1; i >= 0; i--)
                    {
                        DiscoveredSegmentRecord d = pending.discoveredSegments[i];
                        if (d != null && string.Equals(d.segmentId, key, StringComparison.OrdinalIgnoreCase))
                        {
                            pending.discoveredSegments.RemoveAt(i);
                            removed++;
                        }
                    }
                }

                bool deleted = false;
                if (IsStoreEmptyOfPendingData(pending))
                {
                    try { File.Delete(pendingPath); } catch { }
                    deleted = !File.Exists(pendingPath);
                }
                else if (removed > 0)
                {
                    pending.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                    SaveStore(pendingPath, pending);
                }

                res["ok"] = true;
                res["removed"] = removed;
                res["fileDeleted"] = deleted;
            }
            return res;
        }

        private static MergedTrackNode CloneTrackNode(MergedTrackNode src)
        {
            MergedTrackNode c = new MergedTrackNode();
            c.km = src.km;
            c.lat = src.lat;
            c.lon = src.lon;
            c.hdg = src.hdg;
            c.samples = src.samples;
            return c;
        }

        private static double ProjectPointToOrmKm(double lat, double lon, List<MergedTrackNode> ormNodes, double fallbackKm)
        {
            if (ormNodes == null || ormNodes.Count == 0 || Math.Abs(lat) <= 1.0 || Math.Abs(lon) <= 1.0)
            {
                return fallbackKm;
            }
            if (ormNodes.Count == 1) return Math.Round(ormNodes[0].km, 3);

            double cosLat = Math.Cos(lat * Math.PI / 180.0);
            if (Math.Abs(cosLat) < 0.1) cosLat = 0.1;
            double mPerLat = 111320.0;
            double mPerLon = 111320.0 * cosLat;

            double bestDistSq = double.MaxValue;
            double bestKm = fallbackKm;
            for (int i = 0; i < ormNodes.Count - 1; i++)
            {
                MergedTrackNode a = ormNodes[i];
                MergedTrackNode b = ormNodes[i + 1];
                double ax = 0.0, ay = 0.0;
                double bx = (b.lon - a.lon) * mPerLon;
                double by = (b.lat - a.lat) * mPerLat;
                double px = (lon - a.lon) * mPerLon;
                double py = (lat - a.lat) * mPerLat;
                double dx = bx - ax;
                double dy = by - ay;
                double lenSq = dx * dx + dy * dy;
                double t = 0.0;
                if (lenSq > 0.01)
                {
                    t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
                    if (t < 0.0) t = 0.0;
                    else if (t > 1.0) t = 1.0;
                }
                double cx = ax + t * dx;
                double cy = ay + t * dy;
                double dSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
                if (dSq < bestDistSq)
                {
                    bestDistSq = dSq;
                    bestKm = a.km + t * (b.km - a.km);
                }
            }
            return Math.Round(bestKm, 3);
        }

        private static void WriteOrMergeSplitSlice(RouteGpsStore slice, string outPath)
        {
            if (slice == null || string.IsNullOrEmpty(outPath) || IsStoreEmptyOfPendingData(slice)) return;
            slice.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            if (File.Exists(outPath))
            {
                RouteGpsStore existing = LoadStore(outPath);
                if (string.IsNullOrEmpty(existing.routeId)) existing.routeId = slice.routeId;
                if (string.IsNullOrEmpty(existing.routeName)) existing.routeName = slice.routeName;
                if (string.IsNullOrEmpty(existing.dlcId)) existing.dlcId = slice.dlcId;
                if (!string.IsNullOrEmpty(slice.segmentId)) existing.segmentId = slice.segmentId;

                if (slice.trackVariants != null)
                {
                    for (int i = 0; i < slice.trackVariants.Count; i++)
                    {
                        TrackVariant tv = slice.trackVariants[i];
                        if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;
                        string tvDir = NormalizePruneDir(tv.direction);
                        List<GeoTrackPoint> pts = NodesToGeoTrackPoints(tv.nodes, tvDir);
                        UpdateTrackVariants(existing, tvDir, pts);
                    }
                    RebuildMergedTrackFromVariants(existing);
                }
                if (slice.signalAnchors != null && slice.signalAnchors.Count > 0)
                {
                    MergeAnchorsIntoStore(existing, slice.signalAnchors);
                }
                if ((slice.prunedEntries != null && slice.prunedEntries.Count > 0)
                    || (slice.tswOnlyEntries != null && slice.tswOnlyEntries.Count > 0))
                {
                    SavePrunedAndTswIntoStore(existing, slice.prunedEntries, slice.tswOnlyEntries);
                }
                if (slice.discoveredSegments != null && slice.discoveredSegments.Count > 0)
                {
                    for (int i = 0; i < slice.discoveredSegments.Count; i++)
                    {
                        string tmpSid = "";
                        UpsertDiscoveredSegmentIntoStore(existing, slice.discoveredSegments[i], ref tmpSid);
                    }
                }
                existing.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStore(outPath, existing);
            }
            else
            {
                SaveStore(outPath, slice);
            }
        }

        public static Dictionary<string, object> SplitPendingStore(
            string pendingPath,
            double cutLat,
            double cutLon,
            double cutKm,
            string outPathA,
            string segIdA,
            string outPathB,
            string segIdB,
            bool deleteOriginal)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (string.IsNullOrEmpty(pendingPath) || !File.Exists(pendingPath)) return res;

            lock (_fileLock)
            {
                RouteGpsStore src = LoadStore(pendingPath);
                RouteGpsStore storeA = new RouteGpsStore();
                storeA.schemaVersion = src.schemaVersion > 0 ? src.schemaVersion : 2;
                storeA.routeId = src.routeId ?? "";
                storeA.routeName = src.routeName ?? "";
                storeA.dlcId = src.dlcId ?? "";
                storeA.segmentId = !string.IsNullOrEmpty(segIdA) ? segIdA : (src.segmentId ?? "");
                storeA.sessions = new List<GpsSessionRecord>();
                storeA.mergedTrack = new List<MergedTrackNode>();
                storeA.trackVariants = new List<TrackVariant>();
                storeA.signalAnchors = new List<SignalAnchor>();
                storeA.prunedEntries = new List<PrunedEntryRecord>();
                storeA.tswOnlyEntries = new List<VerifiedTswEntry>();
                storeA.manualEdits = new List<ManualElementEdit>();
                storeA.discoveredSegments = new List<DiscoveredSegmentRecord>();

                RouteGpsStore storeB = new RouteGpsStore();
                storeB.schemaVersion = storeA.schemaVersion;
                storeB.routeId = src.routeId ?? "";
                storeB.routeName = src.routeName ?? "";
                storeB.dlcId = src.dlcId ?? "";
                storeB.segmentId = !string.IsNullOrEmpty(segIdB) ? segIdB : (src.segmentId ?? "");
                storeB.sessions = new List<GpsSessionRecord>();
                storeB.mergedTrack = new List<MergedTrackNode>();
                storeB.trackVariants = new List<TrackVariant>();
                storeB.signalAnchors = new List<SignalAnchor>();
                storeB.prunedEntries = new List<PrunedEntryRecord>();
                storeB.tswOnlyEntries = new List<VerifiedTswEntry>();
                storeB.manualEdits = new List<ManualElementEdit>();
                storeB.discoveredSegments = new List<DiscoveredSegmentRecord>();

                double effCutKm = cutKm;
                bool hasEffCutKm = false;
                bool useGeoCut = Math.Abs(cutLat) > 1.0 && Math.Abs(cutLon) > 1.0;

                // 1) Split trackVariants
                if (src.trackVariants != null)
                {
                    int longestCount = -1;
                    for (int vi = 0; vi < src.trackVariants.Count; vi++)
                    {
                        TrackVariant tv = src.trackVariants[vi];
                        if (tv == null || tv.nodes == null || tv.nodes.Count == 0) continue;

                        if (tv.nodes.Count == 1)
                        {
                            if (tv.nodes[0].km <= effCutKm + 0.001) storeA.trackVariants.Add(tv);
                            else storeB.trackVariants.Add(tv);
                            continue;
                        }

                        int bestIdx = 0;
                        double bestScore = double.MaxValue;
                        for (int ni = 0; ni < tv.nodes.Count; ni++)
                        {
                            double score = useGeoCut
                                ? HaversineM(cutLat, cutLon, tv.nodes[ni].lat, tv.nodes[ni].lon)
                                : Math.Abs(tv.nodes[ni].km - cutKm);
                            if (score < bestScore)
                            {
                                bestScore = score;
                                bestIdx = ni;
                            }
                        }

                        // If cut point is far from this track variant and fallback by km puts all on one side
                        if (bestIdx <= 0)
                        {
                            storeB.trackVariants.Add(tv);
                            continue;
                        }
                        if (bestIdx >= tv.nodes.Count - 1)
                        {
                            storeA.trackVariants.Add(tv);
                            continue;
                        }

                        if (tv.nodes.Count > longestCount)
                        {
                            longestCount = tv.nodes.Count;
                            effCutKm = tv.nodes[bestIdx].km;
                            hasEffCutKm = true;
                        }

                        TrackVariant tvA = new TrackVariant();
                        tvA.variantId = tv.variantId;
                        tvA.direction = tv.direction;
                        tvA.nodes = new List<MergedTrackNode>(bestIdx + 1);
                        for (int ni = 0; ni <= bestIdx; ni++) tvA.nodes.Add(CloneTrackNode(tv.nodes[ni]));
                        tvA.samples = Math.Max(1, (int)Math.Round(tv.samples * ((double)tvA.nodes.Count / tv.nodes.Count)));
                        UpdateVariantRange(tvA);
                        storeA.trackVariants.Add(tvA);

                        TrackVariant tvB = new TrackVariant();
                        tvB.variantId = tv.variantId;
                        tvB.direction = tv.direction;
                        tvB.nodes = new List<MergedTrackNode>(tv.nodes.Count - bestIdx);
                        for (int ni = bestIdx; ni < tv.nodes.Count; ni++) tvB.nodes.Add(CloneTrackNode(tv.nodes[ni]));
                        tvB.samples = Math.Max(1, (int)Math.Round(tv.samples * ((double)tvB.nodes.Count / tv.nodes.Count)));
                        UpdateVariantRange(tvB);
                        storeB.trackVariants.Add(tvB);
                    }
                }

                if (!hasEffCutKm) effCutKm = cutKm;
                if (storeA.trackVariants.Count > 0) RebuildMergedTrackFromVariants(storeA);
                if (storeB.trackVariants.Count > 0) RebuildMergedTrackFromVariants(storeB);

                // Determine whether km ordering along the main track is descending
                bool trackIsDesc = false;
                if (storeA.trackVariants.Count > 0 && storeB.trackVariants.Count > 0)
                {
                    if (storeA.trackVariants[0].minKm > storeB.trackVariants[0].maxKm) trackIsDesc = true;
                }

                // Helper condition for assigning km-indexed items cleanly to A vs B
                // When track runs ascending (kmA < effCutKm < kmB): <= effCutKm goes to A
                // When track runs descending (kmA > effCutKm > kmB): >= effCutKm goes to A
                // 2) Signal anchors
                if (src.signalAnchors != null)
                {
                    for (int i = 0; i < src.signalAnchors.Count; i++)
                    {
                        SignalAnchor a = src.signalAnchors[i];
                        if (a == null) continue;
                        bool goesA;
                        if (storeA.trackVariants.Count > 0 && storeB.trackVariants.Count > 0 && Math.Abs(a.tswLat) > 1.0)
                        {
                            double dA = MinDistanceToPolylineM(a.tswLat, a.tswLon, storeA.mergedTrack);
                            double dB = MinDistanceToPolylineM(a.tswLat, a.tswLon, storeB.mergedTrack);
                            goesA = (dA <= dB);
                        }
                        else
                        {
                            goesA = trackIsDesc ? (a.km >= effCutKm - 0.001) : (a.km <= effCutKm + 0.001);
                        }
                        if (goesA) storeA.signalAnchors.Add(a);
                        else storeB.signalAnchors.Add(a);
                    }
                }

                // 3) TSW-Only entries
                if (src.tswOnlyEntries != null)
                {
                    for (int i = 0; i < src.tswOnlyEntries.Count; i++)
                    {
                        VerifiedTswEntry t = src.tswOnlyEntries[i];
                        if (t == null) continue;
                        bool goesA;
                        if (storeA.trackVariants.Count > 0 && storeB.trackVariants.Count > 0 && Math.Abs(t.lat) > 1.0)
                        {
                            double dA = MinDistanceToPolylineM(t.lat, t.lon, storeA.mergedTrack);
                            double dB = MinDistanceToPolylineM(t.lat, t.lon, storeB.mergedTrack);
                            goesA = (dA <= dB);
                        }
                        else
                        {
                            goesA = trackIsDesc ? (t.km >= effCutKm - 0.001) : (t.km <= effCutKm + 0.001);
                        }
                        if (goesA) storeA.tswOnlyEntries.Add(t);
                        else storeB.tswOnlyEntries.Add(t);
                    }
                }

                // 4) Pruned entries
                if (src.prunedEntries != null)
                {
                    for (int i = 0; i < src.prunedEntries.Count; i++)
                    {
                        PrunedEntryRecord p = src.prunedEntries[i];
                        if (p == null) continue;
                        bool goesA;
                        if (storeA.trackVariants.Count > 0 && storeB.trackVariants.Count > 0 && Math.Abs(p.ormLat) > 1.0)
                        {
                            double dA = MinDistanceToPolylineM(p.ormLat, p.ormLon, storeA.mergedTrack);
                            double dB = MinDistanceToPolylineM(p.ormLat, p.ormLon, storeB.mergedTrack);
                            goesA = (dA <= dB);
                        }
                        else
                        {
                            goesA = trackIsDesc ? (p.km >= effCutKm - 0.001) : (p.km <= effCutKm + 0.001);
                        }
                        if (goesA) storeA.prunedEntries.Add(p);
                        else storeB.prunedEntries.Add(p);
                    }
                }

                // 5) Discovered segments
                if (src.discoveredSegments != null)
                {
                    for (int i = 0; i < src.discoveredSegments.Count; i++)
                    {
                        DiscoveredSegmentRecord ds = src.discoveredSegments[i];
                        if (ds == null) continue;
                        if (ds.trackPoints != null && ds.trackPoints.Count >= 2 && useGeoCut)
                        {
                            int dBest = 0;
                            double dMin = double.MaxValue;
                            for (int pi = 0; pi < ds.trackPoints.Count; pi++)
                            {
                                double d = HaversineM(cutLat, cutLon, ds.trackPoints[pi].lat, ds.trackPoints[pi].lon);
                                if (d < dMin) { dMin = d; dBest = pi; }
                            }
                            if (dBest > 0 && dBest < ds.trackPoints.Count - 1)
                            {
                                DiscoveredSegmentRecord dsA = new DiscoveredSegmentRecord();
                                dsA.segmentId = ds.segmentId + "-a";
                                dsA.fromNode = ds.fromNode;
                                dsA.toNode = "Schnitt";
                                dsA.trackPoints = new List<MergedTrackNode>();
                                for (int k = 0; k <= dBest; k++) dsA.trackPoints.Add(CloneTrackNode(ds.trackPoints[k]));
                                dsA.lengthKm = Math.Round(dsA.trackPoints[dsA.trackPoints.Count - 1].km - dsA.trackPoints[0].km, 3);
                                dsA.entries = new List<SegmentEntrySpec>();
                                storeA.discoveredSegments.Add(dsA);

                                DiscoveredSegmentRecord dsB = new DiscoveredSegmentRecord();
                                dsB.segmentId = ds.segmentId + "-b";
                                dsB.fromNode = "Schnitt";
                                dsB.toNode = ds.toNode;
                                dsB.trackPoints = new List<MergedTrackNode>();
                                for (int k = dBest; k < ds.trackPoints.Count; k++) dsB.trackPoints.Add(CloneTrackNode(ds.trackPoints[k]));
                                dsB.lengthKm = Math.Round(Math.Abs(dsB.trackPoints[dsB.trackPoints.Count - 1].km - dsB.trackPoints[0].km), 3);
                                dsB.entries = new List<SegmentEntrySpec>();
                                storeB.discoveredSegments.Add(dsB);
                                continue;
                            }
                        }
                        storeA.discoveredSegments.Add(ds);
                    }
                }

                // Write outputs (delete original first if outPath == pendingPath is NOT used, or overwrite cleanly)
                bool wroteA = !IsStoreEmptyOfPendingData(storeA);
                bool wroteB = !IsStoreEmptyOfPendingData(storeB);
                if (deleteOriginal && !string.Equals(pendingPath, outPathA, StringComparison.OrdinalIgnoreCase) && !string.Equals(pendingPath, outPathB, StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(pendingPath); } catch { }
                }
                if (wroteA) WriteOrMergeSplitSlice(storeA, outPathA);
                if (wroteB) WriteOrMergeSplitSlice(storeB, outPathB);

                res["ok"] = true;
                res["cutKm"] = Math.Round(effCutKm, 3);
                res["wroteA"] = wroteA;
                res["wroteB"] = wroteB;
                res["fileA"] = wroteA ? Path.GetFileName(outPathA) : "";
                res["fileB"] = wroteB ? Path.GetFileName(outPathB) : "";
                res["pointsA"] = storeA.mergedTrack.Count;
                res["pointsB"] = storeB.mergedTrack.Count;
                res["anchorsA"] = storeA.signalAnchors.Count;
                res["anchorsB"] = storeB.signalAnchors.Count;
                res["tswOnlyA"] = storeA.tswOnlyEntries.Count;
                res["tswOnlyB"] = storeB.tswOnlyEntries.Count;
                res["prunedA"] = storeA.prunedEntries.Count;
                res["prunedB"] = storeB.prunedEntries.Count;
            }
            return res;
        }

        public static Dictionary<string, object> RebaseStoreKmToSegment(
            string storePath,
            string targetSegmentId,
            List<MergedTrackNode> ormNodes)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (string.IsNullOrEmpty(storePath) || !File.Exists(storePath)) return res;

            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(storePath);
                if (!string.IsNullOrEmpty(targetSegmentId)) store.segmentId = targetSegmentId;
                bool hasOrm = ormNodes != null && ormNodes.Count >= 2;
                if (hasOrm)
                {
                    if (store.trackVariants != null)
                    {
                        for (int vi = 0; vi < store.trackVariants.Count; vi++)
                        {
                            TrackVariant tv = store.trackVariants[vi];
                            if (tv == null || tv.nodes == null) continue;
                            for (int ni = 0; ni < tv.nodes.Count; ni++)
                            {
                                MergedTrackNode n = tv.nodes[ni];
                                n.km = ProjectPointToOrmKm(n.lat, n.lon, ormNodes, n.km);
                            }
                            UpdateVariantRange(tv);
                        }
                        RebuildMergedTrackFromVariants(store);
                    }
                    if (store.signalAnchors != null)
                    {
                        for (int i = 0; i < store.signalAnchors.Count; i++)
                        {
                            SignalAnchor a = store.signalAnchors[i];
                            if (a != null) a.km = ProjectPointToOrmKm(a.tswLat, a.tswLon, ormNodes, a.km);
                        }
                    }
                    if (store.tswOnlyEntries != null)
                    {
                        for (int i = 0; i < store.tswOnlyEntries.Count; i++)
                        {
                            VerifiedTswEntry t = store.tswOnlyEntries[i];
                            if (t != null) t.km = ProjectPointToOrmKm(t.lat, t.lon, ormNodes, t.km);
                        }
                    }
                    if (store.prunedEntries != null)
                    {
                        for (int i = 0; i < store.prunedEntries.Count; i++)
                        {
                            PrunedEntryRecord p = store.prunedEntries[i];
                            if (p != null) p.km = ProjectPointToOrmKm(p.ormLat, p.ormLon, ormNodes, p.km);
                        }
                    }
                }
                store.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStore(storePath, store);
                res["ok"] = true;
                res["rebased"] = hasOrm;
                res["segmentId"] = store.segmentId ?? "";
            }
            return res;
        }

        public static Dictionary<string, object> ResetTswApiData(string filePath)
        {
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["deleted"] = false;
            result["keptManualEdits"] = 0;
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath)) return result;

            lock (_fileLock)
            {
                RouteGpsStore store = LoadStore(filePath);
                int manualCnt = store.manualEdits != null ? store.manualEdits.Count : 0;
                result["keptManualEdits"] = manualCnt;
                if (manualCnt == 0)
                {
                    try { File.Delete(filePath); } catch { }
                    result["deleted"] = !File.Exists(filePath);
                    return result;
                }

                store.sessions = new List<GpsSessionRecord>();
                store.mergedTrack = new List<MergedTrackNode>();
                store.trackVariants = new List<TrackVariant>();
                store.signalAnchors = new List<SignalAnchor>();
                store.prunedEntries = new List<PrunedEntryRecord>();
                store.tswOnlyEntries = new List<VerifiedTswEntry>();
                store.discoveredSegments = new List<DiscoveredSegmentRecord>();
                store.updatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStore(filePath, store);
            }
            return result;
        }
    }
}
