using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace XeneonHud
{
    public class EndpointAudioInfo
    {
        public int Volume;
        public bool Muted;
        public float Peak;
        public bool Ok;
        public string Error;
    }

    public class AppAudioSessionInfo
    {
        public string ProcessName;
        public string DisplayName;
        public int Pid;
        public int Volume;
        public bool Muted;
        public float Peak;
    }

    public static class AudioBridge
    {
        private const int CLSCTX_ALL = 23;

        private enum EDataFlow
        {
            eRender = 0,
            eCapture = 1,
            eAll = 2
        }

        private enum ERole
        {
            eConsole = 0,
            eMultimedia = 1,
            eCommunications = 2
        }

        [ComImport]
        [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumerator
        {
        }

        [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            int NotImpl1();
            [PreserveSig]
            int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice ppDevice);
        }

        [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            [PreserveSig]
            int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioEndpointVolume
        {
            int RegisterControlChangeNotify(IntPtr pNotify);
            int UnregisterControlChangeNotify(IntPtr pNotify);
            int GetChannelCount(out int pnChannelCount);
            int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
            int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
            int GetMasterVolumeLevel(out float pfLevelDB);
            int GetMasterVolumeLevelScalar(out float pfLevel);
            int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
            int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
            int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
            int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
            int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
            int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioMeterInformation
        {
            [PreserveSig]
            int GetPeakValue(out float pfPeak);
        }

        [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionManager2
        {
            int NotImpl1();
            int NotImpl2();
            [PreserveSig]
            int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
        }

        [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionEnumerator
        {
            [PreserveSig]
            int GetCount(out int SessionCount);
            [PreserveSig]
            int GetSession(int SessionCount, out IAudioSessionControl2 Session);
        }

        [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionControl2
        {
            // IAudioSessionControl methods
            [PreserveSig]
            int GetState(out int pRetVal);
            [PreserveSig]
            int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig]
            int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig]
            int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig]
            int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig]
            int GetGroupingParam(out Guid pRetVal);
            [PreserveSig]
            int SetGroupingParam(ref Guid Override, ref Guid EventContext);
            [PreserveSig]
            int RegisterAudioSessionNotification(IntPtr NewNotifications);
            [PreserveSig]
            int UnregisterAudioSessionNotification(IntPtr NewNotifications);
            // IAudioSessionControl2 methods
            [PreserveSig]
            int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig]
            int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig]
            int GetProcessId(out uint pRetVal);
            [PreserveSig]
            int IsSystemSoundsSession();
            [PreserveSig]
            int SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool optOut);
        }

        [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISimpleAudioVolume
        {
            [PreserveSig]
            int SetMasterVolume(float fLevel, ref Guid EventContext);
            [PreserveSig]
            int GetMasterVolume(out float pfLevel);
            [PreserveSig]
            int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid EventContext);
            [PreserveSig]
            int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        [DllImport("user32.dll")]
        private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const int SW_RESTORE = 9;

        private static IMMDevice GetDefaultDevice(EDataFlow flow, ERole role)
        {
            IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
            try
            {
                IMMDevice device;
                int hr = enumerator.GetDefaultAudioEndpoint(flow, role, out device);
                if (hr != 0 || device == null) return null;
                return device;
            }
            finally
            {
                Marshal.ReleaseComObject(enumerator);
            }
        }

        private static EndpointAudioInfo GetEndpointAudio(EDataFlow flow, ERole role)
        {
            EndpointAudioInfo info = new EndpointAudioInfo();
            IMMDevice device = null;
            object volObj = null;
            object meterObj = null;
            try
            {
                device = GetDefaultDevice(flow, role);
                if (device == null)
                {
                    info.Ok = false;
                    info.Error = "No default audio device";
                    return info;
                }

                Guid iidVol = typeof(IAudioEndpointVolume).GUID;
                int hr = device.Activate(ref iidVol, CLSCTX_ALL, IntPtr.Zero, out volObj);
                if (hr == 0 && volObj != null)
                {
                    IAudioEndpointVolume epVol = (IAudioEndpointVolume)volObj;
                    float level;
                    bool muted;
                    epVol.GetMasterVolumeLevelScalar(out level);
                    epVol.GetMute(out muted);
                    info.Volume = (int)Math.Round(level * 100.0f);
                    info.Muted = muted;
                    info.Ok = true;
                }

                Guid iidMeter = typeof(IAudioMeterInformation).GUID;
                if (device.Activate(ref iidMeter, CLSCTX_ALL, IntPtr.Zero, out meterObj) == 0 && meterObj != null)
                {
                    IAudioMeterInformation meter = (IAudioMeterInformation)meterObj;
                    float peak;
                    if (meter.GetPeakValue(out peak) == 0)
                    {
                        info.Peak = peak;
                    }
                }
            }
            catch (Exception ex)
            {
                info.Ok = false;
                info.Error = ex.Message;
            }
            finally
            {
                if (meterObj != null) Marshal.ReleaseComObject(meterObj);
                if (volObj != null) Marshal.ReleaseComObject(volObj);
                if (device != null) Marshal.ReleaseComObject(device);
            }
            return info;
        }

        private static bool SetEndpointAudio(EDataFlow flow, ERole role, int? volume, bool? muted)
        {
            IMMDevice device = null;
            object volObj = null;
            try
            {
                device = GetDefaultDevice(flow, role);
                if (device == null) return false;
                Guid iidVol = typeof(IAudioEndpointVolume).GUID;
                if (device.Activate(ref iidVol, CLSCTX_ALL, IntPtr.Zero, out volObj) != 0 || volObj == null) return false;
                IAudioEndpointVolume epVol = (IAudioEndpointVolume)volObj;
                Guid ctx = Guid.Empty;
                if (volume.HasValue)
                {
                    float scalar = Math.Max(0, Math.Min(100, volume.Value)) / 100.0f;
                    epVol.SetMasterVolumeLevelScalar(scalar, ref ctx);
                }
                if (muted.HasValue)
                {
                    epVol.SetMute(muted.Value, ref ctx);
                }
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (volObj != null) Marshal.ReleaseComObject(volObj);
                if (device != null) Marshal.ReleaseComObject(device);
            }
        }

        public static EndpointAudioInfo GetMasterAudio()
        {
            return GetEndpointAudio(EDataFlow.eRender, ERole.eMultimedia);
        }

        public static bool SetMasterAudio(int? volume, bool? muted)
        {
            return SetEndpointAudio(EDataFlow.eRender, ERole.eMultimedia, volume, muted);
        }

        public static EndpointAudioInfo GetMicAudio()
        {
            EndpointAudioInfo info = GetEndpointAudio(EDataFlow.eCapture, ERole.eCommunications);
            if (!info.Ok)
            {
                info = GetEndpointAudio(EDataFlow.eCapture, ERole.eConsole);
            }
            return info;
        }

        public static bool SetMicAudio(int? volume, bool? muted)
        {
            bool ok = SetEndpointAudio(EDataFlow.eCapture, ERole.eCommunications, volume, muted);
            if (!ok)
            {
                ok = SetEndpointAudio(EDataFlow.eCapture, ERole.eConsole, volume, muted);
            }
            return ok;
        }

        public static List<AppAudioSessionInfo> GetAppSessions()
        {
            List<AppAudioSessionInfo> result = new List<AppAudioSessionInfo>();
            Dictionary<string, AppAudioSessionInfo> byProc = new Dictionary<string, AppAudioSessionInfo>(StringComparer.OrdinalIgnoreCase);

            IMMDevice device = null;
            object mgrObj = null;
            IAudioSessionEnumerator enumerator = null;
            try
            {
                device = GetDefaultDevice(EDataFlow.eRender, ERole.eMultimedia);
                if (device == null) return result;
                Guid iidMgr = typeof(IAudioSessionManager2).GUID;
                if (device.Activate(ref iidMgr, CLSCTX_ALL, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null) return result;
                IAudioSessionManager2 mgr = (IAudioSessionManager2)mgrObj;
                if (mgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return result;

                int count;
                enumerator.GetCount(out count);
                for (int i = 0; i < count; i++)
                {
                    IAudioSessionControl2 ctl = null;
                    try
                    {
                        if (enumerator.GetSession(i, out ctl) != 0 || ctl == null) continue;
                        if (ctl.IsSystemSoundsSession() == 0) continue;

                        uint pid;
                        ctl.GetProcessId(out pid);
                        if (pid == 0) continue;

                        string procName = "";
                        try
                        {
                            using (Process p = Process.GetProcessById((int)pid))
                            {
                                procName = p.ProcessName;
                            }
                        }
                        catch
                        {
                            continue;
                        }

                        if (string.IsNullOrEmpty(procName)) continue;

                        string dispName = "";
                        try { ctl.GetDisplayName(out dispName); } catch { }

                        ISimpleAudioVolume simpleVol = ctl as ISimpleAudioVolume;
                        if (simpleVol == null) continue;

                        float level = 1.0f;
                        bool muted = false;
                        simpleVol.GetMasterVolume(out level);
                        simpleVol.GetMute(out muted);

                        float peak = 0.0f;
                        IAudioMeterInformation meter = ctl as IAudioMeterInformation;
                        if (meter != null)
                        {
                            try { meter.GetPeakValue(out peak); } catch { }
                        }

                        AppAudioSessionInfo existing;
                        if (byProc.TryGetValue(procName, out existing))
                        {
                            if (peak > existing.Peak) existing.Peak = peak;
                        }
                        else
                        {
                            AppAudioSessionInfo info = new AppAudioSessionInfo();
                            info.ProcessName = procName;
                            info.DisplayName = string.IsNullOrEmpty(dispName) ? procName : dispName;
                            info.Pid = (int)pid;
                            info.Volume = (int)Math.Round(level * 100.0f);
                            info.Muted = muted;
                            info.Peak = peak;
                            byProc[procName] = info;
                            result.Add(info);
                        }
                    }
                    catch
                    {
                    }
                    finally
                    {
                        if (ctl != null) Marshal.ReleaseComObject(ctl);
                    }
                }
            }
            catch
            {
            }
            finally
            {
                if (enumerator != null) Marshal.ReleaseComObject(enumerator);
                if (mgrObj != null) Marshal.ReleaseComObject(mgrObj);
                if (device != null) Marshal.ReleaseComObject(device);
            }

            return result;
        }

        public static bool SetAppAudio(string processName, int? volume, bool? muted)
        {
            if (string.IsNullOrEmpty(processName)) return false;
            bool updated = false;
            IMMDevice device = null;
            object mgrObj = null;
            IAudioSessionEnumerator enumerator = null;
            try
            {
                device = GetDefaultDevice(EDataFlow.eRender, ERole.eMultimedia);
                if (device == null) return false;
                Guid iidMgr = typeof(IAudioSessionManager2).GUID;
                if (device.Activate(ref iidMgr, CLSCTX_ALL, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null) return false;
                IAudioSessionManager2 mgr = (IAudioSessionManager2)mgrObj;
                if (mgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return false;

                int count;
                enumerator.GetCount(out count);
                Guid ctx = Guid.Empty;
                for (int i = 0; i < count; i++)
                {
                    IAudioSessionControl2 ctl = null;
                    try
                    {
                        if (enumerator.GetSession(i, out ctl) != 0 || ctl == null) continue;
                        uint pid;
                        ctl.GetProcessId(out pid);
                        if (pid == 0) continue;

                        string procName = "";
                        try
                        {
                            using (Process p = Process.GetProcessById((int)pid))
                            {
                                procName = p.ProcessName;
                            }
                        }
                        catch
                        {
                            continue;
                        }

                        if (!string.Equals(procName, processName, StringComparison.OrdinalIgnoreCase)) continue;

                        ISimpleAudioVolume simpleVol = ctl as ISimpleAudioVolume;
                        if (simpleVol == null) continue;

                        if (volume.HasValue)
                        {
                            float scalar = Math.Max(0, Math.Min(100, volume.Value)) / 100.0f;
                            simpleVol.SetMasterVolume(scalar, ref ctx);
                            updated = true;
                        }
                        if (muted.HasValue)
                        {
                            simpleVol.SetMute(muted.Value, ref ctx);
                            updated = true;
                        }
                    }
                    catch
                    {
                    }
                    finally
                    {
                        if (ctl != null) Marshal.ReleaseComObject(ctl);
                    }
                }
            }
            catch
            {
            }
            finally
            {
                if (enumerator != null) Marshal.ReleaseComObject(enumerator);
                if (mgrObj != null) Marshal.ReleaseComObject(mgrObj);
                if (device != null) Marshal.ReleaseComObject(device);
            }
            return updated;
        }

        public static void SendMediaKey(string action)
        {
            byte vk = 0;
            if (action == "playpause") vk = 0xB3;
            else if (action == "next") vk = 0xB0;
            else if (action == "prev") vk = 0xB1;
            else if (action == "stop") vk = 0xB2;
            if (vk == 0) return;

            keybd_event(vk, 0, 0, UIntPtr.Zero);
            keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        }

        public static bool FocusProcessWindow(string[] names)
        {
            if (names == null) return false;
            foreach (string name in names)
            {
                Process[] procs = Process.GetProcessesByName(name);
                foreach (Process p in procs)
                {
                    try
                    {
                        if (p.MainWindowHandle != IntPtr.Zero)
                        {
                            if (IsIconic(p.MainWindowHandle))
                            {
                                ShowWindow(p.MainWindowHandle, SW_RESTORE);
                            }
                            SetForegroundWindow(p.MainWindowHandle);
                            return true;
                        }
                    }
                    catch
                    {
                    }
                }
            }
            return false;
        }
    }
}
