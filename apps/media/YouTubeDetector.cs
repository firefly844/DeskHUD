using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;

namespace XeneonHud
{
    public class YouTubeMatch
    {
        public bool IsYouTube;
        public string VideoId;
        public string Source;
    }

    public static class YouTubeDetector
    {
        private class CacheEntry
        {
            public YouTubeMatch Match;
            public DateTime TimestampUtc;
            public bool Pending;
            public int Attempts;
        }

        private static readonly ConcurrentDictionary<string, CacheEntry> _cache =
            new ConcurrentDictionary<string, CacheEntry>(StringComparer.OrdinalIgnoreCase);

        private static readonly ConcurrentDictionary<IntPtr, AutomationElement> _addressBarCache =
            new ConcurrentDictionary<IntPtr, AutomationElement>();

        private static readonly HashSet<string> BrowserProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "chrome", "msedge", "firefox", "brave", "opera", "opera_gx", "vivaldi", "arc",
            "zen", "waterfox", "librewolf", "floorp", "chromium", "thorium", "yandex",
            "chrome_proxy", "msedge_proxy"
        };

        private static readonly string[] NonBrowserAudioHints = new string[]
        {
            "spotify", "applemusic", "itunes", "tidal", "vlc", "foobar", "musicbee",
            "youtubemusic", "ytmdesktop", "music.youtube", "mediaplayer", "zune",
            "aimp", "winamp", "amazonmusic", "deezer", "qobuz", "plexamp"
        };

        private static readonly Regex VideoIdRegex = new Regex(
            @"(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static readonly Regex SearchVideoRendererRegex = new Regex(
            @"""videoRenderer""\s*:\s*\{\s*""videoId""\s*:\s*""([A-Za-z0-9_-]{11})""(.*?)(?=""videoRenderer""\s*:\s*\{\s*""videoId""|$)",
            RegexOptions.Singleline | RegexOptions.Compiled);

        private static readonly Regex SearchFallbackIdRegex = new Regex(
            @"""videoId""\s*:\s*""([A-Za-z0-9_-]{11})""",
            RegexOptions.Compiled);

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        static YouTubeDetector()
        {
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            }
            catch
            {
            }
        }

        public static string ExtractVideoId(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return "";
            Match m = VideoIdRegex.Match(text);
            return m.Success ? m.Groups[1].Value : "";
        }

        private static bool IsExcludedAudioApp(string lowAumid, string lowProc)
        {
            foreach (string hint in NonBrowserAudioHints)
            {
                if (lowAumid.Contains(hint) || lowProc.Contains(hint))
                {
                    return true;
                }
            }
            return false;
        }

        public static YouTubeMatch Resolve(string aumid, string processName, string title, string artist, string album)
        {
            YouTubeMatch none = new YouTubeMatch { IsYouTube = false, VideoId = "", Source = "none" };
            if (string.IsNullOrWhiteSpace(title)) return none;

            string lowAumid = (aumid ?? "").ToLowerInvariant();
            string lowProc = (processName ?? "").ToLowerInvariant();

            // Exclude dedicated audio players & YouTube Music
            if (IsExcludedAudioApp(lowAumid, lowProc))
            {
                return none;
            }

            string key = string.Format("{0}|{1}|{2}", aumid ?? "", title ?? "", artist ?? "");
            CacheEntry entry;
            DateTime now = DateTime.UtcNow;

            if (_cache.TryGetValue(key, out entry))
            {
                if (entry.Pending)
                {
                    return entry.Match ?? none;
                }

                // Positive matches stay cached for 10 minutes; incomplete/negative retry quickly (0.5s) then back off (2.0s)
                double ttlSec = (entry.Match != null && !string.IsNullOrEmpty(entry.Match.VideoId))
                    ? 600.0
                    : (entry.Attempts < 3 ? 0.5 : 2.0);
                if ((now - entry.TimestampUtc).TotalSeconds < ttlSec)
                {
                    return entry.Match ?? none;
                }
            }

            if (_cache.Count > 64)
            {
                _cache.Clear();
            }

            // Synchronous < 5ms fast-path via cached browser window + cached UIA address bar element
            string normTitle = NormalizeForMatch(title);
            string shortTitle = normTitle.Length > 18 ? normTitle.Substring(0, 18) : normTitle;
            bool hintedYouTube = lowAumid.Contains("youtube");
            List<BrowserWindowInfo> fastWindows = GetBrowserWindows(lowProc);
            foreach (BrowserWindowInfo fw in fastWindows)
            {
                if (IsYouTubeMusicTitle(fw.Title)) continue;
                if (IsYouTubeVideoTitle(fw.Title) && TitleMatches(fw.Title, normTitle, shortTitle))
                {
                    hintedYouTube = true;
                    string cachedUrlId = TryReadCachedAddressBarUrl(fw.Handle);
                    if (!string.IsNullOrEmpty(cachedUrlId))
                    {
                        YouTubeMatch fastMatch = new YouTubeMatch
                        {
                            IsYouTube = true,
                            VideoId = cachedUrlId,
                            Source = "uia-cache"
                        };
                        _cache[key] = new CacheEntry
                        {
                            Match = fastMatch,
                            TimestampUtc = now,
                            Pending = false,
                            Attempts = 1
                        };
                        return fastMatch;
                    }
                    break;
                }
            }

            int nextAttempts = (entry != null ? entry.Attempts + 1 : 1);
            YouTubeMatch initialPendingMatch = (entry != null && entry.Match != null && entry.Match.IsYouTube)
                ? entry.Match
                : (hintedYouTube ? new YouTubeMatch { IsYouTube = true, VideoId = "", Source = "pending" } : none);

            CacheEntry pendingEntry = new CacheEntry
            {
                Match = initialPendingMatch,
                TimestampUtc = now,
                Pending = true,
                Attempts = nextAttempts
            };
            _cache[key] = pendingEntry;

            ThreadPool.QueueUserWorkItem(delegate
            {
                YouTubeMatch resolved = none;
                try
                {
                    resolved = ResolveInternal(lowAumid, lowProc, title, artist, album);
                }
                catch
                {
                    resolved = none;
                }
                finally
                {
                    _cache[key] = new CacheEntry
                    {
                        Match = resolved,
                        TimestampUtc = DateTime.UtcNow,
                        Pending = false,
                        Attempts = nextAttempts
                    };
                }
            });

            return pendingEntry.Match ?? none;
        }

        private class BrowserWindowInfo
        {
            public IntPtr Handle;
            public string Title;
            public string ProcessName;
        }

        private static YouTubeMatch ResolveInternal(string lowAumid, string lowProc, string title, string artist, string album)
        {
            YouTubeMatch result = new YouTubeMatch { IsYouTube = false, VideoId = "", Source = "none" };

            bool isExplicitYtPwa = lowAumid.Contains("youtube") && !lowAumid.Contains("youtubemusic") && !lowAumid.Contains("ytmdesktop");
            List<BrowserWindowInfo> windows = GetBrowserWindows(lowProc);

            string normTitle = NormalizeForMatch(title);
            string shortTitle = normTitle.Length > 18 ? normTitle.Substring(0, 18) : normTitle;

            // 1. Check top-level browser window titles for an active YouTube tab matching the playing title
            BrowserWindowInfo exactYtWindow = null;
            BrowserWindowInfo anyYtWindow = null;

            foreach (BrowserWindowInfo w in windows)
            {
                if (IsYouTubeMusicTitle(w.Title)) continue;
                if (IsYouTubeVideoTitle(w.Title))
                {
                    if (anyYtWindow == null) anyYtWindow = w;
                    if (TitleMatches(w.Title, normTitle, shortTitle))
                    {
                        exactYtWindow = w;
                        break;
                    }
                }
            }

            if (exactYtWindow != null)
            {
                result.IsYouTube = true;
                bool ignoredTab;
                string urlId = TryReadYouTubeIdFromWindow(exactYtWindow.Handle, normTitle, shortTitle, out ignoredTab);
                if (!string.IsNullOrEmpty(urlId))
                {
                    result.VideoId = urlId;
                    result.Source = "uia-url";
                    return result;
                }
            }

            // 2. Scan up to 6 browser windows for a matching YouTube URL bar or background YouTube tab
            int checkedCount = 0;
            foreach (BrowserWindowInfo w in windows)
            {
                if (exactYtWindow != null && w.Handle == exactYtWindow.Handle) continue;
                if (checkedCount >= 6) break;
                checkedCount++;

                bool foundYtTab;
                string urlId = TryReadYouTubeIdFromWindow(w.Handle, normTitle, shortTitle, out foundYtTab);
                if (!string.IsNullOrEmpty(urlId) && TitleMatches(w.Title, normTitle, shortTitle))
                {
                    result.IsYouTube = true;
                    result.VideoId = urlId;
                    result.Source = "uia-url";
                    return result;
                }
                if (foundYtTab)
                {
                    result.IsYouTube = true;
                    break;
                }
            }

            // If a single YouTube window is open and we still haven't matched title (e.g., localized/truncated title),
            // try reading its URL bar directly as a fallback
            if (!result.IsYouTube && anyYtWindow != null && (BrowserProcesses.Contains(lowProc) || lowAumid.Contains("chrome") || lowAumid.Contains("edge") || lowAumid.Contains("firefox") || lowAumid.Contains("opera") || lowAumid.Contains("brave") || lowAumid.Contains("vivaldi")))
            {
                bool ignoredTab;
                string urlId = TryReadYouTubeIdFromWindow(anyYtWindow.Handle, normTitle, shortTitle, out ignoredTab);
                if (!string.IsNullOrEmpty(urlId))
                {
                    result.IsYouTube = true;
                    result.VideoId = urlId;
                    result.Source = "uia-url-fallback";
                    return result;
                }
            }

            if (isExplicitYtPwa)
            {
                result.IsYouTube = true;
            }

            // 3. Confirmed YouTube video (e.g., background tab, PiP, or PWA) -> look up exact video ID via YouTube API / Search
            if (result.IsYouTube && string.IsNullOrEmpty(result.VideoId))
            {
                string searchedId = SearchYouTubeVideoId(title, artist);
                if (!string.IsNullOrEmpty(searchedId))
                {
                    result.VideoId = searchedId;
                    result.Source = "search";
                }
            }

            return result;
        }

        private static bool TitleMatches(string windowOrTabTitle, string normTitle, string shortTitle)
        {
            if (string.IsNullOrEmpty(windowOrTabTitle) || string.IsNullOrEmpty(normTitle)) return false;
            string normCandidate = NormalizeForMatch(windowOrTabTitle);
            if (string.IsNullOrEmpty(normCandidate)) return false;
            if (!string.IsNullOrEmpty(shortTitle) && normCandidate.Contains(shortTitle)) return true;

            // Also check if the first 3 meaningful words match (handles punctuation/emoji differences)
            string[] words = normTitle.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            int matched = 0;
            int checkedWords = 0;
            foreach (string w in words)
            {
                if (w.Length < 3) continue;
                checkedWords++;
                if (normCandidate.Contains(w)) matched++;
                if (checkedWords >= 3) break;
            }
            return checkedWords >= 2 && matched >= Math.Min(2, checkedWords);
        }

        private static bool IsYouTubeMusicTitle(string winTitle)
        {
            if (string.IsNullOrEmpty(winTitle)) return false;
            return winTitle.IndexOf("YouTube Music", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static bool IsYouTubeVideoTitle(string winTitle)
        {
            if (string.IsNullOrEmpty(winTitle)) return false;
            if (IsYouTubeMusicTitle(winTitle)) return false;
            return winTitle.IndexOf("- YouTube", StringComparison.OrdinalIgnoreCase) >= 0
                || winTitle.IndexOf("— YouTube", StringComparison.OrdinalIgnoreCase) >= 0
                || winTitle.IndexOf("– YouTube", StringComparison.OrdinalIgnoreCase) >= 0
                || winTitle.EndsWith("YouTube", StringComparison.OrdinalIgnoreCase);
        }

        private static List<BrowserWindowInfo> GetBrowserWindows(string preferredProc)
        {
            List<BrowserWindowInfo> preferred = new List<BrowserWindowInfo>();
            List<BrowserWindowInfo> others = new List<BrowserWindowInfo>();
            Dictionary<uint, string> pidNames = new Dictionary<uint, string>();

            EnumWindows(delegate (IntPtr hWnd, IntPtr lParam)
            {
                if (!IsWindowVisible(hWnd)) return true;
                int len = GetWindowTextLength(hWnd);
                if (len <= 0) return true;

                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                if (pid == 0) return true;

                string procName;
                if (!pidNames.TryGetValue(pid, out procName))
                {
                    procName = "";
                    try
                    {
                        using (Process p = Process.GetProcessById((int)pid))
                        {
                            procName = p.ProcessName;
                        }
                    }
                    catch
                    {
                    }
                    pidNames[pid] = procName;
                }

                if (string.IsNullOrEmpty(procName)) return true;
                string low = procName.ToLowerInvariant();
                if (!BrowserProcesses.Contains(low)) return true;

                StringBuilder sb = new StringBuilder(len + 1);
                GetWindowText(hWnd, sb, sb.Capacity);
                string text = sb.ToString();
                if (string.IsNullOrWhiteSpace(text)) return true;

                BrowserWindowInfo info = new BrowserWindowInfo
                {
                    Handle = hWnd,
                    Title = text,
                    ProcessName = low
                };

                if (!string.IsNullOrEmpty(preferredProc) && low == preferredProc)
                {
                    preferred.Add(info);
                }
                else
                {
                    others.Add(info);
                }
                return true;
            }, IntPtr.Zero);

            preferred.AddRange(others);
            return preferred;
        }

        private static string TryReadCachedAddressBarUrl(IntPtr hWnd)
        {
            AutomationElement cachedEl;
            if (!_addressBarCache.TryGetValue(hWnd, out cachedEl) || cachedEl == null)
            {
                return "";
            }

            try
            {
                object patObj;
                if (cachedEl.TryGetCurrentPattern(ValuePattern.Pattern, out patObj))
                {
                    ValuePattern vp = patObj as ValuePattern;
                    if (vp != null)
                    {
                        string val = vp.Current.Value;
                        if (!string.IsNullOrEmpty(val) &&
                            val.IndexOf("music.youtube.com", StringComparison.OrdinalIgnoreCase) < 0)
                        {
                            string vid = ExtractVideoId(val);
                            if (!string.IsNullOrEmpty(vid))
                            {
                                return vid;
                            }
                        }
                        // Element is still alive, just not currently showing a YouTube video URL
                        return "";
                    }
                }
            }
            catch
            {
            }

            AutomationElement removed;
            _addressBarCache.TryRemove(hWnd, out removed);
            return "";
        }

        private static string TryReadYouTubeIdFromWindow(IntPtr hWnd, string normTitle, string shortNormTitle, out bool foundMatchingYtTab)
        {
            foundMatchingYtTab = false;
            string cachedVid = TryReadCachedAddressBarUrl(hWnd);
            if (!string.IsNullOrEmpty(cachedVid))
            {
                return cachedVid;
            }

            try
            {
                AutomationElement root = AutomationElement.FromHandle(hWnd);
                if (root == null) return "";

                TreeWalker walker = TreeWalker.ControlViewWalker;
                Queue<AutomationElement> queue = new Queue<AutomationElement>();
                queue.Enqueue(root);

                int visited = 0;
                const int maxNodes = 1600;

                while (queue.Count > 0 && visited < maxNodes)
                {
                    AutomationElement el = queue.Dequeue();
                    visited++;

                    ControlType ct = null;
                    try { ct = el.Current.ControlType; } catch { continue; }

                    // Never descend into webpage DOM (Document) or leaf UI controls - keeps UIA scan fast even with 50+ tabs
                    if (ct == ControlType.Document || ct == ControlType.Button || ct == ControlType.MenuItem || ct == ControlType.Image)
                    {
                        continue;
                    }

                    if (ct == ControlType.Edit || ct == ControlType.ComboBox)
                    {
                        try
                        {
                            object patObj;
                            if (el.TryGetCurrentPattern(ValuePattern.Pattern, out patObj))
                            {
                                ValuePattern vp = patObj as ValuePattern;
                                if (vp != null)
                                {
                                    string val = vp.Current.Value;
                                    if (!string.IsNullOrEmpty(val) &&
                                        val.IndexOf("music.youtube.com", StringComparison.OrdinalIgnoreCase) < 0)
                                    {
                                        string vid = ExtractVideoId(val);
                                        if (!string.IsNullOrEmpty(vid))
                                        {
                                            if (_addressBarCache.Count > 24)
                                            {
                                                _addressBarCache.Clear();
                                            }
                                            _addressBarCache[hWnd] = el;
                                            return vid;
                                        }
                                    }
                                }
                            }
                        }
                        catch
                        {
                        }
                    }
                    else if (ct == ControlType.TabItem)
                    {
                        if (!foundMatchingYtTab)
                        {
                            try
                            {
                                string tabName = el.Current.Name;
                                if (!string.IsNullOrEmpty(tabName) && IsYouTubeVideoTitle(tabName))
                                {
                                    if (string.IsNullOrEmpty(normTitle) || TitleMatches(tabName, normTitle, shortNormTitle))
                                    {
                                        foundMatchingYtTab = true;
                                    }
                                }
                            }
                            catch
                            {
                            }
                        }
                        // Don't descend into tab icons / close buttons / audio badges
                        continue;
                    }

                    try
                    {
                        AutomationElement child = walker.GetFirstChild(el);
                        while (child != null && queue.Count < maxNodes)
                        {
                            queue.Enqueue(child);
                            child = walker.GetNextSibling(child);
                        }
                    }
                    catch
                    {
                    }
                }
            }
            catch
            {
            }

            return "";
        }

        private static string SearchYouTubeVideoId(string title, string artist)
        {
            string query = string.IsNullOrWhiteSpace(artist) ? title : (title + " " + artist);
            query = (query ?? "").Trim();
            if (string.IsNullOrEmpty(query)) return "";

            // Primary: YouTube InnerTube JSON Search API (immune to EU/Germany GDPR consent pages)
            string id = SearchViaInnerTube(query, title, artist);
            if (!string.IsNullOrEmpty(id)) return id;

            // Fallback: HTML search with EU consent bypass cookie
            return SearchViaHtmlResults(query, title, artist);
        }

        private static string SearchViaInnerTube(string query, string title, string artist)
        {
            try
            {
                string escapedQuery = query.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
                string payload = "{\"context\":{\"client\":{\"clientName\":\"WEB\",\"clientVersion\":\"2.20250101.00.00\",\"hl\":\"en\",\"gl\":\"US\"}},\"query\":\"" + escapedQuery + "\"}";
                byte[] body = Encoding.UTF8.GetBytes(payload);

                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://www.youtube.com/youtubei/v1/search?prettyPrint=false");
                req.Method = "POST";
                req.Timeout = 3000;
                req.ReadWriteTimeout = 3000;
                req.ContentType = "application/json; charset=utf-8";
                req.ContentLength = body.Length;
                req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
                req.Headers.Add("Accept-Language", "en-US,en;q=0.9");
                req.Headers.Add("Cookie", "SOCS=CAESEwgDEgk2ODE4MDEzMjQaAmVuIAEaBgiA_LyaBg; CONSENT=YES+cb");
                req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;

                using (Stream reqStream = req.GetRequestStream())
                {
                    reqStream.Write(body, 0, body.Length);
                }

                string json;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream st = resp.GetResponseStream())
                using (StreamReader sr = new StreamReader(st, Encoding.UTF8))
                {
                    json = sr.ReadToEnd();
                }

                return PickBestVideoIdFromPayload(json, title, artist);
            }
            catch
            {
                return "";
            }
        }

        private static string SearchViaHtmlResults(string query, string title, string artist)
        {
            try
            {
                string url = "https://www.youtube.com/results?search_query=" + Uri.EscapeDataString(query);

                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 3000;
                req.ReadWriteTimeout = 3000;
                req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
                req.Headers.Add("Accept-Language", "en-US,en;q=0.9");
                req.Headers.Add("Cookie", "SOCS=CAESEwgDEgk2ODE4MDEzMjQaAmVuIAEaBgiA_LyaBg; CONSENT=YES+cb");
                req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;

                string html;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream st = resp.GetResponseStream())
                using (StreamReader sr = new StreamReader(st, Encoding.UTF8))
                {
                    html = sr.ReadToEnd();
                }

                return PickBestVideoIdFromPayload(html, title, artist);
            }
            catch
            {
                return "";
            }
        }

        private static string PickBestVideoIdFromPayload(string payload, string title, string artist)
        {
            if (string.IsNullOrEmpty(payload)) return "";

            string normTitle = NormalizeForMatch(title);
            string normArtist = NormalizeForMatch(artist);
            string bestId = "";
            int bestScore = -1;

            MatchCollection matches = SearchVideoRendererRegex.Matches(payload);
            int inspected = 0;
            foreach (Match m in matches)
            {
                if (inspected >= 8) break;
                inspected++;

                string vid = m.Groups[1].Value;
                string chunk = m.Groups[2].Value;
                if (chunk.Length > 2500) chunk = chunk.Substring(0, 2500);
                string normChunk = NormalizeForMatch(chunk);

                int score = 0;
                if (!string.IsNullOrEmpty(normTitle))
                {
                    string prefix = normTitle.Length > 20 ? normTitle.Substring(0, 20) : normTitle;
                    if (normChunk.Contains(normTitle)) score += 10;
                    else if (normChunk.Contains(prefix)) score += 6;
                }
                if (!string.IsNullOrEmpty(normArtist) && normChunk.Contains(normArtist))
                {
                    score += 5;
                }
                // Prefer earlier search results on ties
                score += Math.Max(0, 4 - inspected);

                if (score > bestScore)
                {
                    bestScore = score;
                    bestId = vid;
                }
            }

            if (!string.IsNullOrEmpty(bestId)) return bestId;

            Match fallback = SearchFallbackIdRegex.Match(payload);
            return fallback.Success ? fallback.Groups[1].Value : "";
        }

        private static string NormalizeForMatch(string input)
        {
            if (string.IsNullOrEmpty(input)) return "";
            StringBuilder sb = new StringBuilder(input.Length);
            bool lastSpace = false;
            foreach (char c in input)
            {
                if (char.IsLetterOrDigit(c))
                {
                    sb.Append(char.ToLowerInvariant(c));
                    lastSpace = false;
                }
                else if (!lastSpace)
                {
                    sb.Append(' ');
                    lastSpace = true;
                }
            }
            return sb.ToString().Trim();
        }
    }
}
