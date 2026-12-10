using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace XeneonHud
{
    public class DiscordVoiceMember
    {
        public string id;
        public string username;
        public string nick;
        public string avatarUrl;
        public bool mute;
        public bool deaf;
        public bool selfMute;
        public bool selfDeaf;
        public bool selfVideo;
        public bool selfStream;
        public bool speaking;
    }

    public class DiscordRpcSnapshot
    {
        public bool enabled;
        public bool connected;
        public bool authenticated;
        public string status;
        public string error;
        public string selfId;
        public string selfName;
        public string selfAvatar;
        public bool mute;
        public bool deaf;
        public bool selfVideo;
        public bool selfStream;
        public string channelId;
        public string channelName;
        public string guildId;
        public string guildName;
        public List<DiscordVoiceMember> participants;
    }

    public class DiscordIpcClient
    {
        private readonly object _lock = new object();
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private NamedPipeClientStream _pipe;
        private CancellationTokenSource _readCts;
        private Thread _worker;
        private volatile bool _running;
        private volatile bool _reconnectRequested;

        private string _clientId = "";
        private string _clientSecret = "";
        private string _accessToken = "";
        private string _tokenFilePath = "";

        private bool _connected;
        private bool _authenticated;
        private string _status = "idle";
        private string _error = "";

        private string _selfId = "";
        private string _selfName = "";
        private string _selfAvatar = "";
        private bool _mute;
        private bool _deaf;
        private bool _selfVideo;
        private bool _selfStream;
        private string _channelId = "";
        private string _channelName = "";
        private string _guildId = "";
        private string _guildName = "";
        private string _subscribedChannelId = "";

        private readonly Dictionary<string, DiscordVoiceMember> _members = new Dictionary<string, DiscordVoiceMember>();
        private int _nonceCounter = 1;

        public DiscordIpcClient(string tokenFilePath)
        {
            _tokenFilePath = tokenFilePath;
            _json.MaxJsonLength = 8 * 1024 * 1024;
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        }

        public void Configure(string clientId, string clientSecret, string accessToken, bool autoConnect)
        {
            lock (_lock)
            {
                _clientId = (clientId ?? "").Trim();
                _clientSecret = (clientSecret ?? "").Trim();
                if (!string.IsNullOrEmpty(accessToken))
                {
                    _accessToken = accessToken.Trim();
                }
                else if (string.IsNullOrEmpty(_accessToken) && !string.IsNullOrEmpty(_tokenFilePath) && File.Exists(_tokenFilePath))
                {
                    try { _accessToken = File.ReadAllText(_tokenFilePath).Trim(); } catch { }
                }
            }

            if (autoConnect && !string.IsNullOrEmpty(_clientId))
            {
                Start();
            }
            else if (string.IsNullOrEmpty(_clientId))
            {
                Stop();
            }
        }

        public void Start()
        {
            lock (_lock)
            {
                if (string.IsNullOrEmpty(_clientId))
                {
                    _status = "unconfigured";
                    return;
                }
                if (_running)
                {
                    _reconnectRequested = true;
                    _error = "";
                    _status = "reconnecting";
                    CancelReadAndClosePipeUnsafe();
                    return;
                }
                _running = true;
                _error = "";
                _status = "connecting";
                _worker = new Thread(WorkerLoop);
                _worker.IsBackground = true;
                _worker.Start();
            }
        }

        public void Stop()
        {
            lock (_lock)
            {
                _running = false;
                _connected = false;
                _authenticated = false;
                _status = "disconnected";
                _members.Clear();
                _selfVideo = false;
                _selfStream = false;
                _channelId = "";
                _channelName = "";
                _subscribedChannelId = "";
                CancelReadAndClosePipeUnsafe();
            }
        }

        public DiscordRpcSnapshot GetSnapshot()
        {
            lock (_lock)
            {
                DiscordRpcSnapshot snap = new DiscordRpcSnapshot();
                snap.enabled = !string.IsNullOrEmpty(_clientId);
                snap.connected = _connected;
                snap.authenticated = _authenticated;
                snap.status = _status;
                snap.error = _error;
                snap.selfId = _selfId;
                snap.selfName = _selfName;
                snap.selfAvatar = _selfAvatar;
                snap.mute = _mute;
                snap.deaf = _deaf;
                bool sv = _selfVideo;
                bool ss = _selfStream;
                DiscordVoiceMember selfMember;
                if (!string.IsNullOrEmpty(_selfId) && _members.TryGetValue(_selfId, out selfMember))
                {
                    sv = selfMember.selfVideo;
                    ss = selfMember.selfStream;
                }
                snap.selfVideo = sv;
                snap.selfStream = ss;
                snap.channelId = _channelId;
                snap.channelName = _channelName;
                snap.guildId = _guildId;
                snap.guildName = _guildName;
                snap.participants = new List<DiscordVoiceMember>();
                foreach (DiscordVoiceMember m in _members.Values)
                {
                    DiscordVoiceMember copy = new DiscordVoiceMember();
                    copy.id = m.id;
                    copy.username = m.username;
                    copy.nick = m.nick;
                    copy.avatarUrl = m.avatarUrl;
                    copy.mute = m.mute;
                    copy.deaf = m.deaf;
                    copy.selfMute = m.selfMute;
                    copy.selfDeaf = m.selfDeaf;
                    copy.selfVideo = m.selfVideo;
                    copy.selfStream = m.selfStream;
                    copy.speaking = m.speaking;
                    snap.participants.Add(copy);
                }
                return snap;
            }
        }

        public bool SetVoiceSettings(bool? mute, bool? deaf)
        {
            lock (_lock)
            {
                if (!_authenticated || _pipe == null || !_pipe.IsConnected) return false;
                Dictionary<string, object> args = new Dictionary<string, object>();
                if (mute.HasValue) args["mute"] = mute.Value;
                if (deaf.HasValue) args["deaf"] = deaf.Value;
                SendCommandUnsafe("SET_VOICE_SETTINGS", args, null);
                return true;
            }
        }

        public bool LeaveVoiceChannel()
        {
            lock (_lock)
            {
                if (!_authenticated || _pipe == null || !_pipe.IsConnected) return false;
                Dictionary<string, object> args = new Dictionary<string, object>();
                args["channel_id"] = null;
                SendCommandUnsafe("SELECT_VOICE_CHANNEL", args, null);
                return true;
            }
        }

        private void CancelReadAndClosePipeUnsafe()
        {
            if (_readCts != null)
            {
                try { _readCts.Cancel(); } catch { }
            }
            ClosePipeUnsafe();
        }

        private void ClosePipeUnsafe()
        {
            if (_pipe != null)
            {
                try { _pipe.Dispose(); } catch { }
                _pipe = null;
            }
        }

        private string NextNonce()
        {
            return "n" + Interlocked.Increment(ref _nonceCounter).ToString();
        }

        private void SendFrameUnsafe(int op, object payload)
        {
            if (_pipe == null || !_pipe.IsConnected) return;
            string jsonStr = _json.Serialize(payload);
            byte[] data = Encoding.UTF8.GetBytes(jsonStr);
            byte[] header = new byte[8];
            Buffer.BlockCopy(BitConverter.GetBytes(op), 0, header, 0, 4);
            Buffer.BlockCopy(BitConverter.GetBytes(data.Length), 0, header, 4, 4);
            _pipe.Write(header, 0, 8);
            _pipe.Write(data, 0, data.Length);
            _pipe.Flush();
        }

        private void SendCommandUnsafe(string cmd, object args, string evt)
        {
            Dictionary<string, object> msg = new Dictionary<string, object>();
            msg["cmd"] = cmd;
            msg["args"] = args ?? new Dictionary<string, object>();
            if (!string.IsNullOrEmpty(evt)) msg["evt"] = evt;
            msg["nonce"] = NextNonce();
            SendFrameUnsafe(1, msg);
        }

        private bool ReadExact(Stream stream, byte[] buffer, int count, CancellationToken ct)
        {
            int offset = 0;
            while (offset < count)
            {
                if (ct.IsCancellationRequested) return false;
                int read;
                try
                {
                    System.Threading.Tasks.Task<int> t = stream.ReadAsync(buffer, offset, count - offset, ct);
                    t.Wait(ct);
                    read = t.Result;
                }
                catch
                {
                    return false;
                }
                if (read <= 0) return false;
                offset += read;
            }
            return true;
        }

        private void WorkerLoop()
        {
            while (_running)
            {
                _reconnectRequested = false;
                CancellationTokenSource cts = new CancellationTokenSource();
                lock (_lock)
                {
                    _readCts = cts;
                }
                try
                {
                    NamedPipeClientStream pipe = null;
                    for (int i = 0; i < 10 && _running && !_reconnectRequested; i++)
                    {
                        try
                        {
                            NamedPipeClientStream candidate = new NamedPipeClientStream(".", "discord-ipc-" + i, PipeDirection.InOut, PipeOptions.Asynchronous);
                            candidate.Connect(600);
                            pipe = candidate;
                            break;
                        }
                        catch
                        {
                        }
                    }

                    if (pipe == null)
                    {
                        lock (_lock)
                        {
                            _connected = false;
                            _authenticated = false;
                            _status = "waiting_for_discord";
                            _error = "Discord desktop app not detected on IPC pipe";
                        }
                        Thread.Sleep(3000);
                        continue;
                    }

                    lock (_lock)
                    {
                        _pipe = pipe;
                        _connected = true;
                        _authenticated = false;
                        _status = "handshaking";
                        _error = "";
                        Dictionary<string, object> hs = new Dictionary<string, object>();
                        hs["v"] = 1;
                        hs["client_id"] = _clientId;
                        SendFrameUnsafe(0, hs);
                    }

                    byte[] header = new byte[8];
                    while (_running && !_reconnectRequested && pipe.IsConnected)
                    {
                        if (!ReadExact(pipe, header, 8, cts.Token)) break;
                        int op = BitConverter.ToInt32(header, 0);
                        int len = BitConverter.ToInt32(header, 4);
                        if (len <= 0 || len > 8 * 1024 * 1024) break;

                        byte[] body = new byte[len];
                        if (!ReadExact(pipe, body, len, cts.Token)) break;
                        string jsonText = Encoding.UTF8.GetString(body);
                        HandleMessage(op, jsonText);
                    }
                }
                catch (Exception ex)
                {
                    lock (_lock)
                    {
                        if (!_reconnectRequested)
                        {
                            _error = ex.Message;
                        }
                    }
                }
                finally
                {
                    lock (_lock)
                    {
                        _connected = false;
                        _authenticated = false;
                        _selfVideo = false;
                        _selfStream = false;
                        _subscribedChannelId = "";
                        if (_readCts == cts) _readCts = null;
                        ClosePipeUnsafe();
                        if (_running && _status != "waiting_for_discord")
                        {
                            _status = "reconnecting";
                        }
                    }
                    try { cts.Dispose(); } catch { }
                }

                if (_running && !_reconnectRequested)
                {
                    Thread.Sleep(3000);
                }
            }
        }

        private string GetString(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return "";
            return d[key].ToString();
        }

        private bool GetBool(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return false;
            try { return Convert.ToBoolean(d[key]); } catch { return false; }
        }

        private Dictionary<string, object> GetDict(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key)) return null;
            return d[key] as Dictionary<string, object>;
        }

        private string BuildAvatarUrl(string userId, string avatarHash)
        {
            if (string.IsNullOrEmpty(userId)) return "";
            if (string.IsNullOrEmpty(avatarHash))
            {
                ulong idNum = 0;
                ulong.TryParse(userId, out idNum);
                ulong idx = (idNum >> 22) % 6;
                return "https://cdn.discordapp.com/embed/avatars/" + idx.ToString() + ".png";
            }
            string ext = avatarHash.StartsWith("a_") ? "gif" : "png";
            return "https://cdn.discordapp.com/avatars/" + userId + "/" + avatarHash + "." + ext + "?size=128";
        }

        private void HandleMessage(int op, string jsonText)
        {
            if (op == 2)
            {
                lock (_lock)
                {
                    _error = "Discord closed IPC connection";
                }
                return;
            }
            if (op == 3)
            {
                lock (_lock)
                {
                    SendFrameUnsafe(4, new Dictionary<string, object>());
                }
                return;
            }

            Dictionary<string, object> msg = _json.Deserialize<Dictionary<string, object>>(jsonText);
            if (msg == null) return;

            string cmd = GetString(msg, "cmd");
            string evt = GetString(msg, "evt");
            Dictionary<string, object> data = GetDict(msg, "data");

            if (evt == "ERROR")
            {
                string errMsg = GetString(data, "message");
                lock (_lock)
                {
                    _error = string.IsNullOrEmpty(errMsg) ? "Discord RPC error" : errMsg;
                    if (cmd == "AUTHENTICATE")
                    {
                        _accessToken = "";
                        RequestAuthorizeUnsafe();
                    }
                }
                return;
            }

            if (cmd == "DISPATCH" && evt == "READY")
            {
                lock (_lock)
                {
                    if (!string.IsNullOrEmpty(_accessToken))
                    {
                        _status = "authenticating";
                        Dictionary<string, object> args = new Dictionary<string, object>();
                        args["access_token"] = _accessToken;
                        SendCommandUnsafe("AUTHENTICATE", args, null);
                    }
                    else
                    {
                        RequestAuthorizeUnsafe();
                    }
                }
                return;
            }

            if (cmd == "AUTHORIZE")
            {
                string code = GetString(data, "code");
                if (!string.IsNullOrEmpty(code))
                {
                    ExchangeCodeAndAuthenticate(code);
                }
                return;
            }

            if (cmd == "AUTHENTICATE")
            {
                lock (_lock)
                {
                    _authenticated = true;
                    _status = "connected";
                    _error = "";
                    Dictionary<string, object> user = GetDict(data, "user");
                    if (user != null)
                    {
                        _selfId = GetString(user, "id");
                        string gn = GetString(user, "global_name");
                        _selfName = string.IsNullOrEmpty(gn) ? GetString(user, "username") : gn;
                        _selfAvatar = BuildAvatarUrl(_selfId, GetString(user, "avatar"));
                    }

                    SendCommandUnsafe("SUBSCRIBE", new Dictionary<string, object>(), "VOICE_SETTINGS_UPDATE");
                    SendCommandUnsafe("SUBSCRIBE", new Dictionary<string, object>(), "VOICE_CHANNEL_SELECT");
                    SendCommandUnsafe("GET_VOICE_SETTINGS", new Dictionary<string, object>(), null);
                    SendCommandUnsafe("GET_SELECTED_VOICE_CHANNEL", new Dictionary<string, object>(), null);
                }
                return;
            }

            if (cmd == "GET_VOICE_SETTINGS" || cmd == "SET_VOICE_SETTINGS" || evt == "VOICE_SETTINGS_UPDATE")
            {
                lock (_lock)
                {
                    if (data != null)
                    {
                        if (data.ContainsKey("mute")) _mute = GetBool(data, "mute");
                        if (data.ContainsKey("deaf")) _deaf = GetBool(data, "deaf");
                    }
                }
                return;
            }

            if (evt == "VOICE_CHANNEL_SELECT")
            {
                lock (_lock)
                {
                    string cid = GetString(data, "channel_id");
                    string gid = GetString(data, "guild_id");
                    _guildId = gid;
                    if (string.IsNullOrEmpty(cid))
                    {
                        UnsubscribeChannelUnsafe();
                        _channelId = "";
                        _channelName = "";
                        _guildName = "";
                        _selfVideo = false;
                        _selfStream = false;
                        _members.Clear();
                    }
                    else
                    {
                        SendCommandUnsafe("GET_SELECTED_VOICE_CHANNEL", new Dictionary<string, object>(), null);
                    }
                }
                return;
            }

            if (cmd == "GET_SELECTED_VOICE_CHANNEL")
            {
                lock (_lock)
                {
                    if (data == null || string.IsNullOrEmpty(GetString(data, "id")))
                    {
                        UnsubscribeChannelUnsafe();
                        _channelId = "";
                        _channelName = "";
                        _selfVideo = false;
                        _selfStream = false;
                        _members.Clear();
                        return;
                    }

                    string cid = GetString(data, "id");
                    _channelId = cid;
                    _channelName = GetString(data, "name");
                    _guildId = GetString(data, "guild_id");
                    _selfVideo = false;
                    _selfStream = false;
                    _members.Clear();

                    object vsObj;
                    if (data.TryGetValue("voice_states", out vsObj))
                    {
                        System.Collections.ArrayList arr = vsObj as System.Collections.ArrayList;
                        object[] objArr = vsObj as object[];
                        IEnumerable<object> items = arr != null ? (IEnumerable<object>)arr.ToArray() : (IEnumerable<object>)objArr;
                        if (items != null)
                        {
                            foreach (object item in items)
                            {
                                Dictionary<string, object> vs = item as Dictionary<string, object>;
                                if (vs != null) UpsertVoiceStateUnsafe(vs);
                            }
                        }
                    }

                    SubscribeChannelUnsafe(cid);
                }
                return;
            }

            if (evt == "VOICE_STATE_CREATE" || evt == "VOICE_STATE_UPDATE")
            {
                lock (_lock)
                {
                    if (data != null) UpsertVoiceStateUnsafe(data);
                }
                return;
            }

            if (evt == "VOICE_STATE_DELETE")
            {
                lock (_lock)
                {
                    Dictionary<string, object> user = GetDict(data, "user");
                    string uid = GetString(user, "id");
                    if (!string.IsNullOrEmpty(uid) && _members.ContainsKey(uid))
                    {
                        _members.Remove(uid);
                    }
                    if (!string.IsNullOrEmpty(_selfId) && string.Equals(uid, _selfId, StringComparison.Ordinal))
                    {
                        _selfVideo = false;
                        _selfStream = false;
                    }
                }
                return;
            }

            if (evt == "SPEAKING_START" || evt == "SPEAKING_STOP")
            {
                lock (_lock)
                {
                    string uid = GetString(data, "user_id");
                    DiscordVoiceMember m;
                    if (!string.IsNullOrEmpty(uid) && _members.TryGetValue(uid, out m))
                    {
                        m.speaking = (evt == "SPEAKING_START");
                    }
                }
            }
        }

        private void RequestAuthorizeUnsafe()
        {
            _status = "awaiting_discord_approval";
            Dictionary<string, object> args = new Dictionary<string, object>();
            args["client_id"] = _clientId;
            args["scopes"] = new string[] { "rpc", "rpc.voice.read", "rpc.voice.write" };
            SendCommandUnsafe("AUTHORIZE", args, null);
        }

        private void ExchangeCodeAndAuthenticate(string code)
        {
            string cid;
            string csec;
            lock (_lock)
            {
                cid = _clientId;
                csec = _clientSecret;
                _status = "exchanging_token";
            }

            if (string.IsNullOrEmpty(csec))
            {
                lock (_lock)
                {
                    _error = "Client Secret is required for Discord RPC OAuth2 token exchange.";
                    _status = "config_error";
                }
                return;
            }

            try
            {
                string postData = "client_id=" + Uri.EscapeDataString(cid)
                    + "&client_secret=" + Uri.EscapeDataString(csec)
                    + "&grant_type=authorization_code"
                    + "&code=" + Uri.EscapeDataString(code)
                    + "&redirect_uri=" + Uri.EscapeDataString("http://127.0.0.1");

                byte[] postBytes = Encoding.UTF8.GetBytes(postData);
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://discord.com/api/oauth2/token");
                req.Method = "POST";
                req.ContentType = "application/x-www-form-urlencoded";
                req.ContentLength = postBytes.Length;
                req.Timeout = 10000;

                using (Stream reqStream = req.GetRequestStream())
                {
                    reqStream.Write(postBytes, 0, postBytes.Length);
                }

                string respText;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
                {
                    respText = sr.ReadToEnd();
                }

                Dictionary<string, object> tokenObj = _json.Deserialize<Dictionary<string, object>>(respText);
                string token = GetString(tokenObj, "access_token");
                if (string.IsNullOrEmpty(token))
                {
                    throw new Exception("No access_token returned from Discord");
                }

                lock (_lock)
                {
                    _accessToken = token;
                    if (!string.IsNullOrEmpty(_tokenFilePath))
                    {
                        try { File.WriteAllText(_tokenFilePath, token); } catch { }
                    }
                    _status = "authenticating";
                    Dictionary<string, object> args = new Dictionary<string, object>();
                    args["access_token"] = _accessToken;
                    SendCommandUnsafe("AUTHENTICATE", args, null);
                }
            }
            catch (WebException wex)
            {
                string detail = wex.Message;
                try
                {
                    if (wex.Response != null)
                    {
                        using (StreamReader sr = new StreamReader(wex.Response.GetResponseStream()))
                        {
                            string body = sr.ReadToEnd();
                            if (!string.IsNullOrWhiteSpace(body)) detail = body;
                        }
                    }
                }
                catch { }
                lock (_lock)
                {
                    _error = "OAuth token exchange failed: " + detail;
                    _status = "auth_error";
                }
            }
            catch (Exception ex)
            {
                lock (_lock)
                {
                    _error = "OAuth token exchange failed: " + ex.Message;
                    _status = "auth_error";
                }
            }
        }

        private void UnsubscribeChannelUnsafe()
        {
            if (string.IsNullOrEmpty(_subscribedChannelId)) return;
            Dictionary<string, object> args = new Dictionary<string, object>();
            args["channel_id"] = _subscribedChannelId;
            string[] evts = new string[] { "VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP" };
            foreach (string e in evts)
            {
                try { SendCommandUnsafe("UNSUBSCRIBE", args, e); } catch { }
            }
            _subscribedChannelId = "";
        }

        private void SubscribeChannelUnsafe(string channelId)
        {
            if (string.IsNullOrEmpty(channelId) || _subscribedChannelId == channelId) return;
            UnsubscribeChannelUnsafe();
            Dictionary<string, object> args = new Dictionary<string, object>();
            args["channel_id"] = channelId;
            string[] evts = new string[] { "VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP" };
            foreach (string e in evts)
            {
                try { SendCommandUnsafe("SUBSCRIBE", args, e); } catch { }
            }
            _subscribedChannelId = channelId;
        }

        private void UpsertVoiceStateUnsafe(Dictionary<string, object> vs)
        {
            Dictionary<string, object> user = GetDict(vs, "user");
            if (user == null) return;
            string uid = GetString(user, "id");
            if (string.IsNullOrEmpty(uid)) return;

            DiscordVoiceMember m;
            if (!_members.TryGetValue(uid, out m))
            {
                m = new DiscordVoiceMember();
                m.id = uid;
                _members[uid] = m;
            }

            string gn = GetString(user, "global_name");
            m.username = string.IsNullOrEmpty(gn) ? GetString(user, "username") : gn;
            string nick = GetString(vs, "nick");
            m.nick = string.IsNullOrEmpty(nick) ? m.username : nick;
            m.avatarUrl = BuildAvatarUrl(uid, GetString(user, "avatar"));

            Dictionary<string, object> voiceState = GetDict(vs, "voice_state");
            if (voiceState != null)
            {
                m.mute = GetBool(voiceState, "mute");
                m.deaf = GetBool(voiceState, "deaf");
                m.selfMute = GetBool(voiceState, "self_mute");
                m.selfDeaf = GetBool(voiceState, "self_deaf");
                m.selfVideo = GetBool(voiceState, "self_video");
                m.selfStream = GetBool(voiceState, "self_stream");
            }
            if (!string.IsNullOrEmpty(_selfId) && string.Equals(uid, _selfId, StringComparison.Ordinal))
            {
                _selfVideo = m.selfVideo;
                _selfStream = m.selfStream;
            }
        }
    }
}
