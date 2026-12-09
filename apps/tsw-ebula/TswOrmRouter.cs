using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace XeneonHud
{
    public class OrmWaypoint
    {
        public double lat;
        public double lon;
    }

    public class OrmTrackNode
    {
        public double km;
        public double lat;
        public double lon;
    }

    public class OrmEntry
    {
        public double km;
        public double lat;
        public double lon;
        public double ormLat;
        public double ormLon;
        public double vmax;
        public string kind;
        public string tag;
        public string label;
        public string detail;
        public string dir;
        public string refCode;
        public string ds100;
        public double lengthM;
        public bool isHp;
        public double grad;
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

    public class OrmAlignOptions
    {
        public bool allowRotation;
        public bool allowScale;
        public bool elasticSnap;
        public double elasticMaxM;
        public double manualNorthM;
        public double manualEastM;

        public OrmAlignOptions()
        {
            allowRotation = true;
            allowScale = true;
            elasticSnap = true;
            elasticMaxM = 65.0;
            manualNorthM = 0.0;
            manualEastM = 0.0;
        }
    }

    public static class TswOrmRouter
    {
        private class OsmNode
        {
            public long id;
            public double lat;
            public double lon;
            public Dictionary<string, string> tags;
        }

        private class OsmWay
        {
            public long id;
            public List<long> nodeIds;
            public Dictionary<string, string> tags;
        }

        private class RailEdge
        {
            public int edgeId;
            public long fromNodeId;
            public long toNodeId;
            public int wayIdx;
            public bool forwardInWay;
            public double distM;
            public double cost;
            public double bearingDeg;
        }

        private class HeapItem
        {
            public int stateId;
            public double fCost;
        }

        private class MinHeap
        {
            private readonly List<HeapItem> _items = new List<HeapItem>();

            public int Count { get { return _items.Count; } }

            public void Push(int stateId, double fCost)
            {
                HeapItem it = new HeapItem();
                it.stateId = stateId;
                it.fCost = fCost;
                _items.Add(it);
                int idx = _items.Count - 1;
                while (idx > 0)
                {
                    int parent = (idx - 1) >> 1;
                    if (_items[parent].fCost <= _items[idx].fCost) break;
                    HeapItem tmp = _items[parent];
                    _items[parent] = _items[idx];
                    _items[idx] = tmp;
                    idx = parent;
                }
            }

            public HeapItem Pop()
            {
                HeapItem top = _items[0];
                int last = _items.Count - 1;
                _items[0] = _items[last];
                _items.RemoveAt(last);
                int n = _items.Count;
                int idx = 0;
                while (true)
                {
                    int left = (idx << 1) + 1;
                    int right = left + 1;
                    int smallest = idx;
                    if (left < n && _items[left].fCost < _items[smallest].fCost) smallest = left;
                    if (right < n && _items[right].fCost < _items[smallest].fCost) smallest = right;
                    if (smallest == idx) break;
                    HeapItem tmp = _items[idx];
                    _items[idx] = _items[smallest];
                    _items[smallest] = tmp;
                    idx = smallest;
                }
                return top;
            }
        }

        private class BboxCacheEntry
        {
            public double south;
            public double west;
            public double north;
            public double east;
            public bool includeSignals;
            public bool includeSubway;
            public string json;
            public DateTime fetchedUtc;
        }

        private class ParsedOsmEnrichContext
        {
            public string sourceRef;
            public int sourceLen;
            public string sourceSig;
            public Dictionary<long, OsmNode> nodes;
            public List<OsmWay> ways;
            public Dictionary<long, List<double[]>> railGrid;
            public int railSegCount;
            public List<OsmNode> featureNodes;
            public List<OsmWay> bridgeWays;
            public List<OsmWay> tunnelWays;
            public Dictionary<long, List<double>> railNodeBearings;
        }

        private class ProjectedOrmSpan
        {
            public double startKm;
            public double endKm;
            public double maxWayLenM;
            public double ormMidLat;
            public double ormMidLon;
            public string name;
            public bool isViaduct;
        }

        private static readonly object _cacheLock = new object();
        private static readonly List<BboxCacheEntry> _bboxCache = new List<BboxCacheEntry>();
        private static readonly object _parsedCacheLock = new object();
        private static readonly List<ParsedOsmEnrichContext> _parsedCache = new List<ParsedOsmEnrichContext>();
        private static readonly object _rateLock = new object();
        private static DateTime _lastLiveOverpassUtc = DateTime.MinValue;

        private static readonly string[] _overpassUrls = new string[]
        {
            "https://overpass-api.de/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
            "https://overpass.private.coffee/api/interpreter"
        };

        public static double HaversineM(double lat1, double lon1, double lat2, double lon2)
        {
            double R = 6371000.0;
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

        private static double UndirectedAngleDiffDeg(double b1, double b2)
        {
            double d = Math.Abs(((b1 - b2) % 180.0 + 180.0) % 180.0);
            return d > 90.0 ? (180.0 - d) : d;
        }

        private static double LocalPolylineBearingDeg(List<OrmTrackNode> poly, double[] cumKm, double targetKm)
        {
            if (poly == null || poly.Count < 2 || cumKm == null || cumKm.Length != poly.Count) return -1.0;
            double maxKm = cumKm[cumKm.Length - 1];
            if (maxKm <= 0.002) return -1.0;
            double k0 = Math.Max(0.0, targetKm - 0.03);
            double k1 = Math.Min(maxKm, targetKm + 0.03);
            if (k1 - k0 < 0.0015) return -1.0;
            double la0, lo0, la1, lo1;
            InterpolateLatLonAtKm(poly, cumKm, k0, out la0, out lo0);
            InterpolateLatLonAtKm(poly, cumKm, k1, out la1, out lo1);
            if (HaversineM(la0, lo0, la1, lo1) < 1.5) return -1.0;
            return BearingDeg(la0, lo0, la1, lo1);
        }

        private static string GetTag(Dictionary<string, string> tags, string key)
        {
            if (tags == null) return "";
            string val;
            return tags.TryGetValue(key, out val) ? (val ?? "") : "";
        }

        private static double ParseMaxSpeedKmh(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return 0.0;
            Match m = Regex.Match(raw, @"(\d{1,3})");
            if (!m.Success) return 0.0;
            double v;
            if (!double.TryParse(m.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out v)) return 0.0;
            if (raw.ToLowerInvariant().IndexOf("mph") >= 0) v = Math.Round(v * 1.60934);
            return (v >= 5.0 && v <= 400.0) ? v : 0.0;
        }

        private static Dictionary<string, string> ParseTags(object tagsObj)
        {
            Dictionary<string, string> dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            Dictionary<string, object> raw = tagsObj as Dictionary<string, object>;
            if (raw == null) return dict;
            foreach (KeyValuePair<string, object> kv in raw)
            {
                if (kv.Value != null) dict[kv.Key] = Convert.ToString(kv.Value, CultureInfo.InvariantCulture);
            }
            return dict;
        }

        private static double ObjToDbl(object v, double defVal)
        {
            if (v == null) return defVal;
            double d;
            if (v is double) return (double)v;
            if (v is float) return (double)(float)v;
            if (v is int) return (double)(int)v;
            if (v is long) return (double)(long)v;
            if (v is decimal) return (double)(decimal)v;
            return double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out d) ? d : defVal;
        }

        private static long ObjToLong(object v, long defVal)
        {
            if (v == null) return defVal;
            if (v is long) return (long)v;
            if (v is int) return (long)(int)v;
            long res;
            return long.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Integer, CultureInfo.InvariantCulture, out res) ? res : defVal;
        }

        private static string FetchOverpassJson(double s, double w, double n, double e, out bool fromCache)
        {
            return FetchOverpassJson(s, w, n, e, 28000, true, true, out fromCache);
        }

        public static string FetchOverpassJsonForBbox(double south, double west, double north, double east, int timeoutMs, out bool fromCache)
        {
            return FetchOverpassJson(south, west, north, east, timeoutMs, false, false, out fromCache);
        }

        public static string FetchOrLoadCachedOverpassJson(
            string cacheGzPath,
            double south,
            double west,
            double north,
            double east,
            int timeoutMs,
            out bool fromCache)
        {
            List<double[]> single = new List<double[]>(1);
            single.Add(new double[] { south - 0.015, west - 0.02, north + 0.015, east + 0.02 });
            return FetchOrLoadCachedOverpassJsonForBboxes(cacheGzPath, single, timeoutMs, out fromCache);
        }

        public static string FetchOrLoadCachedOverpassJsonForBboxes(
            string cacheGzPath,
            List<double[]> bboxes,
            int timeoutMs,
            out bool fromCache)
        {
            fromCache = false;
            if (!string.IsNullOrEmpty(cacheGzPath) && File.Exists(cacheGzPath))
            {
                try
                {
                    FileInfo fi = new FileInfo(cacheGzPath);
                    if (fi.Length > 64L)
                    {
                        string cachedJson;
                        using (FileStream fs = File.OpenRead(cacheGzPath))
                        using (GZipStream gz = new GZipStream(fs, CompressionMode.Decompress))
                        using (StreamReader sr = new StreamReader(gz, Encoding.UTF8))
                        {
                            cachedJson = sr.ReadToEnd();
                        }
                        if (!string.IsNullOrEmpty(cachedJson) && cachedJson.IndexOf("\"elements\"", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            fromCache = true;
                            return cachedJson;
                        }
                    }
                }
                catch { }
            }

            string lowName = (Path.GetFileNameWithoutExtension(cacheGzPath ?? "") ?? "").ToLowerInvariant();
            bool includeSubway = lowName.IndexOf("bakerloo", StringComparison.Ordinal) >= 0
                || lowName.IndexOf("underground", StringComparison.Ordinal) >= 0
                || lowName.IndexOf("metro", StringComparison.Ordinal) >= 0;

            bool memCached;
            string fresh = FetchOverpassJsonMulti(bboxes, timeoutMs, false, includeSubway, out memCached);
            if (!string.IsNullOrEmpty(cacheGzPath) && !string.IsNullOrEmpty(fresh))
            {
                try
                {
                    string parentDir = Path.GetDirectoryName(cacheGzPath);
                    if (!string.IsNullOrEmpty(parentDir)) Directory.CreateDirectory(parentDir);
                    string tmp = cacheGzPath + ".tmp." + Guid.NewGuid().ToString("N").Substring(0, 6);
                    using (FileStream fs = File.Create(tmp))
                    using (GZipStream gz = new GZipStream(fs, CompressionMode.Compress))
                    using (StreamWriter sw = new StreamWriter(gz, new UTF8Encoding(false)))
                    {
                        sw.Write(fresh);
                    }
                    File.Copy(tmp, cacheGzPath, true);
                    try { File.Delete(tmp); } catch { }
                }
                catch { }
            }
            fromCache = false;
            return fresh;
        }

        private static string FetchOverpassJson(double s, double w, double n, double e, int timeoutMs, out bool fromCache)
        {
            return FetchOverpassJson(s, w, n, e, timeoutMs, false, false, out fromCache);
        }

        private static string FormatBbox(double s, double w, double n, double e)
        {
            return string.Format(CultureInfo.InvariantCulture, "{0:0.00000},{1:0.00000},{2:0.00000},{3:0.00000}", s, w, n, e);
        }

        private static void WaitOverpassRateCooldown(int minIntervalMs)
        {
            int waitMs = 0;
            lock (_rateLock)
            {
                DateTime now = DateTime.UtcNow;
                if (_lastLiveOverpassUtc != DateTime.MinValue)
                {
                    double elapsedMs = (now - _lastLiveOverpassUtc).TotalMilliseconds;
                    if (elapsedMs < minIntervalMs)
                    {
                        waitMs = (int)Math.Ceiling(minIntervalMs - elapsedMs);
                    }
                }
                _lastLiveOverpassUtc = now.AddMilliseconds(waitMs);
            }
            if (waitMs > 0) System.Threading.Thread.Sleep(waitMs);
        }

        private static string FetchOverpassJson(double s, double w, double n, double e, int timeoutMs, bool includeSignals, bool includeSubway, out bool fromCache)
        {
            List<double[]> single = new List<double[]>(1);
            single.Add(new double[] { s - 0.015, w - 0.02, n + 0.015, e + 0.02 });
            return FetchOverpassJsonMulti(single, timeoutMs, includeSignals, includeSubway, out fromCache);
        }

        private static string FetchOverpassJsonMulti(List<double[]> bboxes, int timeoutMs, bool includeSignals, bool includeSubway, out bool fromCache)
        {
            fromCache = false;
            if (bboxes == null || bboxes.Count == 0)
            {
                throw new Exception("Overpass-Download fehlgeschlagen (keine Bounding-Box)");
            }

            double envS = 90.0, envW = 180.0, envN = -90.0, envE = -180.0;
            int validBoxes = 0;
            for (int bi = 0; bi < bboxes.Count; bi++)
            {
                double[] b = bboxes[bi];
                if (b == null || b.Length < 4) continue;
                if (b[0] < envS) envS = b[0];
                if (b[1] < envW) envW = b[1];
                if (b[2] > envN) envN = b[2];
                if (b[3] > envE) envE = b[3];
                validBoxes++;
            }
            if (validBoxes == 0)
            {
                throw new Exception("Overpass-Download fehlgeschlagen (ungültige Bounding-Box)");
            }

            lock (_cacheLock)
            {
                DateTime cutoff = DateTime.UtcNow.AddMinutes(-20);
                for (int i = _bboxCache.Count - 1; i >= 0; i--)
                {
                    if (_bboxCache[i].fetchedUtc < cutoff) _bboxCache.RemoveAt(i);
                }
                for (int i = 0; i < _bboxCache.Count; i++)
                {
                    BboxCacheEntry ce = _bboxCache[i];
                    if ((!includeSignals || ce.includeSignals) && (!includeSubway || ce.includeSubway) && envS >= ce.south && envW >= ce.west && envN <= ce.north && envE <= ce.east)
                    {
                        fromCache = true;
                        return ce.json;
                    }
                }
            }

            try
            {
                ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
            }
            catch { }

            int effTimeoutMs = Math.Max(4000, Math.Min(60000, timeoutMs));
            int queryTimeoutSec = Math.Max(4, Math.Min(45, effTimeoutMs / 1000));

            StringBuilder qb = new StringBuilder();
            qb.Append("[out:json][timeout:").Append(queryTimeoutSec.ToString(CultureInfo.InvariantCulture)).Append("];");
            if (includeSignals)
            {
                qb.Append("(");
                for (int bi = 0; bi < bboxes.Count; bi++)
                {
                    double[] b = bboxes[bi];
                    if (b == null || b.Length < 4) continue;
                    string bb = FormatBbox(b[0], b[1], b[2], b[3]);
                    qb.Append("way[\"railway\"=\"rail\"](").Append(bb).Append(");");
                    qb.Append("way[\"railway\"=\"narrow_gauge\"](").Append(bb).Append(");");
                    qb.Append("way[\"railway\"=\"light_rail\"](").Append(bb).Append(");");
                    qb.Append("way[\"railway\"=\"subway\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"station\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"halt\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"signal\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"level_crossing\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"crossing\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"milestone\"](").Append(bb).Append(");");
                }
                qb.Append(");out body qt;>;out skel qt;");
            }
            else
            {
                qb.Append("(");
                for (int bi = 0; bi < bboxes.Count; bi++)
                {
                    double[] b = bboxes[bi];
                    if (b == null || b.Length < 4) continue;
                    string bb = FormatBbox(b[0], b[1], b[2], b[3]);
                    qb.Append("way[\"railway\"=\"rail\"][\"service\"!=\"crossover\"](").Append(bb).Append(");");
                    qb.Append("way[\"railway\"=\"narrow_gauge\"][\"service\"!=\"crossover\"](").Append(bb).Append(");");
                    if (includeSubway) qb.Append("way[\"railway\"=\"subway\"][\"service\"!=\"crossover\"](").Append(bb).Append(");");
                }
                qb.Append(")->.rails;.rails;out skel qt;way.rails[\"bridge\"][\"bridge\"!=\"no\"];out body qt;way.rails[\"tunnel\"][\"tunnel\"!=\"no\"];out body qt;(");
                for (int bi = 0; bi < bboxes.Count; bi++)
                {
                    double[] b = bboxes[bi];
                    if (b == null || b.Length < 4) continue;
                    string bb = FormatBbox(b[0], b[1], b[2], b[3]);
                    qb.Append("node[\"railway\"=\"station\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"halt\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"level_crossing\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"crossing\"](").Append(bb).Append(");");
                    qb.Append("node[\"railway\"=\"milestone\"](").Append(bb).Append(");");
                }
                qb.Append(");out body qt;node(w.rails);out skel qt;");
            }
            string postBody = "data=" + Uri.EscapeDataString(qb.ToString());
            byte[] bodyBytes = Encoding.UTF8.GetBytes(postBody);

            List<string> errDetails = new List<string>();
            for (int round = 0; round < 2; round++)
            {
                if (round > 0) System.Threading.Thread.Sleep(4500);
                for (int ui = 0; ui < _overpassUrls.Length; ui++)
                {
                    string hostTag = "mirror";
                    try { hostTag = new Uri(_overpassUrls[ui]).Host; } catch { }
                    try
                    {
                        WaitOverpassRateCooldown(3000);
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(_overpassUrls[ui]);
                        req.Method = "POST";
                        req.ContentType = "application/x-www-form-urlencoded; charset=UTF-8";
                        req.UserAgent = "XeneonEdgeHud-TSW-eBuLa/1.0";
                        req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
                        req.Timeout = effTimeoutMs;
                        req.ReadWriteTimeout = effTimeoutMs;
                        req.ContentLength = bodyBytes.Length;
                        using (Stream reqStream = req.GetRequestStream())
                        {
                            reqStream.Write(bodyBytes, 0, bodyBytes.Length);
                        }
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        using (Stream respStream = resp.GetResponseStream())
                        using (StreamReader sr = new StreamReader(respStream, Encoding.UTF8))
                        {
                            string json = sr.ReadToEnd();
                            if (!string.IsNullOrEmpty(json) && json.IndexOf("\"elements\"", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                lock (_cacheLock)
                                {
                                    if (_bboxCache.Count >= 8) _bboxCache.RemoveAt(0);
                                    BboxCacheEntry entry = new BboxCacheEntry();
                                    entry.south = envS;
                                    entry.west = envW;
                                    entry.north = envN;
                                    entry.east = envE;
                                    entry.includeSignals = includeSignals;
                                    entry.includeSubway = includeSubway;
                                    entry.json = json;
                                    entry.fetchedUtc = DateTime.UtcNow;
                                    _bboxCache.Add(entry);
                                }
                                return json;
                            }
                            string emptyMsg = hostTag + ": leere Antwort";
                            if (!errDetails.Contains(emptyMsg)) errDetails.Add(emptyMsg);
                        }
                    }
                    catch (WebException wex)
                    {
                        int code = 0;
                        try
                        {
                            HttpWebResponse er = wex.Response as HttpWebResponse;
                            if (er != null) code = (int)er.StatusCode;
                        }
                        catch { }
                        string msg = code > 0 ? (hostTag + ": HTTP " + code.ToString(CultureInfo.InvariantCulture)) : (hostTag + ": " + wex.Message);
                        if (!errDetails.Contains(msg)) errDetails.Add(msg);
                        if (code == 429 || code == 502 || code == 503 || code == 504)
                        {
                            System.Threading.Thread.Sleep(1500);
                        }
                    }
                    catch (Exception ex)
                    {
                        string msg = hostTag + ": " + ex.Message;
                        if (!errDetails.Contains(msg)) errDetails.Add(msg);
                    }
                }
            }
            string joined = errDetails.Count > 0 ? string.Join(" | ", errDetails.ToArray()) : "Overpass-Anfrage fehlgeschlagen";
            throw new Exception("Overpass-Download fehlgeschlagen (" + joined + ")");
        }

        public static Dictionary<string, object> RouteWaypoints(List<OrmWaypoint> waypoints)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (waypoints == null || waypoints.Count < 2)
            {
                res["error"] = "Mindestens Start- und Zielpunkt angeben.";
                return res;
            }

            double minLat = 90.0, maxLat = -90.0, minLon = 180.0, maxLon = -180.0;
            for (int i = 0; i < waypoints.Count; i++)
            {
                OrmWaypoint wp = waypoints[i];
                if (wp.lat < minLat) minLat = wp.lat;
                if (wp.lat > maxLat) maxLat = wp.lat;
                if (wp.lon < minLon) minLon = wp.lon;
                if (wp.lon > maxLon) maxLon = wp.lon;
            }
            if ((maxLat - minLat) > 1.3 || (maxLon - minLon) > 1.8)
            {
                res["error"] = "Ausgewählter Kartenausschnitt zu groß (bitte maximal ~120 km am Stück wählen).";
                return res;
            }

            bool fromCache = false;
            string json = FetchOverpassJson(minLat - 0.015, minLon - 0.025, maxLat + 0.015, maxLon + 0.025, out fromCache);
            Dictionary<string, object> routed = RouteFromOsmJson(json, waypoints);
            routed["fromCache"] = fromCache;
            return routed;
        }

        public static Dictionary<string, object> RouteFromOsmJson(string osmJson, List<OrmWaypoint> waypoints)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (string.IsNullOrEmpty(osmJson) || waypoints == null || waypoints.Count < 2)
            {
                res["error"] = "Ungültige Eingabedaten für ORM-Routing.";
                return res;
            }

            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 64 * 1024 * 1024;
            Dictionary<string, object> root = ser.DeserializeObject(osmJson) as Dictionary<string, object>;
            if (root == null || !root.ContainsKey("elements"))
            {
                res["error"] = "Keine OSM-Elemente erhalten.";
                return res;
            }

            IEnumerable elemEnum = root["elements"] as IEnumerable;
            Dictionary<long, OsmNode> nodes = new Dictionary<long, OsmNode>();
            List<OsmWay> ways = new List<OsmWay>();
            List<OsmNode> stationNodes = new List<OsmNode>();

            if (elemEnum != null)
            {
                foreach (object item in elemEnum)
                {
                    Dictionary<string, object> d = item as Dictionary<string, object>;
                    if (d == null) continue;
                    string typ = d.ContainsKey("type") ? Convert.ToString(d["type"], CultureInfo.InvariantCulture) : "";
                    if (typ == "node")
                    {
                        OsmNode nd = new OsmNode();
                        nd.id = ObjToLong(d.ContainsKey("id") ? d["id"] : null, 0);
                        nd.lat = ObjToDbl(d.ContainsKey("lat") ? d["lat"] : null, 0.0);
                        nd.lon = ObjToDbl(d.ContainsKey("lon") ? d["lon"] : null, 0.0);
                        nd.tags = d.ContainsKey("tags") ? ParseTags(d["tags"]) : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                        if (nd.id != 0)
                        {
                            nodes[nd.id] = nd;
                            string rw = GetTag(nd.tags, "railway").ToLowerInvariant();
                            if (rw == "station" || rw == "halt")
                            {
                                stationNodes.Add(nd);
                            }
                        }
                    }
                    else if (typ == "way")
                    {
                        OsmWay w = new OsmWay();
                        w.id = ObjToLong(d.ContainsKey("id") ? d["id"] : null, 0);
                        w.tags = d.ContainsKey("tags") ? ParseTags(d["tags"]) : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                        w.nodeIds = new List<long>();
                        IEnumerable nIds = d.ContainsKey("nodes") ? (d["nodes"] as IEnumerable) : null;
                        if (nIds != null)
                        {
                            foreach (object nidObj in nIds)
                            {
                                long nid = ObjToLong(nidObj, 0);
                                if (nid != 0) w.nodeIds.Add(nid);
                            }
                        }
                        string rw = GetTag(w.tags, "railway").ToLowerInvariant();
                        if ((rw == "rail" || rw == "narrow_gauge" || rw == "light_rail" || rw == "subway") && w.nodeIds.Count >= 2)
                        {
                            ways.Add(w);
                        }
                    }
                }
            }

            // Build directed rail graph
            List<RailEdge> allEdges = new List<RailEdge>();
            Dictionary<long, List<RailEdge>> adj = new Dictionary<long, List<RailEdge>>();
            HashSet<long> railNodeIds = new HashSet<long>();

            for (int wi = 0; wi < ways.Count; wi++)
            {
                OsmWay w = ways[wi];
                string svc = GetTag(w.tags, "service").ToLowerInvariant();
                string usage = GetTag(w.tags, "usage").ToLowerInvariant();
                double factor = 1.0;
                if (svc == "yard" || svc == "spur") factor = 2.4;
                else if (svc == "siding" || svc == "crossover") factor = 1.35;
                else if (usage == "industrial" || usage == "military") factor = 2.0;

                for (int ni = 0; ni < w.nodeIds.Count - 1; ni++)
                {
                    long u = w.nodeIds[ni];
                    long v = w.nodeIds[ni + 1];
                    OsmNode nu, nv;
                    if (!nodes.TryGetValue(u, out nu) || !nodes.TryGetValue(v, out nv)) continue;
                    double dM = Math.Max(0.5, HaversineM(nu.lat, nu.lon, nv.lat, nv.lon));

                    railNodeIds.Add(u);
                    railNodeIds.Add(v);

                    RailEdge ef = new RailEdge();
                    ef.edgeId = allEdges.Count;
                    ef.fromNodeId = u;
                    ef.toNodeId = v;
                    ef.wayIdx = wi;
                    ef.forwardInWay = true;
                    ef.distM = dM;
                    ef.cost = dM * factor;
                    ef.bearingDeg = BearingDeg(nu.lat, nu.lon, nv.lat, nv.lon);
                    allEdges.Add(ef);
                    if (!adj.ContainsKey(u)) adj[u] = new List<RailEdge>();
                    adj[u].Add(ef);

                    RailEdge eb = new RailEdge();
                    eb.edgeId = allEdges.Count;
                    eb.fromNodeId = v;
                    eb.toNodeId = u;
                    eb.wayIdx = wi;
                    eb.forwardInWay = false;
                    eb.distM = dM;
                    eb.cost = dM * factor;
                    eb.bearingDeg = BearingDeg(nv.lat, nv.lon, nu.lat, nu.lon);
                    allEdges.Add(eb);
                    if (!adj.ContainsKey(v)) adj[v] = new List<RailEdge>();
                    adj[v].Add(eb);
                }
            }

            if (allEdges.Count == 0)
            {
                res["error"] = "Keine Schienenwege im gewählten Kartenausschnitt gefunden.";
                return res;
            }

            // Route between consecutive waypoints with turn-aware edge-state Dijkstra
            List<RailEdge> combinedEdges = new List<RailEdge>();
            for (int wk = 0; wk < waypoints.Count - 1; wk++)
            {
                Dictionary<long, double> startCands = FindNearestRailNodes(waypoints[wk], railNodeIds, nodes, 3, 1800.0);
                Dictionary<long, double> endCands = FindNearestRailNodes(waypoints[wk + 1], railNodeIds, nodes, 3, 1800.0);
                if (startCands.Count == 0 || endCands.Count == 0)
                {
                    res["error"] = string.Format(CultureInfo.InvariantCulture, "Wegpunkt {0} liegt zu weit entfernt von einem ORM-Gleis.", wk + 1);
                    return res;
                }

                double? prevExitBearing = combinedEdges.Count > 0 ? (double?)combinedEdges[combinedEdges.Count - 1].bearingDeg : null;
                long forcedStartNode = combinedEdges.Count > 0 ? combinedEdges[combinedEdges.Count - 1].toNodeId : 0;
                if (forcedStartNode != 0 && HaversineM(nodes[forcedStartNode].lat, nodes[forcedStartNode].lon, waypoints[wk].lat, waypoints[wk].lon) <= 1800.0)
                {
                    startCands = new Dictionary<long, double>();
                    startCands[forcedStartNode] = 0.0;
                }

                List<RailEdge> segEdges = RunTurnAwareDijkstra(startCands, endCands, prevExitBearing, allEdges, adj);
                if (segEdges == null || segEdges.Count == 0)
                {
                    res["error"] = string.Format(CultureInfo.InvariantCulture, "Kein durchgehender Gleisweg zwischen Punkt {0} und Punkt {1} gefunden.", wk + 1, wk + 2);
                    return res;
                }
                for (int ei = 0; ei < segEdges.Count; ei++) combinedEdges.Add(segEdges[ei]);
            }

            // Build cumulative km polyline & extract ORM elements
            List<OrmTrackNode> poly = new List<OrmTrackNode>();
            List<long> pathNodeIds = new List<long>();
            double cumM = 0.0;

            OsmNode firstN = nodes[combinedEdges[0].fromNodeId];
            OrmTrackNode p0 = new OrmTrackNode();
            p0.km = 0.0; p0.lat = Math.Round(firstN.lat, 6); p0.lon = Math.Round(firstN.lon, 6);
            poly.Add(p0);
            pathNodeIds.Add(firstN.id);

            for (int i = 0; i < combinedEdges.Count; i++)
            {
                RailEdge e = combinedEdges[i];
                cumM += e.distM;
                OsmNode nd = nodes[e.toNodeId];
                OrmTrackNode pn = new OrmTrackNode();
                pn.km = Math.Round(cumM / 1000.0, 3);
                pn.lat = Math.Round(nd.lat, 6);
                pn.lon = Math.Round(nd.lon, 6);
                poly.Add(pn);
                pathNodeIds.Add(nd.id);
            }

            List<OrmEntry> entries = ExtractOrmEntries(combinedEdges, poly, nodes, ways, stationNodes);
            double totalKm = Math.Round(cumM / 1000.0, 3);

            string fromNode = "Start";
            string toNode = "Ziel";
            for (int i = 0; i < entries.Count; i++)
            {
                if (entries[i].kind == "station")
                {
                    if (fromNode == "Start") fromNode = entries[i].label;
                    toNode = entries[i].label;
                }
            }

            List<object[]> polyOut = new List<object[]>(poly.Count);
            for (int i = 0; i < poly.Count; i++)
            {
                polyOut.Add(new object[] { poly[i].km, poly[i].lat, poly[i].lon });
            }

            int sigCnt = 0, stCnt = 0, spdCnt = 0, infraCnt = 0;
            List<Dictionary<string, object>> entriesOut = new List<Dictionary<string, object>>(entries.Count);
            for (int i = 0; i < entries.Count; i++)
            {
                OrmEntry oe = entries[i];
                if (oe.kind == "station") stCnt++;
                else if (oe.kind == "speed") spdCnt++;
                else if (oe.tag == "Esig" || oe.tag == "Asig" || oe.tag == "Zsig" || oe.tag == "Bk" || oe.tag == "Sbk" || oe.tag == "Ls") sigCnt++;
                else infraCnt++;

                Dictionary<string, object> ed = new Dictionary<string, object>();
                ed["km"] = oe.km;
                ed["lat"] = oe.lat;
                ed["lon"] = oe.lon;
                ed["ormLat"] = oe.ormLat;
                ed["ormLon"] = oe.ormLon;
                ed["vmax"] = oe.vmax;
                ed["kind"] = oe.kind;
                ed["tag"] = oe.tag;
                ed["label"] = oe.label;
                ed["detail"] = oe.detail;
                ed["dir"] = oe.dir;
                ed["ref"] = oe.refCode;
                ed["ds100"] = oe.ds100;
                ed["lengthM"] = oe.lengthM;
                ed["isHp"] = oe.isHp;
                ed["isPortal"] = oe.isPortal;
                entriesOut.Add(ed);
            }

            res["ok"] = true;
            res["fromNode"] = fromNode;
            res["toNode"] = toNode;
            res["lengthKm"] = totalKm;
            res["nodeCount"] = poly.Count;
            res["polyline"] = polyOut.ToArray();
            res["entries"] = entriesOut.ToArray();
            Dictionary<string, object> stats = new Dictionary<string, object>();
            stats["stations"] = stCnt;
            stats["signals"] = sigCnt;
            stats["speeds"] = spdCnt;
            stats["infra"] = infraCnt;
            res["stats"] = stats;
            return res;
        }

        private static Dictionary<long, double> FindNearestRailNodes(
            OrmWaypoint wp,
            HashSet<long> railNodeIds,
            Dictionary<long, OsmNode> nodes,
            int maxCount,
            double maxDistM)
        {
            List<KeyValuePair<double, long>> cands = new List<KeyValuePair<double, long>>();
            foreach (long nid in railNodeIds)
            {
                OsmNode nd;
                if (!nodes.TryGetValue(nid, out nd)) continue;
                double d = HaversineM(wp.lat, wp.lon, nd.lat, nd.lon);
                if (d <= maxDistM) cands.Add(new KeyValuePair<double, long>(d, nid));
            }
            cands.Sort(delegate(KeyValuePair<double, long> a, KeyValuePair<double, long> b)
            {
                return a.Key.CompareTo(b.Key);
            });
            Dictionary<long, double> outMap = new Dictionary<long, double>();
            if (cands.Count == 0) return outMap;
            double bestD = cands[0].Key;
            double capD = Math.Max(80.0, bestD + 65.0);
            for (int i = 0; i < cands.Count && i < maxCount; i++)
            {
                if (i > 0 && cands[i].Key > capD) break;
                outMap[cands[i].Value] = cands[i].Key;
            }
            return outMap;
        }

        private static List<RailEdge> RunTurnAwareDijkstra(
            Dictionary<long, double> startNodes,
            Dictionary<long, double> endNodes,
            double? initialBearingDeg,
            List<RailEdge> allEdges,
            Dictionary<long, List<RailEdge>> adj)
        {
            int edgeCnt = allEdges.Count;
            double[] dist = new double[edgeCnt];
            int[] prevEdge = new int[edgeCnt];
            bool[] visited = new bool[edgeCnt];
            for (int i = 0; i < edgeCnt; i++)
            {
                dist[i] = double.PositiveInfinity;
                prevEdge[i] = -1;
            }

            MinHeap pq = new MinHeap();
            foreach (KeyValuePair<long, double> sk in startNodes)
            {
                List<RailEdge> outList;
                if (!adj.TryGetValue(sk.Key, out outList)) continue;
                for (int i = 0; i < outList.Count; i++)
                {
                    RailEdge e = outList[i];
                    double turnPen = 0.0;
                    if (initialBearingDeg.HasValue)
                    {
                        double td = TurnAngleDeg(initialBearingDeg.Value, e.bearingDeg);
                        if (td > 75.0) turnPen = 50000.0;
                        else if (td > 35.0) turnPen = td * 3.0;
                    }
                    double c = sk.Value + e.cost + turnPen;
                    if (c < dist[e.edgeId])
                    {
                        dist[e.edgeId] = c;
                        prevEdge[e.edgeId] = -1;
                        pq.Push(e.edgeId, c);
                    }
                }
            }

            int bestGoalEdge = -1;
            double bestGoalCost = double.PositiveInfinity;

            while (pq.Count > 0)
            {
                HeapItem cur = pq.Pop();
                int eid = cur.stateId;
                if (visited[eid]) continue;
                visited[eid] = true;

                if (cur.fCost >= bestGoalCost) break;

                RailEdge inEdge = allEdges[eid];
                double endSnap;
                if (endNodes.TryGetValue(inEdge.toNodeId, out endSnap))
                {
                    double totalGoal = cur.fCost + endSnap;
                    if (totalGoal < bestGoalCost)
                    {
                        bestGoalCost = totalGoal;
                        bestGoalEdge = eid;
                    }
                    continue;
                }

                List<RailEdge> nexts;
                if (!adj.TryGetValue(inEdge.toNodeId, out nexts)) continue;
                for (int i = 0; i < nexts.Count; i++)
                {
                    RailEdge ne = nexts[i];
                    if (visited[ne.edgeId]) continue;
                    // Forbid instant U-turn onto exact reverse half-edge
                    if (ne.toNodeId == inEdge.fromNodeId && Math.Abs(ne.distM - inEdge.distM) < 0.2) continue;

                    double turnDeg = TurnAngleDeg(inEdge.bearingDeg, ne.bearingDeg);
                    double turnPen = 0.0;
                    if (turnDeg > 75.0) turnPen = 50000.0;
                    else if (turnDeg > 35.0) turnPen = turnDeg * 3.0;

                    double nc = cur.fCost + ne.cost + turnPen;
                    if (nc < dist[ne.edgeId])
                    {
                        dist[ne.edgeId] = nc;
                        prevEdge[ne.edgeId] = eid;
                        pq.Push(ne.edgeId, nc);
                    }
                }
            }

            if (bestGoalEdge < 0) return null;
            List<RailEdge> path = new List<RailEdge>();
            int trace = bestGoalEdge;
            int guard = edgeCnt + 5;
            while (trace >= 0 && guard-- > 0)
            {
                path.Add(allEdges[trace]);
                trace = prevEdge[trace];
            }
            path.Reverse();
            return path;
        }

        private static List<OrmEntry> ExtractOrmEntries(
            List<RailEdge> edges,
            List<OrmTrackNode> poly,
            Dictionary<long, OsmNode> nodes,
            List<OsmWay> ways,
            List<OsmNode> stationNodes)
        {
            List<OrmEntry> outList = new List<OrmEntry>();
            if (edges.Count == 0 || poly.Count < 2) return outList;

            // 1) Stations / Halts within 240 m projected onto polyline km
            HashSet<string> seenStations = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int si = 0; si < stationNodes.Count; si++)
            {
                OsmNode st = stationNodes[si];
                string stName = GetTag(st.tags, "name");
                if (string.IsNullOrEmpty(stName)) continue;
                double bestD = 240.0;
                double bestKm = 0.0;
                double bestLat = st.lat, bestLon = st.lon;
                for (int pi = 0; pi < poly.Count; pi++)
                {
                    double d = HaversineM(st.lat, st.lon, poly[pi].lat, poly[pi].lon);
                    if (d < bestD)
                    {
                        bestD = d;
                        bestKm = poly[pi].km;
                        bestLat = poly[pi].lat;
                        bestLon = poly[pi].lon;
                    }
                }
                if (bestD < 240.0)
                {
                    string rw = GetTag(st.tags, "railway").ToLowerInvariant();
                    string dedupKey = stName + "|" + Math.Round(bestKm, 1).ToString(CultureInfo.InvariantCulture);
                    if (!seenStations.Add(dedupKey)) continue;

                    OrmEntry oe = new OrmEntry();
                    oe.km = Math.Round(bestKm, 3);
                    oe.lat = Math.Round(bestLat, 6);
                    oe.lon = Math.Round(bestLon, 6);
                    oe.ormLat = oe.lat;
                    oe.ormLon = oe.lon;
                    oe.kind = "station";
                    oe.isHp = (rw == "halt");
                    oe.tag = oe.isHp ? "Hp" : "Bf";
                    oe.label = stName;
                    oe.ds100 = GetTag(st.tags, "railway:ref");
                    oe.detail = string.IsNullOrEmpty(oe.ds100) ? (oe.isHp ? "Hp (ORM)" : "Bf (ORM)") : ("ORM · DS100 " + oe.ds100);
                    oe.dir = "";
                    oe.refCode = "";
                    outList.Add(oe);
                }
            }

            // 2) Signals, Lf 7 speed signs, and BÜ directly on routed path nodes
            HashSet<long> seenNodeIds = new HashSet<long>();
            double lastWaySpeed = 0.0;
            bool inTunnel = false;
            double tunnelStartKm = 0.0;
            double tunnelStartLat = 0.0;
            double tunnelStartLon = 0.0;
            string tunnelName = "";
            bool inBridge = false;
            double bridgeStartKm = 0.0;
            double bridgeStartLat = 0.0;
            double bridgeStartLon = 0.0;
            string bridgeName = "";
            bool bridgeIsViaduct = false;

            for (int ei = 0; ei <= edges.Count; ei++)
            {
                long nid = (ei < edges.Count) ? edges[ei].fromNodeId : edges[edges.Count - 1].toNodeId;
                double curKm = poly[ei].km;
                OsmNode nd;
                if (nodes.TryGetValue(nid, out nd) && seenNodeIds.Add(nid) && nd.tags.Count > 0)
                {
                    string rw = GetTag(nd.tags, "railway").ToLowerInvariant();
                    if (rw == "level_crossing")
                    {
                        OrmEntry bu = new OrmEntry();
                        bu.km = curKm;
                        bu.lat = Math.Round(nd.lat, 6);
                        bu.lon = Math.Round(nd.lon, 6);
                        bu.ormLat = bu.lat;
                        bu.ormLon = bu.lon;
                        bu.kind = "marker";
                        bu.tag = "BÜ";
                        string bName = GetTag(nd.tags, "name");
                        bu.label = string.IsNullOrEmpty(bName) ? "BÜ" : ("BÜ " + bName);
                        bu.detail = "Bahnübergang (ORM)";
                        bu.dir = "";
                        bu.refCode = "";
                        bu.ds100 = "";
                        outList.Add(bu);
                    }

                    string sigMain = GetTag(nd.tags, "railway:signal:main").ToLowerInvariant();
                    string sigComb = GetTag(nd.tags, "railway:signal:combined").ToLowerInvariant();
                    string sigMinor = GetTag(nd.tags, "railway:signal:minor").ToLowerInvariant();
                    string sigSpd = GetTag(nd.tags, "railway:signal:speed_limit:speed");
                    if (string.IsNullOrEmpty(sigSpd)) sigSpd = GetTag(nd.tags, "railway:signal:speed_limit_distant:speed");

                    if (!string.IsNullOrEmpty(sigSpd) && (ei < edges.Count ? true : true))
                    {
                        double spdKmh = ParseMaxSpeedKmh(sigSpd);
                        if (spdKmh >= 10.0)
                        {
                            string sDir = GetSignalDir(nd.tags, (ei < edges.Count) ? edges[ei].forwardInWay : edges[ei - 1].forwardInWay);
                            OrmEntry sp = new OrmEntry();
                            sp.km = curKm;
                            sp.lat = Math.Round(nd.lat, 6);
                            sp.lon = Math.Round(nd.lon, 6);
                            sp.ormLat = sp.lat;
                            sp.ormLon = sp.lon;
                            sp.vmax = spdKmh;
                            sp.kind = "speed";
                            sp.tag = "Lf 7";
                            sp.label = "Vmax " + Math.Round(spdKmh).ToString(CultureInfo.InvariantCulture) + " km/h";
                            sp.detail = "Lf 7 (ORM)";
                            sp.dir = sDir;
                            sp.refCode = GetTag(nd.tags, "ref");
                            sp.ds100 = "";
                            outList.Add(sp);
                        }
                    }

                    if (rw == "signal" || !string.IsNullOrEmpty(sigMain) || !string.IsNullOrEmpty(sigComb) || !string.IsNullOrEmpty(sigMinor))
                    {
                        string fn = GetTag(nd.tags, "railway:signal:main:function").ToLowerInvariant();
                        if (string.IsNullOrEmpty(fn)) fn = GetTag(nd.tags, "railway:signal:combined:function").ToLowerInvariant();
                        string tag = "Bk";
                        if (fn == "entry") tag = "Esig";
                        else if (fn == "exit") tag = "Asig";
                        else if (fn == "intermediate") tag = "Zsig";
                        else if (fn == "autoblock") tag = "Sbk";
                        else if (fn == "block") tag = "Bk";
                        else if (!string.IsNullOrEmpty(sigMinor) && string.IsNullOrEmpty(sigMain) && string.IsNullOrEmpty(sigComb)) tag = "Ls";

                        // Skip specialized non-main signals (pure distant, speed limit, electricity, train_protection)
                        bool hasMainOrMinor = !string.IsNullOrEmpty(sigMain) || !string.IsNullOrEmpty(sigComb) || !string.IsNullOrEmpty(sigMinor);
                        if (!hasMainOrMinor)
                        {
                            string distOnly = GetTag(nd.tags, "railway:signal:distant");
                            string elec = GetTag(nd.tags, "railway:signal:electricity");
                            string tp = GetTag(nd.tags, "railway:signal:train_protection");
                            if (!string.IsNullOrEmpty(sigSpd) || !string.IsNullOrEmpty(distOnly) || !string.IsNullOrEmpty(elec) || !string.IsNullOrEmpty(tp))
                            {
                                tag = "";
                            }
                        }

                        if (!string.IsNullOrEmpty(tag))
                        {
                            string refCode = GetTag(nd.tags, "ref");
                            string sigDir = GetSignalDir(nd.tags, (ei < edges.Count) ? edges[ei].forwardInWay : edges[ei - 1].forwardInWay);
                            OrmEntry sg = new OrmEntry();
                            sg.km = curKm;
                            sg.lat = Math.Round(nd.lat, 6);
                            sg.lon = Math.Round(nd.lon, 6);
                            sg.ormLat = sg.lat;
                            sg.ormLon = sg.lon;
                            sg.kind = "marker";
                            sg.tag = tag;
                            sg.refCode = refCode;
                            sg.label = string.IsNullOrEmpty(refCode) ? tag : (tag + " " + refCode);
                            sg.detail = "ORM Signal" + (string.IsNullOrEmpty(refCode) ? "" : (" · Ref " + refCode));
                            sg.dir = sigDir;
                            sg.ds100 = "";
                            outList.Add(sg);
                        }
                    }
                }

                // 3) Way-level Vmax transitions, Tunnels, Bridges
                bool edgeTunnel = false;
                bool edgeBridge = false;
                string edgeTunName = "";
                string edgeBrName = "";
                bool edgeIsViaduct = false;

                if (ei < edges.Count)
                {
                    OsmWay w = ways[edges[ei].wayIdx];
                    double wMax = ParseMaxSpeedKmh(GetTag(w.tags, "maxspeed"));
                    if (wMax >= 10.0 && Math.Abs(wMax - lastWaySpeed) >= 5.0)
                    {
                        lastWaySpeed = wMax;
                        OrmEntry ws = new OrmEntry();
                        ws.km = curKm;
                        ws.lat = poly[ei].lat;
                        ws.lon = poly[ei].lon;
                        ws.ormLat = ws.lat;
                        ws.ormLon = ws.lon;
                        ws.vmax = wMax;
                        ws.kind = "speed";
                        ws.tag = "Lf 7";
                        ws.label = "Vmax " + Math.Round(wMax).ToString(CultureInfo.InvariantCulture) + " km/h";
                        ws.detail = "Strecken-Vmax (ORM)";
                        ws.dir = "";
                        ws.refCode = "";
                        ws.ds100 = "";
                        outList.Add(ws);
                    }

                    string tun = GetTag(w.tags, "tunnel").ToLowerInvariant();
                    edgeTunnel = (!string.IsNullOrEmpty(tun) && tun != "no" && tun != "false" && tun != "0");
                    if (edgeTunnel) edgeTunName = ExtractStructureName(w.tags, true);

                    string br = GetTag(w.tags, "bridge").ToLowerInvariant();
                    edgeBridge = (!string.IsNullOrEmpty(br) && br != "no" && br != "false" && br != "0");
                    if (edgeBridge)
                    {
                        edgeBrName = ExtractStructureName(w.tags, false);
                        edgeIsViaduct = (br == "viaduct");
                    }
                }

                if (edgeTunnel && !inTunnel)
                {
                    inTunnel = true;
                    tunnelStartKm = curKm;
                    tunnelStartLat = poly[ei].lat;
                    tunnelStartLon = poly[ei].lon;
                    tunnelName = edgeTunName;
                }
                else if (edgeTunnel && inTunnel)
                {
                    if (string.IsNullOrEmpty(tunnelName) && !string.IsNullOrEmpty(edgeTunName))
                    {
                        tunnelName = edgeTunName;
                    }
                }
                else if (!edgeTunnel && inTunnel)
                {
                    inTunnel = false;
                    double lenM = Math.Round((curKm - tunnelStartKm) * 1000.0);
                    double minTunLen = string.IsNullOrEmpty(tunnelName) ? 60.0 : 35.0;
                    if (lenM >= minTunLen)
                    {
                        OrmEntry te = new OrmEntry();
                        te.km = tunnelStartKm;
                        te.lat = tunnelStartLat;
                        te.lon = tunnelStartLon;
                        te.ormLat = tunnelStartLat;
                        te.ormLon = tunnelStartLon;
                        te.kind = "marker";
                        te.tag = "Tun";
                        te.label = BuildStructureLabel(tunnelName, true, false, lenM);
                        te.detail = "Tunnel · " + FormatStructureLengthDe(lenM) + " (ORM)";
                        te.lengthM = lenM;
                        te.isPortal = true;
                        te.dir = "";
                        te.refCode = "";
                        te.ds100 = "";
                        outList.Add(te);
                    }
                }

                if (edgeBridge && !inBridge)
                {
                    inBridge = true;
                    bridgeStartKm = curKm;
                    bridgeStartLat = poly[ei].lat;
                    bridgeStartLon = poly[ei].lon;
                    bridgeName = edgeBrName;
                    bridgeIsViaduct = edgeIsViaduct;
                }
                else if (edgeBridge && inBridge)
                {
                    if (string.IsNullOrEmpty(bridgeName) && !string.IsNullOrEmpty(edgeBrName))
                    {
                        bridgeName = edgeBrName;
                    }
                    bridgeIsViaduct = bridgeIsViaduct || edgeIsViaduct;
                }
                else if (!edgeBridge && inBridge)
                {
                    inBridge = false;
                    double lenM = Math.Round((curKm - bridgeStartKm) * 1000.0);
                    double minBrLen = !string.IsNullOrEmpty(bridgeName) ? 25.0 : (bridgeIsViaduct ? 60.0 : 100.0);
                    if (lenM >= minBrLen)
                    {
                        OrmEntry be = new OrmEntry();
                        be.km = bridgeStartKm;
                        be.lat = bridgeStartLat;
                        be.lon = bridgeStartLon;
                        be.ormLat = bridgeStartLat;
                        be.ormLon = bridgeStartLon;
                        be.kind = "marker";
                        be.tag = "Br";
                        be.label = BuildStructureLabel(bridgeName, false, bridgeIsViaduct, lenM);
                        be.detail = (bridgeIsViaduct ? "Viadukt · " : "Brücke · ") + FormatStructureLengthDe(lenM) + " (ORM)";
                        be.lengthM = lenM;
                        be.isPortal = true;
                        be.dir = "";
                        be.refCode = "";
                        be.ds100 = "";
                        outList.Add(be);
                    }
                }
            }

            outList.Sort(delegate(OrmEntry a, OrmEntry b) { return a.km.CompareTo(b.km); });
            return outList;
        }

        private static string GetSignalDir(Dictionary<string, string> tags, bool forwardInWay)
        {
            string sd = GetTag(tags, "railway:signal:direction").ToLowerInvariant();
            if (sd == "forward") return forwardInWay ? "asc" : "desc";
            if (sd == "backward") return forwardInWay ? "desc" : "asc";
            return "";
        }

        public static Dictionary<string, object> AlignOrmToTswGps(
            List<OrmTrackNode> ormPoly,
            List<OrmEntry> ormEntries,
            List<OrmTrackNode> tswPoly,
            OrmAlignOptions opts)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (ormPoly == null || ormPoly.Count < 2)
            {
                res["error"] = "ORM-Polylinie zu kurz.";
                return res;
            }
            if (tswPoly == null || tswPoly.Count < 2)
            {
                res["error"] = "Keine Spiel-GPS-Spur zum Einpassen vorhanden.";
                return res;
            }
            if (opts == null) opts = new OrmAlignOptions();

            // Resample sparse ORM segments to <= 55m spacing so elastic track-axis snap follows TSW curves cleanly
            List<OrmTrackNode> denseOrm = new List<OrmTrackNode>(ormPoly.Count);
            for (int i = 0; i < ormPoly.Count; i++)
            {
                denseOrm.Add(ormPoly[i]);
                if (i < ormPoly.Count - 1 && denseOrm.Count < 2800)
                {
                    OrmTrackNode a = ormPoly[i];
                    OrmTrackNode b = ormPoly[i + 1];
                    double segM = HaversineM(a.lat, a.lon, b.lat, b.lon);
                    if (segM > 60.0 && segM < 50000.0)
                    {
                        int steps = (int)Math.Min(40, Math.Floor(segM / 50.0));
                        for (int s = 1; s < steps; s++)
                        {
                            double t = (double)s / steps;
                            OrmTrackNode mid = new OrmTrackNode();
                            mid.km = a.km + t * (b.km - a.km);
                            mid.lat = a.lat + t * (b.lat - a.lat);
                            mid.lon = a.lon + t * (b.lon - a.lon);
                            denseOrm.Add(mid);
                        }
                    }
                }
            }

            // Reference origin for local ENU plane (x=East meters, y=North meters)
            double lat0 = 0.0, lon0 = 0.0;
            for (int i = 0; i < denseOrm.Count; i++) { lat0 += denseOrm[i].lat; lon0 += denseOrm[i].lon; }
            lat0 /= denseOrm.Count;
            lon0 /= denseOrm.Count;
            double mPerLat = 111320.0;
            double mPerLon = 111320.0 * Math.Cos(lat0 * Math.PI / 180.0);
            if (Math.Abs(mPerLon) < 1000.0) mPerLon = 1000.0;

            int nOrm = denseOrm.Count;
            double[] ox = new double[nOrm];
            double[] oy = new double[nOrm];
            for (int i = 0; i < nOrm; i++)
            {
                ox[i] = (denseOrm[i].lon - lon0) * mPerLon;
                oy[i] = (denseOrm[i].lat - lat0) * mPerLat;
            }

            int nTsw = tswPoly.Count;
            double[] gx = new double[nTsw];
            double[] gy = new double[nTsw];
            for (int i = 0; i < nTsw; i++)
            {
                gx[i] = (tswPoly[i].lon - lon0) * mPerLon;
                gy[i] = (tswPoly[i].lat - lat0) * mPerLat;
            }

            // Stage 1a: Initial median translation offset from TSW points -> ORM polyline
            List<double> initDx = new List<double>();
            List<double> initDy = new List<double>();
            for (int i = 0; i < nTsw; i++)
            {
                double qx, qy;
                double d = ClosestPointOnPolylineXY(gx[i], gy[i], ox, oy, out qx, out qy);
                if (d <= 2500.0)
                {
                    initDx.Add(gx[i] - qx);
                    initDy.Add(gy[i] - qy);
                }
            }

            double tx = 0.0, ty = 0.0;
            if (initDx.Count > 0)
            {
                initDx.Sort();
                initDy.Sort();
                tx = initDx[initDx.Count / 2];
                ty = initDy[initDy.Count / 2];
            }

            double scale = 1.0;
            double theta = 0.0; // radians

            // Pre-transform working buffers
            double[] wx = new double[nOrm];
            double[] wy = new double[nOrm];

            // Stage 1b: 8 iterations of Trimmed 2D Procrustes ICP
            for (int iter = 0; iter < 8; iter++)
            {
                double cosT = Math.Cos(theta);
                double sinT = Math.Sin(theta);
                for (int i = 0; i < nOrm; i++)
                {
                    wx[i] = scale * (cosT * ox[i] - sinT * oy[i]) + tx;
                    wy[i] = scale * (sinT * ox[i] + cosT * oy[i]) + ty;
                }

                List<double> pX = new List<double>(nTsw);
                List<double> pY = new List<double>(nTsw);
                List<double> tX = new List<double>(nTsw);
                List<double> tY = new List<double>(nTsw);
                List<double> dists = new List<double>(nTsw);

                for (int i = 0; i < nTsw; i++)
                {
                    double qx, qy;
                    double d = ClosestPointOnPolylineXY(gx[i], gy[i], wx, wy, out qx, out qy);
                    if (d <= 1500.0)
                    {
                        pX.Add(qx); pY.Add(qy);
                        tX.Add(gx[i]); tY.Add(gy[i]);
                        dists.Add(d);
                    }
                }
                if (dists.Count < 2) break;

                List<double> sortedD = new List<double>(dists);
                sortedD.Sort();
                double medD = sortedD[sortedD.Count / 2];
                double trimCut = Math.Max(20.0, medD * 2.5);

                double meanPx = 0.0, meanPy = 0.0, meanTx = 0.0, meanTy = 0.0;
                int inCnt = 0;
                for (int i = 0; i < dists.Count; i++)
                {
                    if (dists[i] > trimCut) continue;
                    meanPx += pX[i]; meanPy += pY[i];
                    meanTx += tX[i]; meanTy += tY[i];
                    inCnt++;
                }
                if (inCnt < 2) break;
                meanPx /= inCnt; meanPy /= inCnt;
                meanTx /= inCnt; meanTy /= inCnt;

                double aSum = 0.0, bSum = 0.0, denom = 0.0;
                for (int i = 0; i < dists.Count; i++)
                {
                    if (dists[i] > trimCut) continue;
                    double dxp = pX[i] - meanPx;
                    double dyp = pY[i] - meanPy;
                    double dxt = tX[i] - meanTx;
                    double dyt = tY[i] - meanTy;
                    aSum += dxp * dxt + dyp * dyt;
                    bSum += dxp * dyt - dyp * dxt;
                    denom += dxp * dxp + dyp * dyp;
                }

                double dTheta = 0.0;
                double dScale = 1.0;
                if (opts.allowRotation && denom > 100.0)
                {
                    dTheta = Math.Atan2(bSum, aSum);
                }
                if (opts.allowScale && denom > 100.0)
                {
                    dScale = (Math.Cos(dTheta) * aSum + Math.Sin(dTheta) * bSum) / denom;
                }

                double nextTheta = theta + dTheta;
                double maxRotRad = 1.2 * Math.PI / 180.0;
                if (nextTheta > maxRotRad) nextTheta = maxRotRad;
                else if (nextTheta < -maxRotRad) nextTheta = -maxRotRad;

                double nextScale = scale * dScale;
                if (nextScale > 1.005) nextScale = 1.005;
                else if (nextScale < 0.995) nextScale = 0.995;

                double effDTheta = nextTheta - theta;
                double effDScale = nextScale / scale;
                double cosD = Math.Cos(effDTheta);
                double sinD = Math.Sin(effDTheta);

                // Update translation around centroid, then compose rigid transform cleanly
                double rCx = effDScale * (cosD * meanPx - sinD * meanPy);
                double rCy = effDScale * (sinD * meanPx + cosD * meanPy);
                double dtx = meanTx - rCx;
                double dty = meanTy - rCy;

                double newTx = effDScale * (cosD * tx - sinD * ty) + dtx;
                double newTy = effDScale * (sinD * tx + cosD * ty) + dty;

                theta = nextTheta;
                scale = nextScale;
                tx = newTx;
                ty = newTy;
            }

            // Apply manual user fine nudge (meters)
            double finalTx = tx + opts.manualEastM;
            double finalTy = ty + opts.manualNorthM;
            double fCos = Math.Cos(theta);
            double fSin = Math.Sin(theta);

            for (int i = 0; i < nOrm; i++)
            {
                wx[i] = scale * (fCos * ox[i] - fSin * oy[i]) + finalTx;
                wy[i] = scale * (fSin * ox[i] + fCos * oy[i]) + finalTy;
            }

            // Stage 2: Smooth Elastic Centerline Snap onto TSW GPS track
            double[] ldx = new double[nOrm];
            double[] ldy = new double[nOrm];
            if (opts.elasticSnap && opts.elasticMaxM > 1.0)
            {
                double[] rawDx = new double[nOrm];
                double[] rawDy = new double[nOrm];
                for (int i = 0; i < nOrm; i++)
                {
                    double qx, qy;
                    double d = ClosestPointOnPolylineXY(wx[i], wy[i], gx, gy, out qx, out qy);
                    if (d <= opts.elasticMaxM)
                    {
                        double w = (d <= opts.elasticMaxM * 0.7) ? 1.0 : (opts.elasticMaxM - d) / (opts.elasticMaxM * 0.3);
                        rawDx[i] = w * (qx - wx[i]);
                        rawDy[i] = w * (qy - wy[i]);
                    }
                }
                // 5-tap smooth filter [0.1, 0.2, 0.4, 0.2, 0.1]
                double[] weights = new double[] { 0.1, 0.2, 0.4, 0.2, 0.1 };
                for (int i = 0; i < nOrm; i++)
                {
                    double sx = 0.0, sy = 0.0, sw = 0.0;
                    for (int k = -2; k <= 2; k++)
                    {
                        int idx = i + k;
                        if (idx < 0 || idx >= nOrm) continue;
                        double wk = weights[k + 2];
                        sx += wk * rawDx[idx];
                        sy += wk * rawDy[idx];
                        sw += wk;
                    }
                    ldx[i] = sw > 0 ? (sx / sw) : 0.0;
                    ldy[i] = sw > 0 ? (sy / sw) : 0.0;
                }
                for (int i = 0; i < nOrm; i++)
                {
                    wx[i] += ldx[i];
                    wy[i] += ldy[i];
                }
            }

            // Build aligned polyline
            List<object[]> alignedPolyOut = new List<object[]>(nOrm);
            for (int i = 0; i < nOrm; i++)
            {
                double aLat = Math.Round(lat0 + wy[i] / mPerLat, 6);
                double aLon = Math.Round(lon0 + wx[i] / mPerLon, 6);
                alignedPolyOut.Add(new object[] { Math.Round(denseOrm[i].km, 3), aLat, aLon });
            }

            // Build aligned entries (preserving raw ormLat/ormLon!)
            List<Dictionary<string, object>> alignedEntriesOut = new List<Dictionary<string, object>>();
            if (ormEntries != null)
            {
                for (int ei = 0; ei < ormEntries.Count; ei++)
                {
                    OrmEntry srcE = ormEntries[ei];
                    if (srcE == null) continue;
                    double origLa = Math.Abs(srcE.ormLat) > 1.0 ? srcE.ormLat : srcE.lat;
                    double origLo = Math.Abs(srcE.ormLon) > 1.0 ? srcE.ormLon : srcE.lon;
                    double ex = (origLo - lon0) * mPerLon;
                    double ey = (origLa - lat0) * mPerLat;
                    double ax = scale * (fCos * ex - fSin * ey) + finalTx;
                    double ay = scale * (fSin * ex + fCos * ey) + finalTy;

                    if (opts.elasticSnap)
                    {
                        double eDx, eDy;
                        InterpolateElasticAtKm(srcE.km, denseOrm, ldx, ldy, out eDx, out eDy);
                        ax += eDx;
                        ay += eDy;
                    }

                    double aLat = Math.Round(lat0 + ay / mPerLat, 6);
                    double aLon = Math.Round(lon0 + ax / mPerLon, 6);

                    Dictionary<string, object> ed = new Dictionary<string, object>();
                    ed["km"] = Math.Round(srcE.km, 3);
                    ed["lat"] = aLat;
                    ed["lon"] = aLon;
                    ed["ormLat"] = Math.Round(origLa, 6);
                    ed["ormLon"] = Math.Round(origLo, 6);
                    ed["vmax"] = srcE.vmax;
                    ed["kind"] = srcE.kind ?? "";
                    ed["tag"] = srcE.tag ?? "";
                    ed["label"] = srcE.label ?? "";
                    ed["detail"] = srcE.detail ?? "";
                    ed["dir"] = srcE.dir ?? "";
                    ed["ref"] = srcE.refCode ?? "";
                    ed["ds100"] = srcE.ds100 ?? "";
                    ed["lengthM"] = srcE.lengthM;
                    ed["isHp"] = srcE.isHp;
                    ed["isPortal"] = srcE.isPortal;
                    alignedEntriesOut.Add(ed);
                }
            }

            // Evaluate residual fit error on TSW points against aligned ORM polyline
            double resSum = 0.0, resMax = 0.0;
            int resCnt = 0, overlapCnt = 0;
            for (int i = 0; i < nTsw; i++)
            {
                double qx, qy;
                double d = ClosestPointOnPolylineXY(gx[i], gy[i], wx, wy, out qx, out qy);
                if (d <= 250.0)
                {
                    resSum += d;
                    if (d > resMax) resMax = d;
                    resCnt++;
                }
                if (d <= 15.0) overlapCnt++;
            }

            Dictionary<string, object> tr = new Dictionary<string, object>();
            tr["shiftNorthM"] = Math.Round(finalTy, 1);
            tr["shiftEastM"] = Math.Round(finalTx, 1);
            tr["totalShiftM"] = Math.Round(Math.Sqrt(finalTx * finalTx + finalTy * finalTy), 1);
            tr["rotationDeg"] = Math.Round(theta * 180.0 / Math.PI, 3);
            tr["scale"] = Math.Round(scale, 5);
            tr["elasticSnap"] = opts.elasticSnap;
            tr["meanResidualM"] = resCnt > 0 ? Math.Round(resSum / resCnt, 1) : 0.0;
            tr["maxResidualM"] = Math.Round(resMax, 1);
            tr["overlapPct"] = nTsw > 0 ? Math.Round(100.0 * overlapCnt / nTsw, 1) : 0.0;
            tr["matchedPoints"] = resCnt;
            tr["totalGpsPoints"] = nTsw;

            res["ok"] = true;
            res["alignedPolyline"] = alignedPolyOut.ToArray();
            res["alignedEntries"] = alignedEntriesOut.ToArray();
            res["transform"] = tr;
            return res;
        }

        private static void InterpolateElasticAtKm(
            double km,
            List<OrmTrackNode> poly,
            double[] ldx,
            double[] ldy,
            out double dx,
            out double dy)
        {
            dx = 0.0;
            dy = 0.0;
            if (poly == null || poly.Count == 0) return;
            if (km <= poly[0].km) { dx = ldx[0]; dy = ldy[0]; return; }
            int last = poly.Count - 1;
            if (km >= poly[last].km) { dx = ldx[last]; dy = ldy[last]; return; }
            for (int i = 0; i < last; i++)
            {
                double k0 = poly[i].km;
                double k1 = poly[i + 1].km;
                if (km >= k0 && km <= k1)
                {
                    double span = k1 - k0;
                    double t = span > 1e-6 ? (km - k0) / span : 0.0;
                    dx = ldx[i] + t * (ldx[i + 1] - ldx[i]);
                    dy = ldy[i] + t * (ldy[i + 1] - ldy[i]);
                    return;
                }
            }
        }

        private static double ClosestPointOnPolylineXY(
            double px,
            double py,
            double[] vx,
            double[] vy,
            out double qx,
            out double qy)
        {
            qx = vx[0];
            qy = vy[0];
            double bestSq = (px - qx) * (px - qx) + (py - qy) * (py - qy);
            for (int i = 0; i < vx.Length - 1; i++)
            {
                double ax = vx[i], ay = vy[i];
                double bx = vx[i + 1], by = vy[i + 1];
                double dx = bx - ax, dy = by - ay;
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
                if (dSq < bestSq)
                {
                    bestSq = dSq;
                    qx = cx;
                    qy = cy;
                }
            }
            return Math.Sqrt(bestSq);
        }

        private static bool TryParseMilestoneKm(string raw, out double kmVal)
        {
            kmVal = 0.0;
            if (string.IsNullOrWhiteSpace(raw)) return false;
            string s = raw.Trim().Replace(",", ".");
            Match m = Regex.Match(s, @"^(-?\d+(?:\.\d+)?)(?:\s*\+\s*(\d+(?:\.\d+)?))?");
            if (!m.Success) return false;
            double v;
            if (!double.TryParse(m.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out v)) return false;
            if (m.Groups[2].Success)
            {
                double plusM;
                if (double.TryParse(m.Groups[2].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out plusM))
                {
                    v += (v < 0 ? -plusM : plusM) / 1000.0;
                }
            }
            if (double.IsNaN(v) || double.IsInfinity(v) || Math.Abs(v) > 3000.0) return false;
            kmVal = v;
            return true;
        }

        private static double ProjectLatLonToPolylineKm(
            double lat,
            double lon,
            List<OrmTrackNode> poly,
            double[] cumKm,
            out double projLat,
            out double projLon,
            out double distM)
        {
            projLat = poly[0].lat;
            projLon = poly[0].lon;
            distM = HaversineM(lat, lon, projLat, projLon);
            double bestKm = cumKm[0];
            double cosLat = Math.Cos(lat * Math.PI / 180.0);

            for (int i = 0; i < poly.Count - 1; i++)
            {
                double la1 = poly[i].lat, lo1 = poly[i].lon;
                double la2 = poly[i + 1].lat, lo2 = poly[i + 1].lon;
                if (Math.Max(la1, la2) + 0.01 < lat || Math.Min(la1, la2) - 0.01 > lat) continue;
                if (Math.Max(lo1, lo2) + 0.015 < lon || Math.Min(lo1, lo2) - 0.015 > lon) continue;

                double ax = lo1 * cosLat, ay = la1;
                double bx = lo2 * cosLat, by = la2;
                double px = lon * cosLat, py = lat;
                double dx = bx - ax, dy = by - ay;
                double l2 = dx * dx + dy * dy;
                double t = l2 > 1e-18 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0.0;
                if (t < 0.0) t = 0.0;
                if (t > 1.0) t = 1.0;
                double qLat = la1 + t * (la2 - la1);
                double qLon = lo1 + t * (lo2 - lo1);
                double d = HaversineM(lat, lon, qLat, qLon);
                if (d < distM)
                {
                    distM = d;
                    projLat = qLat;
                    projLon = qLon;
                    bestKm = cumKm[i] + t * (cumKm[i + 1] - cumKm[i]);
                }
            }
            return bestKm;
        }

        private static string NormStationToken(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            string clean = s.ToLowerInvariant()
                .Replace("ä", "ae").Replace("ö", "oe").Replace("ü", "ue").Replace("ß", "ss")
                .Replace("hauptbahnhof", "hbf");
            clean = Regex.Replace(clean, @"\b(bf|hbf|hp|bahnhof|haltepunkt|tief)\b", " ");
            clean = Regex.Replace(clean, @"[^a-z0-9]+", "");
            return clean;
        }

        private static Dictionary<string, object> OrmEntryToDict(OrmEntry e)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["km"] = Math.Round(e.km, 3);
            d["lat"] = Math.Round(e.lat, 6);
            d["lon"] = Math.Round(e.lon, 6);
            d["ormLat"] = Math.Round(Math.Abs(e.ormLat) > 1.0 ? e.ormLat : e.lat, 6);
            d["ormLon"] = Math.Round(Math.Abs(e.ormLon) > 1.0 ? e.ormLon : e.lon, 6);
            d["vmax"] = e.vmax;
            d["grad"] = e.grad;
            d["kind"] = e.kind ?? "";
            d["tag"] = e.tag ?? "";
            d["label"] = e.label ?? "";
            d["detail"] = e.detail ?? "";
            d["dir"] = e.dir ?? "";
            d["ref"] = e.refCode ?? "";
            d["refCode"] = e.refCode ?? "";
            d["ds100"] = e.ds100 ?? "";
            d["lengthM"] = e.lengthM;
            d["isHp"] = e.isHp;
            d["isPortal"] = e.isPortal;
            d["isZs3"] = e.isZs3;
            d["isGnt"] = e.isGnt;
            d["gntRegVmax"] = e.gntRegVmax;
            d["sigId"] = e.sigId ?? "";
            d["cls"] = e.cls ?? "";
            d["source"] = string.IsNullOrEmpty(e.source) ? "pak" : e.source;
            d["time"] = e.time ?? "";
            d["arr"] = e.arr ?? "";
            d["dep"] = e.dep ?? "";
            d["door"] = e.door ?? "";
            d["platform"] = e.platform ?? "";
            d["isScheduledStop"] = e.isScheduledStop;
            d["isPassingStation"] = e.isPassingStation;
            d["isFinalStop"] = e.isFinalStop;
            d["isTunnelExt"] = e.isTunnelExt;
            d["tunnelOffsetMin"] = e.tunnelOffsetMin;
            return d;
        }

        public static Dictionary<string, object> EnrichPakRouteWithOrm(List<OrmTrackNode> pakPolyline, List<OrmEntry> pakEntries)
        {
            return EnrichPakRouteWithOrm(pakPolyline, pakEntries, 28000);
        }

        public static Dictionary<string, object> EnrichPakRouteWithOrm(List<OrmTrackNode> pakPolyline, List<OrmEntry> pakEntries, int timeoutMs)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (pakPolyline == null || pakPolyline.Count < 2)
            {
                res["error"] = "Mindestens 2 PAK-Polylinienpunkte nötig.";
                return res;
            }

            double minLat = 90.0, maxLat = -90.0, minLon = 180.0, maxLon = -180.0;
            for (int i = 0; i < pakPolyline.Count; i++)
            {
                OrmTrackNode p = pakPolyline[i];
                if (p.lat < minLat) minLat = p.lat;
                if (p.lat > maxLat) maxLat = p.lat;
                if (p.lon < minLon) minLon = p.lon;
                if (p.lon > maxLon) maxLon = p.lon;
            }

            try
            {
                bool fromCache;
                string osmJson = FetchOverpassJson(minLat, minLon, maxLat, maxLon, timeoutMs, out fromCache);
                return EnrichPakRouteFromOsmJson(pakPolyline, pakEntries, osmJson, fromCache);
            }
            catch (Exception ex)
            {
                res["error"] = ex.Message;
                return res;
            }
        }

        private static void AddGridSeg(Dictionary<long, List<double[]>> grid, double lat, double lon, double[] seg, double cellDeg, HashSet<long> seenCells)
        {
            int cy = (int)Math.Floor(lat / cellDeg);
            int cx = (int)Math.Floor(lon / cellDeg);
            long key = ((long)cy << 32) | (long)(uint)cx;
            if (!seenCells.Add(key)) return;
            List<double[]> bucket;
            if (!grid.TryGetValue(key, out bucket))
            {
                bucket = new List<double[]>();
                grid[key] = bucket;
            }
            bucket.Add(seg);
        }

        private static double PointToSegDistM(double lat, double lon, double la1, double lo1, double la2, double lo2)
        {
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
            return HaversineM(lat, lon, projLa, projLo);
        }

        private static string ComputeQuickSig(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            int n = s.Length;
            if (n <= 96) return s;
            int mid = n / 2;
            return s.Substring(0, 32) + "|" + s.Substring(mid - 16, 32) + "|" + s.Substring(n - 32, 32);
        }

        private static ParsedOsmEnrichContext GetOrBuildParsedOsmContext(string osmJson)
        {
            if (string.IsNullOrEmpty(osmJson)) return null;
            int len = osmJson.Length;
            string sig = null;

            lock (_parsedCacheLock)
            {
                for (int i = 0; i < _parsedCache.Count; i++)
                {
                    if (object.ReferenceEquals(_parsedCache[i].sourceRef, osmJson)) return _parsedCache[i];
                }
                sig = ComputeQuickSig(osmJson);
                for (int i = 0; i < _parsedCache.Count; i++)
                {
                    if (_parsedCache[i].sourceLen == len && string.Equals(_parsedCache[i].sourceSig, sig, StringComparison.Ordinal))
                    {
                        return _parsedCache[i];
                    }
                }
            }

            JavaScriptSerializer jss = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            Dictionary<string, object> root = jss.DeserializeObject(osmJson) as Dictionary<string, object>;
            if (root == null || !root.ContainsKey("elements")) return null;

            Dictionary<long, OsmNode> nodes = new Dictionary<long, OsmNode>();
            List<OsmWay> ways = new List<OsmWay>();
            HashSet<long> seenWayIds = new HashSet<long>();
            HashSet<long> seenBridgeIds = new HashSet<long>();
            HashSet<long> seenTunnelIds = new HashSet<long>();
            List<OsmNode> featureNodes = new List<OsmNode>();
            List<OsmWay> bridgeWays = new List<OsmWay>();
            List<OsmWay> tunnelWays = new List<OsmWay>();

            object[] elems = root["elements"] as object[];
            if (elems != null)
            {
                for (int i = 0; i < elems.Length; i++)
                {
                    Dictionary<string, object> el = elems[i] as Dictionary<string, object>;
                    if (el == null) continue;
                    string typ = Convert.ToString(el["type"], CultureInfo.InvariantCulture);
                    if (typ == "node")
                    {
                        long id = ObjToLong(el["id"], 0);
                        double la = ObjToDbl(el["lat"], 0.0);
                        double lo = ObjToDbl(el["lon"], 0.0);
                        Dictionary<string, string> tags = el.ContainsKey("tags") ? ParseTags(el["tags"]) : null;
                        OsmNode existing;
                        bool hadTags = false;
                        if (nodes.TryGetValue(id, out existing) && existing.tags != null && existing.tags.Count > 0)
                        {
                            hadTags = true;
                            if (tags == null || tags.Count == 0) tags = existing.tags;
                        }
                        OsmNode nd = new OsmNode { id = id, lat = la, lon = lo, tags = tags };
                        nodes[id] = nd;
                        if (!hadTags && tags != null && tags.Count > 0)
                        {
                            string rw = GetTag(tags, "railway").ToLowerInvariant();
                            if (rw == "station" || rw == "halt" || rw == "milestone" || rw == "level_crossing" || rw == "crossing")
                            {
                                featureNodes.Add(nd);
                            }
                        }
                    }
                    else if (typ == "way")
                    {
                        long id = ObjToLong(el["id"], 0);
                        List<long> nids = new List<long>();
                        object[] rawNd = el.ContainsKey("nodes") ? (el["nodes"] as object[]) : null;
                        if (rawNd != null)
                        {
                            for (int k = 0; k < rawNd.Length; k++) nids.Add(ObjToLong(rawNd[k], 0));
                        }
                        Dictionary<string, string> tags = el.ContainsKey("tags") ? ParseTags(el["tags"]) : null;
                        OsmWay w = new OsmWay { id = id, nodeIds = nids, tags = tags };
                        if (seenWayIds.Add(id))
                        {
                            ways.Add(w);
                        }
                        if (tags != null && nids.Count >= 2)
                        {
                            string brTag = GetTag(tags, "bridge").ToLowerInvariant();
                            if (!string.IsNullOrEmpty(brTag) && brTag != "no" && brTag != "false" && brTag != "0" && seenBridgeIds.Add(id))
                            {
                                bridgeWays.Add(w);
                            }
                            string tunTag = GetTag(tags, "tunnel").ToLowerInvariant();
                            if (!string.IsNullOrEmpty(tunTag) && tunTag != "no" && tunTag != "false" && tunTag != "0" && seenTunnelIds.Add(id))
                            {
                                tunnelWays.Add(w);
                            }
                        }
                    }
                }
            }

            const double cellDeg = 0.002;
            Dictionary<long, List<double[]>> railGrid = new Dictionary<long, List<double[]>>();
            Dictionary<long, List<double>> railNodeBearings = new Dictionary<long, List<double>>();
            HashSet<long> seenCells = new HashSet<long>();
            int railSegCount = 0;
            for (int wi = 0; wi < ways.Count; wi++)
            {
                OsmWay w = ways[wi];
                if (w == null || w.nodeIds == null || w.nodeIds.Count < 2) continue;
                string wrw = w.tags != null ? GetTag(w.tags, "railway").ToLowerInvariant() : "";
                bool isRailWay = string.IsNullOrEmpty(wrw) || wrw == "rail";
                for (int ni = 0; ni < w.nodeIds.Count - 1; ni++)
                {
                    OsmNode n1, n2;
                    if (!nodes.TryGetValue(w.nodeIds[ni], out n1) || !nodes.TryGetValue(w.nodeIds[ni + 1], out n2)) continue;
                    double[] seg = new double[] { n1.lat, n1.lon, n2.lat, n2.lon };
                    railSegCount++;
                    seenCells.Clear();
                    double dLa = Math.Abs(n2.lat - n1.lat);
                    double dLo = Math.Abs(n2.lon - n1.lon);
                    int segSteps = Math.Max(2, Math.Min(32, (int)Math.Ceiling(Math.Max(dLa, dLo) / (cellDeg * 0.75))));
                    for (int st = 0; st <= segSteps; st++)
                    {
                        double f = (double)st / (double)segSteps;
                        AddGridSeg(railGrid, n1.lat + f * (n2.lat - n1.lat), n1.lon + f * (n2.lon - n1.lon), seg, cellDeg, seenCells);
                    }
                    if (isRailWay && HaversineM(n1.lat, n1.lon, n2.lat, n2.lon) >= 1.0)
                    {
                        double segBrg = BearingDeg(n1.lat, n1.lon, n2.lat, n2.lon) % 180.0;
                        List<double> bList;
                        if (!railNodeBearings.TryGetValue(n1.id, out bList))
                        {
                            bList = new List<double>(2);
                            railNodeBearings[n1.id] = bList;
                        }
                        if (bList.Count < 8) bList.Add(segBrg);
                        if (!railNodeBearings.TryGetValue(n2.id, out bList))
                        {
                            bList = new List<double>(2);
                            railNodeBearings[n2.id] = bList;
                        }
                        if (bList.Count < 8) bList.Add(segBrg);
                    }
                }
            }

            if (sig == null) sig = ComputeQuickSig(osmJson);
            ParsedOsmEnrichContext ctx = new ParsedOsmEnrichContext
            {
                sourceRef = osmJson,
                sourceLen = len,
                sourceSig = sig,
                nodes = nodes,
                ways = ways,
                railGrid = railGrid,
                railSegCount = railSegCount,
                featureNodes = featureNodes,
                bridgeWays = bridgeWays,
                tunnelWays = tunnelWays,
                railNodeBearings = railNodeBearings
            };

            lock (_parsedCacheLock)
            {
                if (_parsedCache.Count >= 2) _parsedCache.RemoveAt(0);
                _parsedCache.Add(ctx);
            }
            return ctx;
        }

        private static bool ComputePakOrmAlignmentProfile(
            List<OrmTrackNode> pakPolyline,
            double[] cumKm,
            ParsedOsmEnrichContext ctx,
            out double[] sampleKms,
            out bool[] sampleAligned,
            out double alignedRatio,
            out double alignedKm,
            out int skippedSections,
            out double medianDistM,
            out double inlierRatio,
            out int sampleCount,
            out int railSegCount)
        {
            sampleKms = new double[0];
            sampleAligned = new bool[0];
            alignedRatio = 0.0;
            alignedKm = 0.0;
            skippedSections = 0;
            medianDistM = 9999.0;
            inlierRatio = 0.0;
            sampleCount = 0;
            railSegCount = (ctx != null) ? ctx.railSegCount : 0;
            if (pakPolyline == null || pakPolyline.Count < 2 || cumKm == null || cumKm.Length != pakPolyline.Count || ctx == null || ctx.railSegCount < 2)
            {
                return false;
            }

            const double cellDeg = 0.002;
            Dictionary<long, List<double[]>> grid = ctx.railGrid;

            double totalKm = cumKm[cumKm.Length - 1];
            int targetSamples = (totalKm > 0.05) ? ((int)Math.Ceiling(totalKm / 0.25) + 1) : pakPolyline.Count;
            if (targetSamples < 15) targetSamples = 15;
            if (targetSamples > 250) targetSamples = 250;

            sampleKms = new double[targetSamples];
            double[] sampleDists = new double[targetSamples];
            sampleAligned = new bool[targetSamples];

            int curIdx = 0;
            for (int si = 0; si < targetSamples; si++)
            {
                double sKm = (targetSamples > 1 && totalKm > 0.0) ? (totalKm * (double)si / (double)(targetSamples - 1)) : 0.0;
                sampleKms[si] = sKm;
                double la, lo;
                if (si == 0 || totalKm <= 0.0)
                {
                    la = pakPolyline[0].lat;
                    lo = pakPolyline[0].lon;
                }
                else if (si == targetSamples - 1)
                {
                    la = pakPolyline[pakPolyline.Count - 1].lat;
                    lo = pakPolyline[pakPolyline.Count - 1].lon;
                }
                else
                {
                    while (curIdx + 1 < cumKm.Length - 1 && cumKm[curIdx + 1] < sKm) curIdx++;
                    double dk = cumKm[curIdx + 1] - cumKm[curIdx];
                    double f = (dk > 1e-9) ? ((sKm - cumKm[curIdx]) / dk) : 0.0;
                    if (f < 0.0) f = 0.0;
                    else if (f > 1.0) f = 1.0;
                    la = pakPolyline[curIdx].lat + f * (pakPolyline[curIdx + 1].lat - pakPolyline[curIdx].lat);
                    lo = pakPolyline[curIdx].lon + f * (pakPolyline[curIdx + 1].lon - pakPolyline[curIdx].lon);
                }

                int cy = (int)Math.Floor(la / cellDeg);
                int cx = (int)Math.Floor(lo / cellDeg);
                double minDistM = 500.0;
                for (int dy = -1; dy <= 1; dy++)
                {
                    for (int dx = -1; dx <= 1; dx++)
                    {
                        long key = ((long)(cy + dy) << 32) | (long)(uint)(cx + dx);
                        List<double[]> bucket;
                        if (!grid.TryGetValue(key, out bucket)) continue;
                        for (int bi = 0; bi < bucket.Count; bi++)
                        {
                            double[] seg = bucket[bi];
                            double d = PointToSegDistM(la, lo, seg[0], seg[1], seg[2], seg[3]);
                            if (d < minDistM) minDistM = d;
                        }
                    }
                }
                sampleDists[si] = minDistM;
            }

            sampleCount = targetSamples;
            if (sampleCount < 3) return false;

            // Evaluate local +-0.80 km alignment window per sample so a single shifted spur never disqualifies a clean main corridor
            List<double> winDists = new List<double>();
            List<double> alignedDists = new List<double>();
            List<double> allDists = new List<double>(sampleCount);
            int alignedCount = 0;
            int inliers65 = 0;
            double stepSpanKm = (sampleCount > 1 && totalKm > 0.0) ? (totalKm / (double)(sampleCount - 1)) : 0.0;

            for (int si = 0; si < sampleCount; si++)
            {
                allDists.Add(sampleDists[si]);
                if (sampleDists[si] <= 65.0) inliers65++;

                winDists.Clear();
                for (int sj = 0; sj < sampleCount; sj++)
                {
                    if (Math.Abs(sampleKms[sj] - sampleKms[si]) <= 0.80)
                    {
                        winDists.Add(sampleDists[sj]);
                    }
                }
                if (winDists.Count < 3)
                {
                    winDists.Clear();
                    int loIdx = Math.Max(0, si - 1);
                    int hiIdx = Math.Min(sampleCount - 1, si + 1);
                    for (int sj = loIdx; sj <= hiIdx; sj++) winDists.Add(sampleDists[sj]);
                }

                winDists.Sort();
                double localMed = winDists[winDists.Count / 2];
                int localInliers = 0;
                for (int k = 0; k < winDists.Count; k++)
                {
                    if (winDists[k] <= 65.0) localInliers++;
                }
                double localRatio = (double)localInliers / (double)winDists.Count;
                bool okLoc = (localMed <= 45.0 && localRatio >= 0.65);
                sampleAligned[si] = okLoc;
                if (okLoc)
                {
                    alignedCount++;
                    alignedDists.Add(sampleDists[si]);
                    alignedKm += stepSpanKm;
                }
            }

            bool inSkipBlock = false;
            for (int si = 0; si < sampleCount; si++)
            {
                if (!sampleAligned[si])
                {
                    if (!inSkipBlock)
                    {
                        skippedSections++;
                        inSkipBlock = true;
                    }
                }
                else
                {
                    inSkipBlock = false;
                }
            }

            alignedRatio = (double)alignedCount / (double)sampleCount;
            inlierRatio = (double)inliers65 / (double)sampleCount;
            if (alignedDists.Count > 0)
            {
                alignedDists.Sort();
                medianDistM = alignedDists[alignedDists.Count / 2];
            }
            else
            {
                allDists.Sort();
                medianDistM = allDists[allDists.Count / 2];
            }

            return (alignedCount >= 4 && (alignedKm >= 1.0 || alignedRatio >= 0.25));
        }

        private static bool IsKmLocallyAligned(double rKm, double[] sampleKms, bool[] sampleAligned)
        {
            if (sampleKms == null || sampleAligned == null || sampleKms.Length == 0 || sampleKms.Length != sampleAligned.Length)
            {
                return false;
            }
            int lo = 0;
            int hi = sampleKms.Length - 1;
            if (rKm <= sampleKms[0]) lo = 0;
            else if (rKm >= sampleKms[hi]) lo = hi;
            else
            {
                while (lo + 1 < hi)
                {
                    int mid = (lo + hi) / 2;
                    if (sampleKms[mid] <= rKm) lo = mid;
                    else hi = mid;
                }
                if (Math.Abs(sampleKms[hi] - rKm) < Math.Abs(rKm - sampleKms[lo])) lo = hi;
            }
            if (sampleAligned[lo]) return true;
            if (lo > 0 && sampleAligned[lo - 1] && Math.Abs(rKm - sampleKms[lo - 1]) <= 0.30) return true;
            if (lo + 1 < sampleKms.Length && sampleAligned[lo + 1] && Math.Abs(sampleKms[lo + 1] - rKm) <= 0.30) return true;
            return false;
        }

        private static string FormatStructureLengthDe(double lenM)
        {
            double rounded = Math.Round(lenM);
            if (rounded >= 1000.0)
            {
                return (rounded / 1000.0).ToString("0.0", CultureInfo.InvariantCulture).Replace('.', ',') + " km";
            }
            return rounded.ToString("0", CultureInfo.InvariantCulture) + " m";
        }

        private static bool IsGenericStructureWord(string name)
        {
            if (string.IsNullOrEmpty(name)) return true;
            string low = name.Trim().ToLowerInvariant();
            return (low == "brücke" || low == "bruecke" || low == "bridge" || low == "viadukt" || low == "viaduct" || low == "tunnel");
        }

        private static bool IsLikelyRailwayLineName(string name, bool isTunnel)
        {
            if (string.IsNullOrEmpty(name)) return false;
            string low = name.Trim().ToLowerInvariant();
            if (isTunnel)
            {
                if (low.Contains("tunnel") || low.Contains("röhre") || low.Contains("roehre") || low.Contains("stollen") || low.Contains("galerie"))
                {
                    return false;
                }
            }
            else
            {
                if (low.Contains("brücke") || low.Contains("bruecke") || low.Contains("viadukt") || low.Contains("viaduct")
                    || low.Contains("bridge") || low.Contains("überführung") || low.Contains("ueberfuehrung")
                    || low.Contains("talbrücke") || low.Contains("talbruecke"))
                {
                    return false;
                }
            }
            if (low.StartsWith("bahnstrecke ") || low.StartsWith("schnellfahrstrecke ") || low.StartsWith("neubaustrecke ")
                || low.StartsWith("ausbaustrecke ") || low.StartsWith("sfs ") || low.StartsWith("nbs ")
                || low.StartsWith("gleis ") || low.StartsWith("strecke ") || low.StartsWith("s-bahn ")
                || low.StartsWith("u-bahn ") || low.StartsWith("hauptbahn ") || low.StartsWith("nebenbahn ")
                || low.StartsWith("fernverkehrsgleis") || low.StartsWith("güterzugstrecke") || low.StartsWith("gueterzugstrecke")
                || low.StartsWith("ligne ") || low.StartsWith("raccordement "))
            {
                return true;
            }
            if (!isTunnel && Regex.IsMatch(name, @"(?:,|\s)W\s*\d+", RegexOptions.IgnoreCase))
            {
                return true;
            }
            if (low.EndsWith("bahn") || low.EndsWith("strecke") || low.EndsWith("linie") || low.EndsWith("main line") || low.EndsWith("railway"))
            {
                return true;
            }
            return false;
        }

        private static string ExtractStructureName(Dictionary<string, string> tags, bool isTunnel)
        {
            if (tags == null) return "";
            string primaryTag = isTunnel ? "tunnel:name" : "bridge:name";
            string primary = GetTag(tags, primaryTag).Trim();
            if (!string.IsNullOrEmpty(primary) && !IsGenericStructureWord(primary))
            {
                return primary;
            }
            string nm = GetTag(tags, "name").Trim();
            if (!string.IsNullOrEmpty(nm) && !IsGenericStructureWord(nm) && !IsLikelyRailwayLineName(nm, isTunnel))
            {
                return nm;
            }
            string altNm = GetTag(tags, "alt_name").Trim();
            if (!string.IsNullOrEmpty(altNm) && !IsGenericStructureWord(altNm) && !IsLikelyRailwayLineName(altNm, isTunnel))
            {
                return altNm;
            }
            return "";
        }

        private static string BuildStructureLabel(string cleanName, bool isTunnel, bool isViaduct, double lenM)
        {
            if (!string.IsNullOrEmpty(cleanName)) return cleanName;
            string kindLabel = isTunnel ? "Tunnel" : (isViaduct ? "Viadukt" : "Brücke");
            return kindLabel + " (" + FormatStructureLengthDe(lenM) + ")";
        }

        private static bool IsGenericPakTunnelName(string label)
        {
            if (string.IsNullOrEmpty(label)) return true;
            string t = label.Trim();
            if (t.Length == 0) return true;
            string low = t.ToLowerInvariant();
            if (low == "tunnel" || low == "tun" || low == "t") return true;
            if (low.Contains("trackmarker") || low.Contains("tsw_")) return true;
            return Regex.IsMatch(t, @"^(?:tunnel|tun|t)[_\-\s#]*\d+$", RegexOptions.IgnoreCase);
        }

        private static void InterpolateLatLonAtKm(List<OrmTrackNode> poly, double[] cumKm, double targetKm, out double lat, out double lon)
        {
            lat = 0.0;
            lon = 0.0;
            if (poly == null || poly.Count == 0) return;
            if (poly.Count == 1 || cumKm == null || cumKm.Length != poly.Count)
            {
                lat = poly[0].lat;
                lon = poly[0].lon;
                return;
            }
            int last = poly.Count - 1;
            if (targetKm <= cumKm[0])
            {
                lat = poly[0].lat;
                lon = poly[0].lon;
                return;
            }
            if (targetKm >= cumKm[last])
            {
                lat = poly[last].lat;
                lon = poly[last].lon;
                return;
            }
            int lo = 0;
            int hi = last;
            while (lo + 1 < hi)
            {
                int mid = (lo + hi) / 2;
                if (cumKm[mid] <= targetKm) lo = mid;
                else hi = mid;
            }
            double segSpan = cumKm[lo + 1] - cumKm[lo];
            double f = (segSpan > 1e-9) ? ((targetKm - cumKm[lo]) / segSpan) : 0.0;
            if (f < 0.0) f = 0.0;
            else if (f > 1.0) f = 1.0;
            lat = poly[lo].lat + f * (poly[lo + 1].lat - poly[lo].lat);
            lon = poly[lo].lon + f * (poly[lo + 1].lon - poly[lo].lon);
        }

        private static List<ProjectedOrmSpan> ProjectAndMergeOrmWays(
            List<OsmWay> srcWays,
            bool isTunnel,
            ParsedOsmEnrichContext ctx,
            List<OrmTrackNode> pakPolyline,
            double[] cumKm,
            double polyMinLat,
            double polyMaxLat,
            double polyMinLon,
            double polyMaxLon,
            double[] sampleKms,
            bool[] sampleAligned,
            double mergeGapKm,
            double medianTrackDistM)
        {
            List<ProjectedOrmSpan> raw = new List<ProjectedOrmSpan>();
            if (srcWays == null || srcWays.Count == 0 || ctx == null || ctx.nodes == null) return raw;

            double maxLatM = Math.Max(8.5, Math.Min(18.0, medianTrackDistM * 2.5 + 5.5));
            double maxTunLatM = Math.Max(40.0, Math.Min(55.0, medianTrackDistM * 3.0 + 22.0));

            for (int wi = 0; wi < srcWays.Count; wi++)
            {
                OsmWay w = srcWays[wi];
                if (w == null || w.nodeIds == null || w.nodeIds.Count < 2) continue;
                double wLenM = 0.0;
                List<OsmNode> wNodes = new List<OsmNode>();
                for (int ni = 0; ni < w.nodeIds.Count; ni++)
                {
                    OsmNode nd;
                    if (ctx.nodes.TryGetValue(w.nodeIds[ni], out nd))
                    {
                        if (wNodes.Count > 0) wLenM += HaversineM(wNodes[wNodes.Count - 1].lat, wNodes[wNodes.Count - 1].lon, nd.lat, nd.lon);
                        wNodes.Add(nd);
                    }
                }
                if (wNodes.Count < 2 || wLenM < 15.0) continue;

                OsmNode firstNd = wNodes[0];
                OsmNode lastNd = wNodes[wNodes.Count - 1];
                OsmNode midNd = wNodes[wNodes.Count / 2];
                if (midNd.lat < polyMinLat - 0.01 || midNd.lat > polyMaxLat + 0.01 ||
                    midNd.lon < polyMinLon - 0.015 || midNd.lon > polyMaxLon + 0.015) continue;

                double sLat, sLon, dStart, eLat, eLon, dEnd, pLat, pLon, dMid;
                double sKm = ProjectLatLonToPolylineKm(firstNd.lat, firstNd.lon, pakPolyline, cumKm, out sLat, out sLon, out dStart);
                double eKm = ProjectLatLonToPolylineKm(lastNd.lat, lastNd.lon, pakPolyline, cumKm, out eLat, out eLon, out dEnd);
                double mKm = ProjectLatLonToPolylineKm(midNd.lat, midNd.lon, pakPolyline, cumKm, out pLat, out pLon, out dMid);

                bool alignedHere = IsKmLocallyAligned(mKm, sampleKms, sampleAligned);
                if (!alignedHere && isTunnel && wLenM >= 400.0)
                {
                    alignedHere = IsKmLocallyAligned(sKm, sampleKms, sampleAligned) || IsKmLocallyAligned(eKm, sampleKms, sampleAligned);
                }
                if (!alignedHere) continue;

                double spanA = Math.Min(sKm, Math.Min(mKm, eKm));
                double spanB = Math.Max(sKm, Math.Max(mKm, eKm));
                double projLenM = (spanB - spanA) * 1000.0;
                double pakBrg = LocalPolylineBearingDeg(pakPolyline, cumKm, mKm);
                double wayBrg = BearingDeg(firstNd.lat, firstNd.lon, lastNd.lat, lastNd.lon);

                if (!isTunnel)
                {
                    if (dMid > maxLatM || dStart > maxLatM || dEnd > maxLatM) continue;
                    if (wNodes.Count >= 5)
                    {
                        OsmNode q1Nd = wNodes[wNodes.Count / 4];
                        OsmNode q3Nd = wNodes[(wNodes.Count * 3) / 4];
                        double qLat, qLon, dQ1, dQ3;
                        ProjectLatLonToPolylineKm(q1Nd.lat, q1Nd.lon, pakPolyline, cumKm, out qLat, out qLon, out dQ1);
                        ProjectLatLonToPolylineKm(q3Nd.lat, q3Nd.lon, pakPolyline, cumKm, out qLat, out qLon, out dQ3);
                        if (dQ1 > maxLatM || dQ3 > maxLatM) continue;
                    }
                    if (pakBrg >= 0.0 && UndirectedAngleDiffDeg(wayBrg, pakBrg) > 20.0) continue;
                    if (wLenM >= 20.0 && projLenM < wLenM * 0.78) continue;
                }
                else
                {
                    bool portalAnchoredLongTun = (wLenM >= 400.0 && dStart <= maxTunLatM && dEnd <= maxTunLatM && projLenM >= wLenM * 0.70);
                    if (!portalAnchoredLongTun && (dMid > maxTunLatM || Math.Min(dStart, dEnd) > maxTunLatM + 15.0)) continue;
                    double cmpBrg = portalAnchoredLongTun ? BearingDeg(sLat, sLon, eLat, eLon) : pakBrg;
                    if (cmpBrg >= 0.0 && UndirectedAngleDiffDeg(wayBrg, cmpBrg) > 35.0) continue;
                    if (!portalAnchoredLongTun && wLenM >= 25.0 && projLenM < wLenM * 0.35 && dStart > 35.0 && dEnd > 35.0) continue;
                }

                string cleanName = ExtractStructureName(w.tags, isTunnel);
                bool isViaduct = (!isTunnel && w.tags != null && GetTag(w.tags, "bridge").ToLowerInvariant() == "viaduct");

                raw.Add(new ProjectedOrmSpan
                {
                    startKm = spanA,
                    endKm = spanB,
                    maxWayLenM = wLenM,
                    ormMidLat = midNd.lat,
                    ormMidLon = midNd.lon,
                    name = cleanName,
                    isViaduct = isViaduct
                });
            }

            if (raw.Count <= 1) return raw;

            raw.Sort(delegate(ProjectedOrmSpan a, ProjectedOrmSpan b)
            {
                int cmp = a.startKm.CompareTo(b.startKm);
                if (cmp != 0) return cmp;
                return a.endKm.CompareTo(b.endKm);
            });

            List<ProjectedOrmSpan> merged = new List<ProjectedOrmSpan>(raw.Count);
            ProjectedOrmSpan cur = raw[0];
            for (int i = 1; i < raw.Count; i++)
            {
                ProjectedOrmSpan next = raw[i];
                bool sameExplicitName = (!string.IsNullOrEmpty(cur.name) && !string.IsNullOrEmpty(next.name)
                    && string.Equals(cur.name, next.name, StringComparison.OrdinalIgnoreCase)
                    && !IsLikelyRailwayLineName(cur.name, isTunnel));
                double effGapKm = sameExplicitName ? Math.Max(mergeGapKm, isTunnel ? 0.650 : 0.120) : mergeGapKm;
                bool withinGap = (next.startKm <= cur.endKm + effGapKm);
                bool diffExplicitNames = (!string.IsNullOrEmpty(cur.name) && !string.IsNullOrEmpty(next.name)
                    && !string.Equals(cur.name, next.name, StringComparison.OrdinalIgnoreCase));
                bool canMerge = withinGap && (!diffExplicitNames || next.startKm < cur.endKm - 0.015);
                if (canMerge)
                {
                    cur.endKm = Math.Max(cur.endKm, next.endKm);
                    cur.maxWayLenM = Math.Max(cur.maxWayLenM, next.maxWayLenM);
                    cur.isViaduct = cur.isViaduct || next.isViaduct;
                    if (string.IsNullOrEmpty(cur.name) && !string.IsNullOrEmpty(next.name))
                    {
                        cur.name = next.name;
                    }
                    else if (!string.IsNullOrEmpty(cur.name) && !string.IsNullOrEmpty(next.name) && next.name.Length > cur.name.Length)
                    {
                        cur.name = next.name;
                    }
                }
                else
                {
                    merged.Add(cur);
                    cur = next;
                }
            }
            merged.Add(cur);
            return merged;
        }

        public static Dictionary<string, object> EnrichPakRouteFromOsmJson(
            List<OrmTrackNode> pakPolyline,
            List<OrmEntry> pakEntries,
            string osmJson,
            bool fromCache)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = false;
            if (pakPolyline == null || pakPolyline.Count < 2)
            {
                res["error"] = "Mindestens 2 PAK-Polylinienpunkte nötig.";
                return res;
            }

            double[] cumKm = new double[pakPolyline.Count];
            cumKm[0] = 0.0;
            double polyMinLat = pakPolyline[0].lat, polyMaxLat = pakPolyline[0].lat;
            double polyMinLon = pakPolyline[0].lon, polyMaxLon = pakPolyline[0].lon;
            for (int i = 1; i < pakPolyline.Count; i++)
            {
                cumKm[i] = cumKm[i - 1] + HaversineM(pakPolyline[i - 1].lat, pakPolyline[i - 1].lon, pakPolyline[i].lat, pakPolyline[i].lon) / 1000.0;
                if (pakPolyline[i].lat < polyMinLat) polyMinLat = pakPolyline[i].lat;
                if (pakPolyline[i].lat > polyMaxLat) polyMaxLat = pakPolyline[i].lat;
                if (pakPolyline[i].lon < polyMinLon) polyMinLon = pakPolyline[i].lon;
                if (pakPolyline[i].lon > polyMaxLon) polyMaxLon = pakPolyline[i].lon;
            }

            ParsedOsmEnrichContext ctx = GetOrBuildParsedOsmContext(osmJson);
            if (ctx == null)
            {
                res["error"] = "Ungültige Overpass-Antwort.";
                return res;
            }

            double[] sampleKms;
            bool[] sampleAligned;
            double alignedRatio, alignedKm, medianTrackDistM, inlierRatio;
            int skippedSections, sampleCount, railSegCount;
            if (!ComputePakOrmAlignmentProfile(pakPolyline, cumKm, ctx, out sampleKms, out sampleAligned, out alignedRatio, out alignedKm, out skippedSections, out medianTrackDistM, out inlierRatio, out sampleCount, out railSegCount))
            {
                res["gpsAligned"] = false;
                res["gpsMismatch"] = true;
                res["medianTrackDistM"] = Math.Round(medianTrackDistM, 1);
                res["inlierRatio"] = Math.Round(inlierRatio, 2);
                res["alignedRatio"] = Math.Round(alignedRatio, 2);
                res["alignedKm"] = Math.Round(alignedKm, 1);
                res["skippedSections"] = skippedSections;
                res["sampleCount"] = sampleCount;
                res["error"] = "ORM übersprungen: PAK-GPS weicht zu stark von ORM ab (Median " +
                    Math.Round(medianTrackDistM, 0).ToString(CultureInfo.InvariantCulture) + " m, " +
                    Math.Round(inlierRatio * 100.0, 0).ToString(CultureInfo.InvariantCulture) + " % Treffer).";
                return res;
            }

            // Copy PAK entries so we never mutate caller list unexpectedly
            List<OrmEntry> outEntries = new List<OrmEntry>();
            if (pakEntries != null)
            {
                foreach (OrmEntry src in pakEntries)
                {
                    if (src == null) continue;
                    double pLat, pLon, dM;
                    double rKm = ProjectLatLonToPolylineKm(src.lat, src.lon, pakPolyline, cumKm, out pLat, out pLon, out dM);
                    OrmEntry copy = new OrmEntry
                    {
                        km = Math.Round(src.km > 0.0 ? src.km : rKm, 3),
                        lat = src.lat,
                        lon = src.lon,
                        ormLat = src.ormLat,
                        ormLon = src.ormLon,
                        vmax = src.vmax,
                        grad = src.grad,
                        kind = src.kind,
                        tag = src.tag,
                        label = src.label,
                        detail = src.detail,
                        dir = src.dir,
                        refCode = src.refCode,
                        ds100 = src.ds100,
                        lengthM = src.lengthM,
                        isHp = src.isHp,
                        isPortal = src.isPortal,
                        isZs3 = src.isZs3,
                        isGnt = src.isGnt,
                        gntRegVmax = src.gntRegVmax,
                        sigId = src.sigId,
                        cls = src.cls,
                        source = string.IsNullOrEmpty(src.source) ? "pak" : src.source,
                        time = src.time,
                        arr = src.arr,
                        dep = src.dep,
                        door = src.door,
                        platform = src.platform,
                        isScheduledStop = src.isScheduledStop,
                        isPassingStation = src.isPassingStation,
                        isFinalStop = src.isFinalStop,
                        isTunnelExt = src.isTunnelExt,
                        tunnelOffsetMin = src.tunnelOffsetMin
                    };
                    outEntries.Add(copy);
                }
            }

            // Collect OSM Stations, Milestones, Level Crossings near PAK polyline
            List<OsmNode> osmStations = new List<OsmNode>();
            List<double[]> osmMilestones = new List<double[]>(); // [routeKm, vzgKm, distM]
            int buAdded = 0;
            int bridgesAdded = 0;
            int tunnelsAdded = 0;
            int tunnelsNamed = 0;
            int ds100Matched = 0;
            double maxBuLatM = Math.Max(7.0, Math.Min(14.0, medianTrackDistM * 2.5 + 4.5));

            foreach (OsmNode nd in ctx.featureNodes)
            {
                if (nd.lat < polyMinLat - 0.01 || nd.lat > polyMaxLat + 0.01 ||
                    nd.lon < polyMinLon - 0.015 || nd.lon > polyMaxLon + 0.015) continue;
                string rw = GetTag(nd.tags, "railway").ToLowerInvariant();

                double pLat, pLon, distM;
                double routeKm = ProjectLatLonToPolylineKm(nd.lat, nd.lon, pakPolyline, cumKm, out pLat, out pLon, out distM);
                if (!IsKmLocallyAligned(routeKm, sampleKms, sampleAligned)) continue;

                if ((rw == "station" || rw == "halt") && distM <= 450.0)
                {
                    osmStations.Add(nd);
                }
                else if (rw == "milestone" && distM <= 220.0)
                {
                    string posRaw = GetTag(nd.tags, "railway:position");
                    if (string.IsNullOrEmpty(posRaw)) posRaw = GetTag(nd.tags, "railway:milestone");
                    double vzgKm;
                    if (TryParseMilestoneKm(posRaw, out vzgKm))
                    {
                        osmMilestones.Add(new double[] { routeKm, vzgKm, distM });
                    }
                }
                else if ((rw == "level_crossing" || (rw == "crossing" && GetTag(nd.tags, "railway:crossing").Length > 0)) && distM <= maxBuLatM)
                {
                    List<double> ndBrgs = null;
                    if (ctx.railNodeBearings == null || !ctx.railNodeBearings.TryGetValue(nd.id, out ndBrgs) || ndBrgs == null || ndBrgs.Count == 0)
                    {
                        continue;
                    }
                    double pakBrg = LocalPolylineBearingDeg(pakPolyline, cumKm, routeKm);
                    if (pakBrg >= 0.0)
                    {
                        bool brgOk = false;
                        for (int bi = 0; bi < ndBrgs.Count; bi++)
                        {
                            if (UndirectedAngleDiffDeg(pakBrg, ndBrgs[bi]) <= 28.0)
                            {
                                brgOk = true;
                                break;
                            }
                        }
                        if (!brgOk) continue;
                    }

                    bool dup = false;
                    foreach (OrmEntry ex in outEntries)
                    {
                        if (ex.tag == "BÜ" && HaversineM(pLat, pLon, ex.lat, ex.lon) < 60.0) { dup = true; break; }
                    }
                    if (!dup)
                    {
                        string buName = GetTag(nd.tags, "name");
                        string buRef = GetTag(nd.tags, "ref");
                        if (string.IsNullOrEmpty(buName)) buName = string.IsNullOrEmpty(buRef) ? "BÜ" : ("BÜ " + buRef);
                        outEntries.Add(new OrmEntry
                        {
                            km = Math.Round(routeKm, 3),
                            lat = Math.Round(pLat, 6),
                            lon = Math.Round(pLon, 6),
                            ormLat = Math.Round(nd.lat, 6),
                            ormLon = Math.Round(nd.lon, 6),
                            kind = "marker",
                            tag = "BÜ",
                            label = buName,
                            detail = "Bahnübergang (ORM)",
                            dir = "",
                            refCode = buRef,
                            ds100 = "",
                            source = "orm-enriched"
                        });
                        buAdded++;
                    }
                }
            }

            // 1) Enrich Stations with DS100 & isHp (only on locally aligned track sections)
            foreach (OrmEntry e in outEntries)
            {
                if (e.kind != "station") continue;
                double stProjLat, stProjLon, stProjDistM;
                double stRouteKm = ProjectLatLonToPolylineKm(e.lat, e.lon, pakPolyline, cumKm, out stProjLat, out stProjLon, out stProjDistM);
                if (!IsKmLocallyAligned(stRouteKm, sampleKms, sampleAligned)) continue;
                string eTok = NormStationToken(e.label);
                OsmNode bestNode = null;
                double bestScore = 1e9;
                foreach (OsmNode stNd in osmStations)
                {
                    double d = HaversineM(e.lat, e.lon, stNd.lat, stNd.lon);
                    if (d > 450.0) continue;
                    string sName = GetTag(stNd.tags, "name");
                    string sTok = NormStationToken(sName);
                    bool nameMatch = !string.IsNullOrEmpty(eTok) && !string.IsNullOrEmpty(sTok) && (sTok.Contains(eTok) || eTok.Contains(sTok));
                    if (!nameMatch && d > 220.0) continue;
                    double score = d - (nameMatch ? 180.0 : 0.0);
                    if (score < bestScore) { bestScore = score; bestNode = stNd; }
                }
                if (bestNode != null)
                {
                    string ds100 = GetTag(bestNode.tags, "railway:ref");
                    if (string.IsNullOrEmpty(ds100)) ds100 = GetTag(bestNode.tags, "ref:DS100");
                    if (string.IsNullOrEmpty(ds100)) ds100 = GetTag(bestNode.tags, "ref");
                    string rw = GetTag(bestNode.tags, "railway").ToLowerInvariant();
                    if (!string.IsNullOrEmpty(ds100))
                    {
                        e.ds100 = ds100.Trim();
                        ds100Matched++;
                    }
                    if (rw == "halt")
                    {
                        e.isHp = true;
                        if (!e.isScheduledStop) e.tag = "Hp";
                    }
                    e.ormLat = Math.Round(bestNode.lat, 6);
                    e.ormLon = Math.Round(bestNode.lon, 6);
                }
            }

            // 2) Rail bridges from ORM ways (span-merged across parallel tracks & multi-way viaducts)
            List<ProjectedOrmSpan> mergedBridges = ProjectAndMergeOrmWays(
                ctx.bridgeWays, false, ctx, pakPolyline, cumKm,
                polyMinLat, polyMaxLat, polyMinLon, polyMaxLon,
                sampleKms, sampleAligned, 0.045, medianTrackDistM);
            foreach (ProjectedOrmSpan sp in mergedBridges)
            {
                double spanLenM = Math.Max((sp.endKm - sp.startKm) * 1000.0, sp.maxWayLenM);
                double minBrLen = !string.IsNullOrEmpty(sp.name) ? 25.0 : (sp.isViaduct ? 60.0 : 100.0);
                if (spanLenM < minBrLen) continue;

                double midKm = 0.5 * (sp.startKm + sp.endKm);
                double pLat, pLon;
                InterpolateLatLonAtKm(pakPolyline, cumKm, midKm, out pLat, out pLon);

                double dedupDistM = Math.Max(85.0, spanLenM * 0.6);
                bool dup = false;
                foreach (OrmEntry ex in outEntries)
                {
                    if (ex.tag == "Br" && HaversineM(pLat, pLon, ex.lat, ex.lon) < dedupDistM) { dup = true; break; }
                }
                if (dup) continue;

                outEntries.Add(new OrmEntry
                {
                    km = Math.Round(midKm, 3),
                    lat = Math.Round(pLat, 6),
                    lon = Math.Round(pLon, 6),
                    ormLat = Math.Round(sp.ormMidLat, 6),
                    ormLon = Math.Round(sp.ormMidLon, 6),
                    kind = "marker",
                    tag = "Br",
                    label = BuildStructureLabel(sp.name, false, sp.isViaduct, spanLenM),
                    detail = (sp.isViaduct ? "Viadukt · " : "Brücke · ") + FormatStructureLengthDe(spanLenM) + " (ORM)",
                    lengthM = Math.Round(spanLenM),
                    isPortal = false,
                    dir = "",
                    source = "orm-enriched"
                });
                bridgesAdded++;
            }

            // 2b) Rail tunnels from ORM ways (enrich unnamed PAK tunnels & fill missing ORM tunnels)
            List<OrmEntry> existingTuns = new List<OrmEntry>();
            List<double[]> existingTunIntervals = new List<double[]>();
            foreach (OrmEntry ex in outEntries)
            {
                if (ex.kind == "marker" && string.Equals(ex.tag ?? "", "Tun", StringComparison.OrdinalIgnoreCase))
                {
                    double exLat, exLon, exDist;
                    double exKm = ProjectLatLonToPolylineKm(ex.lat, ex.lon, pakPolyline, cumKm, out exLat, out exLon, out exDist);
                    double lenKm = (ex.lengthM > 0.0) ? (ex.lengthM / 1000.0) : 0.05;
                    double exMinKm = ex.isPortal ? exKm : (exKm - lenKm * 0.5);
                    double exMaxKm = ex.isPortal ? (exKm + lenKm) : (exKm + lenKm * 0.5);
                    existingTuns.Add(ex);
                    existingTunIntervals.Add(new double[] { Math.Min(exMinKm, exMaxKm), Math.Max(exMinKm, exMaxKm) });
                }
            }

            List<ProjectedOrmSpan> mergedTunnels = ProjectAndMergeOrmWays(
                ctx.tunnelWays, true, ctx, pakPolyline, cumKm,
                polyMinLat, polyMaxLat, polyMinLon, polyMaxLon,
                sampleKms, sampleAligned, 0.060, medianTrackDistM);
            foreach (ProjectedOrmSpan sp in mergedTunnels)
            {
                double spanLenM = Math.Max((sp.endKm - sp.startKm) * 1000.0, sp.maxWayLenM);
                OrmEntry overlappedTun = null;
                for (int ti = 0; ti < existingTuns.Count; ti++)
                {
                    double[] iv = existingTunIntervals[ti];
                    if (sp.endKm >= iv[0] - 0.12 && sp.startKm <= iv[1] + 0.12)
                    {
                        overlappedTun = existingTuns[ti];
                        break;
                    }
                }
                if (overlappedTun != null)
                {
                    if (IsGenericPakTunnelName(overlappedTun.label) && !string.IsNullOrEmpty(sp.name))
                    {
                        overlappedTun.label = sp.name;
                        if (overlappedTun.lengthM <= 0.0)
                        {
                            overlappedTun.lengthM = Math.Round(spanLenM);
                        }
                        tunnelsNamed++;
                    }
                    continue;
                }

                double minTunLen = !string.IsNullOrEmpty(sp.name) ? 35.0 : 60.0;
                if (spanLenM < minTunLen) continue;

                double midKm = 0.5 * (sp.startKm + sp.endKm);
                double pLat, pLon;
                InterpolateLatLonAtKm(pakPolyline, cumKm, midKm, out pLat, out pLon);

                outEntries.Add(new OrmEntry
                {
                    km = Math.Round(midKm, 3),
                    lat = Math.Round(pLat, 6),
                    lon = Math.Round(pLon, 6),
                    ormLat = Math.Round(sp.ormMidLat, 6),
                    ormLon = Math.Round(sp.ormMidLon, 6),
                    kind = "marker",
                    tag = "Tun",
                    label = BuildStructureLabel(sp.name, true, false, spanLenM),
                    detail = "Tunnel · " + FormatStructureLengthDe(spanLenM) + " (ORM)",
                    lengthM = Math.Round(spanLenM),
                    isPortal = false,
                    dir = "",
                    source = "orm-enriched"
                });
                tunnelsAdded++;
            }

            // 3) Validate & apply linear VzG mileage rebase from ORM milestones (only when >= 55% of corridor matches ORM)
            bool vzgApplied = false;
            double vzgSlopeSign = 1.0;
            double vzgOffset = 0.0;
            if (alignedRatio >= 0.55 && osmMilestones.Count >= 3)
            {
                osmMilestones.Sort(delegate(double[] a, double[] b) { return a[0].CompareTo(b[0]); });
                double spanR = osmMilestones[osmMilestones.Count - 1][0] - osmMilestones[0][0];
                if (spanR >= 1.5)
                {
                    List<double> slopes = new List<double>();
                    for (int i = 0; i < osmMilestones.Count; i++)
                    {
                        for (int j = i + 1; j < osmMilestones.Count; j++)
                        {
                            double dr = osmMilestones[j][0] - osmMilestones[i][0];
                            if (dr < 0.8) continue;
                            slopes.Add((osmMilestones[j][1] - osmMilestones[i][1]) / dr);
                        }
                    }
                    if (slopes.Count > 0)
                    {
                        slopes.Sort();
                        double medSlope = slopes[slopes.Count / 2];
                        if ((medSlope >= 0.92 && medSlope <= 1.08) || (medSlope <= -0.92 && medSlope >= -1.08))
                        {
                            vzgSlopeSign = medSlope >= 0 ? 1.0 : -1.0;
                            List<double> offs = new List<double>(osmMilestones.Count);
                            foreach (double[] ms in osmMilestones) offs.Add(ms[1] - vzgSlopeSign * ms[0]);
                            offs.Sort();
                            double medOff = offs[offs.Count / 2];
                            int inliers = 0;
                            foreach (double[] ms in osmMilestones)
                            {
                                double pred = vzgSlopeSign * ms[0] + medOff;
                                if (Math.Abs(pred - ms[1]) <= 0.25) inliers++;
                            }
                            if ((double)inliers / osmMilestones.Count >= 0.70)
                            {
                                vzgApplied = true;
                                vzgOffset = medOff;
                            }
                        }
                    }
                }
            }

            List<double[]> polyOut = new List<double[]>(pakPolyline.Count);
            for (int i = 0; i < pakPolyline.Count; i++)
            {
                polyOut.Add(new double[] { Math.Round(cumKm[i], 4), Math.Round(pakPolyline[i].lat, 6), Math.Round(pakPolyline[i].lon, 6) });
            }

            foreach (OrmEntry e in outEntries)
            {
                if (Math.Abs(e.lat) > 1.0 && Math.Abs(e.lon) > 1.0)
                {
                    double pLat, pLon, dM;
                    double rKm = ProjectLatLonToPolylineKm(e.lat, e.lon, pakPolyline, cumKm, out pLat, out pLon, out dM);
                    e.km = Math.Round(rKm, 3);
                }
            }

            List<Dictionary<string, object>> vzgSegmentsOut = new List<Dictionary<string, object>>();
            double totalLenKm = cumKm[cumKm.Length - 1];
            double vzgStartKmOut = 0.0;
            double vzgEndKmOut = Math.Round(totalLenKm, 3);
            if (vzgApplied && cumKm.Length >= 2 && totalLenKm > 0.05)
            {
                double v0 = Math.Round(vzgOffset, 3);
                double v1 = Math.Round(vzgSlopeSign * totalLenKm + vzgOffset, 3);
                vzgStartKmOut = v0;
                vzgEndKmOut = v1;
                List<Dictionary<string, object>> ancList = new List<Dictionary<string, object>>(2);
                ancList.Add(new Dictionary<string, object> { { "t", 0.0 }, { "v", v0 } });
                ancList.Add(new Dictionary<string, object> { { "t", Math.Round(totalLenKm, 4) }, { "v", v1 } });
                Dictionary<string, object> vzgSeg = new Dictionary<string, object>();
                vzgSeg["tMin"] = 0.0;
                vzgSeg["tMax"] = Math.Round(totalLenKm, 4);
                vzgSeg["sign"] = (vzgSlopeSign >= 0.0 ? 1 : -1);
                vzgSeg["keep"] = true;
                vzgSeg["anchors"] = ancList.ToArray();
                vzgSegmentsOut.Add(vzgSeg);
            }

            outEntries.Sort(delegate(OrmEntry a, OrmEntry b)
            {
                int c = a.km.CompareTo(b.km);
                if (c != 0) return c;
                return string.Compare(a.tag ?? "", b.tag ?? "", StringComparison.OrdinalIgnoreCase);
            });

            List<Dictionary<string, object>> entriesOut = new List<Dictionary<string, object>>(outEntries.Count);
            foreach (OrmEntry e in outEntries) entriesOut.Add(OrmEntryToDict(e));

            res["ok"] = true;
            res["fromCache"] = fromCache;
            res["gpsAligned"] = true;
            res["gpsMismatch"] = false;
            res["medianTrackDistM"] = Math.Round(medianTrackDistM, 1);
            res["inlierRatio"] = Math.Round(inlierRatio, 2);
            res["alignedRatio"] = Math.Round(alignedRatio, 2);
            res["alignedKm"] = Math.Round(alignedKm, 1);
            res["skippedSections"] = skippedSections;
            res["ds100Matched"] = ds100Matched;
            res["buAdded"] = buAdded;
            res["bridgesAdded"] = bridgesAdded;
            res["tunnelsAdded"] = tunnelsAdded;
            res["tunnelsNamed"] = tunnelsNamed;
            res["vzgMilestones"] = osmMilestones.Count;
            res["vzgApplied"] = vzgApplied;
            res["vzgDir"] = vzgApplied ? (vzgSlopeSign > 0 ? "asc" : "desc") : "";
            res["vzgStartKm"] = vzgStartKmOut;
            res["vzgEndKm"] = vzgEndKmOut;
            res["vzgSegments"] = vzgSegmentsOut.ToArray();
            res["polyline"] = polyOut.ToArray();
            res["entries"] = entriesOut.ToArray();
            return res;
        }
    }
}
