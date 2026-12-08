using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace XeneonHud
{
    public class FeedConfigDto
    {
        public string id { get; set; }
        public string name { get; set; }
        public string url { get; set; }
        public string color { get; set; }
        public bool enabled { get; set; }
    }

    public class CalendarEventDto
    {
        public string id { get; set; }
        public string uid { get; set; }
        public string feedId { get; set; }
        public string feedName { get; set; }
        public string source { get; set; }
        public string title { get; set; }
        public string date { get; set; }
        public string endDate { get; set; }
        public string startTime { get; set; }
        public string endTime { get; set; }
        public string startIso { get; set; }
        public string endIso { get; set; }
        public bool allDay { get; set; }
        public string color { get; set; }
        public string location { get; set; }
        public string notes { get; set; }
        public bool done { get; set; }
    }

    public class FeedStatusDto
    {
        public string id { get; set; }
        public string name { get; set; }
        public int count { get; set; }
        public string lastSync { get; set; }
        public string error { get; set; }
    }

    public class CalendarSnapshotDto
    {
        public bool syncing { get; set; }
        public long eventsVersion { get; set; }
        public List<CalendarEventDto> events { get; set; }
        public List<FeedStatusDto> feedsStatus { get; set; }
    }

    public class EventsApiResponseDto
    {
        public bool ok { get; set; }
        public long eventsVersion { get; set; }
        public List<CalendarEventDto> events { get; set; }
        public List<FeedStatusDto> feedsStatus { get; set; }
        public bool syncing { get; set; }
    }

    internal class FeedCacheEntry
    {
        public string id { get; set; }
        public string url { get; set; }
        public string lastSync { get; set; }
        public string error { get; set; }
        public string icsContent { get; set; }
    }

    internal class CacheFileDto
    {
        public List<FeedCacheEntry> entries { get; set; }
    }

    public class IcsCalendarService : IDisposable
    {
        private readonly object _stateLock = new object();
        private readonly object _syncLock = new object();
        private readonly object _buildLock = new object();
        private readonly object _cacheLock = new object();
        private readonly Dictionary<string, FeedCacheEntry> _cacheByFeedId = new Dictionary<string, FeedCacheEntry>(StringComparer.OrdinalIgnoreCase);

        private List<FeedConfigDto> _feeds = new List<FeedConfigDto>();
        private List<CalendarEventDto> _events = new List<CalendarEventDto>();
        private List<FeedStatusDto> _feedsStatus = new List<FeedStatusDto>();

        private string _cacheFilePath = "";
        private int _refreshMinutes = 15;
        private long _eventsVersion = 1;
        private volatile bool _syncing = false;
        private bool _refreshPending = false;
        private bool _disposed = false;
        private DateTime _lastRefreshStartUtc = DateTime.MinValue;
        private Timer _timer = null;

        private long _cachedLocalVersion = -1;
        private List<CalendarEventDto> _cachedLocalEvents = new List<CalendarEventDto>();

        private long _cachedSummaryIcsVer = -1;
        private long _cachedSummaryLocalVer = -1;
        private string _cachedSummaryDay = "";
        private DateTime _cachedSummaryNextBoundaryUtc = DateTime.MinValue;
        private DateTime _cachedSummaryComputedUtc = DateTime.MinValue;
        private Dictionary<string, object> _cachedSummaryDict = null;

        private long _cachedRespIcsVer = -1;
        private long _cachedRespLocalVer = -1;
        private long _cachedRespCalVer = -1;
        private bool _cachedRespSyncing = false;
        private string _cachedRespJson = null;

        private static readonly Dictionary<string, string> IanaToWindowsMap = BuildIanaToWindowsMap();

        public IcsCalendarService()
        {
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            }
            catch
            {
            }
        }

        private static Dictionary<string, string> BuildIanaToWindowsMap()
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            map["UTC"] = "UTC";
            map["Etc/UTC"] = "UTC";
            map["Etc/GMT"] = "UTC";
            map["GMT"] = "UTC";

            map["Europe/Berlin"] = "W. Europe Standard Time";
            map["Europe/Vienna"] = "W. Europe Standard Time";
            map["Europe/Zurich"] = "W. Europe Standard Time";
            map["Europe/Amsterdam"] = "W. Europe Standard Time";
            map["Europe/Stockholm"] = "W. Europe Standard Time";
            map["Europe/Oslo"] = "W. Europe Standard Time";
            map["Europe/Rome"] = "W. Europe Standard Time";
            map["Europe/Luxembourg"] = "W. Europe Standard Time";
            map["Europe/Vaduz"] = "W. Europe Standard Time";
            map["Europe/Paris"] = "Romance Standard Time";
            map["Europe/Brussels"] = "Romance Standard Time";
            map["Europe/Madrid"] = "Romance Standard Time";
            map["Europe/Copenhagen"] = "Romance Standard Time";
            map["Europe/Warsaw"] = "Central European Standard Time";
            map["Europe/Prague"] = "Central European Standard Time";
            map["Europe/Budapest"] = "Central European Standard Time";
            map["Europe/Belgrade"] = "Central Europe Standard Time";
            map["Europe/Ljubljana"] = "Central Europe Standard Time";
            map["Europe/Zagreb"] = "Central Europe Standard Time";
            map["Europe/Bratislava"] = "Central Europe Standard Time";
            map["Europe/London"] = "GMT Standard Time";
            map["Europe/Dublin"] = "GMT Standard Time";
            map["Europe/Lisbon"] = "GMT Standard Time";
            map["Europe/Athens"] = "GTB Standard Time";
            map["Europe/Bucharest"] = "GTB Standard Time";
            map["Europe/Helsinki"] = "FLE Standard Time";
            map["Europe/Sofia"] = "FLE Standard Time";
            map["Europe/Riga"] = "FLE Standard Time";
            map["Europe/Tallinn"] = "FLE Standard Time";
            map["Europe/Vilnius"] = "FLE Standard Time";
            map["Europe/Kiev"] = "FLE Standard Time";
            map["Europe/Kyiv"] = "FLE Standard Time";
            map["Europe/Istanbul"] = "Turkey Standard Time";
            map["Europe/Moscow"] = "Russian Standard Time";

            map["America/New_York"] = "Eastern Standard Time";
            map["America/Toronto"] = "Eastern Standard Time";
            map["US/Eastern"] = "Eastern Standard Time";
            map["America/Chicago"] = "Central Standard Time";
            map["US/Central"] = "Central Standard Time";
            map["America/Denver"] = "Mountain Standard Time";
            map["US/Mountain"] = "Mountain Standard Time";
            map["America/Phoenix"] = "US Mountain Standard Time";
            map["America/Los_Angeles"] = "Pacific Standard Time";
            map["US/Pacific"] = "Pacific Standard Time";
            map["America/Anchorage"] = "Alaskan Standard Time";
            map["Pacific/Honolulu"] = "Hawaiian Standard Time";
            map["America/Sao_Paulo"] = "E. South America Standard Time";

            map["Asia/Dubai"] = "Arabian Standard Time";
            map["Asia/Kolkata"] = "India Standard Time";
            map["Asia/Calcutta"] = "India Standard Time";
            map["Asia/Singapore"] = "Singapore Standard Time";
            map["Asia/Shanghai"] = "China Standard Time";
            map["Asia/Hong_Kong"] = "China Standard Time";
            map["Asia/Taipei"] = "Taipei Standard Time";
            map["Asia/Tokyo"] = "Tokyo Standard Time";
            map["Asia/Seoul"] = "Korea Standard Time";

            map["Australia/Sydney"] = "AUS Eastern Standard Time";
            map["Australia/Melbourne"] = "AUS Eastern Standard Time";
            map["Pacific/Auckland"] = "New Zealand Standard Time";
            return map;
        }

        public void Configure(string cacheFilePath, int refreshMinutes)
        {
            if (refreshMinutes < 1) refreshMinutes = 1;
            if (refreshMinutes > 1440) refreshMinutes = 1440;

            bool needRebuild = false;
            lock (_stateLock)
            {
                if (_disposed) return;
                _refreshMinutes = refreshMinutes;
                if (!string.IsNullOrEmpty(cacheFilePath) && !string.Equals(_cacheFilePath, cacheFilePath, StringComparison.OrdinalIgnoreCase))
                {
                    _cacheFilePath = cacheFilePath;
                    LoadCacheLocked();
                    needRebuild = true;
                }
                else if (!string.IsNullOrEmpty(cacheFilePath))
                {
                    _cacheFilePath = cacheFilePath;
                }

                if (needRebuild && _feeds.Count > 0)
                {
                    needRebuild = true;
                }
                else
                {
                    needRebuild = false;
                }

                if (_timer == null)
                {
                    _timer = new Timer(OnTimerTick, null, 60000, 60000);
                }
            }

            if (needRebuild)
            {
                RebuildSnapshotOutsideLock(false);
            }
        }

        private void OnTimerTick(object state)
        {
            bool shouldRefresh = false;
            lock (_stateLock)
            {
                if (_disposed || _feeds.Count == 0) return;
                bool hasEnabled = false;
                for (int i = 0; i < _feeds.Count; i++)
                {
                    if (_feeds[i].enabled && !string.IsNullOrEmpty(_feeds[i].url))
                    {
                        hasEnabled = true;
                        break;
                    }
                }
                if (!hasEnabled) return;

                if (_lastRefreshStartUtc == DateTime.MinValue ||
                    (DateTime.UtcNow - _lastRefreshStartUtc).TotalMinutes >= _refreshMinutes)
                {
                    shouldRefresh = true;
                }
            }

            if (shouldRefresh)
            {
                TriggerRefresh();
            }
        }

        public void SetFeedsJson(string feedsJson, bool triggerSync)
        {
            List<FeedConfigDto> parsed = new List<FeedConfigDto>();
            if (!string.IsNullOrEmpty(feedsJson))
            {
                string trimmed = feedsJson.Trim();
                if (trimmed.Length > 0 && trimmed != "null")
                {
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    ser.MaxJsonLength = 16 * 1024 * 1024;
                    try
                    {
                        if (trimmed.StartsWith("["))
                        {
                            List<FeedConfigDto> arr = ser.Deserialize<List<FeedConfigDto>>(trimmed);
                            if (arr != null) parsed = arr;
                        }
                        else if (trimmed.StartsWith("{"))
                        {
                            FeedConfigDto single = ser.Deserialize<FeedConfigDto>(trimmed);
                            if (single != null) parsed.Add(single);
                        }
                    }
                    catch
                    {
                    }
                }
            }

            UpdateFeeds(parsed, triggerSync);
        }

        public void UpdateFeeds(List<FeedConfigDto> feeds, bool forceRefresh)
        {
            List<FeedConfigDto> normalized = new List<FeedConfigDto>();
            if (feeds != null)
            {
                for (int i = 0; i < feeds.Count; i++)
                {
                    FeedConfigDto f = feeds[i];
                    if (f == null) continue;
                    string id = (f.id ?? "").Trim();
                    string url = NormalizeFeedUrl(f.url);
                    if (string.IsNullOrEmpty(id))
                    {
                        id = "feed-" + (i + 1).ToString(CultureInfo.InvariantCulture);
                    }
                    FeedConfigDto copy = new FeedConfigDto();
                    copy.id = id;
                    copy.name = string.IsNullOrEmpty((f.name ?? "").Trim()) ? id : f.name.Trim();
                    copy.url = url;
                    copy.color = string.IsNullOrEmpty((f.color ?? "").Trim()) ? "#38bdf8" : f.color.Trim();
                    copy.enabled = f.enabled;
                    normalized.Add(copy);
                }
            }

            bool needSync = forceRefresh;
            lock (_stateLock)
            {
                if (_disposed) return;
                _feeds = normalized;

                for (int i = 0; i < _feeds.Count; i++)
                {
                    FeedConfigDto f = _feeds[i];
                    if (!f.enabled || string.IsNullOrEmpty(f.url)) continue;
                    FeedCacheEntry cached;
                    if (!_cacheByFeedId.TryGetValue(f.id, out cached) ||
                        !string.Equals(cached.url ?? "", f.url, StringComparison.OrdinalIgnoreCase) ||
                        string.IsNullOrEmpty(cached.lastSync))
                    {
                        needSync = true;
                    }
                }
            }

            RebuildSnapshotOutsideLock(false);

            if (needSync)
            {
                TriggerRefresh();
            }
        }

        public void TriggerRefresh()
        {
            lock (_syncLock)
            {
                if (_disposed) return;
                if (_syncing)
                {
                    _refreshPending = true;
                    return;
                }
                _syncing = true;
                _refreshPending = false;
            }

            Thread worker = new Thread(RunSyncLoop);
            worker.IsBackground = true;
            worker.Start();
        }

        private void RunSyncLoop()
        {
            while (true)
            {
                List<FeedConfigDto> snapshotFeeds;
                lock (_stateLock)
                {
                    if (_disposed) break;
                    _lastRefreshStartUtc = DateTime.UtcNow;
                    snapshotFeeds = new List<FeedConfigDto>(_feeds.Count);
                    for (int i = 0; i < _feeds.Count; i++)
                    {
                        FeedConfigDto src = _feeds[i];
                        FeedConfigDto dst = new FeedConfigDto();
                        dst.id = src.id;
                        dst.name = src.name;
                        dst.url = src.url;
                        dst.color = src.color;
                        dst.enabled = src.enabled;
                        snapshotFeeds.Add(dst);
                    }
                }

                Dictionary<string, FeedCacheEntry> fetchedResults = new Dictionary<string, FeedCacheEntry>(StringComparer.OrdinalIgnoreCase);

                for (int i = 0; i < snapshotFeeds.Count; i++)
                {
                    if (_disposed) break;
                    FeedConfigDto feed = snapshotFeeds[i];
                    if (!feed.enabled || string.IsNullOrEmpty(feed.url)) continue;

                    string normalizedUrl = NormalizeFeedUrl(feed.url);
                    FeedCacheEntry result = new FeedCacheEntry();
                    result.id = feed.id;
                    result.url = normalizedUrl;

                    try
                    {
                        string icsText = DownloadIcs(normalizedUrl);
                        result.icsContent = icsText;
                        result.lastSync = DateTimeOffset.Now.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);
                        result.error = "";
                    }
                    catch (Exception ex)
                    {
                        result.icsContent = null;
                        result.lastSync = DateTimeOffset.Now.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);
                        result.error = ex.Message;
                    }

                    fetchedResults[feed.id] = result;
                }

                lock (_stateLock)
                {
                    if (_disposed) break;

                    foreach (KeyValuePair<string, FeedCacheEntry> kv in fetchedResults)
                    {
                        FeedCacheEntry incoming = kv.Value;
                        FeedCacheEntry existing;
                        if (_cacheByFeedId.TryGetValue(kv.Key, out existing) && incoming.icsContent == null)
                        {
                            // Keep previous cached ICS content if download failed, update error & timestamp
                            if (string.Equals(existing.url ?? "", incoming.url ?? "", StringComparison.OrdinalIgnoreCase))
                            {
                                existing.error = incoming.error;
                                if (!string.IsNullOrEmpty(existing.lastSync))
                                {
                                    // Preserve last successful sync time or keep empty if never synced
                                }
                                else
                                {
                                    existing.lastSync = incoming.lastSync;
                                }
                            }
                            else
                            {
                                _cacheByFeedId[kv.Key] = incoming;
                            }
                        }
                        else
                        {
                            _cacheByFeedId[kv.Key] = incoming;
                        }
                    }
                }

                RebuildSnapshotOutsideLock(true);

                lock (_syncLock)
                {
                    if (_refreshPending && !_disposed)
                    {
                        _refreshPending = false;
                        continue;
                    }
                    _syncing = false;
                    break;
                }
            }

            lock (_syncLock)
            {
                _syncing = false;
                _refreshPending = false;
            }
        }

        private static string NormalizeFeedUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return "";
            string trimmed = url.Trim();
            if (trimmed.StartsWith("webcals://", StringComparison.OrdinalIgnoreCase))
            {
                return "https://" + trimmed.Substring(10);
            }
            if (trimmed.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase))
            {
                return "https://" + trimmed.Substring(9);
            }
            return trimmed;
        }

        private static string DownloadIcs(string url)
        {
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            }
            catch
            {
            }

            Uri uri;
            if (!Uri.TryCreate(url, UriKind.Absolute, out uri))
            {
                throw new InvalidOperationException("Ungueltige Feed-URL.");
            }
            if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeFile)
            {
                throw new InvalidOperationException("Nicht unterstuetztes URL-Schema: " + uri.Scheme);
            }

            WebRequest req = WebRequest.Create(uri);
            HttpWebRequest httpReq = req as HttpWebRequest;
            if (httpReq != null)
            {
                httpReq.Method = "GET";
                httpReq.Timeout = 12000;
                httpReq.ReadWriteTimeout = 12000;
                httpReq.UserAgent = "DeskHUD/1.0";
                httpReq.Accept = "text/calendar, text/plain, */*";
                httpReq.AllowAutoRedirect = true;
                httpReq.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            }
            else
            {
                req.Timeout = 12000;
            }

            using (WebResponse resp = req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            {
                if (stream == null) return "";
                Encoding enc = Encoding.UTF8;
                HttpWebResponse httpResp = resp as HttpWebResponse;
                if (httpResp != null && !string.IsNullOrEmpty(httpResp.CharacterSet))
                {
                    try
                    {
                        enc = Encoding.GetEncoding(httpResp.CharacterSet);
                    }
                    catch
                    {
                        enc = Encoding.UTF8;
                    }
                }

                using (MemoryStream ms = new MemoryStream())
                {
                    byte[] buf = new byte[16384];
                    int total = 0;
                    const int maxBytes = 12 * 1024 * 1024;
                    while (true)
                    {
                        int read = stream.Read(buf, 0, buf.Length);
                        if (read <= 0) break;
                        total += read;
                        if (total > maxBytes)
                        {
                            throw new InvalidOperationException("ICS-Feed ueberschreitet die Maximalgroesse.");
                        }
                        ms.Write(buf, 0, read);
                    }
                    return enc.GetString(ms.ToArray());
                }
            }
        }

        private void RebuildSnapshotOutsideLock(bool saveCache)
        {
            lock (_buildLock)
            {
                List<FeedConfigDto> feedsCopy;
                Dictionary<string, FeedCacheEntry> cacheCopy;
                string cachePathCopy;

                lock (_stateLock)
                {
                    if (_disposed) return;
                    feedsCopy = CopyFeeds(_feeds);
                    cacheCopy = CopyCache(_cacheByFeedId);
                    cachePathCopy = _cacheFilePath;
                }

                List<CalendarEventDto> newEvents;
                List<FeedStatusDto> newStatuses;
                BuildSnapshotFromInputs(feedsCopy, cacheCopy, out newEvents, out newStatuses);

                lock (_stateLock)
                {
                    if (_disposed) return;
                    _events = newEvents;
                    _feedsStatus = newStatuses;
                    Interlocked.Increment(ref _eventsVersion);
                }

                InvalidateResponseCaches();

                if (saveCache)
                {
                    SaveCacheToDisk(cachePathCopy, feedsCopy, cacheCopy);
                }
            }
        }

        private static List<FeedConfigDto> CopyFeeds(List<FeedConfigDto> source)
        {
            List<FeedConfigDto> copy = new List<FeedConfigDto>(source != null ? source.Count : 0);
            if (source == null) return copy;
            for (int i = 0; i < source.Count; i++)
            {
                FeedConfigDto src = source[i];
                if (src == null) continue;
                FeedConfigDto dst = new FeedConfigDto();
                dst.id = src.id;
                dst.name = src.name;
                dst.url = src.url;
                dst.color = src.color;
                dst.enabled = src.enabled;
                copy.Add(dst);
            }
            return copy;
        }

        private static Dictionary<string, FeedCacheEntry> CopyCache(Dictionary<string, FeedCacheEntry> source)
        {
            Dictionary<string, FeedCacheEntry> copy = new Dictionary<string, FeedCacheEntry>(StringComparer.OrdinalIgnoreCase);
            if (source == null) return copy;
            foreach (KeyValuePair<string, FeedCacheEntry> kv in source)
            {
                FeedCacheEntry src = kv.Value;
                if (src == null) continue;
                FeedCacheEntry dst = new FeedCacheEntry();
                dst.id = src.id;
                dst.url = src.url;
                dst.lastSync = src.lastSync;
                dst.error = src.error;
                dst.icsContent = src.icsContent;
                copy[kv.Key] = dst;
            }
            return copy;
        }

        private static void BuildSnapshotFromInputs(
            List<FeedConfigDto> feedsCopy,
            Dictionary<string, FeedCacheEntry> cacheCopy,
            out List<CalendarEventDto> outEvents,
            out List<FeedStatusDto> outStatuses)
        {
            DateTime today = DateTime.Today;
            DateTime windowStart = today.AddDays(-35);
            DateTime windowEnd = today.AddDays(120).AddHours(23).AddMinutes(59).AddSeconds(59);

            List<CalendarEventDto> allEvents = new List<CalendarEventDto>();
            List<FeedStatusDto> statuses = new List<FeedStatusDto>();

            for (int i = 0; i < feedsCopy.Count; i++)
            {
                FeedConfigDto feed = feedsCopy[i];
                FeedStatusDto st = new FeedStatusDto();
                st.id = feed.id;
                st.name = feed.name;
                st.count = 0;
                st.lastSync = "";
                st.error = "";

                if (!feed.enabled)
                {
                    statuses.Add(st);
                    continue;
                }

                FeedCacheEntry cached;
                if (cacheCopy.TryGetValue(feed.id, out cached) &&
                    string.Equals(cached.url ?? "", feed.url ?? "", StringComparison.OrdinalIgnoreCase))
                {
                    st.lastSync = cached.lastSync ?? "";
                    st.error = cached.error ?? "";
                    if (!string.IsNullOrEmpty(cached.icsContent))
                    {
                        try
                        {
                            List<CalendarEventDto> parsed = ParseIcs(cached.icsContent, feed.id, feed.name, feed.color, windowStart, windowEnd);
                            st.count = parsed.Count;
                            allEvents.AddRange(parsed);
                        }
                        catch (Exception ex)
                        {
                            if (string.IsNullOrEmpty(st.error))
                            {
                                st.error = ex.Message;
                            }
                        }
                    }
                }

                statuses.Add(st);
            }

            allEvents.Sort(CompareEvents);
            outEvents = allEvents;
            outStatuses = statuses;
        }

        private void InvalidateResponseCaches()
        {
            lock (_cacheLock)
            {
                _cachedSummaryDict = null;
                _cachedRespJson = null;
            }
        }

        private static int CompareEvents(CalendarEventDto a, CalendarEventDto b)
        {
            int cmp = string.CompareOrdinal(a.date ?? "", b.date ?? "");
            if (cmp != 0) return cmp;

            if (a.allDay != b.allDay)
            {
                return a.allDay ? -1 : 1;
            }

            cmp = string.CompareOrdinal(a.startTime ?? "", b.startTime ?? "");
            if (cmp != 0) return cmp;

            return string.Compare(a.title ?? "", b.title ?? "", StringComparison.CurrentCultureIgnoreCase);
        }

        private void LoadCacheLocked()
        {
            if (string.IsNullOrEmpty(_cacheFilePath) || !File.Exists(_cacheFilePath)) return;
            try
            {
                string json = File.ReadAllText(_cacheFilePath, Encoding.UTF8);
                if (string.IsNullOrEmpty(json)) return;
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 32 * 1024 * 1024;
                CacheFileDto dto = ser.Deserialize<CacheFileDto>(json);
                if (dto != null && dto.entries != null)
                {
                    for (int i = 0; i < dto.entries.Count; i++)
                    {
                        FeedCacheEntry entry = dto.entries[i];
                        if (entry != null && !string.IsNullOrEmpty(entry.id))
                        {
                            _cacheByFeedId[entry.id] = entry;
                        }
                    }
                }
            }
            catch
            {
            }
        }

        private static void SaveCacheToDisk(
            string cacheFilePath,
            List<FeedConfigDto> feedsCopy,
            Dictionary<string, FeedCacheEntry> cacheCopy)
        {
            if (string.IsNullOrEmpty(cacheFilePath)) return;
            try
            {
                string dir = Path.GetDirectoryName(cacheFilePath);
                if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                {
                    Directory.CreateDirectory(dir);
                }

                HashSet<string> activeIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < feedsCopy.Count; i++)
                {
                    activeIds.Add(feedsCopy[i].id);
                }

                CacheFileDto dto = new CacheFileDto();
                dto.entries = new List<FeedCacheEntry>();
                foreach (KeyValuePair<string, FeedCacheEntry> kv in cacheCopy)
                {
                    if (activeIds.Contains(kv.Key))
                    {
                        dto.entries.Add(kv.Value);
                    }
                }

                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 32 * 1024 * 1024;
                string json = ser.Serialize(dto);
                File.WriteAllText(cacheFilePath, json, new UTF8Encoding(false));
            }
            catch
            {
            }
        }

        public long GetEventsVersion()
        {
            return Interlocked.Read(ref _eventsVersion);
        }

        public bool IsSyncing()
        {
            return _syncing;
        }

        private void EnsureLocalEventsParsedLocked(string localEventsJson, long localVersion)
        {
            if (_cachedLocalVersion == localVersion && _cachedLocalEvents != null)
            {
                return;
            }

            List<CalendarEventDto> parsed = new List<CalendarEventDto>();
            if (!string.IsNullOrEmpty(localEventsJson))
            {
                string trimmed = localEventsJson.Trim();
                if (trimmed.Length > 0 && trimmed != "null" && trimmed != "[]")
                {
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    ser.MaxJsonLength = 16 * 1024 * 1024;
                    try
                    {
                        if (trimmed.StartsWith("["))
                        {
                            List<CalendarEventDto> arr = ser.Deserialize<List<CalendarEventDto>>(trimmed);
                            if (arr != null) parsed = arr;
                        }
                        else if (trimmed.StartsWith("{"))
                        {
                            CalendarEventDto single = ser.Deserialize<CalendarEventDto>(trimmed);
                            if (single != null) parsed.Add(single);
                        }
                    }
                    catch
                    {
                    }
                }
            }

            for (int i = 0; i < parsed.Count; i++)
            {
                CalendarEventDto ev = parsed[i];
                if (ev != null && string.IsNullOrEmpty(ev.source))
                {
                    ev.source = "local";
                }
            }

            _cachedLocalEvents = parsed;
            _cachedLocalVersion = localVersion;
            _cachedSummaryDict = null;
            _cachedRespJson = null;
        }

        private static bool TryGetEventLocalBounds(CalendarEventDto ev, out DateTime startLocal, out DateTime endLocal)
        {
            startLocal = DateTime.MinValue;
            endLocal = DateTime.MinValue;
            if (ev == null) return false;

            DateTimeOffset dtoStart;
            DateTimeOffset dtoEnd;
            if (!string.IsNullOrEmpty(ev.startIso) &&
                !string.IsNullOrEmpty(ev.endIso) &&
                DateTimeOffset.TryParse(ev.startIso, CultureInfo.InvariantCulture, DateTimeStyles.None, out dtoStart) &&
                DateTimeOffset.TryParse(ev.endIso, CultureInfo.InvariantCulture, DateTimeStyles.None, out dtoEnd))
            {
                startLocal = dtoStart.LocalDateTime;
                endLocal = dtoEnd.LocalDateTime;
                return true;
            }

            return false;
        }

        private static Dictionary<string, object> EventToDict(CalendarEventDto ev)
        {
            if (ev == null) return null;
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["id"] = ev.id ?? "";
            d["uid"] = ev.uid ?? "";
            d["feedId"] = ev.feedId ?? "";
            d["feedName"] = ev.feedName ?? "";
            d["source"] = string.IsNullOrEmpty(ev.source) ? "local" : ev.source;
            d["title"] = ev.title ?? "";
            d["date"] = ev.date ?? "";
            d["endDate"] = ev.endDate ?? "";
            d["startTime"] = ev.startTime ?? "";
            d["endTime"] = ev.endTime ?? "";
            d["startIso"] = ev.startIso ?? "";
            d["endIso"] = ev.endIso ?? "";
            d["allDay"] = ev.allDay;
            d["color"] = ev.color ?? "";
            d["location"] = ev.location ?? "";
            d["notes"] = ev.notes ?? "";
            d["done"] = ev.done;
            return d;
        }

        private static List<Dictionary<string, object>> FeedStatusesToList(List<FeedStatusDto> statuses)
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>(statuses != null ? statuses.Count : 0);
            if (statuses == null) return list;
            for (int i = 0; i < statuses.Count; i++)
            {
                FeedStatusDto fs = statuses[i];
                if (fs == null) continue;
                Dictionary<string, object> d = new Dictionary<string, object>();
                d["id"] = fs.id ?? "";
                d["name"] = fs.name ?? "";
                d["count"] = fs.count;
                d["lastSync"] = fs.lastSync ?? "";
                d["error"] = fs.error ?? "";
                list.Add(d);
            }
            return list;
        }

        private void EvaluateEventsForSummary(
            List<CalendarEventDto> events,
            DateTime nowLocal,
            string todayStr,
            ref int todayCount,
            ref int upcomingCount,
            ref int bestTier,
            ref DateTime bestStartDt,
            ref int bestAllDayRank,
            ref string bestTitle,
            ref CalendarEventDto nextEvent,
            ref DateTime earliestBoundaryLocal)
        {
            if (events == null) return;

            for (int i = 0; i < events.Count; i++)
            {
                CalendarEventDto ev = events[i];
                if (ev == null) continue;

                string evDate = ev.date ?? "";
                string evEndDate = string.IsNullOrWhiteSpace(ev.endDate) ? evDate : ev.endDate;

                if (string.CompareOrdinal(evDate, todayStr) <= 0 && string.CompareOrdinal(evEndDate, todayStr) >= 0)
                {
                    todayCount++;
                }

                if (ev.done) continue;

                DateTime startDt;
                DateTime endDt;
                if (!TryGetEventLocalBounds(ev, out startDt, out endDt))
                {
                    continue;
                }

                if (startDt > nowLocal && startDt < earliestBoundaryLocal)
                {
                    earliestBoundaryLocal = startDt;
                }
                if (endDt > nowLocal && endDt < earliestBoundaryLocal)
                {
                    earliestBoundaryLocal = endDt;
                }

                bool isOngoingOrFuture = (endDt > nowLocal) || (endDt == startDt && startDt >= nowLocal);
                if (!isOngoingOrFuture) continue;

                if (string.CompareOrdinal(evEndDate, todayStr) >= 0)
                {
                    upcomingCount++;

                    int tier = 3;
                    if (!ev.allDay && startDt <= nowLocal && endDt > nowLocal)
                    {
                        tier = 0;
                    }
                    else if (!ev.allDay && string.Equals(evDate, todayStr, StringComparison.Ordinal) && startDt > nowLocal)
                    {
                        tier = 1;
                    }
                    else if (ev.allDay && string.CompareOrdinal(evDate, todayStr) <= 0 && string.CompareOrdinal(evEndDate, todayStr) >= 0)
                    {
                        tier = 2;
                    }

                    int allDayRank = ev.allDay ? 1 : 0;
                    string evTitle = ev.title ?? "";

                    bool isBetter = false;
                    if (tier < bestTier)
                    {
                        isBetter = true;
                    }
                    else if (tier == bestTier)
                    {
                        if (startDt < bestStartDt)
                        {
                            isBetter = true;
                        }
                        else if (startDt == bestStartDt)
                        {
                            if (allDayRank < bestAllDayRank)
                            {
                                isBetter = true;
                            }
                            else if (allDayRank == bestAllDayRank && string.Compare(evTitle, bestTitle, StringComparison.CurrentCultureIgnoreCase) < 0)
                            {
                                isBetter = true;
                            }
                        }
                    }

                    if (isBetter)
                    {
                        bestTier = tier;
                        bestStartDt = startDt;
                        bestAllDayRank = allDayRank;
                        bestTitle = evTitle;
                        nextEvent = ev;
                    }
                }
            }
        }

        public Dictionary<string, object> GetStateSummary(string localEventsJson, long localVersion, long calendarEventsVersion)
        {
            long icsVer = Interlocked.Read(ref _eventsVersion);
            bool syncing = _syncing;
            List<CalendarEventDto> icsEvents;
            List<FeedStatusDto> feedsStatus;

            lock (_stateLock)
            {
                icsEvents = _events;
                feedsStatus = _feedsStatus;
            }

            DateTime nowLocal = DateTime.Now;
            DateTime nowUtc = nowLocal.ToUniversalTime();
            string todayStr = nowLocal.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

            lock (_cacheLock)
            {
                EnsureLocalEventsParsedLocked(localEventsJson, localVersion);

                if (_cachedSummaryDict != null &&
                    _cachedSummaryIcsVer == icsVer &&
                    _cachedSummaryLocalVer == localVersion &&
                    string.Equals(_cachedSummaryDay, todayStr, StringComparison.Ordinal) &&
                    nowUtc < _cachedSummaryNextBoundaryUtc &&
                    (nowUtc - _cachedSummaryComputedUtc).TotalSeconds < 15.0)
                {
                    Dictionary<string, object> cachedCopy = new Dictionary<string, object>(_cachedSummaryDict);
                    cachedCopy["syncing"] = syncing;
                    cachedCopy["eventsVersion"] = calendarEventsVersion;
                    return cachedCopy;
                }

                int todayCount = 0;
                int upcomingCount = 0;
                int bestTier = 99;
                DateTime bestStartDt = DateTime.MaxValue;
                int bestAllDayRank = 9;
                string bestTitle = "";
                CalendarEventDto nextEvent = null;
                DateTime earliestBoundaryLocal = nowLocal.Date.AddDays(1);

                EvaluateEventsForSummary(
                    _cachedLocalEvents,
                    nowLocal,
                    todayStr,
                    ref todayCount,
                    ref upcomingCount,
                    ref bestTier,
                    ref bestStartDt,
                    ref bestAllDayRank,
                    ref bestTitle,
                    ref nextEvent,
                    ref earliestBoundaryLocal);

                EvaluateEventsForSummary(
                    icsEvents,
                    nowLocal,
                    todayStr,
                    ref todayCount,
                    ref upcomingCount,
                    ref bestTier,
                    ref bestStartDt,
                    ref bestAllDayRank,
                    ref bestTitle,
                    ref nextEvent,
                    ref earliestBoundaryLocal);

                Dictionary<string, object> summary = new Dictionary<string, object>();
                summary["eventsVersion"] = calendarEventsVersion;
                summary["todayCount"] = todayCount;
                summary["upcomingCount"] = upcomingCount;
                summary["syncing"] = syncing;
                summary["nextEvent"] = EventToDict(nextEvent);
                summary["feedsStatus"] = FeedStatusesToList(feedsStatus);

                DateTime boundaryUtc = earliestBoundaryLocal.ToUniversalTime();
                DateTime maxTtlUtc = nowUtc.AddSeconds(15);
                if (boundaryUtc > maxTtlUtc) boundaryUtc = maxTtlUtc;
                if (boundaryUtc <= nowUtc) boundaryUtc = nowUtc.AddSeconds(1);

                _cachedSummaryIcsVer = icsVer;
                _cachedSummaryLocalVer = localVersion;
                _cachedSummaryDay = todayStr;
                _cachedSummaryComputedUtc = nowUtc;
                _cachedSummaryNextBoundaryUtc = boundaryUtc;
                _cachedSummaryDict = summary;

                return new Dictionary<string, object>(summary);
            }
        }

        public string BuildEventsResponseJson(string localEventsJson, long localVersion, long calendarEventsVersion)
        {
            long icsVer = Interlocked.Read(ref _eventsVersion);
            bool syncing = _syncing;
            List<CalendarEventDto> icsEvents;
            List<FeedStatusDto> feedsStatus;

            lock (_stateLock)
            {
                icsEvents = _events;
                feedsStatus = _feedsStatus;
            }

            lock (_cacheLock)
            {
                EnsureLocalEventsParsedLocked(localEventsJson, localVersion);

                if (_cachedRespJson != null &&
                    _cachedRespIcsVer == icsVer &&
                    _cachedRespLocalVer == localVersion &&
                    _cachedRespCalVer == calendarEventsVersion &&
                    _cachedRespSyncing == syncing)
                {
                    return _cachedRespJson;
                }

                int cap = _cachedLocalEvents.Count + (icsEvents != null ? icsEvents.Count : 0);
                List<CalendarEventDto> merged = new List<CalendarEventDto>(cap);
                for (int i = 0; i < _cachedLocalEvents.Count; i++)
                {
                    merged.Add(_cachedLocalEvents[i]);
                }
                if (icsEvents != null)
                {
                    for (int i = 0; i < icsEvents.Count; i++)
                    {
                        merged.Add(icsEvents[i]);
                    }
                }

                if (merged.Count > 1)
                {
                    merged.Sort(CompareEvents);
                }

                EventsApiResponseDto dto = new EventsApiResponseDto();
                dto.ok = true;
                dto.eventsVersion = calendarEventsVersion;
                dto.events = merged;
                dto.feedsStatus = feedsStatus != null ? new List<FeedStatusDto>(feedsStatus) : new List<FeedStatusDto>();
                dto.syncing = syncing;

                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 32 * 1024 * 1024;
                string json = ser.Serialize(dto);

                _cachedRespIcsVer = icsVer;
                _cachedRespLocalVer = localVersion;
                _cachedRespCalVer = calendarEventsVersion;
                _cachedRespSyncing = syncing;
                _cachedRespJson = json;
                return json;
            }
        }

        public string GetSnapshotJson()
        {
            CalendarSnapshotDto snap = new CalendarSnapshotDto();
            snap.syncing = _syncing;
            lock (_stateLock)
            {
                snap.eventsVersion = Interlocked.Read(ref _eventsVersion);
                snap.events = new List<CalendarEventDto>(_events);
                snap.feedsStatus = new List<FeedStatusDto>(_feedsStatus);
            }

            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 32 * 1024 * 1024;
            return ser.Serialize(snap);
        }

        public void Stop()
        {
            lock (_stateLock)
            {
                _disposed = true;
                if (_timer != null)
                {
                    try { _timer.Dispose(); } catch { }
                    _timer = null;
                }
            }
            lock (_syncLock)
            {
                _refreshPending = false;
            }
        }

        public void Dispose()
        {
            Stop();
        }

        // ===================================================================
        // RFC 5545 iCalendar Parser & RRULE Expansion
        // ===================================================================

        private class ParsedDateVal
        {
            public DateTime Local;
            public DateTime InTz;
            public TimeZoneInfo SourceTz;
            public bool IsDateOnly;
            public bool IsUtc;
        }

        private class RawVEvent
        {
            public string Uid = "";
            public string Summary = "";
            public string Location = "";
            public string Description = "";
            public string Status = "";
            public bool HasStart = false;
            public ParsedDateVal Start = null;
            public bool HasEnd = false;
            public ParsedDateVal End = null;
            public bool HasDuration = false;
            public TimeSpan Duration = TimeSpan.Zero;
            public bool HasRecurrenceId = false;
            public ParsedDateVal RecurrenceId = null;
            public List<ParsedDateVal> ExDates = new List<ParsedDateVal>();
            public string RRuleRaw = "";
        }

        private class ByDaySpec
        {
            public int Ordinal;
            public DayOfWeek Day;
        }

        private class RRuleSpec
        {
            public string Freq = "";
            public int Interval = 1;
            public int? Count = null;
            public DateTime? UntilLocal = null;
            public DateTime? UntilInTz = null;
            public bool UntilIsDateOnly = false;
            public List<ByDaySpec> ByDay = new List<ByDaySpec>();
            public List<int> ByMonthDay = new List<int>();
            public List<int> ByMonth = new List<int>();
            public DayOfWeek WeekStart = DayOfWeek.Monday;
        }

        public static List<CalendarEventDto> ParseIcs(
            string icsContent,
            string feedId,
            string feedName,
            string feedColor,
            DateTime windowStartLocal,
            DateTime windowEndLocal)
        {
            List<CalendarEventDto> output = new List<CalendarEventDto>();
            if (string.IsNullOrEmpty(icsContent)) return output;

            if (icsContent[0] == '\uFEFF')
            {
                icsContent = icsContent.Substring(1);
            }

            string unfolded = Regex.Replace(icsContent, @"\r?\n[ \t]", "");
            string[] lines = unfolded.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);

            List<RawVEvent> rawEvents = new List<RawVEvent>();
            RawVEvent current = null;
            int alarmDepth = 0;

            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i];
                if (string.IsNullOrEmpty(line)) continue;

                string upperTrim = line.Trim();
                if (string.Equals(upperTrim, "BEGIN:VEVENT", StringComparison.OrdinalIgnoreCase))
                {
                    current = new RawVEvent();
                    alarmDepth = 0;
                    continue;
                }
                if (string.Equals(upperTrim, "END:VEVENT", StringComparison.OrdinalIgnoreCase))
                {
                    if (current != null)
                    {
                        rawEvents.Add(current);
                        current = null;
                    }
                    alarmDepth = 0;
                    continue;
                }
                if (current == null) continue;

                if (string.Equals(upperTrim, "BEGIN:VALARM", StringComparison.OrdinalIgnoreCase))
                {
                    alarmDepth++;
                    continue;
                }
                if (string.Equals(upperTrim, "END:VALARM", StringComparison.OrdinalIgnoreCase))
                {
                    if (alarmDepth > 0) alarmDepth--;
                    continue;
                }
                if (alarmDepth > 0) continue;

                string propName;
                Dictionary<string, string> propParams;
                string propValue;
                if (!TryParsePropertyLine(line, out propName, out propParams, out propValue))
                {
                    continue;
                }

                if (propName == "UID")
                {
                    current.Uid = propValue.Trim();
                }
                else if (propName == "SUMMARY")
                {
                    current.Summary = UnescapeIcsText(propValue);
                }
                else if (propName == "LOCATION")
                {
                    current.Location = UnescapeIcsText(propValue);
                }
                else if (propName == "DESCRIPTION")
                {
                    current.Description = UnescapeIcsText(propValue);
                }
                else if (propName == "STATUS")
                {
                    current.Status = propValue.Trim().ToUpperInvariant();
                }
                else if (propName == "DTSTART")
                {
                    ParsedDateVal dtVal;
                    if (TryParseIcsDateTime(propValue, propParams, out dtVal))
                    {
                        current.HasStart = true;
                        current.Start = dtVal;
                    }
                }
                else if (propName == "DTEND")
                {
                    ParsedDateVal dtVal;
                    if (TryParseIcsDateTime(propValue, propParams, out dtVal))
                    {
                        current.HasEnd = true;
                        current.End = dtVal;
                    }
                }
                else if (propName == "DURATION")
                {
                    TimeSpan dur;
                    if (TryParseIcsDuration(propValue, out dur))
                    {
                        current.HasDuration = true;
                        current.Duration = dur;
                    }
                }
                else if (propName == "RECURRENCE-ID")
                {
                    ParsedDateVal recVal;
                    if (TryParseIcsDateTime(propValue, propParams, out recVal))
                    {
                        current.HasRecurrenceId = true;
                        current.RecurrenceId = recVal;
                    }
                }
                else if (propName == "EXDATE")
                {
                    string[] parts = propValue.Split(',');
                    for (int p = 0; p < parts.Length; p++)
                    {
                        ParsedDateVal exVal;
                        if (TryParseIcsDateTime(parts[p], propParams, out exVal))
                        {
                            current.ExDates.Add(exVal);
                        }
                    }
                }
                else if (propName == "RRULE")
                {
                    current.RRuleRaw = propValue.Trim();
                }
            }

            // Collect RECURRENCE-ID overrides per UID so master RRULE doesn't duplicate them
            Dictionary<string, List<ParsedDateVal>> overridesByUid = new Dictionary<string, List<ParsedDateVal>>(StringComparer.Ordinal);
            for (int i = 0; i < rawEvents.Count; i++)
            {
                RawVEvent ev = rawEvents[i];
                if (ev.HasRecurrenceId && ev.RecurrenceId != null && !string.IsNullOrEmpty(ev.Uid))
                {
                    List<ParsedDateVal> list;
                    if (!overridesByUid.TryGetValue(ev.Uid, out list))
                    {
                        list = new List<ParsedDateVal>();
                        overridesByUid[ev.Uid] = list;
                    }
                    list.Add(ev.RecurrenceId);
                }
            }

            string safeFeedId = feedId ?? "";
            string safeFeedName = feedName ?? "";
            string safeColor = string.IsNullOrEmpty(feedColor) ? "#38bdf8" : feedColor;

            for (int i = 0; i < rawEvents.Count; i++)
            {
                RawVEvent ev = rawEvents[i];
                if (ev.Status == "CANCELLED") continue;
                if (!ev.HasStart || ev.Start == null) continue;

                TimeSpan duration;
                if (ev.HasEnd && ev.End != null)
                {
                    duration = ev.End.Local - ev.Start.Local;
                    if (duration < TimeSpan.Zero) duration = TimeSpan.Zero;
                }
                else if (ev.HasDuration)
                {
                    duration = ev.Duration;
                    if (duration < TimeSpan.Zero) duration = TimeSpan.Zero;
                }
                else
                {
                    duration = ev.Start.IsDateOnly ? TimeSpan.FromDays(1) : TimeSpan.Zero;
                }

                bool allDay = ev.Start.IsDateOnly;
                List<ParsedDateVal> exclusions = new List<ParsedDateVal>(ev.ExDates);
                if (!ev.HasRecurrenceId && !string.IsNullOrEmpty(ev.Uid))
                {
                    List<ParsedDateVal> recOverrides;
                    if (overridesByUid.TryGetValue(ev.Uid, out recOverrides))
                    {
                        exclusions.AddRange(recOverrides);
                    }
                }

                if (string.IsNullOrEmpty(ev.RRuleRaw) || ev.HasRecurrenceId)
                {
                    if (!IsExcluded(ev.Start.Local, allDay, exclusions))
                    {
                        DateTime occEnd = allDay
                            ? ev.Start.Local.Date.AddDays(Math.Max(1, (int)Math.Ceiling(duration.TotalDays)))
                            : ev.Start.Local.Add(duration);

                        if (OverlapsWindow(ev.Start.Local, occEnd, windowStartLocal, windowEndLocal))
                        {
                            output.Add(BuildEventDto(ev, safeFeedId, safeFeedName, safeColor, ev.Start.Local, occEnd, allDay, i));
                        }
                    }
                }
                else
                {
                    RRuleSpec rule;
                    if (!TryParseRRule(ev.RRuleRaw, ev.Start.SourceTz, out rule))
                    {
                        if (!IsExcluded(ev.Start.Local, allDay, exclusions))
                        {
                            DateTime occEnd = allDay
                                ? ev.Start.Local.Date.AddDays(Math.Max(1, (int)Math.Ceiling(duration.TotalDays)))
                                : ev.Start.Local.Add(duration);
                            if (OverlapsWindow(ev.Start.Local, occEnd, windowStartLocal, windowEndLocal))
                            {
                                output.Add(BuildEventDto(ev, safeFeedId, safeFeedName, safeColor, ev.Start.Local, occEnd, allDay, i));
                            }
                        }
                        continue;
                    }

                    List<DateTime> occStarts = ExpandRRule(ev.Start, duration, rule, windowStartLocal, windowEndLocal);
                    for (int k = 0; k < occStarts.Count; k++)
                    {
                        DateTime occStart = occStarts[k];
                        if (IsExcluded(occStart, allDay, exclusions)) continue;

                        DateTime occEnd = allDay
                            ? occStart.Date.AddDays(Math.Max(1, (int)Math.Ceiling(duration.TotalDays)))
                            : occStart.Add(duration);

                        if (OverlapsWindow(occStart, occEnd, windowStartLocal, windowEndLocal))
                        {
                            output.Add(BuildEventDto(ev, safeFeedId, safeFeedName, safeColor, occStart, occEnd, allDay, i));
                        }
                    }
                }
            }

            output.Sort(CompareEvents);
            return output;
        }

        private static bool OverlapsWindow(DateTime startLocal, DateTime endLocal, DateTime windowStart, DateTime windowEnd)
        {
            if (endLocal > startLocal)
            {
                return endLocal > windowStart && startLocal <= windowEnd;
            }
            return startLocal >= windowStart && startLocal <= windowEnd;
        }

        private static bool IsExcluded(DateTime occStartLocal, bool isAllDay, List<ParsedDateVal> exclusions)
        {
            if (exclusions == null || exclusions.Count == 0) return false;
            for (int i = 0; i < exclusions.Count; i++)
            {
                ParsedDateVal ex = exclusions[i];
                if (isAllDay || ex.IsDateOnly)
                {
                    if (occStartLocal.Date == ex.Local.Date) return true;
                }
                else
                {
                    double diffMin = Math.Abs((occStartLocal - ex.Local).TotalMinutes);
                    if (diffMin < 1.0) return true;
                }
            }
            return false;
        }

        private static CalendarEventDto BuildEventDto(
            RawVEvent ev,
            string feedId,
            string feedName,
            string feedColor,
            DateTime startLocal,
            DateTime endLocal,
            bool allDay,
            int index)
        {
            CalendarEventDto dto = new CalendarEventDto();
            string uidPart = string.IsNullOrEmpty(ev.Uid)
                ? ("idx" + index.ToString(CultureInfo.InvariantCulture))
                : ev.Uid;
            dto.id = feedId + ":" + uidPart + ":" + startLocal.ToString("yyyyMMddTHHmmss", CultureInfo.InvariantCulture);
            dto.uid = ev.Uid;
            dto.feedId = feedId;
            dto.feedName = feedName;
            dto.source = "ics";
            dto.title = string.IsNullOrEmpty(ev.Summary) ? "(Ohne Titel)" : ev.Summary;
            dto.allDay = allDay;
            dto.color = feedColor;
            dto.location = ev.Location ?? "";
            dto.notes = ev.Description ?? "";
            dto.done = false;

            dto.date = startLocal.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            if (allDay)
            {
                DateTime lastDay = endLocal > startLocal ? endLocal.AddSeconds(-1).Date : startLocal.Date;
                if (lastDay < startLocal.Date) lastDay = startLocal.Date;
                dto.endDate = lastDay.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                dto.startTime = "00:00";
                dto.endTime = "23:59";
            }
            else
            {
                DateTime endDateVal = (endLocal > startLocal && endLocal.TimeOfDay == TimeSpan.Zero)
                    ? endLocal.AddSeconds(-1).Date
                    : endLocal.Date;
                if (endDateVal < startLocal.Date) endDateVal = startLocal.Date;
                dto.endDate = endDateVal.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                dto.startTime = startLocal.ToString("HH:mm", CultureInfo.InvariantCulture);
                dto.endTime = endLocal.ToString("HH:mm", CultureInfo.InvariantCulture);
            }

            DateTimeOffset startOff = new DateTimeOffset(DateTime.SpecifyKind(startLocal, DateTimeKind.Local));
            DateTimeOffset endOff = new DateTimeOffset(DateTime.SpecifyKind(endLocal, DateTimeKind.Local));
            dto.startIso = startOff.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);
            dto.endIso = endOff.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);

            return dto;
        }

        private static bool TryParsePropertyLine(
            string line,
            out string propName,
            out Dictionary<string, string> propParams,
            out string propValue)
        {
            propName = "";
            propParams = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            propValue = "";

            int colonIdx = -1;
            bool inQuotes = false;
            for (int i = 0; i < line.Length; i++)
            {
                char ch = line[i];
                if (ch == '"')
                {
                    inQuotes = !inQuotes;
                }
                else if (ch == ':' && !inQuotes)
                {
                    colonIdx = i;
                    break;
                }
            }

            if (colonIdx <= 0) return false;

            string left = line.Substring(0, colonIdx);
            propValue = line.Substring(colonIdx + 1);

            List<string> segments = SplitRespectingQuotes(left, ';');
            if (segments.Count == 0) return false;

            propName = segments[0].Trim().ToUpperInvariant();
            for (int i = 1; i < segments.Count; i++)
            {
                string seg = segments[i];
                int eq = seg.IndexOf('=');
                if (eq > 0)
                {
                    string k = seg.Substring(0, eq).Trim().ToUpperInvariant();
                    string v = seg.Substring(eq + 1).Trim();
                    if (v.Length >= 2 && v[0] == '"' && v[v.Length - 1] == '"')
                    {
                        v = v.Substring(1, v.Length - 2);
                    }
                    propParams[k] = v;
                }
            }

            return !string.IsNullOrEmpty(propName);
        }

        private static List<string> SplitRespectingQuotes(string input, char sep)
        {
            List<string> parts = new List<string>();
            StringBuilder sb = new StringBuilder();
            bool inQuotes = false;
            for (int i = 0; i < input.Length; i++)
            {
                char ch = input[i];
                if (ch == '"')
                {
                    inQuotes = !inQuotes;
                    sb.Append(ch);
                }
                else if (ch == sep && !inQuotes)
                {
                    parts.Add(sb.ToString());
                    sb.Length = 0;
                }
                else
                {
                    sb.Append(ch);
                }
            }
            parts.Add(sb.ToString());
            return parts;
        }

        private static string UnescapeIcsText(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            StringBuilder sb = new StringBuilder(raw.Length);
            for (int i = 0; i < raw.Length; i++)
            {
                char ch = raw[i];
                if (ch == '\\' && i + 1 < raw.Length)
                {
                    char next = raw[i + 1];
                    if (next == '\\')
                    {
                        sb.Append('\\');
                        i++;
                    }
                    else if (next == 'n' || next == 'N')
                    {
                        sb.Append('\n');
                        i++;
                    }
                    else if (next == ';')
                    {
                        sb.Append(';');
                        i++;
                    }
                    else if (next == ',')
                    {
                        sb.Append(',');
                        i++;
                    }
                    else
                    {
                        sb.Append(ch);
                    }
                }
                else
                {
                    sb.Append(ch);
                }
            }
            return sb.ToString();
        }

        private static TimeZoneInfo ResolveTimeZone(string tzid)
        {
            if (string.IsNullOrEmpty(tzid)) return null;
            string clean = tzid.Trim().Trim('"');
            if (string.IsNullOrEmpty(clean)) return null;

            string mapped;
            if (IanaToWindowsMap.TryGetValue(clean, out mapped))
            {
                try
                {
                    return TimeZoneInfo.FindSystemTimeZoneById(mapped);
                }
                catch
                {
                }
            }

            // Handle prefixed TZID like /mozilla.org/20050126_1/Europe/Berlin
            int slashIdx = clean.IndexOf('/');
            if (clean.StartsWith("/") && slashIdx >= 0)
            {
                foreach (KeyValuePair<string, string> kv in IanaToWindowsMap)
                {
                    if (clean.EndsWith("/" + kv.Key, StringComparison.OrdinalIgnoreCase))
                    {
                        try
                        {
                            return TimeZoneInfo.FindSystemTimeZoneById(kv.Value);
                        }
                        catch
                        {
                        }
                    }
                }
            }

            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(clean);
            }
            catch
            {
                return TimeZoneInfo.Local;
            }
        }

        private static DateTime ConvertTzToLocal(DateTime unspecifiedInTz, TimeZoneInfo tz)
        {
            if (tz == null)
            {
                return DateTime.SpecifyKind(unspecifiedInTz, DateTimeKind.Local);
            }

            DateTime dt = DateTime.SpecifyKind(unspecifiedInTz, DateTimeKind.Unspecified);
            try
            {
                if (tz.IsInvalidTime(dt))
                {
                    dt = dt.AddHours(1);
                }
                return TimeZoneInfo.ConvertTime(dt, tz, TimeZoneInfo.Local);
            }
            catch
            {
                return DateTime.SpecifyKind(unspecifiedInTz, DateTimeKind.Local);
            }
        }

        private static bool TryParseIcsDateTime(
            string raw,
            Dictionary<string, string> propParams,
            out ParsedDateVal result)
        {
            result = null;
            if (string.IsNullOrEmpty(raw)) return false;
            string val = raw.Trim();

            string valParam = null;
            string tzidParam = null;
            if (propParams != null)
            {
                propParams.TryGetValue("VALUE", out valParam);
                propParams.TryGetValue("TZID", out tzidParam);
            }

            bool forceDateOnly = string.Equals(valParam, "DATE", StringComparison.OrdinalIgnoreCase);

            // DATE: yyyyMMdd
            if (forceDateOnly || (val.Length == 8 && !val.Contains("T")))
            {
                DateTime dateOnly;
                if (DateTime.TryParseExact(val.Substring(0, Math.Min(8, val.Length)), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out dateOnly))
                {
                    result = new ParsedDateVal();
                    result.Local = DateTime.SpecifyKind(dateOnly.Date, DateTimeKind.Local);
                    result.InTz = dateOnly.Date;
                    result.SourceTz = null;
                    result.IsDateOnly = true;
                    result.IsUtc = false;
                    return true;
                }
                return false;
            }

            // UTC DATE-TIME: yyyyMMddTHHmmssZ
            if (val.EndsWith("Z", StringComparison.OrdinalIgnoreCase))
            {
                string core = val.Substring(0, val.Length - 1);
                DateTime utcDt;
                if (DateTime.TryParseExact(core, "yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out utcDt) ||
                    DateTime.TryParseExact(core, "yyyyMMdd'T'HHmm", CultureInfo.InvariantCulture, DateTimeStyles.None, out utcDt))
                {
                    utcDt = DateTime.SpecifyKind(utcDt, DateTimeKind.Utc);
                    result = new ParsedDateVal();
                    result.Local = utcDt.ToLocalTime();
                    result.InTz = result.Local;
                    result.SourceTz = TimeZoneInfo.Utc;
                    result.IsDateOnly = false;
                    result.IsUtc = true;
                    return true;
                }
                return false;
            }

            // DATE-TIME with optional TZID: yyyyMMddTHHmmss
            DateTime dt;
            if (DateTime.TryParseExact(val, "yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out dt) ||
                DateTime.TryParseExact(val, "yyyyMMdd'T'HHmm", CultureInfo.InvariantCulture, DateTimeStyles.None, out dt))
            {
                TimeZoneInfo tz = ResolveTimeZone(tzidParam);
                result = new ParsedDateVal();
                result.InTz = DateTime.SpecifyKind(dt, DateTimeKind.Unspecified);
                result.SourceTz = tz;
                result.Local = (tz != null) ? ConvertTzToLocal(result.InTz, tz) : DateTime.SpecifyKind(dt, DateTimeKind.Local);
                result.IsDateOnly = false;
                result.IsUtc = false;
                return true;
            }

            return false;
        }

        private static bool TryParseIcsDuration(string raw, out TimeSpan duration)
        {
            duration = TimeSpan.Zero;
            if (string.IsNullOrEmpty(raw)) return false;
            string val = raw.Trim().ToUpperInvariant();
            Match m = Regex.Match(val, @"^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$");
            if (!m.Success) return false;

            int sign = (m.Groups[1].Success && m.Groups[1].Value == "-") ? -1 : 1;
            int weeks = m.Groups[2].Success ? int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture) : 0;
            int days = m.Groups[3].Success ? int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture) : 0;
            int hours = m.Groups[4].Success ? int.Parse(m.Groups[4].Value, CultureInfo.InvariantCulture) : 0;
            int mins = m.Groups[5].Success ? int.Parse(m.Groups[5].Value, CultureInfo.InvariantCulture) : 0;
            int secs = m.Groups[6].Success ? int.Parse(m.Groups[6].Value, CultureInfo.InvariantCulture) : 0;

            TimeSpan ts = new TimeSpan(weeks * 7 + days, hours, mins, secs);
            duration = (sign < 0) ? ts.Negate() : ts;
            return true;
        }

        private static bool TryParseDayOfWeek(string code, out DayOfWeek dow)
        {
            dow = DayOfWeek.Monday;
            if (string.IsNullOrEmpty(code)) return false;
            string u = code.Trim().ToUpperInvariant();
            if (u == "MO") { dow = DayOfWeek.Monday; return true; }
            if (u == "TU") { dow = DayOfWeek.Tuesday; return true; }
            if (u == "WE") { dow = DayOfWeek.Wednesday; return true; }
            if (u == "TH") { dow = DayOfWeek.Thursday; return true; }
            if (u == "FR") { dow = DayOfWeek.Friday; return true; }
            if (u == "SA") { dow = DayOfWeek.Saturday; return true; }
            if (u == "SU") { dow = DayOfWeek.Sunday; return true; }
            return false;
        }

        private static bool TryParseRRule(string raw, TimeZoneInfo startTz, out RRuleSpec spec)
        {
            spec = new RRuleSpec();
            if (string.IsNullOrEmpty(raw)) return false;

            string[] parts = raw.Split(';');
            for (int i = 0; i < parts.Length; i++)
            {
                string part = parts[i].Trim();
                if (string.IsNullOrEmpty(part)) continue;
                int eq = part.IndexOf('=');
                if (eq <= 0) continue;

                string k = part.Substring(0, eq).Trim().ToUpperInvariant();
                string v = part.Substring(eq + 1).Trim();

                if (k == "FREQ")
                {
                    spec.Freq = v.ToUpperInvariant();
                }
                else if (k == "INTERVAL")
                {
                    int iv;
                    if (int.TryParse(v, NumberStyles.Integer, CultureInfo.InvariantCulture, out iv) && iv >= 1)
                    {
                        spec.Interval = iv;
                    }
                }
                else if (k == "COUNT")
                {
                    int cnt;
                    if (int.TryParse(v, NumberStyles.Integer, CultureInfo.InvariantCulture, out cnt) && cnt >= 0)
                    {
                        spec.Count = cnt;
                    }
                }
                else if (k == "UNTIL")
                {
                    ParsedDateVal uVal;
                    if (TryParseIcsDateTime(v, null, out uVal))
                    {
                        spec.UntilIsDateOnly = uVal.IsDateOnly;
                        if (uVal.IsDateOnly)
                        {
                            DateTime endOfDay = uVal.Local.Date.AddDays(1).AddTicks(-1);
                            spec.UntilLocal = endOfDay;
                            spec.UntilInTz = endOfDay;
                        }
                        else
                        {
                            spec.UntilLocal = uVal.Local;
                            if (startTz != null && startTz.Id != TimeZoneInfo.Local.Id)
                            {
                                try
                                {
                                    DateTime uUtc = uVal.IsUtc
                                        ? TimeZoneInfo.ConvertTimeToUtc(uVal.Local, TimeZoneInfo.Local)
                                        : TimeZoneInfo.ConvertTimeToUtc(uVal.Local, TimeZoneInfo.Local);
                                    spec.UntilInTz = TimeZoneInfo.ConvertTimeFromUtc(uUtc, startTz);
                                }
                                catch
                                {
                                    spec.UntilInTz = uVal.Local;
                                }
                            }
                            else
                            {
                                spec.UntilInTz = uVal.Local;
                            }
                        }
                    }
                }
                else if (k == "BYDAY")
                {
                    string[] tokens = v.Split(',');
                    for (int t = 0; t < tokens.Length; t++)
                    {
                        Match m = Regex.Match(tokens[t].Trim().ToUpperInvariant(), @"^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$");
                        if (m.Success)
                        {
                            ByDaySpec b = new ByDaySpec();
                            b.Ordinal = 0;
                            if (m.Groups[1].Success && !string.IsNullOrEmpty(m.Groups[1].Value))
                            {
                                int ord;
                                if (int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out ord))
                                {
                                    b.Ordinal = ord;
                                }
                            }
                            DayOfWeek dow;
                            if (TryParseDayOfWeek(m.Groups[2].Value, out dow))
                            {
                                b.Day = dow;
                                spec.ByDay.Add(b);
                            }
                        }
                    }
                }
                else if (k == "BYMONTHDAY")
                {
                    string[] tokens = v.Split(',');
                    for (int t = 0; t < tokens.Length; t++)
                    {
                        int md;
                        if (int.TryParse(tokens[t].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out md) && md != 0 && md >= -31 && md <= 31)
                        {
                            spec.ByMonthDay.Add(md);
                        }
                    }
                }
                else if (k == "BYMONTH")
                {
                    string[] tokens = v.Split(',');
                    for (int t = 0; t < tokens.Length; t++)
                    {
                        int bm;
                        if (int.TryParse(tokens[t].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out bm) && bm >= 1 && bm <= 12)
                        {
                            if (!spec.ByMonth.Contains(bm)) spec.ByMonth.Add(bm);
                        }
                    }
                    spec.ByMonth.Sort();
                }
                else if (k == "WKST")
                {
                    DayOfWeek wk;
                    if (TryParseDayOfWeek(v, out wk))
                    {
                        spec.WeekStart = wk;
                    }
                }
            }

            return spec.Freq == "DAILY" || spec.Freq == "WEEKLY" || spec.Freq == "MONTHLY" || spec.Freq == "YEARLY";
        }

        private static List<DateTime> ExpandRRule(
            ParsedDateVal startVal,
            TimeSpan duration,
            RRuleSpec rule,
            DateTime windowStartLocal,
            DateTime windowEndLocal)
        {
            List<DateTime> results = new List<DateTime>();
            bool useForeignTz = !startVal.IsDateOnly && !startVal.IsUtc && startVal.SourceTz != null &&
                                !string.Equals(startVal.SourceTz.Id, TimeZoneInfo.Local.Id, StringComparison.OrdinalIgnoreCase);

            DateTime startWall = useForeignTz ? startVal.InTz : startVal.Local;
            TimeSpan timeOfDay = startWall.TimeOfDay;
            DateTime? untilWall = useForeignTz ? rule.UntilInTz : rule.UntilLocal;

            // Generous wall-clock cutoff in start's space so foreign TZs near window boundary aren't missed
            DateTime windowEndSearch = useForeignTz ? windowEndLocal.AddDays(2) : windowEndLocal;
            DateTime windowStartSearch = windowStartLocal.AddDays(-2).Subtract(duration);

            if (untilWall.HasValue && untilWall.Value < windowEndSearch)
            {
                windowEndSearch = untilWall.Value;
            }

            int totalGenerated = 0;
            int maxIterations = 50000;
            int iter = 0;

            if (rule.Freq == "DAILY")
            {
                DateTime curDate = startWall.Date;
                if (!rule.Count.HasValue && curDate < windowStartSearch.Date)
                {
                    int diffDays = (int)(windowStartSearch.Date - curDate).TotalDays - 1;
                    if (diffDays > rule.Interval)
                    {
                        int steps = diffDays / rule.Interval;
                        curDate = curDate.AddDays(steps * rule.Interval);
                    }
                }

                while (iter < maxIterations)
                {
                    iter++;
                    DateTime candWall = curDate.Add(timeOfDay);
                    if (candWall > windowEndSearch) break;

                    if (candWall >= startWall && MatchesDailyFilters(candWall, rule))
                    {
                        totalGenerated++;
                        DateTime candLocal = useForeignTz ? ConvertTzToLocal(candWall, startVal.SourceTz) : DateTime.SpecifyKind(candWall, DateTimeKind.Local);
                        if (candLocal <= windowEndLocal)
                        {
                            results.Add(candLocal);
                        }
                        if (rule.Count.HasValue && totalGenerated >= rule.Count.Value) break;
                    }

                    curDate = curDate.AddDays(rule.Interval);
                }
            }
            else if (rule.Freq == "WEEKLY")
            {
                HashSet<DayOfWeek> targetDays = new HashSet<DayOfWeek>();
                if (rule.ByDay.Count > 0)
                {
                    for (int i = 0; i < rule.ByDay.Count; i++) targetDays.Add(rule.ByDay[i].Day);
                }
                else
                {
                    targetDays.Add(startWall.DayOfWeek);
                }

                int offset = ((int)startWall.DayOfWeek - (int)rule.WeekStart + 7) % 7;
                DateTime weekStart = startWall.Date.AddDays(-offset);

                if (!rule.Count.HasValue && weekStart < windowStartSearch.Date.AddDays(-7))
                {
                    int diffDays = (int)(windowStartSearch.Date - weekStart).TotalDays - 7;
                    int stride = 7 * rule.Interval;
                    if (diffDays > stride)
                    {
                        int steps = diffDays / stride;
                        weekStart = weekStart.AddDays(steps * stride);
                    }
                }

                while (iter < maxIterations)
                {
                    iter++;
                    if (weekStart > windowEndSearch.Date) break;

                    for (int d = 0; d < 7; d++)
                    {
                        DateTime dayDate = weekStart.AddDays(d);
                        if (!targetDays.Contains(dayDate.DayOfWeek)) continue;

                        DateTime candWall = dayDate.Add(timeOfDay);
                        if (candWall < startWall) continue;
                        if (candWall > windowEndSearch)
                        {
                            return results;
                        }
                        if (rule.ByMonth.Count > 0 && !rule.ByMonth.Contains(candWall.Month)) continue;

                        totalGenerated++;
                        DateTime candLocal = useForeignTz ? ConvertTzToLocal(candWall, startVal.SourceTz) : DateTime.SpecifyKind(candWall, DateTimeKind.Local);
                        if (candLocal <= windowEndLocal)
                        {
                            results.Add(candLocal);
                        }
                        if (rule.Count.HasValue && totalGenerated >= rule.Count.Value)
                        {
                            return results;
                        }
                    }

                    weekStart = weekStart.AddDays(7 * rule.Interval);
                }
            }
            else if (rule.Freq == "MONTHLY")
            {
                DateTime curMonth = new DateTime(startWall.Year, startWall.Month, 1);

                if (!rule.Count.HasValue && curMonth < new DateTime(windowStartSearch.Year, windowStartSearch.Month, 1))
                {
                    int monthsDiff = (windowStartSearch.Year - curMonth.Year) * 12 + (windowStartSearch.Month - curMonth.Month) - 1;
                    if (monthsDiff > rule.Interval)
                    {
                        int steps = monthsDiff / rule.Interval;
                        curMonth = curMonth.AddMonths(steps * rule.Interval);
                    }
                }

                while (iter < maxIterations)
                {
                    iter++;
                    if (curMonth > windowEndSearch) break;

                    if (rule.ByMonth.Count == 0 || rule.ByMonth.Contains(curMonth.Month))
                    {
                        List<DateTime> monthDates = ResolveMonthDates(curMonth.Year, curMonth.Month, startWall.Day, rule.ByDay, rule.ByMonthDay);
                        for (int idx = 0; idx < monthDates.Count; idx++)
                        {
                            DateTime candWall = monthDates[idx].Add(timeOfDay);
                            if (candWall < startWall) continue;
                            if (candWall > windowEndSearch) return results;

                            totalGenerated++;
                            DateTime candLocal = useForeignTz ? ConvertTzToLocal(candWall, startVal.SourceTz) : DateTime.SpecifyKind(candWall, DateTimeKind.Local);
                            if (candLocal <= windowEndLocal)
                            {
                                results.Add(candLocal);
                            }
                            if (rule.Count.HasValue && totalGenerated >= rule.Count.Value) return results;
                        }
                    }

                    curMonth = curMonth.AddMonths(rule.Interval);
                }
            }
            else if (rule.Freq == "YEARLY")
            {
                int year = startWall.Year;
                if (!rule.Count.HasValue && year < windowStartSearch.Year - 1)
                {
                    int diffYears = windowStartSearch.Year - year - 1;
                    if (diffYears > rule.Interval)
                    {
                        int steps = diffYears / rule.Interval;
                        year += steps * rule.Interval;
                    }
                }

                while (iter < maxIterations && year <= 9999)
                {
                    iter++;
                    if (new DateTime(year, 1, 1) > windowEndSearch) break;

                    List<DateTime> yearDates = new List<DateTime>();
                    if (rule.ByMonth.Count > 0)
                    {
                        for (int mIdx = 0; mIdx < rule.ByMonth.Count; mIdx++)
                        {
                            int monthNum = rule.ByMonth[mIdx];
                            yearDates.AddRange(ResolveMonthDates(year, monthNum, startWall.Day, rule.ByDay, rule.ByMonthDay));
                        }
                    }
                    else if (rule.ByDay.Count > 0)
                    {
                        bool hasOrdinal = false;
                        for (int b = 0; b < rule.ByDay.Count; b++)
                        {
                            if (rule.ByDay[b].Ordinal != 0) { hasOrdinal = true; break; }
                        }
                        if (hasOrdinal)
                        {
                            yearDates.AddRange(ResolveYearByDayDates(year, rule.ByDay));
                        }
                        else
                        {
                            yearDates.AddRange(ResolveMonthDates(year, startWall.Month, startWall.Day, rule.ByDay, rule.ByMonthDay));
                        }
                    }
                    else
                    {
                        yearDates.AddRange(ResolveMonthDates(year, startWall.Month, startWall.Day, rule.ByDay, rule.ByMonthDay));
                    }

                    yearDates = DeduplicateAndSortDates(yearDates);
                    for (int idx = 0; idx < yearDates.Count; idx++)
                    {
                        DateTime candWall = yearDates[idx].Add(timeOfDay);
                        if (candWall < startWall) continue;
                        if (candWall > windowEndSearch) return results;

                        totalGenerated++;
                        DateTime candLocal = useForeignTz ? ConvertTzToLocal(candWall, startVal.SourceTz) : DateTime.SpecifyKind(candWall, DateTimeKind.Local);
                        if (candLocal <= windowEndLocal)
                        {
                            results.Add(candLocal);
                        }
                        if (rule.Count.HasValue && totalGenerated >= rule.Count.Value) return results;
                    }

                    if (year + rule.Interval > 9999) break;
                    year += rule.Interval;
                }
            }

            return results;
        }

        private static bool MatchesDailyFilters(DateTime dt, RRuleSpec rule)
        {
            if (rule.ByMonth.Count > 0 && !rule.ByMonth.Contains(dt.Month)) return false;
            if (rule.ByDay.Count > 0)
            {
                bool hit = false;
                for (int i = 0; i < rule.ByDay.Count; i++)
                {
                    if (rule.ByDay[i].Day == dt.DayOfWeek) { hit = true; break; }
                }
                if (!hit) return false;
            }
            if (rule.ByMonthDay.Count > 0)
            {
                int dim = DateTime.DaysInMonth(dt.Year, dt.Month);
                bool hit = false;
                for (int i = 0; i < rule.ByMonthDay.Count; i++)
                {
                    int md = rule.ByMonthDay[i];
                    int target = (md > 0) ? md : (dim + 1 + md);
                    if (dt.Day == target) { hit = true; break; }
                }
                if (!hit) return false;
            }
            return true;
        }

        private static List<DateTime> ResolveMonthDates(
            int year,
            int month,
            int defaultDay,
            List<ByDaySpec> byDay,
            List<int> byMonthDay)
        {
            int dim = DateTime.DaysInMonth(year, month);
            List<DateTime> dates = new List<DateTime>();

            if (byDay != null && byDay.Count > 0)
            {
                for (int b = 0; b < byDay.Count; b++)
                {
                    ByDaySpec spec = byDay[b];
                    List<DateTime> matching = new List<DateTime>();
                    for (int d = 1; d <= dim; d++)
                    {
                        DateTime dt = new DateTime(year, month, d);
                        if (dt.DayOfWeek == spec.Day) matching.Add(dt);
                    }

                    if (spec.Ordinal == 0)
                    {
                        dates.AddRange(matching);
                    }
                    else if (spec.Ordinal > 0)
                    {
                        if (spec.Ordinal <= matching.Count)
                        {
                            dates.Add(matching[spec.Ordinal - 1]);
                        }
                    }
                    else
                    {
                        int idx = matching.Count + spec.Ordinal;
                        if (idx >= 0 && idx < matching.Count)
                        {
                            dates.Add(matching[idx]);
                        }
                    }
                }

                if (byMonthDay != null && byMonthDay.Count > 0)
                {
                    HashSet<int> allowedDays = new HashSet<int>();
                    for (int i = 0; i < byMonthDay.Count; i++)
                    {
                        int md = byMonthDay[i];
                        int target = (md > 0) ? md : (dim + 1 + md);
                        if (target >= 1 && target <= dim) allowedDays.Add(target);
                    }
                    List<DateTime> filtered = new List<DateTime>();
                    for (int i = 0; i < dates.Count; i++)
                    {
                        if (allowedDays.Contains(dates[i].Day)) filtered.Add(dates[i]);
                    }
                    dates = filtered;
                }
            }
            else if (byMonthDay != null && byMonthDay.Count > 0)
            {
                for (int i = 0; i < byMonthDay.Count; i++)
                {
                    int md = byMonthDay[i];
                    int target = (md > 0) ? md : (dim + 1 + md);
                    if (target >= 1 && target <= dim)
                    {
                        dates.Add(new DateTime(year, month, target));
                    }
                }
            }
            else
            {
                if (defaultDay >= 1 && defaultDay <= dim)
                {
                    dates.Add(new DateTime(year, month, defaultDay));
                }
            }

            return DeduplicateAndSortDates(dates);
        }

        private static List<DateTime> ResolveYearByDayDates(int year, List<ByDaySpec> byDay)
        {
            List<DateTime> dates = new List<DateTime>();
            DateTime start = new DateTime(year, 1, 1);
            DateTime end = new DateTime(year, 12, 31);

            for (int b = 0; b < byDay.Count; b++)
            {
                ByDaySpec spec = byDay[b];
                List<DateTime> matching = new List<DateTime>();
                for (DateTime d = start; d <= end; d = d.AddDays(1))
                {
                    if (d.DayOfWeek == spec.Day) matching.Add(d);
                }

                if (spec.Ordinal == 0)
                {
                    dates.AddRange(matching);
                }
                else if (spec.Ordinal > 0)
                {
                    if (spec.Ordinal <= matching.Count) dates.Add(matching[spec.Ordinal - 1]);
                }
                else
                {
                    int idx = matching.Count + spec.Ordinal;
                    if (idx >= 0 && idx < matching.Count) dates.Add(matching[idx]);
                }
            }

            return DeduplicateAndSortDates(dates);
        }

        private static List<DateTime> DeduplicateAndSortDates(List<DateTime> input)
        {
            if (input == null || input.Count == 0) return new List<DateTime>();
            input.Sort();
            List<DateTime> unique = new List<DateTime>(input.Count);
            DateTime prev = DateTime.MinValue;
            for (int i = 0; i < input.Count; i++)
            {
                if (i == 0 || input[i] != prev)
                {
                    unique.Add(input[i]);
                    prev = input[i];
                }
            }
            return unique;
        }
    }
}
