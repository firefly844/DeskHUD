using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;

namespace XeneonHud
{
    public class MiniHttpRequest
    {
        public string Method;
        public string RawUrl;
        public string Path;
        public Dictionary<string, string> Query;
        public Dictionary<string, string> Headers;
        public byte[] BodyBytes;
        public string BodyText;
    }

    public class MiniHttpContext
    {
        public MiniHttpRequest Request;
        private readonly TcpClient _client;
        private readonly NetworkStream _stream;

        public MiniHttpContext(TcpClient client, NetworkStream stream, MiniHttpRequest req)
        {
            _client = client;
            _stream = stream;
            Request = req;
        }

        public void Send(int statusCode, byte[] body, string contentType, string cacheControl)
        {
            if (body == null) body = new byte[0];
            string reason = statusCode == 200 ? "OK"
                : statusCode == 204 ? "No Content"
                : statusCode == 400 ? "Bad Request"
                : statusCode == 404 ? "Not Found"
                : "Internal Server Error";

            StringBuilder sb = new StringBuilder();
            sb.AppendFormat("HTTP/1.1 {0} {1}\r\n", statusCode, reason);
            sb.AppendFormat("Content-Type: {0}\r\n", contentType ?? "application/octet-stream");
            sb.AppendFormat("Content-Length: {0}\r\n", body.Length);
            sb.AppendFormat("Cache-Control: {0}\r\n", cacheControl ?? "no-store");
            sb.Append("Referrer-Policy: strict-origin-when-cross-origin\r\n");
            sb.Append("Access-Control-Allow-Origin: *\r\n");
            sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            sb.Append("Access-Control-Allow-Headers: Content-Type\r\n");
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            try
            {
                _stream.Write(headerBytes, 0, headerBytes.Length);
                if (body.Length > 0)
                {
                    _stream.Write(body, 0, body.Length);
                }
                _stream.Flush();
            }
            catch
            {
            }
            finally
            {
                Close();
            }
        }

        public void Close()
        {
            try { _stream.Close(); } catch { }
            try { _client.Close(); } catch { }
        }
    }

    public class MiniHttpServer
    {
        private readonly TcpListener _listener;
        private volatile bool _running;

        public bool IsListening { get { return _running; } }

        public MiniHttpServer(string host, int port)
        {
            IPAddress ip = IPAddress.Parse(host);
            _listener = new TcpListener(ip, port);
        }

        public void Start()
        {
            _listener.Start();
            _running = true;
        }

        public void Stop()
        {
            _running = false;
            try { _listener.Stop(); } catch { }
        }

        public MiniHttpContext AcceptNext()
        {
            while (_running)
            {
                TcpClient client = null;
                try
                {
                    client = _listener.AcceptTcpClient();
                    client.ReceiveTimeout = 5000;
                    client.SendTimeout = 5000;
                    NetworkStream stream = client.GetStream();
                    MiniHttpRequest req = ParseRequest(stream);
                    if (req == null)
                    {
                        try { stream.Close(); } catch { }
                        try { client.Close(); } catch { }
                        continue;
                    }
                    return new MiniHttpContext(client, stream, req);
                }
                catch
                {
                    if (client != null)
                    {
                        try { client.Close(); } catch { }
                    }
                    if (!_running) return null;
                }
            }
            return null;
        }

        private MiniHttpRequest ParseRequest(NetworkStream stream)
        {
            MemoryStream ms = new MemoryStream();
            byte[] buf = new byte[4096];
            int headerEnd = -1;

            while (ms.Length < 65536)
            {
                int read = stream.Read(buf, 0, buf.Length);
                if (read <= 0) break;
                ms.Write(buf, 0, read);
                headerEnd = FindHeaderEnd(ms.GetBuffer(), (int)ms.Length);
                if (headerEnd >= 0) break;
            }

            if (headerEnd < 0) return null;

            byte[] all = ms.ToArray();
            string headerText = Encoding.ASCII.GetString(all, 0, headerEnd);
            string[] lines = headerText.Split(new string[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length == 0) return null;

            string[] reqLine = lines[0].Split(' ');
            if (reqLine.Length < 2) return null;

            MiniHttpRequest req = new MiniHttpRequest();
            req.Method = reqLine[0].ToUpperInvariant();
            req.RawUrl = reqLine[1];
            req.Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            req.Query = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            int qIdx = req.RawUrl.IndexOf('?');
            if (qIdx >= 0)
            {
                req.Path = Uri.UnescapeDataString(req.RawUrl.Substring(0, qIdx));
                string qStr = req.RawUrl.Substring(qIdx + 1);
                string[] pairs = qStr.Split('&');
                foreach (string pair in pairs)
                {
                    if (string.IsNullOrEmpty(pair)) continue;
                    int eq = pair.IndexOf('=');
                    if (eq >= 0)
                    {
                        string k = Uri.UnescapeDataString(pair.Substring(0, eq));
                        string v = Uri.UnescapeDataString(pair.Substring(eq + 1).Replace('+', ' '));
                        req.Query[k] = v;
                    }
                    else
                    {
                        req.Query[Uri.UnescapeDataString(pair)] = "";
                    }
                }
            }
            else
            {
                req.Path = Uri.UnescapeDataString(req.RawUrl);
            }

            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0)
                {
                    string k = lines[i].Substring(0, colon).Trim();
                    string v = lines[i].Substring(colon + 1).Trim();
                    req.Headers[k] = v;
                }
            }

            int contentLength = 0;
            string clStr;
            if (req.Headers.TryGetValue("Content-Length", out clStr))
            {
                int.TryParse(clStr, out contentLength);
            }

            int bodyStart = headerEnd + 4;
            int alreadyHave = all.Length - bodyStart;
            if (contentLength > 0 && contentLength <= 2 * 1024 * 1024)
            {
                byte[] body = new byte[contentLength];
                int copied = Math.Min(alreadyHave, contentLength);
                if (copied > 0)
                {
                    Buffer.BlockCopy(all, bodyStart, body, 0, copied);
                }
                int offset = copied;
                while (offset < contentLength)
                {
                    int r = stream.Read(body, offset, contentLength - offset);
                    if (r <= 0) break;
                    offset += r;
                }
                req.BodyBytes = body;
                req.BodyText = Encoding.UTF8.GetString(body, 0, offset);
            }
            else
            {
                req.BodyBytes = new byte[0];
                req.BodyText = "";
            }

            return req;
        }

        private int FindHeaderEnd(byte[] data, int length)
        {
            for (int i = 0; i <= length - 4; i++)
            {
                if (data[i] == 13 && data[i + 1] == 10 && data[i + 2] == 13 && data[i + 3] == 10)
                {
                    return i;
                }
            }
            return -1;
        }
    }
}
