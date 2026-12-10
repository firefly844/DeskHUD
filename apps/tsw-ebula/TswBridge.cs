using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace XeneonHud
{
    public class TswTrackEvent
    {
        public string kind;            // station | speed | signal | gradient | marker
        public double distanceM;       // distance ahead in meters
        public double km;              // estimated route km
        public string label;           // display name (e.g. "München Hbf", "80", "Hp0", "Lf6")
        public string detail;          // extra note (e.g. "Gl. 14", "Vr0 Halt erw.", "+12.5‰")
        public double speedKmh;        // for speed events
        public string aspect;          // red | yellow | green | double_yellow | white | none
        public double gradientPermille;
        public string schedTime;       // optional arrival/departure HH:MM
        public double platformLengthM; // optional platform length in meters (from DriverAid.TrackData)
    }

    public class TswGpsSample
    {
        public long seq;
        public long tsMs;
        public double lat;
        public double lon;
        public double heading;
        public double speedKmh;
        public double odometerKm;
        public double speedLimitKmh;
        public bool lzbActive;
        public double nearestSignalDistM;
    }

    public class TswFormationVehicleInfo
    {
        public string vehicleClass;
        public double lengthM;
        public int axleCount;
        public double cargoMassT;
        public bool hasCargoApi;
        public bool isCargoEmpty;
        public double cargoLoad;
    }

    public class TswSnapshot
    {
        public bool enabled;
        public bool gameRunning;
        public string gameProcess;
        public bool apiConnected;
        public bool inCab;
        public bool freecamActive;
        public string status;          // idle | game_not_running | httpapi_disabled | key_missing | in_menu | connected
        public string error;
        public string apiKeySource;
        public string gameVersion;

        public double speedKmh;
        public double speedLimitKmh;
        public double trainMaxSpeedKmh;
        public double nextSpeedLimitKmh;
        public double nextSpeedLimitDistM;
        public double gradientPermille;
        public double powerPct;
        public double brakePct;
        public double tractiveEffortPct; // signed -100..+100 (Zugkraft / E-Bremse)
        public int reverser;           // -1 R, 0 N, 1 V
        public double brakePipeBar;
        public bool isSlipping;

        public bool pzbActive;
        public double pzbMonitoringSpeedKmh;
        public int pzbProgramMode;
        public int pzbTargetSpeedKmh;
        public string pzbInfluenceLabel;
        public bool pzb1000Hz;
        public bool pzb500Hz;
        public bool pzbRestricted;
        public bool pzbBefehl40;
        public bool pzbEmergency;
        public string pzbVariant;      // "" | "PZB90" | "I60" | "I60R"
        public bool indusiActive;
        public bool indusiBlueLight;
        public bool indusiYellowLight;
        public bool indusiYellowFlashing;
        public bool indusiVigilanceTimer;
        public int indusi1000SpeedKmh;
        public int indusi500SpeedKmh;
        public bool lzbActive;
        public bool lzbHasLiveState;
        public bool lzbShowDistBar;
        public bool lzbTargetActive;
        public double lzbMaxSpeedKmh;
        public double lzbTargetSpeedKmh;
        public double lzbTargetDistM;
        public int lzbOverspeedState;
        public bool lzbHasOverspeedEp;
        public int lzbEndeState;
        public bool etcsActive;
        public bool sifaActive;
        public bool autoSifaEnabled;
        public int autoSifaPressCount;
        public string autoSifaStatus;
        public bool afbActive;
        public bool gntEnabled;
        public bool gntActive;
        public bool gntOnBrakeCurve;
        public double gntPermittedSpeedKmh;
        public bool neitecActive;
        public double afbTargetKmh;
        public double afbPreselectKmh;
        public bool doorsOpen;

        public string simTime;         // HH:MM:SS
        public string simTimeIso;
        public double lat;
        public double lon;
        public double heading;
        public double odometerKm;
        public double gpsHz;
        public double gpsTickMs;
        public long gpsSeq;
        public int gpsBufferedCount;

        public string locoName;
        public string routeName;
        public string serviceName;
        public int objectiveCount;
        public int objectiveCurrent;
        public string objectiveCompleted;
        public double formationLengthM;
        public double formationMassT;
        public double formationMaxSpeedKmh;
        public double formationCargoMassT;
        public List<string> formationVehicles;
        public List<TswFormationVehicleInfo> formationVehicleDetails;
        public List<string> formationEndpoints;
        public string nextSignalAspect;
        public string nextSignalLabel;
        public double nextSignalDistM;

        public List<TswTrackEvent> events;
        public List<double> signalDistsM;
        public List<string> discoveredNodes;
        public List<string> trackDataKeys;
        public Dictionary<string, string> boundEndpoints;
        public List<string> pisNodes;
        public string driverAidSample;
        public string stationsSample;
        public string markersSample;
        public long lastUpdateMs;
    }

    public class TswBridge
    {
        private readonly object _lock = new object();
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private Thread _worker;
        private volatile bool _running;

        private string _host = "127.0.0.1";
        private int _port = 31270;
        private string _manualApiKey = "";
        private string _resolvedApiKey = "";
        private string _apiKeySource = "";
        private DateTime _apiKeyMtimeUtc = DateTime.MinValue;

        private bool _gameRunning;
        private string _gameProcess = "";
        private bool _apiConnected;
        private bool _inCab;
        private bool _freecamActive;
        private string _status = "game_not_running";
        private string _error = "";
        private string _gameVersion = "";

        private double _speedKmh;
        private double _speedLimitKmh;
        private double _formationMaxSpeedKmh;
        private double _locoClassVmaxKmh;
        private double _nextSpeedLimitKmh;
        private double _nextSpeedLimitDistM = -1;
        private double _gradientPermille;
        private double _powerPct;
        private double _brakePct;
        private double _tractiveEffortPct;
        private int _reverser;
        private double _brakePipeBar = 5.0;
        private bool _isSlipping;

        private bool _pzbActive = false;
        private double _pzbMonitoringSpeedKmh = 0.0;
        private int _pzbProgramMode = 3; // 3=O, 2=M, 1=U
        private int _pzbTargetSpeedKmh = -1;
        private string _pzbInfluenceLabel = "";
        private bool _pzb1000Hz = false;
        private bool _pzb500Hz = false;
        private bool _pzbRestricted = false;
        private bool _pzbBefehl40 = false;
        private bool _pzbEmergency = false;
        private string _pzbVariant = "";
        private bool _indusiActive = false;
        private bool _indusiBlueLight = false;
        private bool _indusiYellowLight = false;
        private bool _indusiYellowFlashing = false;
        private bool _indusiVigilanceTimer = false;
        private bool _indusiOpActive = false;
        private int _indusi1000SpeedKmh = 0;
        private int _indusi500SpeedKmh = 0;
        private bool _indusi500Active = false;
        private bool _indusiRestricted = false;
        private bool _indusiEmergency = false;
        private bool _indusiBefehl = false;
        private bool _indusiInitDone = false;
        private bool _lzbActive = false;
        private bool _lzbHasLiveState = false;
        private bool _lzbShowDistBar = false;
        private bool _lzbTargetActive = false;
        private double _lzbMaxSpeedKmh = 0.0;
        private double _lzbTargetSpeedKmh = -1.0;
        private double _lzbTargetDistM = -1.0;
        private int _lzbOverspeedState = 0;
        private int _lzbEndeState = 0;
        private bool _etcsActive = false;
        private bool _sifaActive = false;
        private bool _sifaEpIsGenericHud = false;
        private bool _sifaGenericConfirmed = false;
        private bool _pzbMaxSpdIsKmh = false;
        private string _lastCabSignature = "";
        private bool _autoSifaEnabled = false;
        private int _autoSifaPressCount = 0;
        private string _autoSifaStatus = "aus";
        private DateTime _lastAutoSifaUtc = DateTime.MinValue;
        private DateTime _lastProcCheckUtc = DateTime.MinValue;
        private int _pollTick = 0;
        private bool _wasConnected = false;
        private bool _afbActive = false;
        private bool _gntEnabled = false;
        private bool _gntActive = false;
        private bool _gntOnBrakeCurve = false;
        private double _gntPermittedSpeedKmh = 0.0;
        private bool _neitecActive = false;
        private double _afbTargetKmh = 0.0;
        private double _afbPreselectKmh = -1.0;
        private double _afbLeverLast1 = -1.0;
        private double _afbLeverLast2 = -1.0;
        private int _afbLeverActiveSlot = 0;
        private bool _afbLever1Invalid = false;
        private bool _afbLever2Invalid = false;
        private bool _afbLeverEverNonZero = false;
        private bool _doorsOpen = false;

        private string _simTime = "";
        private string _simTimeIso = "";
        private double _lat;
        private double _lon;
        private double _heading;
        private double _odometerKm = 0.0;
        private DateTime _lastOdoTickUtc = DateTime.UtcNow;
        private DateTime _lastFullTickUtc = DateTime.MinValue;
        private double _avgFastTickMs = 10.0;
        private double _gpsHz = 0.0;
        private Queue<long> _gpsSampleTimestamps = new Queue<long>();
        private List<TswGpsSample> _gpsRing = new List<TswGpsSample>();
        private long _gpsSeqCounter = 0;
        private double _lastRecLat = 0.0;
        private double _lastRecLon = 0.0;
        private double _lastRecHeading = 0.0;
        private long _lastRecTsMs = 0;
        private double _lastValidLat = 0.0;
        private double _lastValidLon = 0.0;
        private double _lastValidOdoKm = 0.0;
        private double _lastValidSpeedKmh = 0.0;
        private long _lastValidTsMs = 0;
        private double _prevRawLat = 0.0;
        private double _prevRawLon = 0.0;
        private double _prevRawOdoKm = 0.0;
        private long _prevRawTsMs = 0;
        private int _freecamStableTicks = 0;

        private string _locoName = "";
        private string _routeName = "";
        private string _serviceName = "";
        private int _objectiveCount = 0;
        private int _objectiveCurrent = -1;
        private string _objectiveCompleted = "";
        private DateTime _lastObjectivePollUtc = DateTime.MinValue;
        private double _formationLengthM = 0.0;
        private double _formationMassT = 0.0;
        private double _discoveredFormationMaxSpeedKmh = 0.0;
        private double _formationCargoMassT = 0.0;
        private List<string> _formationVehicles = new List<string>();
        private List<TswFormationVehicleInfo> _formationVehicleDetails = new List<TswFormationVehicleInfo>();
        private List<string> _formationEndpoints = new List<string>();
        private string _nextSignalAspect = "none";
        private string _nextSignalLabel = "";
        private double _nextSignalDistM = -1;

        private List<TswTrackEvent> _events = new List<TswTrackEvent>();
        private List<double> _signalDistsM = new List<double>();
        private List<string> _discoveredNodes = new List<string>();
        private List<string> _trackDataKeys = new List<string>();
        private Dictionary<string, string> _boundEndpoints = new Dictionary<string, string>();
        private List<string> _pisNodes = new List<string>();
        private string _driverAidSample = "";
        private string _stationsSample = "";
        private string _markersSample = "";
        private long _lastUpdateMs;

        // Discovered endpoint paths (supports TSW 5 / 6 / 7 variations)
        private string _epTrackData = "";
        private string _epDriverAidData = "";
        private string _epPlayerInfo = "";
        private string _epTimeOfDay = "";
        private string _epSpeed = "";
        private string _epSpeedLimit = "";
        private string _epGradient = "";
        private string _epPower = "";
        private string _epTractive = "";
        private string _epBrake = "";
        private string _epReverser = "";
        private string _epBrakePipe = "";
        private string _epSlipping = "";
        private string _epPzb = "";
        private string _epPzbEnabled = "";
        private string _epPzbMaxSpd = "";
        private string _epPzbMode = "";
        private string _epPzbInfluence = "";
        private string _epPzb1000 = "";
        private string _epPzb500 = "";
        private string _epPzbRestr = "";
        private string _epPzbBef40 = "";
        private string _epPzbEmerg = "";
        private string _epIndusiActive = "";
        private string _epIndusiMode = "";
        private string _epIndusiBlueLight = "";
        private string _epIndusiYellowLight = "";
        private string _epIndusiYellowFlash = "";
        private string _epIndusiOpActive = "";
        private string _epIndusiVigilance = "";
        private string _epIndusiEmerg = "";
        private string _epIndusiBrakeVented = "";
        private string _epIndusiBefehl = "";
        private string _epIndusi1000Speed = "";
        private string _epIndusi500Speed = "";
        private string _epIndusi500Active = "";
        private string _epIndusiRestricted = "";
        private string _epLzb = "";
        private string _epLzbMaxSpd = "";
        private string _epLzbTargetSpd = "";
        private string _epLzbTargetDist = "";
        private string _epLzbShowBar = "";
        private string _epLzbTargetActive = "";
        private string _epLzbOverspeed = "";
        private string _epLzbEnde = "";
        private string _epEtcs = "";
        private string _epSifa = "";
        private string _epSifaEnabled = "";
        private string _epSifaPedal = "";
        private string _epSifaPedalAlt = "";
        private string _epAfb = "";
        private string _epAfbTarget = "";
        private string _epAfbLever = "";
        private string _epAfbLeverAlt = "";
        private string _epGntEnabled = "";
        private string _epGnt = "";
        private string _epGntPermSpd = "";
        private string _epGntBrakeCurve = "";
        private string _epNeitec = "";
        private string _epDoors = "";
        private DateTime _lastDiscoveryUtc = DateTime.MinValue;

        public TswBridge()
        {
            _json.MaxJsonLength = 8 * 1024 * 1024;
        }

        public void Configure(string host, int port, string manualApiKey, bool enabled)
        {
            lock (_lock)
            {
                if (!string.IsNullOrWhiteSpace(host)) _host = host.Trim();
                if (port > 0 && port <= 65535) _port = port;
                _manualApiKey = (manualApiKey ?? "").Trim();
                _lastDiscoveryUtc = DateTime.MinValue;
            }

            if (enabled) Start();
            else Stop();
        }

        public void SetAutoSifa(bool enabled)
        {
            lock (_lock)
            {
                _autoSifaEnabled = enabled;
                if (!enabled) _autoSifaStatus = "aus";
                else _autoSifaStatus = string.IsNullOrEmpty(_epSifaPedal) ? "suche Pedal" : "bereit";
            }
        }

        public void AdjustOdometer(double deltaKm, double? setExactKm)
        {
            lock (_lock)
            {
                if (setExactKm.HasValue) _odometerKm = Math.Max(0.0, setExactKm.Value);
                else _odometerKm = Math.Max(0.0, _odometerKm + deltaKm);
            }
        }

        public void Start()
        {
            lock (_lock)
            {
                if (_running) return;
                _running = true;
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
                _apiConnected = false;
                _inCab = false;
                _freecamActive = false;
                _lastValidTsMs = 0;
                _prevRawTsMs = 0;
                _freecamStableTicks = 0;
                ClearIndusiStateLocked(true);
                _status = "idle";
            }
        }

        private void ClearIndusiStateLocked(bool clearEndpoints)
        {
            bool wasIndusi = (_pzbVariant == "I60" || _pzbVariant == "I60R");
            _indusiActive = false;
            _indusiBlueLight = false;
            _indusiYellowLight = false;
            _indusiYellowFlashing = false;
            _indusiVigilanceTimer = false;
            _indusiOpActive = false;
            _indusi1000SpeedKmh = 0;
            _indusi500SpeedKmh = 0;
            _indusi500Active = false;
            _indusiRestricted = false;
            _indusiEmergency = false;
            _indusiBefehl = false;
            _indusiInitDone = false;
            if (clearEndpoints)
            {
                _pzbVariant = "";
                _epIndusiActive = "";
                _epIndusiMode = "";
                _epIndusiBlueLight = "";
                _epIndusiYellowLight = "";
                _epIndusiYellowFlash = "";
                _epIndusiOpActive = "";
                _epIndusiVigilance = "";
                _epIndusiEmerg = "";
                _epIndusiBrakeVented = "";
                _epIndusiBefehl = "";
                _epIndusi1000Speed = "";
                _epIndusi500Speed = "";
                _epIndusi500Active = "";
                _epIndusiRestricted = "";
                if (wasIndusi)
                {
                    _pzbActive = false;
                    _pzbMonitoringSpeedKmh = 0.0;
                    _pzbTargetSpeedKmh = -1;
                    _pzbInfluenceLabel = "";
                    _pzb1000Hz = false;
                    _pzb500Hz = false;
                    _pzbRestricted = false;
                    _pzbBefehl40 = false;
                    _pzbEmergency = false;
                }
            }
        }

        public TswSnapshot GetSnapshot()
        {
            lock (_lock)
            {
                TswSnapshot s = new TswSnapshot();
                s.enabled = _running;
                s.gameRunning = _gameRunning;
                s.gameProcess = _gameProcess;
                s.apiConnected = _apiConnected;
                s.inCab = _inCab;
                s.freecamActive = _freecamActive;
                s.status = _status;
                s.error = _error;
                s.apiKeySource = _apiKeySource;
                s.gameVersion = _gameVersion;

                s.speedKmh = Math.Round(_speedKmh, 1);
                s.speedLimitKmh = Math.Round(_speedLimitKmh, 0);
                double effTrainVmax = 0.0;
                if (_locoClassVmaxKmh > 0 && _formationMaxSpeedKmh > 0) effTrainVmax = Math.Min(_locoClassVmaxKmh, _formationMaxSpeedKmh);
                else if (_locoClassVmaxKmh > 0) effTrainVmax = _locoClassVmaxKmh;
                else if (_formationMaxSpeedKmh > 0) effTrainVmax = _formationMaxSpeedKmh;
                s.trainMaxSpeedKmh = Math.Round(effTrainVmax, 0);
                s.nextSpeedLimitKmh = Math.Round(_nextSpeedLimitKmh, 0);
                s.nextSpeedLimitDistM = Math.Round(_nextSpeedLimitDistM, 0);
                s.gradientPermille = Math.Round(_gradientPermille, 1);
                s.powerPct = Math.Round(_powerPct, 0);
                s.brakePct = Math.Round(_brakePct, 0);
                s.tractiveEffortPct = Math.Round(_tractiveEffortPct, 0);
                s.reverser = _reverser;
                s.brakePipeBar = Math.Round(_brakePipeBar, 2);
                s.isSlipping = _isSlipping;

                s.pzbActive = _pzbActive;
                s.pzbMonitoringSpeedKmh = Math.Round(_pzbMonitoringSpeedKmh, 1);
                s.pzbProgramMode = _pzbProgramMode;
                s.pzbTargetSpeedKmh = _pzbTargetSpeedKmh;
                s.pzbInfluenceLabel = _pzbInfluenceLabel;
                s.pzb1000Hz = _pzb1000Hz;
                s.pzb500Hz = _pzb500Hz;
                s.pzbRestricted = _pzbRestricted;
                s.pzbBefehl40 = _pzbBefehl40;
                s.pzbEmergency = _pzbEmergency;
                s.pzbVariant = _pzbVariant ?? "";
                s.indusiActive = _indusiActive;
                s.indusiBlueLight = _indusiBlueLight;
                s.indusiYellowLight = _indusiYellowLight;
                s.indusiYellowFlashing = _indusiYellowFlashing;
                s.indusiVigilanceTimer = _indusiVigilanceTimer;
                s.indusi1000SpeedKmh = _indusi1000SpeedKmh;
                s.indusi500SpeedKmh = _indusi500SpeedKmh;
                s.lzbActive = _lzbActive;
                s.lzbHasLiveState = _lzbHasLiveState;
                s.lzbShowDistBar = _lzbShowDistBar;
                s.lzbTargetActive = _lzbTargetActive;
                s.lzbMaxSpeedKmh = Math.Round(_lzbMaxSpeedKmh, 0);
                s.lzbTargetSpeedKmh = _lzbTargetSpeedKmh >= 0 ? Math.Round(_lzbTargetSpeedKmh, 0) : -1;
                s.lzbTargetDistM = _lzbTargetDistM >= 0 ? Math.Round(_lzbTargetDistM, 0) : -1;
                s.lzbOverspeedState = _lzbOverspeedState;
                s.lzbHasOverspeedEp = !string.IsNullOrEmpty(_epLzbOverspeed);
                s.lzbEndeState = _lzbEndeState;
                s.etcsActive = _etcsActive;
                s.sifaActive = _sifaActive;
                s.autoSifaEnabled = _autoSifaEnabled;
                s.autoSifaPressCount = _autoSifaPressCount;
                s.autoSifaStatus = _autoSifaStatus;
                s.afbActive = _afbActive;
                s.gntEnabled = _gntEnabled;
                s.gntActive = _gntActive;
                s.gntOnBrakeCurve = _gntOnBrakeCurve;
                s.gntPermittedSpeedKmh = Math.Round(_gntPermittedSpeedKmh, 0);
                s.neitecActive = _neitecActive;
                s.afbTargetKmh = Math.Round(_afbTargetKmh, 0);
                s.afbPreselectKmh = _afbPreselectKmh >= 0 ? Math.Round(_afbPreselectKmh, 0) : -1;
                s.doorsOpen = _doorsOpen;

                s.simTime = _simTime;
                s.simTimeIso = _simTimeIso;
                s.lat = Math.Round(_lat, 7);
                s.lon = Math.Round(_lon, 7);
                s.heading = Math.Round(_heading, 1);
                s.odometerKm = Math.Round(_odometerKm, 4);
                s.gpsHz = Math.Round(_gpsHz, 1);
                s.gpsTickMs = Math.Round(_avgFastTickMs, 1);
                s.gpsSeq = _gpsSeqCounter;
                s.gpsBufferedCount = _gpsRing.Count;

                s.locoName = _locoName;
                s.routeName = _routeName;
                s.serviceName = _serviceName;
                s.objectiveCount = _objectiveCount;
                s.objectiveCurrent = _objectiveCurrent;
                s.objectiveCompleted = _objectiveCompleted;
                s.formationLengthM = Math.Round(_formationLengthM, 1);
                s.formationMassT = Math.Round(_formationMassT, 1);
                s.formationMaxSpeedKmh = Math.Round(_formationMaxSpeedKmh, 1);
                s.formationCargoMassT = Math.Round(_formationCargoMassT, 2);
                s.formationVehicles = new List<string>(_formationVehicles);
                s.formationVehicleDetails = new List<TswFormationVehicleInfo>(_formationVehicleDetails);
                s.formationEndpoints = new List<string>(_formationEndpoints);
                s.nextSignalAspect = _nextSignalAspect;
                s.nextSignalLabel = _nextSignalLabel;
                s.nextSignalDistM = Math.Round(_nextSignalDistM, 0);

                s.events = new List<TswTrackEvent>(_events);
                s.signalDistsM = new List<double>(_signalDistsM);
                s.discoveredNodes = new List<string>(_discoveredNodes);
                s.trackDataKeys = new List<string>(_trackDataKeys);
                s.boundEndpoints = new Dictionary<string, string>(_boundEndpoints);
                s.pisNodes = new List<string>(_pisNodes);
                s.driverAidSample = _driverAidSample;
                s.stationsSample = _stationsSample;
                s.markersSample = _markersSample;
                s.lastUpdateMs = _lastUpdateMs;
                return s;
            }
        }

        private void WorkerLoop()
        {
            while (_running)
            {
                try
                {
                    bool procRunning;
                    string procName;
                    DateTime nowUtc = DateTime.UtcNow;
                    if (!_wasConnected || (nowUtc - _lastProcCheckUtc).TotalSeconds >= 2.5)
                    {
                        procRunning = DetectTswProcess(out procName);
                        RefreshApiKey();
                        _lastProcCheckUtc = nowUtc;
                        lock (_lock)
                        {
                            _gameRunning = procRunning;
                            _gameProcess = procName;
                        }
                    }
                    else
                    {
                        lock (_lock) { procRunning = _gameRunning; }
                    }

                    // Adaptive two-tier polling: ~20 Hz (50ms) when moving in cab (~12.5 Hz stationary) for Speed/PlayerInfo/PZB/LZB/AFB/Sifa,
                    // ~2.2 Hz (every >=450ms) full-tick for TrackData/Discovery/Controls, with automatic HTTP latency backoff.
                    DateTime loopUtc = DateTime.UtcNow;
                    bool isFullTick = !_wasConnected || (loopUtc - _lastFullTickUtc).TotalMilliseconds >= 450.0;
                    if (isFullTick) _lastFullTickUtc = loopUtc;
                    _pollTick++;
                    Stopwatch swTick = Stopwatch.StartNew();
                    bool connected = TryPollOnce(procRunning, isFullTick);
                    swTick.Stop();
                    double tickMs = swTick.Elapsed.TotalMilliseconds;
                    double curSpdSnapshot;
                    bool inCabNow;
                    lock (_lock)
                    {
                        if (!isFullTick && connected)
                        {
                            _avgFastTickMs = _avgFastTickMs * 0.85 + tickMs * 0.15;
                        }
                        inCabNow = _inCab;
                        curSpdSnapshot = _speedKmh;
                    }
                    _wasConnected = connected;
                    int sleepMs;
                    if (!connected)
                    {
                        sleepMs = procRunning ? 1200 : 2500;
                    }
                    else if (!inCabNow)
                    {
                        sleepMs = 350;
                    }
                    else
                    {
                        int targetMs = (curSpdSnapshot >= 1.5) ? 50 : 80;
                        double avgMs;
                        lock (_lock) { avgMs = _avgFastTickMs; }
                        if (avgMs > 45.0) targetMs = Math.Max(targetMs, 100);
                        else if (avgMs > 28.0) targetMs = Math.Max(targetMs, 75);
                        sleepMs = Math.Max(10, targetMs - (int)Math.Round(tickMs));
                    }
                    Thread.Sleep(sleepMs);
                }
                catch (Exception ex)
                {
                    _wasConnected = false;
                    lock (_lock)
                    {
                        _error = ex.Message;
                    }
                    Thread.Sleep(2000);
                }
            }
        }

        private bool DetectTswProcess(out string procName)
        {
            procName = "";
            try
            {
                Process[] procs = Process.GetProcesses();
                foreach (Process p in procs)
                {
                    try
                    {
                        string n = p.ProcessName;
                        if (string.IsNullOrEmpty(n)) continue;
                        if (n.IndexOf("TrainSimWorld", StringComparison.OrdinalIgnoreCase) >= 0 ||
                            n.IndexOf("TS2Prototype", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            procName = n;
                            return true;
                        }
                    }
                    catch { }
                    finally { try { p.Dispose(); } catch { } }
                }
            }
            catch { }
            return false;
        }

        private void RefreshApiKey()
        {
            string manual;
            lock (_lock) { manual = _manualApiKey; }
            if (!string.IsNullOrEmpty(manual))
            {
                lock (_lock)
                {
                    _resolvedApiKey = manual;
                    _apiKeySource = "manual";
                }
                return;
            }

            List<string> roots = new List<string>();
            try
            {
                string myDocs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                if (!string.IsNullOrEmpty(myDocs)) roots.Add(Path.Combine(myDocs, "My Games"));
            }
            catch { }
            try
            {
                string userProf = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                if (!string.IsNullOrEmpty(userProf))
                {
                    string d1 = Path.Combine(userProf, "Documents", "My Games");
                    string d2 = Path.Combine(userProf, "OneDrive", "Documents", "My Games");
                    if (!roots.Contains(d1)) roots.Add(d1);
                    if (!roots.Contains(d2)) roots.Add(d2);
                }
            }
            catch { }

            string bestFile = "";
            DateTime bestTime = DateTime.MinValue;

            foreach (string root in roots)
            {
                if (!Directory.Exists(root)) continue;
                try
                {
                    string[] dirs = Directory.GetDirectories(root, "TrainSimWorld*");
                    foreach (string dir in dirs)
                    {
                        string candidate = Path.Combine(dir, "Saved", "Config", "CommAPIKey.txt");
                        if (File.Exists(candidate))
                        {
                            DateTime mtime = File.GetLastWriteTimeUtc(candidate);
                            if (mtime > bestTime)
                            {
                                bestTime = mtime;
                                bestFile = candidate;
                            }
                        }
                    }
                }
                catch { }
            }

            if (!string.IsNullOrEmpty(bestFile))
            {
                lock (_lock)
                {
                    if (bestTime != _apiKeyMtimeUtc || string.IsNullOrEmpty(_resolvedApiKey))
                    {
                        try
                        {
                            string key = File.ReadAllText(bestFile).Trim();
                            if (!string.IsNullOrEmpty(key))
                            {
                                _resolvedApiKey = key;
                                _apiKeyMtimeUtc = bestTime;
                                _apiKeySource = bestFile;
                            }
                        }
                        catch { }
                    }
                }
            }
        }

        private string HttpGet(string path, out int statusCode)
        {
            statusCode = 0;
            string host;
            int port;
            string key;
            lock (_lock)
            {
                host = _host;
                port = _port;
                key = _resolvedApiKey;
            }

            string url = string.Format("http://{0}:{1}{2}", host, port, path);
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 1200;
                req.ReadWriteTimeout = 1200;
                req.KeepAlive = true;
                if (!string.IsNullOrEmpty(key))
                {
                    req.Headers.Add("DTGCommKey", key);
                }

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    statusCode = (int)resp.StatusCode;
                    using (Stream st = resp.GetResponseStream())
                    using (StreamReader sr = new StreamReader(st, Encoding.UTF8))
                    {
                        return sr.ReadToEnd();
                    }
                }
            }
            catch (WebException wex)
            {
                HttpWebResponse errResp = wex.Response as HttpWebResponse;
                if (errResp != null)
                {
                    statusCode = (int)errResp.StatusCode;
                    try { errResp.Close(); } catch { }
                }
                return null;
            }
            catch
            {
                return null;
            }
        }

        private string HttpPatch(string path, out int statusCode)
        {
            statusCode = 0;
            string host;
            int port;
            string key;
            lock (_lock)
            {
                host = _host;
                port = _port;
                key = _resolvedApiKey;
            }

            string url = string.Format("http://{0}:{1}{2}", host, port, path);
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "PATCH";
                req.ContentLength = 0;
                req.Timeout = 1200;
                req.ReadWriteTimeout = 1200;
                req.KeepAlive = true;
                if (!string.IsNullOrEmpty(key))
                {
                    req.Headers.Add("DTGCommKey", key);
                }

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    statusCode = (int)resp.StatusCode;
                    using (Stream st = resp.GetResponseStream())
                    using (StreamReader sr = new StreamReader(st, Encoding.UTF8))
                    {
                        return sr.ReadToEnd();
                    }
                }
            }
            catch (WebException wex)
            {
                HttpWebResponse errResp = wex.Response as HttpWebResponse;
                if (errResp != null)
                {
                    statusCode = (int)errResp.StatusCode;
                    try { errResp.Close(); } catch { }
                }
                return null;
            }
            catch
            {
                return null;
            }
        }

        private Dictionary<string, object> GetJsonDict(string path, out int statusCode)
        {
            string raw = HttpGet(path, out statusCode);
            if (string.IsNullOrEmpty(raw)) return null;
            try
            {
                return _json.Deserialize<Dictionary<string, object>>(raw);
            }
            catch
            {
                return null;
            }
        }

        private bool TryPollOnce(bool procRunning, bool isFullTick)
        {
            int code = 200;
            string version = "";
            if (isFullTick || _discoveredNodes.Count == 0)
            {
                Dictionary<string, object> info = GetJsonDict("/info", out code);

                if (code == 401 || code == 403)
                {
                    lock (_lock)
                    {
                        _apiConnected = false;
                        _inCab = false;
                        _freecamActive = false;
                        _lastValidTsMs = 0;
                        _prevRawTsMs = 0;
                        _freecamStableTicks = 0;
                        ClearIndusiStateLocked(true);
                        _status = "key_missing";
                        _error = "CommAPIKey.txt nicht gefunden oder abgelaufen (HTTP " + code + ").";
                    }
                    return false;
                }

                if (info == null && code == 0)
                {
                    lock (_lock)
                    {
                        _apiConnected = false;
                        _inCab = false;
                        _freecamActive = false;
                        _lastValidTsMs = 0;
                        _prevRawTsMs = 0;
                        _freecamStableTicks = 0;
                        ClearIndusiStateLocked(true);
                        _status = procRunning ? "httpapi_disabled" : "game_not_running";
                        _error = procRunning
                            ? "TSW läuft, aber HTTP API (Port " + _port + ") antwortet nicht. Startparameter -HTTPAPI prüfen!"
                            : "";
                    }
                    return false;
                }

                if (info != null)
                {
                    Dictionary<string, object> meta = GetDict(info, "Meta");
                    if (meta != null)
                    {
                        version = GetStr(meta, "GameVersion");
                        if (string.IsNullOrEmpty(version)) version = GetStr(meta, "Worker");
                    }
                    if (string.IsNullOrEmpty(version)) version = GetStr(info, "GameVersion");
                }

                // Discover node paths periodically (every 12 seconds or if empty)
                if ((DateTime.UtcNow - _lastDiscoveryUtc).TotalSeconds > 12 || _discoveredNodes.Count == 0)
                {
                    DiscoverNodes();
                    _lastDiscoveryUtc = DateTime.UtcNow;
                }
            }

            // 1. TimeOfDay (slow tick)
            int tmpCode;
            if (isFullTick && !string.IsNullOrEmpty(_epTimeOfDay))
            {
                Dictionary<string, object> tod = GetJsonDict("/get/" + _epTimeOfDay, out tmpCode);
                ParseTimeOfDay(tod);
            }

            // 2. PlayerInfo (GPS + heading polled on EVERY fast tick at ~20 Hz for high-res track recording!)
            if (!string.IsNullOrEmpty(_epPlayerInfo))
            {
                Dictionary<string, object> pi = GetJsonDict("/get/" + _epPlayerInfo, out tmpCode);
                ParsePlayerInfo(pi, isFullTick);
            }

            // 3. Speed & Cab Telemetry (Speed runs on EVERY fast tick at ~10 Hz!)
            bool gotCabData = false;
            if (!string.IsNullOrEmpty(_epSpeed))
            {
                int spCode;
                Dictionary<string, object> sp = GetJsonDict("/get/" + _epSpeed, out spCode);
                if (sp != null)
                {
                    gotCabData = ParseSpeedNode(sp) || gotCabData;
                }
                else if (spCode == 0 && !isFullTick)
                {
                    // Connection dropped during fast tick -> trigger immediate full /info probe next tick
                    return false;
                }
                else if (spCode == 404)
                {
                    _lastDiscoveryUtc = DateTime.MinValue;
                }
            }

            if (isFullTick && !string.IsNullOrEmpty(_epSpeedLimit))
            {
                Dictionary<string, object> sl = GetJsonDict("/get/" + _epSpeedLimit, out tmpCode);
                if (sl != null) ParseSpeedLimitNode(sl);
            }
            if (isFullTick && !string.IsNullOrEmpty(_epGradient))
            {
                Dictionary<string, object> gr = GetJsonDict("/get/" + _epGradient, out tmpCode);
                if (gr != null) ParseGradientNode(gr);
            }
            if (isFullTick && !string.IsNullOrEmpty(_epPower))
            {
                Dictionary<string, object> pw = GetJsonDict("/get/" + _epPower, out tmpCode);
                if (pw != null) ParseControlNode(pw, "power");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epTractive))
            {
                Dictionary<string, object> tr = GetJsonDict("/get/" + _epTractive, out tmpCode);
                if (tr != null) ParseControlNode(tr, "tractive");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epBrake))
            {
                Dictionary<string, object> br = GetJsonDict("/get/" + _epBrake, out tmpCode);
                if (br != null) ParseControlNode(br, "brake");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epReverser))
            {
                Dictionary<string, object> rv = GetJsonDict("/get/" + _epReverser, out tmpCode);
                if (rv != null) ParseControlNode(rv, "reverser");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epBrakePipe))
            {
                Dictionary<string, object> bp = GetJsonDict("/get/" + _epBrakePipe, out tmpCode);
                if (bp != null) ParseControlNode(bp, "brakepipe");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epSlipping))
            {
                Dictionary<string, object> slp = GetJsonDict("/get/" + _epSlipping, out tmpCode);
                if (slp != null) ParseControlNode(slp, "slip");
            }
            bool hasIndusiSvc;
            lock (_lock)
            {
                hasIndusiSvc = (_pzbVariant == "I60" || _pzbVariant == "I60R")
                    || !string.IsNullOrEmpty(_epIndusiActive)
                    || !string.IsNullOrEmpty(_epIndusiBlueLight)
                    || !string.IsNullOrEmpty(_epIndusiYellowLight);
            }
            if (hasIndusiSvc)
            {
                PollIndusi(isFullTick);
            }
            else
            {
                bool pzbHasStateEp = !string.IsNullOrEmpty(_epPzb) || !string.IsNullOrEmpty(_epPzbEnabled);
                if (!string.IsNullOrEmpty(_epPzb))
                {
                    Dictionary<string, object> n = GetJsonDict("/get/" + _epPzb, out tmpCode);
                    if (n != null) ParseControlNode(n, "pzb");
                }
                else if (isFullTick && !string.IsNullOrEmpty(_epPzbEnabled))
                {
                    bool? pe = ReadFirstBoolEndpoint(_epPzbEnabled);
                    if (pe.HasValue) lock (_lock) { _pzbActive = pe.Value; }
                }
                bool curPzbActive;
                lock (_lock) { curPzbActive = _pzbActive; }
                if (isFullTick && !string.IsNullOrEmpty(_epPzbMode))
                {
                    int? parsedMode = ReadPzbModeEndpoint(_epPzbMode);
                    if (parsedMode.HasValue && parsedMode.Value >= 1 && parsedMode.Value <= 3)
                    {
                        lock (_lock) { _pzbProgramMode = parsedMode.Value; }
                    }
                }
                if (pzbHasStateEp && !curPzbActive)
                {
                    // PZB is genuinely switched OFF in the cab: clear any background Startprogramm / ActiveInfluence phantom values!
                    lock (_lock)
                    {
                        _pzbMonitoringSpeedKmh = 165.0;
                        _pzbTargetSpeedKmh = -1;
                        _pzbInfluenceLabel = "";
                        _pzb1000Hz = false;
                        _pzb500Hz = false;
                        _pzbRestricted = false;
                        _pzbBefehl40 = false;
                        _pzbEmergency = false;
                    }
                }
                else if (!string.IsNullOrEmpty(_epPzbMaxSpd))
                {
                    double kmh = ReadPzbRestrictionKmh(_epPzbMaxSpd);
                    UpdatePzbTargetFromInfluence(kmh);
                }
                else if (!string.IsNullOrEmpty(_epPzbInfluence) || !string.IsNullOrEmpty(_epPzb1000) || !string.IsNullOrEmpty(_epPzb500) || !string.IsNullOrEmpty(_epPzbRestr))
                {
                    UpdatePzbTargetFromInfluence(165.0);
                }
            }
            if (!string.IsNullOrEmpty(_epLzb))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epLzb, out tmpCode);
                if (n != null)
                {
                    ParseControlNode(n, "lzb");
                    lock (_lock) { _lzbHasLiveState = true; }
                }
            }
            bool curLzbActive;
            lock (_lock) { curLzbActive = _lzbActive; }
            if (curLzbActive)
            {
                if (!string.IsNullOrEmpty(_epLzbMaxSpd))
                {
                    double? kmh = ReadSpeedEndpointKmh(_epLzbMaxSpd, 125.0);
                    if (kmh.HasValue && kmh.Value >= 0 && kmh.Value <= 450.0) lock (_lock) { _lzbMaxSpeedKmh = kmh.Value; }
                }
                if (!string.IsNullOrEmpty(_epLzbTargetSpd))
                {
                    double? kmh = ReadSpeedEndpointKmh(_epLzbTargetSpd, 125.0);
                    if (kmh.HasValue && kmh.Value >= 0 && kmh.Value <= 450.0) lock (_lock) { _lzbTargetSpeedKmh = kmh.Value; }
                }
                if (!string.IsNullOrEmpty(_epLzbTargetDist))
                {
                    double? dm = ReadDistEndpointM(_epLzbTargetDist);
                    if (dm.HasValue && dm.Value >= 0) lock (_lock) { _lzbTargetDistM = dm.Value; }
                }
                if (!string.IsNullOrEmpty(_epLzbShowBar))
                {
                    bool? sb = ReadFirstBoolEndpoint(_epLzbShowBar);
                    if (sb.HasValue) lock (_lock) { _lzbShowDistBar = sb.Value; }
                }
                if (!string.IsNullOrEmpty(_epLzbTargetActive))
                {
                    bool? ta = ReadFirstBoolEndpoint(_epLzbTargetActive);
                    if (ta.HasValue) lock (_lock) { _lzbTargetActive = ta.Value; }
                }
                // Fallback derivation for locos (e.g. TSG BR 101 Expert / ICE-S LZB_Service) that expose
                // LZB_GetExpectedTargetSpeed + LZB_GetTargetSpeedDistance WITHOUT bIsTargetSpeedActive / ShowDistanceBar:
                if (string.IsNullOrEmpty(_epLzbTargetActive) || string.IsNullOrEmpty(_epLzbShowBar))
                {
                    lock (_lock)
                    {
                        bool bogusZero = (_lzbTargetDistM <= 5.0 && _lzbTargetSpeedKmh <= 0.5 && _speedKmh > 15.0);
                        bool lowerAhead = !bogusZero && _lzbTargetDistM > 5.0 && _lzbTargetDistM <= 9850.0
                            && _lzbTargetSpeedKmh >= 0.0 && _lzbMaxSpeedKmh > 0.0 && _lzbTargetSpeedKmh < (_lzbMaxSpeedKmh - 1.5);
                        bool withinBar = !bogusZero && _lzbTargetDistM > 5.0 && _lzbTargetDistM <= 4000.0
                            && _lzbTargetSpeedKmh >= 0.0 && (_lzbMaxSpeedKmh <= 0.0 || _lzbTargetSpeedKmh <= _lzbMaxSpeedKmh + 0.5);
                        if (string.IsNullOrEmpty(_epLzbTargetActive))
                        {
                            _lzbTargetActive = lowerAhead;
                        }
                        if (string.IsNullOrEmpty(_epLzbShowBar))
                        {
                            _lzbShowDistBar = _lzbTargetActive || withinBar;
                        }
                    }
                }
                if (!string.IsNullOrEmpty(_epLzbOverspeed))
                {
                    double? os = ReadFirstNumEndpoint(_epLzbOverspeed);
                    if (os.HasValue)
                    {
                        lock (_lock) { _lzbOverspeedState = (int)Math.Round(os.Value); }
                    }
                    else
                    {
                        bool? osBool = ReadFirstBoolEndpoint(_epLzbOverspeed);
                        if (osBool.HasValue) lock (_lock) { _lzbOverspeedState = osBool.Value ? 1 : 0; }
                    }
                }
                if (!string.IsNullOrEmpty(_epLzbEnde))
                {
                    double? en = ReadFirstNumEndpoint(_epLzbEnde);
                    if (en.HasValue)
                    {
                        lock (_lock) { _lzbEndeState = (int)Math.Round(en.Value); }
                    }
                    else
                    {
                        bool? enBool = ReadFirstBoolEndpoint(_epLzbEnde);
                        if (enBool.HasValue) lock (_lock) { _lzbEndeState = enBool.Value ? 1 : 0; }
                    }
                }
            }
            else
            {
                lock (_lock)
                {
                    _lzbShowDistBar = false;
                    _lzbTargetActive = false;
                    _lzbTargetSpeedKmh = -1.0;
                    _lzbTargetDistM = -1.0;
                    _lzbOverspeedState = 0;
                    _lzbEndeState = 0;
                }
            }
            if (!string.IsNullOrEmpty(_epEtcs))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epEtcs, out tmpCode);
                if (n != null) ParseControlNode(n, "etcs");
            }
            if (!string.IsNullOrEmpty(_epSifa))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epSifa, out tmpCode);
                if (n != null)
                {
                    ParseControlNode(n, "sifa");
                    lock (_lock)
                    {
                        if (_sifaActive && _sifaEpIsGenericHud) _sifaGenericConfirmed = true;
                    }
                }
            }
            bool doAutoSifa = false;
            bool isPeriodicSifa = false;
            string sifaPedalEp = "";
            string sifaPedalAltEp = "";
            string sifaEnabledEp = "";
            bool hasConfirmedSifaWarnEp = false;
            bool sifaIsGenericHud = false;
            lock (_lock)
            {
                sifaEnabledEp = _epSifaEnabled;
                sifaIsGenericHud = _sifaEpIsGenericHud;
                hasConfirmedSifaWarnEp = !string.IsNullOrEmpty(_epSifa) && (!_sifaEpIsGenericHud || _sifaGenericConfirmed);
            }
            bool sifaSystemOn = true;
            if (!hasConfirmedSifaWarnEp && !string.IsNullOrEmpty(sifaEnabledEp))
            {
                bool? se = ReadFirstBoolEndpoint(sifaEnabledEp);
                if (se.HasValue) sifaSystemOn = se.Value;
            }
            lock (_lock)
            {
                if (_autoSifaEnabled)
                {
                    sifaPedalEp = _epSifaPedal;
                    sifaPedalAltEp = _epSifaPedalAlt;
                    if (string.IsNullOrEmpty(sifaPedalEp))
                    {
                        if (_autoSifaEnabled) _autoSifaStatus = "kein Sifa-Pedal";
                    }
                    else if (_sifaActive && (DateTime.UtcNow - _lastAutoSifaUtc).TotalSeconds >= 2.2)
                    {
                        doAutoSifa = true;
                    }
                    else if (!hasConfirmedSifaWarnEp && sifaSystemOn && _speedKmh >= 3.0 && (DateTime.UtcNow - _lastAutoSifaUtc).TotalSeconds >= 20.0)
                    {
                        // Locos using TimeTimeSifa (e.g. ICE 3M, ICE 3, BR 423, BR 101 Expert) often don't wire a warning lamp endpoint:
                        // Proactively pulse SifaPedal every 20s while moving (before the 30s DB warning timer expires)!
                        doAutoSifa = true;
                        isPeriodicSifa = true;
                    }
                    else if (_autoSifaEnabled && (_autoSifaStatus == "aus" || _autoSifaStatus == "suche Pedal" || _autoSifaStatus == "kein Sifa-Pedal"))
                    {
                        _autoSifaStatus = hasConfirmedSifaWarnEp ? "bereit" : (sifaIsGenericHud ? "bereit (20s+HUD)" : "bereit (20s)");
                    }
                }
            }
            if (doAutoSifa && !string.IsNullOrEmpty(sifaPedalEp))
            {
                // Preserve the active seated cab pedal's resting state:
                // - Dead-man foot pedals (e.g. BR 101 SifaPedal_F) rest at 1 -> release (0) for 260ms then restore (1).
                // - Momentary Sifa buttons / Taurus VigilancePedal_F rest at 0 -> press (1) for 260ms then release (0).
                // NEVER switch to the inactive rear cab just because the rear cab rests at 1 (e.g. ÖBB 1116 VigilancePedal_B = 1)!
                double? v1 = ReadControlValueWithFallback(sifaPedalEp);
                double rest1 = v1.HasValue ? v1.Value : 0.0;
                string first1 = (rest1 >= 0.5) ? "0" : "1";
                string restore1 = (rest1 >= 0.5) ? "1" : "0";
                int pCode1, pCode2;
                HttpPatch("/set/" + sifaPedalEp + "?Value=" + first1, out pCode1);
                string first2 = "", restore2 = "";
                if (!string.IsNullOrEmpty(sifaPedalAltEp))
                {
                    double? v2 = ReadControlValueWithFallback(sifaPedalAltEp);
                    double rest2 = v2.HasValue ? v2.Value : 0.0;
                    first2 = (rest2 >= 0.5) ? "0" : "1";
                    restore2 = (rest2 >= 0.5) ? "1" : "0";
                    int pAlt1;
                    HttpPatch("/set/" + sifaPedalAltEp + "?Value=" + first2, out pAlt1);
                }
                Thread.Sleep(260);
                HttpPatch("/set/" + sifaPedalEp + "?Value=" + restore1, out pCode2);
                if (!string.IsNullOrEmpty(sifaPedalAltEp))
                {
                    int pAlt2;
                    HttpPatch("/set/" + sifaPedalAltEp + "?Value=" + restore2, out pAlt2);
                }
                lock (_lock)
                {
                    _lastAutoSifaUtc = DateTime.UtcNow;
                    if (pCode1 >= 200 && pCode1 < 300)
                    {
                        _autoSifaPressCount++;
                        _autoSifaStatus = isPeriodicSifa
                            ? ("zyklisch (" + _autoSifaPressCount + ")")
                            : ("quittiert (" + _autoSifaPressCount + ")");
                    }
                    else
                    {
                        _autoSifaStatus = "HTTP " + pCode1;
                    }
                }
            }
            if (!string.IsNullOrEmpty(_epAfb))
            {
                bool? afbOn = ReadFirstBoolEndpoint(_epAfb);
                if (afbOn.HasValue)
                {
                    lock (_lock)
                    {
                        _afbActive = afbOn.Value;
                        if (!afbOn.Value)
                        {
                            _afbTargetKmh = 0.0;
                            _afbPreselectKmh = -1.0;
                        }
                    }
                }
            }
            if (!string.IsNullOrEmpty(_epAfbTarget))
            {
                double? rawTgt = ReadFirstNumEndpoint(_epAfbTarget);
                if (rawTgt.HasValue && rawTgt.Value >= 0.0 && rawTgt.Value < 460.0)
                {
                    string epLow = _epAfbTarget.ToLowerInvariant();
                    bool explicitMs = epLow.Contains("_ms") || epLow.EndsWith("ms") || epLow.Contains("speedms");
                    bool explicitKmh = epLow.Contains("kmh") || epLow.Contains("kph") || epLow.Contains("confirmedspeed");
                    double kmh = explicitKmh
                        ? rawTgt.Value
                        : (explicitMs ? (rawTgt.Value * 3.6) : (rawTgt.Value > 125.0 ? rawTgt.Value : (rawTgt.Value * 3.6)));
                    kmh = Math.Round(kmh, 0);
                    lock (_lock)
                    {
                        if (string.IsNullOrEmpty(_epAfb))
                        {
                            _afbActive = kmh > 0.5;
                        }
                        _afbTargetKmh = _afbActive ? kmh : 0.0;
                    }
                }
            }
            if (!string.IsNullOrEmpty(_epAfbLever))
            {
                double? lv1 = ReadFirstNumEndpoint(_epAfbLever);
                double? lv2 = !string.IsNullOrEmpty(_epAfbLeverAlt) ? ReadFirstNumEndpoint(_epAfbLeverAlt) : null;
                bool bad1 = lv1.HasValue && (lv1.Value < -0.05 || (lv1.Value > 0.01 && lv1.Value <= 1.01));
                bool bad2 = lv2.HasValue && (lv2.Value < -0.05 || (lv2.Value > 0.01 && lv2.Value <= 1.01));
                lock (_lock)
                {
                    if (bad1) _afbLever1Invalid = true;
                    if (bad2) _afbLever2Invalid = true;
                    double v1 = (!_afbLever1Invalid && !bad1 && lv1.HasValue && lv1.Value >= 0.0 && lv1.Value <= 460.0) ? Math.Round(lv1.Value, 0) : -1.0;
                    double v2 = (!_afbLever2Invalid && !bad2 && lv2.HasValue && lv2.Value >= 0.0 && lv2.Value <= 460.0) ? Math.Round(lv2.Value, 0) : -1.0;
                    if (!_afbActive)
                    {
                        _afbPreselectKmh = -1.0;
                    }
                    else if (v1 >= 0 || v2 >= 0)
                    {
                        if (v1 >= 0 && _afbLeverLast1 >= 0 && Math.Abs(v1 - _afbLeverLast1) >= 1.0) _afbLeverActiveSlot = 1;
                        else if (v2 >= 0 && _afbLeverLast2 >= 0 && Math.Abs(v2 - _afbLeverLast2) >= 1.0) _afbLeverActiveSlot = 2;
                        else if (_afbLeverActiveSlot == 0)
                        {
                            if (v2 > 0 && v1 <= 0) _afbLeverActiveSlot = 2;
                            else if (v1 >= 0) _afbLeverActiveSlot = 1;
                            else _afbLeverActiveSlot = 2;
                        }
                        if (v1 >= 0) _afbLeverLast1 = v1;
                        if (v2 >= 0) _afbLeverLast2 = v2;
                        double chosen = (_afbLeverActiveSlot == 2 && v2 >= 0) ? v2 : (v1 >= 0 ? v1 : v2);
                        if (chosen >= 5.0) _afbLeverEverNonZero = true;
                        if (chosen < 1.0 && _afbTargetKmh >= 5.0 && !_afbLeverEverNonZero) _afbPreselectKmh = -1.0;
                        else _afbPreselectKmh = chosen;
                    }
                    else
                    {
                        _afbPreselectKmh = -1.0;
                    }
                }
            }
            else
            {
                lock (_lock) { _afbPreselectKmh = -1.0; }
            }
            if (!string.IsNullOrEmpty(_epGntEnabled))
            {
                bool? ge = ReadFirstBoolEndpoint(_epGntEnabled);
                if (ge.HasValue) lock (_lock) { _gntEnabled = ge.Value; }
            }
            if (!string.IsNullOrEmpty(_epGnt))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epGnt, out tmpCode);
                if (n != null) ParseControlNode(n, "gnt");
            }
            bool curGntActive;
            lock (_lock) { curGntActive = _gntActive; }
            if (curGntActive)
            {
                if (!string.IsNullOrEmpty(_epGntPermSpd))
                {
                    double? ms = ReadFirstNumEndpoint(_epGntPermSpd);
                    if (ms.HasValue && ms.Value > 0) lock (_lock) { _gntPermittedSpeedKmh = ms.Value * 3.6; }
                }
                if (!string.IsNullOrEmpty(_epGntBrakeCurve))
                {
                    bool? bc = ReadFirstBoolEndpoint(_epGntBrakeCurve);
                    if (bc.HasValue) lock (_lock) { _gntOnBrakeCurve = bc.Value; }
                }
            }
            else
            {
                lock (_lock)
                {
                    _gntOnBrakeCurve = false;
                    _gntPermittedSpeedKmh = 0.0;
                }
            }
            if (isFullTick && !string.IsNullOrEmpty(_epNeitec))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epNeitec, out tmpCode);
                if (n != null) ParseControlNode(n, "neitec");
            }
            if (isFullTick && !string.IsNullOrEmpty(_epDoors))
            {
                Dictionary<string, object> n = GetJsonDict("/get/" + _epDoors, out tmpCode);
                if (n != null) ParseControlNode(n, "doors");
            }

            // 4. DriverAid.TrackData FIRST (replaceEvents=true), then DriverAid.Data SECOND (slow tick ~450ms!)
            bool gotTrackData = false;
            if (isFullTick)
            {
                if (!string.IsNullOrEmpty(_epTrackData))
                {
                    Dictionary<string, object> td = GetJsonDict("/get/" + _epTrackData, out tmpCode);
                    if (td != null)
                    {
                        ParseTrackData(td, true);
                        gotTrackData = true;
                    }
                }
                if (!string.IsNullOrEmpty(_epDriverAidData))
                {
                    Dictionary<string, object> da = GetJsonDict("/get/" + _epDriverAidData, out tmpCode);
                    if (da != null)
                    {
                        ParseDriverAidData(da);
                        gotTrackData = true;
                    }
                }

                bool shouldPollObj = false;
                lock (_lock)
                {
                    shouldPollObj = _objectiveCount > 0 && (DateTime.UtcNow - _lastObjectivePollUtc).TotalSeconds >= 2.0;
                }
                if (shouldPollObj)
                {
                    DateTime objNow = DateTime.UtcNow;
                    Dictionary<string, object> curObj = GetJsonDict("/get/Objectives.Current", out tmpCode);
                    Dictionary<string, object> cmpObj = GetJsonDict("/get/Objectives.Completed", out tmpCode);
                    int parsedCur = -1;
                    bool hasCur = false;
                    if (curObj != null)
                    {
                        Dictionary<string, object> cv = GetDict(curObj, "Values") ?? curObj;
                        double? curNum = FirstNum(cv, "Current", "Value");
                        if (curNum.HasValue)
                        {
                            parsedCur = (int)Math.Round(curNum.Value);
                            hasCur = true;
                        }
                    }
                    string parsedCmp = null;
                    if (cmpObj != null)
                    {
                        Dictionary<string, object> cmv = GetDict(cmpObj, "Values") ?? cmpObj;
                        object cmpVal;
                        if (cmv != null && cmv.TryGetValue("Completed", out cmpVal) && cmpVal != null)
                        {
                            parsedCmp = Convert.ToString(cmpVal, CultureInfo.InvariantCulture) ?? "";
                        }
                    }
                    lock (_lock)
                    {
                        _lastObjectivePollUtc = objNow;
                        if (hasCur) _objectiveCurrent = parsedCur;
                        if (parsedCmp != null) _objectiveCompleted = parsedCmp;
                    }
                }
            }

            // Integrate odometer smoothly from live speed (runs every fast tick at ~10 Hz!)
            DateTime nowUtc = DateTime.UtcNow;
            double dtSec = (nowUtc - _lastOdoTickUtc).TotalSeconds;
            _lastOdoTickUtc = nowUtc;
            if (dtSec > 0 && dtSec < 5.0 && _speedKmh > 0.2)
            {
                lock (_lock)
                {
                    _odometerKm += (_speedKmh / 3600.0) * dtSec;
                }
            }

            lock (_lock)
            {
                _apiConnected = true;
                if (isFullTick)
                {
                    bool hasActiveTrain = gotCabData || (gotTrackData && (!string.IsNullOrEmpty(_locoName) || _speedLimitKmh > 0.5));
                    _inCab = hasActiveTrain;
                    if (!hasActiveTrain)
                    {
                        _freecamActive = false;
                        _lastValidTsMs = 0;
                        _prevRawTsMs = 0;
                        _freecamStableTicks = 0;
                        ClearIndusiStateLocked(true);
                    }
                }
                else if (gotCabData)
                {
                    _inCab = true;
                }
                _gameVersion = string.IsNullOrEmpty(version) ? _gameVersion : version;
                _status = _inCab ? "connected" : "in_menu";
                _error = "";
                _lastUpdateMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            }

            return true;
        }

        private void PollIndusi(bool isFullTick)
        {
            string epAct, epMode, epBlue, epYel, epYelFlash, epOp, epVig, epEm, epBv, epBef, ep1000, ep500, ep500Act, epRestr;
            bool initDone, curActive, isI60R;
            int mode, spd1000, spd500;
            bool blue, yel, yelFlash, vig, op, emerg, bef, act500, restr;
            lock (_lock)
            {
                epAct = _epIndusiActive;
                epMode = _epIndusiMode;
                epBlue = _epIndusiBlueLight;
                epYel = _epIndusiYellowLight;
                epYelFlash = _epIndusiYellowFlash;
                epOp = _epIndusiOpActive;
                epVig = _epIndusiVigilance;
                epEm = _epIndusiEmerg;
                epBv = _epIndusiBrakeVented;
                epBef = _epIndusiBefehl;
                ep1000 = _epIndusi1000Speed;
                ep500 = _epIndusi500Speed;
                ep500Act = _epIndusi500Active;
                epRestr = _epIndusiRestricted;
                initDone = _indusiInitDone;
                curActive = _indusiActive;
                isI60R = (_pzbVariant == "I60R");
                mode = _pzbProgramMode;
                spd1000 = _indusi1000SpeedKmh;
                spd500 = _indusi500SpeedKmh;
                blue = _indusiBlueLight;
                yel = _indusiYellowLight;
                yelFlash = _indusiYellowFlashing;
                vig = _indusiVigilanceTimer;
                op = _indusiOpActive;
                emerg = _indusiEmergency;
                bef = _indusiBefehl;
                act500 = _indusi500Active;
                restr = _indusiRestricted;
            }

            bool doSlow = isFullTick || !initDone;

            if (doSlow && !string.IsNullOrEmpty(epAct))
            {
                bool? act = ReadFirstBoolEndpoint(epAct);
                if (act.HasValue) curActive = act.Value;
            }
            if (doSlow && !string.IsNullOrEmpty(epMode))
            {
                int? parsedMode = ReadPzbModeEndpoint(epMode);
                if (parsedMode.HasValue && parsedMode.Value >= 1 && parsedMode.Value <= 3)
                {
                    mode = parsedMode.Value;
                }
            }
            if (doSlow && !string.IsNullOrEmpty(ep1000))
            {
                int? s1000 = ReadIndusiSpeedEndpointKmh(ep1000);
                if (s1000.HasValue && s1000.Value > 0) spd1000 = s1000.Value;
            }
            if (doSlow && !string.IsNullOrEmpty(ep500))
            {
                int? s500 = ReadIndusiSpeedEndpointKmh(ep500);
                if (s500.HasValue && s500.Value > 0) spd500 = s500.Value;
            }

            bool pollLights = curActive || string.IsNullOrEmpty(epAct);
            if (pollLights)
            {
                if (!string.IsNullOrEmpty(epBlue))
                {
                    bool bIllum, bFlash, bHasFlash;
                    if (ReadIndusiLightState(epBlue, out bIllum, out bFlash, out bHasFlash))
                    {
                        blue = bIllum;
                    }
                }
                else
                {
                    blue = false;
                }

                if (!string.IsNullOrEmpty(epYel))
                {
                    bool yIllum, yFlash, yHasFlash;
                    if (ReadIndusiLightState(epYel, out yIllum, out yFlash, out yHasFlash))
                    {
                        yel = yIllum;
                        if (yHasFlash)
                        {
                            yelFlash = yFlash;
                        }
                        else if (!string.IsNullOrEmpty(epYelFlash))
                        {
                            bool? yf = ReadFirstBoolEndpoint(epYelFlash);
                            if (yf.HasValue) yelFlash = yf.Value;
                        }
                        else
                        {
                            yelFlash = false;
                        }
                    }
                }
                else if (!string.IsNullOrEmpty(epYelFlash))
                {
                    yel = false;
                    bool? yf = ReadFirstBoolEndpoint(epYelFlash);
                    if (yf.HasValue) yelFlash = yf.Value;
                }
                else
                {
                    yel = false;
                    yelFlash = false;
                }

                if (string.IsNullOrEmpty(epAct) && (blue || yel || yelFlash))
                {
                    curActive = true;
                }
            }

            if (curActive)
            {
                if (!string.IsNullOrEmpty(epVig))
                {
                    bool? vt = ReadFirstBoolEndpoint(epVig);
                    if (vt.HasValue) vig = vt.Value;
                }
                else vig = false;

                if (!string.IsNullOrEmpty(epOp))
                {
                    bool? oa = ReadFirstBoolEndpoint(epOp);
                    if (oa.HasValue) op = oa.Value;
                }
                else op = false;

                bool? emVal = !string.IsNullOrEmpty(epEm) ? ReadFirstBoolEndpoint(epEm) : null;
                bool? bvVal = ((doSlow || string.IsNullOrEmpty(epEm)) && !string.IsNullOrEmpty(epBv)) ? ReadFirstBoolEndpoint(epBv) : null;
                if (doSlow)
                {
                    if (emVal.HasValue || bvVal.HasValue)
                    {
                        emerg = (emVal.HasValue && emVal.Value) || (bvVal.HasValue && bvVal.Value);
                    }
                }
                else
                {
                    if (emVal.HasValue) emerg = emVal.Value;
                    else if (bvVal.HasValue) emerg = bvVal.Value;
                }

                if (!string.IsNullOrEmpty(epBef))
                {
                    bool? bf = ReadFirstBoolEndpoint(epBef);
                    if (bf.HasValue) bef = bf.Value;
                }
                else bef = false;

                if (isI60R && !string.IsNullOrEmpty(ep500Act))
                {
                    bool? b5 = ReadFirstBoolEndpoint(ep500Act);
                    if (b5.HasValue) act500 = b5.Value;
                }
                else act500 = false;

                if (isI60R && !string.IsNullOrEmpty(epRestr))
                {
                    bool? br = ReadFirstBoolEndpoint(epRestr);
                    if (br.HasValue) restr = br.Value;
                }
                else restr = false;
            }
            else
            {
                blue = false;
                yel = false;
                yelFlash = false;
                vig = false;
                op = false;
                emerg = false;
                bef = false;
                act500 = false;
                restr = false;
            }

            int mode1000Default = (mode == 1) ? 60 : ((mode == 2) ? 75 : 95);
            int mode500Default = (mode == 1) ? 40 : ((mode == 2) ? 50 : 65);
            int eff1000 = (spd1000 > 0) ? spd1000 : mode1000Default;
            int eff500 = (spd500 > 0) ? spd500 : mode500Default;
            double pzbCeiling = (mode == 1) ? 100.0 : ((mode == 2) ? 120.0 : 160.0);

            bool pzb1000 = curActive && (yel || op);
            bool pzb500 = curActive && isI60R && act500;
            bool pzbRestr = curActive && isI60R && restr;
            double monKmh = pzbCeiling;
            int tgt = -1;
            string lbl = "";

            if (!curActive)
            {
                monKmh = 165.0;
                tgt = -1;
                lbl = "";
            }
            else
            {
                if (pzb500)
                {
                    monKmh = eff500;
                    tgt = eff500;
                }
                else if (vig)
                {
                    tgt = eff1000;
                }
                else if (pzb1000)
                {
                    monKmh = eff1000;
                    tgt = eff1000;
                }

                if (emerg)
                {
                    lbl = "Zwangsbremsung";
                }
                else if (vig)
                {
                    lbl = "1000 Hz Wachsam!";
                }
                else if (pzb500)
                {
                    lbl = pzbRestr ? "500 Hz restr." : "500 Hz";
                }
                else if (pzb1000)
                {
                    lbl = "1000 Hz";
                }
            }

            lock (_lock)
            {
                _indusiInitDone = true;
                _indusiActive = curActive;
                _indusiBlueLight = blue;
                _indusiYellowLight = yel;
                _indusiYellowFlashing = yelFlash;
                _indusiVigilanceTimer = vig;
                _indusiOpActive = op;
                _indusi1000SpeedKmh = (spd1000 > 0) ? spd1000 : (curActive ? eff1000 : 0);
                _indusi500SpeedKmh = (spd500 > 0) ? spd500 : (curActive ? eff500 : 0);
                _indusi500Active = act500;
                _indusiRestricted = restr;
                _indusiEmergency = emerg;
                _indusiBefehl = bef;

                _pzbActive = curActive;
                _pzbProgramMode = mode;
                _pzbMonitoringSpeedKmh = monKmh;
                _pzbTargetSpeedKmh = tgt;
                _pzbInfluenceLabel = lbl;
                _pzb1000Hz = pzb1000;
                _pzb500Hz = pzb500;
                _pzbRestricted = pzbRestr;
                _pzbBefehl40 = curActive && bef;
                _pzbEmergency = curActive && emerg;
            }
        }

        private bool ReadIndusiLightState(string ep, out bool illuminated, out bool flashing, out bool hasFlashKey)
        {
            illuminated = false;
            flashing = false;
            hasFlashKey = false;
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return false;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return false;
            bool gotAny = false;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                if (kv.Key != null && kv.Key.Equals("Result", StringComparison.OrdinalIgnoreCase) && vals == root) continue;
                string kl = (kv.Key ?? "").ToLowerInvariant();
                bool? b = TryToBool(kv.Value);
                if (!b.HasValue) continue;
                if (kl.Contains("flash") || kl.Contains("blink"))
                {
                    flashing = b.Value;
                    hasFlashKey = true;
                    gotAny = true;
                }
                else if (kl.Contains("illuminat") || kl.Contains("light") || kl.Contains("value") || kl.Contains("state") || kl.Contains("on") || kl.Contains("active"))
                {
                    illuminated = b.Value;
                    gotAny = true;
                }
                else if (!gotAny)
                {
                    illuminated = b.Value;
                    gotAny = true;
                }
            }
            return gotAny;
        }

        private int? ReadIndusiSpeedEndpointKmh(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            string epLow = (ep ?? "").ToLowerInvariant();
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                double v = num.Value;
                if (v <= 0.0 || v > 250.0) continue;
                string kl = (kv.Key ?? "").ToLowerInvariant();
                if (kl.Contains("kmh") || kl.Contains("kph") || epLow.Contains("kmh") || epLow.Contains("kph"))
                {
                    return (int)Math.Round(v);
                }
                if (kl.Contains("_ms") || kl.EndsWith("ms") || kl.Contains("m/s") || epLow.Contains("_ms") || epLow.EndsWith("ms"))
                {
                    return (int)Math.Round(v * 3.6);
                }
                if (v >= 24.0 && Math.Abs(v - Math.Round(v)) < 0.05)
                {
                    return (int)Math.Round(v);
                }
                if (v < 28.0)
                {
                    return (int)Math.Round(v * 3.6);
                }
                return (int)Math.Round(v);
            }
            return null;
        }

        private void UpdatePzbTargetFromInfluence(double monKmh)
        {
            int mode;
            string epInf, ep1000, ep500, epRestr, epBef40, epEmerg;
            lock (_lock)
            {
                mode = _pzbProgramMode;
                epInf = _epPzbInfluence;
                ep1000 = _epPzb1000;
                ep500 = _epPzb500;
                epRestr = _epPzbRestr;
                epBef40 = _epPzbBef40;
                epEmerg = _epPzbEmerg;
            }
            bool hz1000 = false;
            bool hz500 = false;
            bool releaseRange = false;
            bool restricted = false;
            bool startup = false;
            bool befehl40 = false;
            bool isOverspeed = false;
            bool emergency = false;
            bool gotStruct = false;
            double structSpeedLimKmh = 0.0;

            if (!string.IsNullOrEmpty(epInf))
            {
                int code;
                Dictionary<string, object> root = GetJsonDict("/get/" + epInf, out code);
                if (root != null)
                {
                    Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
                    // Unwrap nested ActiveInfluence / Influence / DataStruct dictionary (PZB_Service_V3 wraps under Values.ActiveInfluence!)
                    Dictionary<string, object> inner = GetDict(vals, "ActiveInfluence") ?? GetDict(vals, "Influence");
                    if (inner == null && vals != null)
                    {
                        foreach (KeyValuePair<string, object> kv in vals)
                        {
                            Dictionary<string, object> subD = kv.Value as Dictionary<string, object>;
                            if (subD != null) { inner = subD; break; }
                        }
                    }
                    if (inner == null) inner = vals;
                    if (inner != null)
                    {
                        foreach (KeyValuePair<string, object> kv in inner)
                        {
                            string k = kv.Key.ToLowerInvariant();
                            if (k.StartsWith("1000hz_active") || (k.Contains("1000hz") && (k.Contains("active") || k.Contains("light") || k.Contains("on")))) { hz1000 = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("500hz_active") || (k.Contains("500hz") && (k.Contains("active") || k.Contains("light") || k.Contains("on")))) { hz500 = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("1000hz_releaserange")) { releaseRange = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("isrestricted") || k.Contains("restrict")) { restricted = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("isstartup") || k.Contains("startup")) { startup = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("isoverridevalid") || k.Contains("befehl") || k.Contains("override")) { befehl40 = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("isoverspeed") || k.Contains("overspeed")) { isOverspeed = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("isemergency") || k.Contains("emergency") || k.Contains("zwangs")) { emergency = ToBool(kv.Value); gotStruct = true; }
                            else if (k.StartsWith("speedlimit"))
                            {
                                double? slv = ToDouble(kv.Value);
                                if (slv.HasValue && slv.Value > 5.0 && slv.Value <= 165.0) structSpeedLimKmh = slv.Value;
                            }
                        }
                    }
                }
            }

            // Individual PZB indicator endpoints (for locos exposing separate flags instead of an ActiveInfluence struct)
            if (!gotStruct)
            {
                bool gotAnyInd = false;
                if (!string.IsNullOrEmpty(ep1000)) { bool? b = ReadFirstBoolEndpoint(ep1000); if (b.HasValue) { hz1000 = b.Value; gotAnyInd = true; } }
                if (!string.IsNullOrEmpty(ep500)) { bool? b = ReadFirstBoolEndpoint(ep500); if (b.HasValue) { hz500 = b.Value; gotAnyInd = true; } }
                if (!string.IsNullOrEmpty(epRestr)) { bool? b = ReadFirstBoolEndpoint(epRestr); if (b.HasValue) { restricted = b.Value; gotAnyInd = true; } }
                if (!string.IsNullOrEmpty(epBef40)) { bool? b = ReadFirstBoolEndpoint(epBef40); if (b.HasValue) { befehl40 = b.Value; gotAnyInd = true; } }
                if (!string.IsNullOrEmpty(epEmerg)) { bool? b = ReadFirstBoolEndpoint(epEmerg); if (b.HasValue) { emergency = b.Value; gotAnyInd = true; } }
                if (gotAnyInd) gotStruct = true;
            }

            // After pressing PZB Frei (befreit): DTG PZB_Service_V3 keeps isRestricted=true and speedLimit=45
            // in memory for the hidden background 500-Hz trap up to 1250 m, marked by 1000Hz_ReleaseRange=true
            // with 1000Hz_Active=false & 500Hz_Active=false & isOverspeed=false. Clear visible restriction!
            bool isFreedHidden = gotStruct && releaseRange && !hz1000 && !hz500 && !startup && !emergency && !isOverspeed;
            double pzbCeiling = (mode == 1) ? 100.0 : ((mode == 2) ? 120.0 : 160.0);
            double effectiveMonKmh = monKmh;
            int tgt = -1;
            string lbl = "";

            if (isFreedHidden)
            {
                effectiveMonKmh = 165.0;
                restricted = false;
            }
            else if (gotStruct && (hz500 || hz1000 || restricted || startup))
            {
                if (hz500 && restricted) { tgt = 25; lbl = "500 Hz restr."; }
                else if (hz500) { tgt = (mode == 1) ? 25 : ((mode == 2) ? 35 : 45); lbl = "500 Hz"; }
                else if (restricted || startup) { tgt = 45; lbl = startup ? "Startprogramm" : "Wechselblinken"; }
                else { tgt = (mode == 1) ? 55 : ((mode == 2) ? 70 : 85); lbl = "1000 Hz"; }
                // Keep the real live descending PZB 90 braking curve (e.g. 165 -> 85 in 23s, 125 -> 70 in 29s, 65 -> 45 in 153m)!
                // Fall back to ActiveInfluence.speedLimit / tgt if the loco has NO PZB_GetRestrictionMaxSpeed endpoint
                // OR returns 0 (monKmh >= 164, e.g. Rivet Games BR 204 where PZB_GetRestrictionMaxSpeed returns 0)!
                bool hasMaxSpdEp;
                lock (_lock) { hasMaxSpdEp = !string.IsNullOrEmpty(_epPzbMaxSpd); }
                if ((!hasMaxSpdEp || monKmh >= 164.0) && (structSpeedLimKmh > 0.0 || tgt > 0))
                {
                    effectiveMonKmh = (structSpeedLimKmh > 0.0 && structSpeedLimKmh < pzbCeiling) ? structSpeedLimKmh : tgt;
                }
            }
            else if (monKmh < pzbCeiling - 1.5)
            {
                if (gotStruct)
                {
                    if (!emergency && !isOverspeed)
                    {
                        effectiveMonKmh = 165.0;
                    }
                }
                else
                {
                    if (monKmh <= 27.0) { tgt = 25; lbl = "500 Hz restr."; hz500 = true; restricted = true; }
                    else if (monKmh <= 47.0) { tgt = 45; lbl = "500 Hz / restr."; hz500 = true; }
                    else { tgt = (mode == 1) ? 55 : ((mode == 2) ? 70 : 85); lbl = "1000 Hz"; hz1000 = true; }
                }
            }

            lock (_lock)
            {
                _pzbMonitoringSpeedKmh = effectiveMonKmh;
                _pzbTargetSpeedKmh = tgt;
                _pzbInfluenceLabel = lbl;
                _pzb1000Hz = hz1000;
                _pzb500Hz = hz500;
                _pzbRestricted = restricted || startup;
                _pzbBefehl40 = befehl40;
                _pzbEmergency = emergency;
            }
        }

        private double? ReadSpeedEndpointKmh(string ep, double maxMsFallback)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            string epLow = (ep ?? "").ToLowerInvariant();
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                double v = num.Value;
                if (v < 0) return v;
                string kl = (kv.Key ?? "").ToLowerInvariant();
                if (kl.Contains("kmh") || kl.Contains("kph") || epLow.Contains("kmh") || epLow.Contains("kph"))
                {
                    return v;
                }
                if (kl.Contains("mph") || epLow.Contains("mph"))
                {
                    return v * 1.60934;
                }
                if (kl.Contains("_ms") || kl.EndsWith("ms") || kl.Contains("m/s") || epLow.Contains("_ms") || epLow.EndsWith("ms"))
                {
                    return v * 3.6;
                }
                return (v > maxMsFallback) ? v : (v * 3.6);
            }
            return null;
        }

        private double? ReadDistEndpointM(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            string epLow = (ep ?? "").ToLowerInvariant();
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                double v = num.Value;
                if (v < 0) return v;
                string kl = (kv.Key ?? "").ToLowerInvariant();
                if (kl.Contains("cm") || epLow.Contains("_cm") || epLow.EndsWith("cm") || v > 15000.0)
                {
                    return v / 100.0;
                }
                return v;
            }
            return null;
        }

        private double ReadPzbRestrictionKmh(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return 165.0;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return 165.0;
            string epLow = (ep ?? "").ToLowerInvariant();
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                double v = num.Value;
                if (v <= 0.0 || v > 200.0) return 165.0;
                string kl = (kv.Key ?? "").ToLowerInvariant();
                if (kl.Contains("kmh") || kl.Contains("kph") || epLow.Contains("kmh") || epLow.Contains("kph"))
                {
                    lock (_lock) { _pzbMaxSpdIsKmh = true; }
                    return v;
                }
                if (kl.Contains("_ms") || kl.EndsWith("ms") || kl.Contains("m/s") || epLow.Contains("_ms") || epLow.EndsWith("ms"))
                {
                    return v * 3.6;
                }
                // PZB max speed in m/s is 165/3.6 = 45.83 m/s; any value > 50 (up to 200) is guaranteed km/h!
                if (v > 50.0)
                {
                    lock (_lock) { _pzbMaxSpdIsKmh = true; }
                    return v;
                }
                bool isKmh;
                lock (_lock) { isKmh = _pzbMaxSpdIsKmh; }
                return isKmh ? v : (v * 3.6);
            }
            return 165.0;
        }

        private int? ReadPzbModeEndpoint(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (num.HasValue)
                {
                    int m = (int)Math.Round(num.Value);
                    if (m >= 1 && m <= 3) return m;
                }
                string sv = kv.Value as string;
                if (!string.IsNullOrEmpty(sv))
                {
                    string sl = sv.Trim().ToLowerInvariant();
                    if (sl == "o" || sl.Contains("upper") || sl.Contains("ober") || sl.Contains("85") || sl.Contains("95")) return 3;
                    if (sl == "m" || sl.Contains("middle") || sl.Contains("mittel") || sl.Contains("70") || sl.Contains("75")) return 2;
                    if (sl == "u" || sl.Contains("lower") || sl.Contains("unter") || sl.Contains("55") || sl.Contains("60")) return 1;
                }
            }
            return null;
        }

        private double? ReadControlValueWithFallback(string ep)
        {
            double? v = ReadFirstNumEndpoint(ep);
            if (v.HasValue) return v;
            int dot = ep.IndexOf('.');
            if (dot > 0)
            {
                string nodeBase = ep.Substring(0, dot);
                v = ReadFirstNumEndpoint(nodeBase + ".Function.GetCurrentInputValue");
                if (v.HasValue) return v;
                v = ReadFirstNumEndpoint(nodeBase + ".Function.GetCurrentOutputValue");
                if (v.HasValue) return v;
            }
            return null;
        }

        private double? ReadFirstNumEndpoint(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (num.HasValue) return num.Value;
            }
            return null;
        }

        private bool? ReadFirstBoolEndpoint(string ep)
        {
            int code;
            Dictionary<string, object> root = GetJsonDict("/get/" + ep, out code);
            if (root == null) return null;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return null;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                bool? parsed = TryToBool(kv.Value);
                if (parsed.HasValue) return parsed.Value;
            }
            return null;
        }

        private string PickEndpoint(string basePath, HashSet<string> epNames, params string[] candidates)
        {
            foreach (string c in candidates)
            {
                if (epNames.Contains(c)) return basePath + "." + c;
            }
            return "";
        }

        private string PickKmhLeverEndpoint(string basePath, HashSet<string> epSet)
        {
            string[][] pairs = new string[][] {
                new string[] { "Function.GetCurrentOutputValue", "Function.GetMinimumOutputValue", "Function.GetMaximumOutputValue" },
                new string[] { "Function.GetCurrentValueUsingConverter", "Function.GetMinimumValueUsingConverter", "Function.GetMaximumValueUsingConverter" },
                new string[] { "Function.GetCurrentInputValue", "Function.GetMinimumInputValue", "Function.GetMaximumInputValue" }
            };
            bool sawKnownRange = false;
            for (int i = 0; i < pairs.Length; i++)
            {
                string valEp = pairs[i][0];
                string minEp = pairs[i][1];
                string maxEp = pairs[i][2];
                if (!epSet.Contains(valEp) || !epSet.Contains(maxEp)) continue;
                double? maxV = ReadFirstNumEndpoint(basePath + "." + maxEp);
                if (!maxV.HasValue) continue;
                sawKnownRange = true;
                double? minV = epSet.Contains(minEp) ? ReadFirstNumEndpoint(basePath + "." + minEp) : (double?)0.0;
                double minVal = minV.HasValue ? minV.Value : 0.0;
                if (minVal >= -0.5 && maxV.Value >= 95.0 && maxV.Value <= 460.0)
                {
                    return basePath + "." + valEp;
                }
            }
            if (sawKnownRange) return "";
            return PickEndpoint(basePath, epSet,
                "Function.GetCurrentOutputValue", "Function.GetCurrentValueUsingConverter", "Function.GetCurrentInputValue");
        }

        private string ProbeFirstValid(params string[] candidates)
        {
            int code;
            foreach (string c in candidates)
            {
                if (string.IsNullOrEmpty(c)) continue;
                Dictionary<string, object> r = GetJsonDict("/get/" + c, out code);
                if (r != null && code == 200) return c;
            }
            return "";
        }

        private void DiscoverNodes()
        {
            int tmpCode;
            Dictionary<string, object> root = GetJsonDict("/list", out tmpCode);
            if (root == null) return;

            List<string> paths = new List<string>();
            CollectNodePaths(root, "", paths, 0);

            // Inspect CurrentDrivableActor AND its child Function + cab component subtrees (supports TSW 5/6/7 "Root/" prefix)!
            bool hasCda = false;
            foreach (string p in paths)
            {
                if (p.IndexOf("CurrentDrivableActor", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    hasCda = true;
                    break;
                }
            }
            if (hasCda)
            {
                Dictionary<string, object> cdaList = GetJsonDict("/list/CurrentDrivableActor", out tmpCode);
                if (cdaList != null)
                {
                    CollectNodePaths(cdaList, "CurrentDrivableActor", paths, 0);
                }
                // Explicitly expand CurrentDrivableActor.Function (where HUD_Get* blueprint functions live!)
                Dictionary<string, object> fnList = GetJsonDict("/list/CurrentDrivableActor.Function", out tmpCode);
                if (fnList != null)
                {
                    CollectNodePaths(fnList, "CurrentDrivableActor.Function", paths, 0);
                }

                // Expand relevant cab, PIS (FIS), ServiceProvider, and GameplayTasks subnodes (supports both '/' and '.' paths)
                List<string> subNodes = new List<string>();
                foreach (string p in paths)
                {
                    string pNorm = p.StartsWith("Root/", StringComparison.OrdinalIgnoreCase) ? p.Substring(5) : p;
                    bool isCdaChild = pNorm.StartsWith("CurrentDrivableActor/", StringComparison.OrdinalIgnoreCase)
                        || pNorm.StartsWith("CurrentDrivableActor.", StringComparison.OrdinalIgnoreCase);
                    if (!isCdaChild) continue;
                    if (pNorm.IndexOf("Function", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                    string low = pNorm.ToLowerInvariant();
                    if (low.Contains("pis") || low.Contains("serviceprovider") || low.Contains("gameplaytasks") ||
                        low.Contains("pzb") || low.Contains("lzb") || low.Contains("etcs") || low.Contains("afb") ||
                        low.Contains("gnt") || low.Contains("neitec") || low.Contains("gst") || low.Contains("tilt") ||
                        low.Contains("indusi") || low.Contains("i60") || low.Contains("pz80"))
                    {
                        if (!subNodes.Contains(pNorm)) subNodes.Add(pNorm);
                        if (subNodes.Count >= 24) break;
                    }
                }
                List<string> pisList = new List<string>();
                foreach (string sn in subNodes)
                {
                    Dictionary<string, object> subList = GetJsonDict("/list/" + sn, out tmpCode);
                    if (subList == null)
                    {
                        subList = GetJsonDict("/list/" + sn.Replace('/', '.'), out tmpCode);
                    }
                    if (subList != null)
                    {
                        List<string> subFound = new List<string>();
                        CollectNodePaths(subList, sn, subFound, 0);
                        foreach (string sf in subFound)
                        {
                            if (!paths.Contains(sf)) paths.Add(sf);
                            string sfl = sf.ToLowerInvariant();
                            if (sfl.Contains("pis") || sfl.Contains("serviceprovider") || sfl.Contains("gameplaytasks"))
                            {
                                if (pisList.Count < 35 && !pisList.Contains(sf)) pisList.Add(sf);
                            }
                        }
                    }
                }
                lock (_lock) { _pisNodes = pisList; }
            }

            string epTrack = "DriverAid.TrackData";
            string epDa = "DriverAid.Data";
            string epPlayer = "DriverAid.PlayerInfo";
            string epTime = "TimeOfDay.Data";
            string epSpeed = "CurrentDrivableActor.Function.HUD_GetSpeed";
            string epSpeedLim = "";
            string epGrad = "";
            string epPower = "";
            string epTractive = "";
            string epBrake = "";
            string epRev = "";
            string epPipe = "";
            string epSlip = "";
            string epPzb = "";
            string epPzbEnabled = "";
            string epPzbMaxSpd = "";
            string epPzbMode = "";
            string epPzbInfluence = "";
            string epPzb1000 = "";
            string epPzb500 = "";
            string epPzbRestr = "";
            string epPzbBef40 = "";
            string epPzbEmerg = "";
            string epIndusiActive = "";
            string epIndusiMode = "";
            string epIndusiBlueLight = "";
            string epIndusiYellowLight = "";
            string epIndusiYellowFlash = "";
            string epIndusiOpActive = "";
            string epIndusiVigilance = "";
            string epIndusiEmerg = "";
            string epIndusiBrakeVented = "";
            string epIndusiBefehl = "";
            string epIndusi1000Speed = "";
            string epIndusi500Speed = "";
            string epIndusi500Active = "";
            string epIndusiRestricted = "";
            bool foundIndusi = false;
            bool foundI60R = false;
            bool foundPzb90 = false;
            string epLzb = "";
            string epLzbMaxSpd = "";
            string epLzbTargetSpd = "";
            string epLzbTargetDist = "";
            string epLzbShowBar = "";
            string epLzbTargetActive = "";
            string epLzbOverspeed = "";
            string epLzbEnde = "";
            string epEtcs = "";
            string epSifa = "";
            bool sifaEpIsGenericHud = false;
            string epSifaEnabled = "";
            string epSifaPedal = "";
            string epSifaPedalAlt = "";
            string epAfb = "";
            string epAfbTarget = "";
            string epAfbLever = "";
            string epAfbLeverAlt = "";
            string epGntEnabled = "";
            string epGnt = "";
            string epGntPermSpd = "";
            string epGntBrakeCurve = "";
            string epNeitec = "";
            string epDoors = "";
            string loco = "";

            // Query DriverInput to know EXACTLY which controls belong to the player's currently seated cab (F vs B)!
            HashSet<string> activeCabNodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            bool sifaPedalFromActiveCab = false;
            bool afbLeverFromActiveCab = false;
            Dictionary<string, object> diRaw = GetJsonDict("/list/DriverInput", out tmpCode);
            object diNodesObj;
            if (diRaw != null && diRaw.TryGetValue("Nodes", out diNodesObj))
            {
                IEnumerable diItems = diNodesObj as IEnumerable;
                if (diItems != null)
                {
                    foreach (object item in diItems)
                    {
                        Dictionary<string, object> child = item as Dictionary<string, object>;
                        if (child == null) continue;
                        string dn = GetStr(child, "Name");
                        if (!string.IsNullOrEmpty(dn)) activeCabNodes.Add(dn);
                    }
                }
            }

            // Direct exact binding of real German train protection services under CurrentDrivableActor
            // (LZB, PZB_Service_V3, GNT_Service, NeiTec_GST, GST_Switch, ETCS)
            if (hasCda)
            {
                Dictionary<string, object> cdaRaw = GetJsonDict("/list/CurrentDrivableActor", out tmpCode);
                object cdaNodesObj;
                if (cdaRaw != null && cdaRaw.TryGetValue("Nodes", out cdaNodesObj))
                {
                    IEnumerable cdaItems = cdaNodesObj as IEnumerable;
                    if (cdaItems != null)
                    {
                        foreach (object item in cdaItems)
                        {
                            Dictionary<string, object> child = item as Dictionary<string, object>;
                            if (child == null) continue;
                            string cname = GetStr(child, "Name");
                            if (string.IsNullOrEmpty(cname)) continue;
                            string clow = cname.ToLowerInvariant();
                            bool isSwitchOrBtn = clow.Contains("isolation") || clow.Contains("cutout") || clow.Contains("valve") || clow.Contains("mcb") || clow.Contains("override") || clow.Contains("release") || clow.Contains("acknowledge") || clow.Contains("emergencystop") || clow.Contains("switch") || clow.Contains("schalter") || clow.Contains("selector") || clow.Contains("button") || clow.Contains("dimmer") || clow.Contains("bright") || clow.Contains("light") || clow.Contains("lamp") || clow.Contains("fuse") || clow.Contains("stoer") || clow.Contains("screen") || clow.Contains("display") || clow.Contains("indicator") || clow.Contains("sound") || clow.Contains("audio") || clow.Contains("buzzer") || clow.Contains("horn") || clow.Contains("test") || clow.Contains("bridging");
                            bool isIndusiSvc = !isSwitchOrBtn && !clow.Contains("schalter") && !clow.Contains("selector") && !clow.Contains("acknowledge") && !clow.Contains("release") && !clow.Contains("override") && !clow.Contains("valve") &&
                                (clow.Contains("indusi") || clow.Contains("i60") || clow.Contains("pz80") || clow.Contains("pzb60"));
                            bool isLzbSvc = !isSwitchOrBtn && (clow == "lzb" || clow.StartsWith("lzb_") || clow.Contains("lzb_service") || clow.Contains("bp_lzb"));
                            bool isPzbSvc = !isSwitchOrBtn && !isIndusiSvc && (clow == "pzb" || clow.StartsWith("pzb_v") || clow.StartsWith("pzb_service") || clow.Contains("pzb_service") || clow.Contains("bp_pzb"));
                            bool isGntSvc = !isSwitchOrBtn && (clow == "gnt" || clow.StartsWith("gnt_v") || clow.StartsWith("gnt_service") || clow.Contains("gnt_service") || clow.Contains("bp_gnt"));
                            bool isNeitecSvc = clow.Contains("neitec") || clow == "gst_switch" || (clow.Contains("tilt") && !isSwitchOrBtn);
                            bool isEtcsSvc = !isSwitchOrBtn && (clow == "etcs" || clow.StartsWith("etcs_v") || clow.StartsWith("etcs_service") || clow.Contains("etcs_service") || clow.Contains("bp_etcs"));
                            bool isSifaSvc = !isSwitchOrBtn && !clow.Contains("pedal") && !clow.Contains("button") && !clow.Contains("reset") && !clow.Contains("switch") &&
                                (clow == "sifa" || clow == "timetimesifa" || clow.Contains("sifa_service") || clow.Contains("sifa_svc") ||
                                 (clow.Contains("sifa") && (clow.Contains("service") || clow.Contains("system") || clow.Contains("logic") || clow.Contains("bp_sifa") || clow.Contains("time"))) ||
                                 clow.Contains("vigilance_service") || clow.Contains("alerter_service") || clow == "alerter" || clow == "vigilance");
                            bool isSifaPedal = !clow.Contains("isolation") && !clow.Contains("switch") &&
                                ((clow.Contains("sifa") && (clow.Contains("pedal") || clow.Contains("button") || clow.Contains("btn") || clow.Contains("reset") || clow.Contains("ack") || clow.Contains("taster") || clow.Contains("handle"))) ||
                                 ((clow.Contains("alerter") || clow.Contains("vigilance") || clow.Contains("deadman")) && (clow.Contains("pedal") || clow.Contains("button") || clow.Contains("reset") || clow.Contains("ack"))));
                            bool isAfbSvc = !isSwitchOrBtn && clow != "afb_controller" && !clow.Contains("setpoint") && !clow.Contains("lever") && !clow.Contains("handle") && !clow.Contains("switch") && !clow.Contains("button") && !clow.Contains("speed_") &&
                                (clow == "afb" || clow == "dd_service" || clow.EndsWith("_afb") || clow.Contains("afb_service") || clow.Contains("afb_system") || clow.Contains("bp_afb") ||
                                 (clow.Contains("afb") && (clow.Contains("bp_") || clow.Contains("service") || clow.Contains("system"))));
                            bool isAfbLever = !clow.Contains("isolation") && !clow.Contains("switch") && !clow.Contains("button") &&
                                (clow == "afb_controller" || clow.StartsWith("afb_speed") || clow.Contains("afb_lever") || clow.Contains("afb_set") || clow.Contains("afb_handle") || clow.Contains("afb_preselect") || clow.Contains("afb_vorwahl"));
                            if (!isLzbSvc && !isPzbSvc && !isIndusiSvc && !isGntSvc && !isNeitecSvc && !isEtcsSvc && !isSifaSvc && !isSifaPedal && !isAfbSvc && !isAfbLever) continue;

                            string basePath = "CurrentDrivableActor/" + cname;
                            Dictionary<string, object> sub = GetJsonDict("/list/" + basePath, out tmpCode);
                            if (sub == null) continue;
                            HashSet<string> epSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                            HashSet<string> writableSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                            string firstWritable = "";
                            object epsObj;
                            if (sub.TryGetValue("Endpoints", out epsObj))
                            {
                                IEnumerable eps = epsObj as IEnumerable;
                                if (eps != null)
                                {
                                    foreach (object eo in eps)
                                    {
                                        Dictionary<string, object> ed = eo as Dictionary<string, object>;
                                        if (ed == null) continue;
                                        string en = GetStr(ed, "Name");
                                        if (!string.IsNullOrEmpty(en))
                                        {
                                            epSet.Add(en);
                                            object wObj;
                                            if (ed.TryGetValue("Writable", out wObj) && ToBool(wObj))
                                            {
                                                writableSet.Add(en);
                                                if (string.IsNullOrEmpty(firstWritable)) firstWritable = en;
                                            }
                                        }
                                    }
                                }
                            }
                            if (epSet.Count == 0) continue;

                            if (isLzbSvc)
                            {
                                // Dedicated LZB service node ALWAYS takes priority over PZB.PZB_GetIsLZBActive (which can be stale/false on ICE 3M!),
                                // but NEVER allow generic UActorComponent.Function.IsActive or secondary nodes to overwrite an already-bound LZB_GetIsActive!
                                string lzbAct = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetIsActive", "Function.GetIsActive", "Function.IsLZBActive",
                                    "Property.bIsActivated", "Property.bIsLZB_Active", "Property.bLZBActive");
                                if (!string.IsNullOrEmpty(lzbAct) && (string.IsNullOrEmpty(epLzb) || epLzb.IndexOf("PZB", StringComparison.OrdinalIgnoreCase) >= 0 || lzbAct.IndexOf("LZB_GetIsActive", StringComparison.OrdinalIgnoreCase) >= 0))
                                {
                                    epLzb = lzbAct;
                                }
                                if (string.IsNullOrEmpty(epLzbMaxSpd)) epLzbMaxSpd = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetMaxPermissibleSpeed", "Function.LZB_GetCurrentSpeedLimit", "Function.LZB_GetPermittedSpeed",
                                    "Property.MaxPermissibleSpeed", "Property.CurrentSpeedLimit");
                                if (string.IsNullOrEmpty(epLzbTargetSpd)) epLzbTargetSpd = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetExpectedTargetSpeed", "Function.LZB_GetTargetSpeed",
                                    "Property.expectedTargetSpeed_ms", "Property.ExpectedTargetSpeed", "Property.TargetSpeed");
                                if (string.IsNullOrEmpty(epLzbTargetDist)) epLzbTargetDist = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetTargetSpeedDistance", "Function.LZB_GetTargetDistance",
                                    "Property.targetSpeedDistance_m", "Property.TargetSpeedDistance", "Property.TargetDistance");
                                if (string.IsNullOrEmpty(epLzbShowBar)) epLzbShowBar = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetShowLZBDistanceBare", "Function.LZB_GetShowLZBDistanceBar",
                                    "Function.LZB_GetShowDistanceBar", "Function.LZB_GetIsDistanceBarVisible",
                                    "Property.bShowDistanceBar", "Property.bShowLZBDistanceBar");
                                if (string.IsNullOrEmpty(epLzbTargetActive)) epLzbTargetActive = PickEndpoint(basePath, epSet,
                                    "Property.bIsTargetSpeedActive", "Function.LZB_GetIsTargetSpeedActive",
                                    "Function.LZB_GetTargetSpeedActive", "Property.bTargetSpeedActive", "Property.bHasTargetSpeed");
                                if (string.IsNullOrEmpty(epLzbOverspeed)) epLzbOverspeed = PickEndpoint(basePath, epSet,
                                    "Function.LZB_GetIsBrakeDemandState", "Function.LZB_GetOverspeedState", "Function.LZB_GetIsGActive",
                                    "Property.OverspeedState", "Property.bIsGActive", "Property.bIsOverspeed",
                                    "Property.bLzbG", "Function.LZB_GetGState");
                                if (string.IsNullOrEmpty(epLzbEnde)) epLzbEnde = PickEndpoint(basePath, epSet,
                                    "Property.EndeState", "Function.LZB_GetEndeState", "Function.LZB_GetIsEnde",
                                    "Property.bIsEnde", "Property.bLZBEnde");
                            }
                            if (isIndusiSvc)
                            {
                                foundIndusi = true;
                                bool nodeIsI60R = clow.Contains("i60r");
                                if (!nodeIsI60R)
                                {
                                    foreach (string epName in epSet)
                                    {
                                        string enl = epName.ToLowerInvariant();
                                        if (enl.Contains("i60r") || enl.Contains("500hz_active") || enl.Contains("isrestricted"))
                                        {
                                            nodeIsI60R = true;
                                            break;
                                        }
                                    }
                                }
                                if (nodeIsI60R) foundI60R = true;

                                // NEVER use Function.IsEnabled ahead of Function.IsIndusiActive / Property.bIsIndusiEnabled / Function.IsActive on Indusi!
                                if (string.IsNullOrEmpty(epIndusiActive)) epIndusiActive = PickEndpoint(basePath, epSet,
                                    "Function.IsIndusiActive", "Property.bIsIndusiEnabled", "Function.IsActive",
                                    "Function.GetIsActive", "Function.GetActiveState", "Function.IsIndusiEnabled",
                                    "Property.bIsActivated", "Property.bIndusiActive", "Property.bIsActive", "Property.bIsEnabled");
                                if (string.IsNullOrEmpty(epIndusiMode)) epIndusiMode = PickEndpoint(basePath, epSet,
                                    "Function.GetIndusiModeCurrent", "Property.ProgramMode", "Function.GetProgramMode",
                                    "Function.GetMode", "Property.IndusiMode", "Property.ActiveMode", "Property.TrainType", "Property.Zugart");
                                if (string.IsNullOrEmpty(epIndusiBlueLight)) epIndusiBlueLight = PickEndpoint(basePath, epSet,
                                    "Function.GetBlueLightState", "Property.bBlueLightIlluminated", "Property.bIsBlueLightIlluminated",
                                    "Property.LM_Blue", "Function.Get_BlueLight");
                                if (string.IsNullOrEmpty(epIndusiYellowLight)) epIndusiYellowLight = PickEndpoint(basePath, epSet,
                                    "Function.GetYellowLightState", "Property.bYellowLightIlluminated", "Property.bIsYellowLightIlluminated",
                                    "Property.LM_Yellow", "Function.Get_YellowLight");
                                if (string.IsNullOrEmpty(epIndusiYellowFlash)) epIndusiYellowFlash = PickEndpoint(basePath, epSet,
                                    "Property.bYellowFlashing", "Property.bIsYellowFlashing", "Function.GetYellowFlashing");
                                if (string.IsNullOrEmpty(epIndusiOpActive)) epIndusiOpActive = PickEndpoint(basePath, epSet,
                                    "Function.Get_OperatingProgramActive", "Property.1000Hz_OperatingProgramActive",
                                    "Property.b1000HzOperatingProgramActive", "Property.OperatingProgramActive", "Property.1000Hz_Active");
                                if (string.IsNullOrEmpty(epIndusiVigilance)) epIndusiVigilance = PickEndpoint(basePath, epSet,
                                    "Function.Get_VigillanceActive", "Function.Get_VigilanceActive", "Property.1000Hz_VigilanceTimerActive",
                                    "Property.bVigilanceTimerActive", "Property.VigilanceTimerActive");
                                if (string.IsNullOrEmpty(epIndusiEmerg)) epIndusiEmerg = PickEndpoint(basePath, epSet,
                                    "Function.IsEmergencyDemanded", "Property.bIsEmergencyBrakeDemanded", "Function.IsEmergencyBrakeDemanded",
                                    "Property.bEmergencyBrakeDemanded", "Property.bIsEmergencyBrake", "Function.GetIsEmergency");
                                if (string.IsNullOrEmpty(epIndusiBrakeVented)) epIndusiBrakeVented = PickEndpoint(basePath, epSet,
                                    "Function.IsBrakePipeVented", "Property.bIsBrakePipeVented", "Property.bBrakePipeVented");
                                if (string.IsNullOrEmpty(epIndusiBefehl)) epIndusiBefehl = PickEndpoint(basePath, epSet,
                                    "Function.IsBefelPressed", "Property.bIsBefelPressed", "Function.IsBefehlPressed",
                                    "Property.bIsBefehlPressed", "Property.bBefehl40", "Property.isOverrideValid");
                                if (string.IsNullOrEmpty(epIndusi1000Speed)) epIndusi1000Speed = PickEndpoint(basePath, epSet,
                                    "Function.Get_1000Hz_Restricting_Speed", "Property.1000Hz_Restricting_Speed", "Property.1000Hz_RestrictingSpeed");
                                if (string.IsNullOrEmpty(epIndusi500Speed)) epIndusi500Speed = PickEndpoint(basePath, epSet,
                                    "Function.Get_500Hz_Restricting_Speed", "Property.500Hz_Restricting_Speed", "Property.500Hz_RestrictingSpeed");
                                if (string.IsNullOrEmpty(epIndusi500Active)) epIndusi500Active = PickEndpoint(basePath, epSet,
                                    "Property.500Hz_Active", "Property.bIs500HzActive", "Property.b500HzActive", "Function.Get_500HzActive", "Function.Get500Hz");
                                if (string.IsNullOrEmpty(epIndusiRestricted)) epIndusiRestricted = PickEndpoint(basePath, epSet,
                                    "Property.isRestricted", "Property.bIsRestricted", "Function.GetIsRestricted");
                            }
                            if (isPzbSvc)
                            {
                                foundPzb90 = true;
                                // Prioritize Function.PZB_GetActiveState / Function.IsEnabled BEFORE Property.bIsPZB_Active
                                // (on Vectron BR 193 / PZB_Service_V3, bIsPZB_Active can stay false while PZB_GetActiveState & IsEnabled are true!)
                                if (string.IsNullOrEmpty(epPzb)) epPzb = PickEndpoint(basePath, epSet,
                                    "Function.PZB_GetActiveState", "Function.PZB_GetIsActive", "Function.IsEnabled",
                                    "Property.bIsPZB_Active", "Function.GetIsActive", "Function.GetIsEnabled",
                                    "Property.bIsActivated", "Property.bPZBActive", "Property.bIsEnabled");
                                if (string.IsNullOrEmpty(epPzbEnabled)) epPzbEnabled = PickEndpoint(basePath, epSet,
                                    "Function.IsEnabled", "Property._IsEnabled", "Function.PZB_GetIsReady", "Property.bIsEnabled");
                                if (string.IsNullOrEmpty(epPzbMaxSpd)) epPzbMaxSpd = PickEndpoint(basePath, epSet,
                                    "Function.PZB_GetRestrictionMaxSpeed", "Function.Get_Influence_MaxSpeed",
                                    "Function.PZB_GetMaxSpeed", "Function.PZB_GetCurrentSpeedLimit", "Property.RestrictionMaxSpeed");
                                if (string.IsNullOrEmpty(epPzbMode)) epPzbMode = PickEndpoint(basePath, epSet,
                                    "Function.PZB_GetProgramMode", "Function.PZB_GetMode", "Function.PZB_GetTrainType", "Function.GetTrainType",
                                    "Property.ProgramMode", "Property.ActiveMode", "Property.PZBMode", "Property.TrainType", "Property.Zugart");
                                if (string.IsNullOrEmpty(epPzbInfluence)) epPzbInfluence = PickEndpoint(basePath, epSet,
                                    "Property.ActiveInfluence", "Function.PZB_GetDataStruct", "Function.PZB_GetData",
                                    "Function.PZB_GetState", "Function.PZB_GetIndicatorData", "Function.PZB_GetIndicators");
                                if (string.IsNullOrEmpty(epPzb1000)) epPzb1000 = PickEndpoint(basePath, epSet,
                                    "Property.bIs1000HzActive", "Property.b1000HzActive", "Property.LM_1000Hz", "Property.1000Hz_Active",
                                    "Function.PZB_Get1000Hz", "Function.Get1000Hz", "Function.GetLM_1000Hz");
                                if (string.IsNullOrEmpty(epPzb500)) epPzb500 = PickEndpoint(basePath, epSet,
                                    "Property.bIs500HzActive", "Property.b500HzActive", "Property.LM_500Hz", "Property.500Hz_Active",
                                    "Function.PZB_Get500Hz", "Function.Get500Hz", "Function.GetLM_500Hz");
                                if (string.IsNullOrEmpty(epPzbRestr)) epPzbRestr = PickEndpoint(basePath, epSet,
                                    "Property.bIsRestricted", "Property.bRestricted", "Property.isRestricted",
                                    "Function.PZB_GetIsRestricted", "Function.GetIsRestricted");
                                if (string.IsNullOrEmpty(epPzbBef40)) epPzbBef40 = PickEndpoint(basePath, epSet,
                                    "Property.bIsBefehl40", "Property.bBefehl40", "Property.LM_Befehl40", "Property.isOverrideValid",
                                    "Function.PZB_GetBefehl40", "Function.GetBefehl40", "Function.GetLM_Befehl40");
                                if (string.IsNullOrEmpty(epPzbEmerg)) epPzbEmerg = PickEndpoint(basePath, epSet,
                                    "Property.bIsEmergencyBrake", "Property.bEmergencyBrake", "Property.isEmergency",
                                    "Function.PZB_GetIsEmergency", "Function.GetIsEmergency");
                                if (string.IsNullOrEmpty(epLzb)) epLzb = PickEndpoint(basePath, epSet, "Function.PZB_GetIsLZBActive", "Property.bIsLZB_Active");
                                if (string.IsNullOrEmpty(epGnt)) epGnt = PickEndpoint(basePath, epSet, "Property.bIsGNT_Active");
                            }
                            if (isGntSvc)
                            {
                                epGntEnabled = PickEndpoint(basePath, epSet, "Function.GNT_GetEnabledState", "Function.GetIsEnabled", "Property.bIsEnabled");
                                string gAct = PickEndpoint(basePath, epSet, "Function.GetIsActive", "Function.GNT_GetAktiveState", "Property.IsInsideGNT", "Property.bIsActivated");
                                if (!string.IsNullOrEmpty(gAct)) epGnt = gAct;
                                epGntPermSpd = PickEndpoint(basePath, epSet, "Function.GetPermittedSpeedLimit", "Property.permitedSpeedLimit");
                                epGntBrakeCurve = PickEndpoint(basePath, epSet, "Property.bIsOnBrakeCurve", "Function.GetIsWarning", "Property.bIsWarning");
                            }
                            if (isNeitecSvc)
                            {
                                string nt = PickEndpoint(basePath, epSet, "Property.bIsActivated", "Function.GetCurrentOutputValue", "Function.GetNormalisedOutputValue");
                                if (!string.IsNullOrEmpty(nt) && (string.IsNullOrEmpty(epNeitec) || clow.Contains("neitec"))) epNeitec = nt;
                            }
                            if (isEtcsSvc)
                            {
                                if (string.IsNullOrEmpty(epEtcs)) epEtcs = PickEndpoint(basePath, epSet, "Function.ETCS_GetIsActive", "Function.GetIsActive", "Property.bIsETCS_Active", "Property.bIsActivated");
                            }
                            if (isSifaSvc)
                            {
                                if (string.IsNullOrEmpty(epSifaEnabled))
                                {
                                    epSifaEnabled = PickEndpoint(basePath, epSet,
                                        "Function.IsSifaEnabled", "Function.GetIsEnabled", "Function.IsEnabled", "Function.IsSifaActive",
                                        "Property.bSifaEnabled", "Property._IsEnabled");
                                }
                            }
                            if (isSifaSvc && string.IsNullOrEmpty(epSifa))
                            {
                                epSifa = PickEndpoint(basePath, epSet,
                                    "Function.Sifa_GetIsWarning", "Function.GetIsWarning", "Function.isWarningState", "Function.GetWarningState",
                                    "Function.isFirstWarning", "Function.isSecondWarning", "Function.GetSifaWarning",
                                    "Function.GetIsLightOn", "Function.GetLightState", "Function.GetSifaLight",
                                    "Function.GetSifaWarningState", "Function.GetAlertState",
                                    "Function.Sifa_GetLight", "Function.Sifa_GetWarning", "Function.Sifa_GetState",
                                    "Property.bIsWarning", "Property.bWarning", "Property.bIsLightOn", "Property.bLightActive",
                                    "Property.bIsSifaLightOn", "Property.bIsAlertActive", "Property.bIsTriggered",
                                    "Property.WarningState", "Property.LightState", "Property.SifaLight", "Property.SifaWarning");
                                if (string.IsNullOrEmpty(epSifa))
                                {
                                    foreach (string en in epSet)
                                    {
                                        string el = en.ToLowerInvariant();
                                        if ((el.Contains("warning") || el.Contains("light") || el.Contains("lamp") || el.Contains("alert") || el.Contains("melder")) &&
                                            !el.Contains("sound") && !el.Contains("audio") && !el.Contains("buzzer") && !el.Contains("horn") &&
                                            !el.Contains("timer") && !el.Contains("time") && !el.Contains("delay") && !el.Contains("interval") &&
                                            !el.Contains("amount") && !el.Contains("duration") && !el.Contains("threshold") && !el.Contains("limit") && !el.Contains("count") &&
                                            !el.Contains("max") && !el.Contains("min") && !el.Contains("default") &&
                                            !el.Contains("enable") && !el.Contains("isolat") && !el.Contains("switch") && !el.Contains("set"))
                                        {
                                            epSifa = basePath + "." + en;
                                            break;
                                        }
                                    }
                                }
                            }
                            if (isSifaPedal)
                            {
                                bool inActiveCab = activeCabNodes.Contains(cname);
                                if (inActiveCab || (!sifaPedalFromActiveCab && (string.IsNullOrEmpty(epSifaPedal) || string.IsNullOrEmpty(epSifaPedalAlt))))
                                {
                                    string candPedal = "";
                                    if (writableSet.Count > 0)
                                    {
                                        candPedal = PickEndpoint(basePath, writableSet,
                                            "Property.InputValue", "InputValue", "Function.SetInputValue",
                                            "Property.Value", "Value", "Property.NormalisedInputValue", "NormalisedInputValue",
                                            "Function.SetNormalisedInputValue");
                                        if (string.IsNullOrEmpty(candPedal) && !string.IsNullOrEmpty(firstWritable))
                                        {
                                            candPedal = basePath + "." + firstWritable;
                                        }
                                    }
                                    if (string.IsNullOrEmpty(candPedal))
                                    {
                                        candPedal = PickEndpoint(basePath, epSet,
                                            "Property.InputValue", "InputValue", "Function.SetInputValue",
                                            "Property.Value", "Value", "Property.NormalisedInputValue", "NormalisedInputValue");
                                    }
                                    if (!string.IsNullOrEmpty(candPedal))
                                    {
                                        if (inActiveCab)
                                        {
                                            if (!sifaPedalFromActiveCab)
                                            {
                                                epSifaPedal = candPedal;
                                                epSifaPedalAlt = "";
                                                sifaPedalFromActiveCab = true;
                                            }
                                            else if (string.IsNullOrEmpty(epSifaPedalAlt) && !candPedal.Equals(epSifaPedal, StringComparison.OrdinalIgnoreCase))
                                            {
                                                // Center-cab / dual-desk locos (e.g. BR 204 SifaReset_F + SifaReset_B) expose BOTH resets in active cab!
                                                epSifaPedalAlt = candPedal;
                                            }
                                        }
                                        else if (!sifaPedalFromActiveCab)
                                        {
                                            if (string.IsNullOrEmpty(epSifaPedal)) epSifaPedal = candPedal;
                                            else if (string.IsNullOrEmpty(epSifaPedalAlt) && !candPedal.Equals(epSifaPedal, StringComparison.OrdinalIgnoreCase)) epSifaPedalAlt = candPedal;
                                        }
                                    }
                                }
                            }
                            if (isAfbSvc)
                            {
                                if (string.IsNullOrEmpty(epAfb))
                                {
                                    epAfb = PickEndpoint(basePath, epSet,
                                        "Function.GetIsAFB_Active", "Function.GetIsAFBActive", "Function.AFB_GetIsActive", "Function.GetIsAFBEnabled", "Function.GetActiveState", "Function.GetIsActive",
                                        "Property.AFB_IsActive", "Property.AFBIsEnabled", "Property.bIsAFB_Active", "Property.Simulation_AFB_Active", "Property.bIsAFB_ModeSet", "Property.bIsActivated");
                                }
                                if (string.IsNullOrEmpty(epAfbTarget))
                                {
                                    epAfbTarget = PickEndpoint(basePath, epSet,
                                        "Function.GetAFB_TargetSpeedMS", "Function.AFB_GetTargetSpeedMS", "Function.GetTargetSpeedMS",
                                        "Function.GetAFB_TargetSpeed", "Function.GetTargetSpeed",
                                        "Property.AFB_Speed_MS", "Property.AFB_TargetSpeed_MS", "Property.AFB_TargetSpeedMS", "Property.AFB_ConfirmedSpeed", "Property.TargetSpeedMS", "Property.TargetSpeed");
                                }
                            }
                            if (isAfbLever)
                            {
                                bool inActiveCab = activeCabNodes.Contains(cname);
                                if (inActiveCab || (!afbLeverFromActiveCab && (string.IsNullOrEmpty(epAfbLever) || string.IsNullOrEmpty(epAfbLeverAlt))))
                                {
                                    string candLev = PickKmhLeverEndpoint(basePath, epSet);
                                    if (!string.IsNullOrEmpty(candLev))
                                    {
                                        if (inActiveCab)
                                        {
                                            epAfbLever = candLev;
                                            epAfbLeverAlt = "";
                                            afbLeverFromActiveCab = true;
                                        }
                                        else if (!afbLeverFromActiveCab)
                                        {
                                            if (string.IsNullOrEmpty(epAfbLever)) epAfbLever = candLev;
                                            else if (string.IsNullOrEmpty(epAfbLeverAlt) && !candLev.Equals(epAfbLever, StringComparison.OrdinalIgnoreCase)) epAfbLeverAlt = candLev;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Fallback: VirtualRailDriver Sifa pedal if cab didn't expose one
            if (string.IsNullOrEmpty(epSifaPedal))
            {
                Dictionary<string, object> vrd = GetJsonDict("/list/VirtualRailDriver", out tmpCode);
                object vrdEpsObj;
                if (vrd != null && vrd.TryGetValue("Endpoints", out vrdEpsObj))
                {
                    IEnumerable vrdEps = vrdEpsObj as IEnumerable;
                    if (vrdEps != null)
                    {
                        foreach (object eo in vrdEps)
                        {
                            Dictionary<string, object> ed = eo as Dictionary<string, object>;
                            if (ed == null) continue;
                            string en = GetStr(ed, "Name");
                            if (string.IsNullOrEmpty(en)) continue;
                            string el = en.ToLowerInvariant();
                            object wObj;
                            if (ed.TryGetValue("Writable", out wObj) && !ToBool(wObj)) continue;
                            if (el.Contains("alerter") || el.Contains("sifa") || el.Contains("vigil"))
                            {
                                epSifaPedal = "VirtualRailDriver." + en;
                                break;
                            }
                        }
                    }
                }
            }

            foreach (string p in paths)
            {
                string low = p.ToLowerInvariant();
                if (low == "driveraid.trackdata" || low.EndsWith(".trackdata")) epTrack = p;
                else if (low == "driveraid.data") epDa = p;
                else if (low == "driveraid.playerinfo" || low.EndsWith(".playerinfo")) epPlayer = p;
                else if (low == "timeofday.data") epTime = p;
                else if (low.EndsWith(".hud_getspeed") || (low.Contains("hud_getspeed") && !low.Contains("limit") && !low.Contains("control") && !low.Contains("target") && !low.Contains("max") && !low.Contains("set"))) epSpeed = p;
                else if (low.Contains("hud_getspeedlimit")) epSpeedLim = p;
                else if (low.Contains("hud_getgradient") || low.Contains("hud_getslope")) epGrad = p;
                else if (low.EndsWith(".hud_gettractiveeffort") || (string.IsNullOrEmpty(epTractive) && (low.EndsWith(".hud_getammeter") || (low.Contains("gettractiveeffort") && !low.Contains("target") && !low.Contains("max"))))) epTractive = p;
                else if (low.Contains("hud_getpower") || low.Contains("hud_getthrottle") || (string.IsNullOrEmpty(epPower) && (low.Contains(".throttle.") || low.Contains(".mastercontroller.") || low.Contains(".powerhandle.")) && (low.Contains("value") || low.Contains("normalised")))) epPower = p;
                else if (low.Contains("hud_gettrainbrake") || low.Contains("hud_getbrakehandle") || (string.IsNullOrEmpty(epBrake) && low.Contains("hud_getbrake") && !low.Contains("gauge") && !low.Contains("pipe") && !low.Contains("cylinder") && !low.Contains("reservoir"))) epBrake = p;
                else if (string.IsNullOrEmpty(epBrake) && (low.Contains("trainbrake") || low.Contains("dynamicbrake") || low.Contains("brakehandle")) && !low.Contains("gauge") && (low.Contains("value") || low.Contains("normalised"))) epBrake = p;
                else if (low.EndsWith(".hud_getdirection") || (string.IsNullOrEmpty(epRev) && low.Contains("hud_getreverser") && !low.Contains("cutoff")) || (string.IsNullOrEmpty(epRev) && low.Contains("reverser") && !low.Contains("cutoff") && (low.Contains("value") || low.Contains("state")))) epRev = p;
                else if (low.Contains("brakepipe") && !low.Contains("changed") && !low.Contains("handle") && !low.Contains("delegate") && !low.Contains("event") && !low.Contains("cutoff") && !low.Contains("valve")) epPipe = p;
                else if (low.Contains("hud_getisslipping") || low.Contains("wheelslip")) epSlip = p;
                else if (string.IsNullOrEmpty(epLzbOverspeed) && (low.EndsWith(".afbislzbgactive") || (low.Contains("lzb") && (low.Contains("overspeed") || low.EndsWith(".lzb_g") || low.EndsWith(".lm_g") || low.EndsWith(".indicator_g"))))) epLzbOverspeed = p;
                else if (string.IsNullOrEmpty(epLzbMaxSpd) && low.EndsWith(".afbmaxpermissablespeedfromlzb")) epLzbMaxSpd = p;
                else if (string.IsNullOrEmpty(epEtcs) && low.Contains("etcs") && !low.Contains("isolation") && !low.Contains("switch") && !low.Contains("control") && !low.Contains("acknowledge") && !low.Contains("cutout") && !low.Contains("button") && (low.Contains("active") || low.Contains("enabled") || low.Contains("state") || low.Contains("mode") || low.Contains("level"))) epEtcs = p;
                else if (string.IsNullOrEmpty(epLzb) && low.Contains("lzb") && !low.Contains("isolation") && !low.Contains("switch") && !low.Contains("cutout") && !low.Contains("emergencystop") && !low.Contains("fuse") && !low.Contains("stoer") && (low.Contains("active") || low.Contains("enabled") || low.Contains("state") || low.Contains("value") || low.Contains("ue"))) epLzb = p;
                else if (string.IsNullOrEmpty(epPzb) && low.Contains("pzb") && !low.Contains("isolation") && !low.Contains("switch") && !low.Contains("cutout") && !low.Contains("override") && !low.Contains("release") && !low.Contains("acknowledge") && !low.Contains("fuse") && !low.Contains("stoer") && (low.Contains("active") || low.Contains("enabled") || low.Contains("state") || low.Contains("value"))) epPzb = p;
                else if (string.IsNullOrEmpty(epSifa) && low.Contains("sifa") && !low.Contains("switch") && !low.Contains("isolation") && !low.Contains("pedal") && !low.Contains("button") && !low.Contains("fuse") && !low.Contains("stoer") && (low.Contains("warning") || low.Contains("light") || low.Contains("lamp") || low.Contains("alert"))) epSifa = p;
                else if (string.IsNullOrEmpty(epAfb) && (low.EndsWith(".isafbactive") || low.EndsWith(".simulation_afbcontroller_isactive") || (low.Contains("afb") && !low.Contains("defaultinputvalue") && !low.Contains("valuemapping") && !low.Contains("afb_controller") && !low.Contains("locked") && !low.Contains("lock") && !low.Contains("pending") && !low.Contains("lzb") && (low.Contains("active") || low.Contains("enabled"))))) epAfb = p;
                else if (string.IsNullOrEmpty(epAfbTarget) && (low.EndsWith(".afbcurrentspeedsetpoint") || low.EndsWith(".simulation_afbcontroller_setpoint") || low.EndsWith(".is_gettargetspeedms") || low.EndsWith(".hud_getspeedcontroltarget"))) epAfbTarget = p;
                else if (string.IsNullOrEmpty(epGnt) && low.Contains("gnt") && !low.Contains("isolation") && !low.Contains("switch") && (low.Contains("active") || low.Contains("aktive") || low.Contains("insidegnt"))) epGnt = p;
                else if (string.IsNullOrEmpty(epNeitec) && (low.Contains("neitec") || low.Contains("gst_switch") || low.Contains("tilt")) && !low.Contains("gameplaytag") && (low.Contains("activated") || low.Contains("currentoutput") || low.Contains("tilt"))) epNeitec = p;
                else if (string.IsNullOrEmpty(epDoors) && low.Contains("door") && (low.Contains("open") || low.Contains("state"))) epDoors = p;

                if (string.IsNullOrEmpty(loco) && p.StartsWith("CurrentDrivableActor.", StringComparison.OrdinalIgnoreCase))
                {
                    string[] parts = p.Split('.');
                    if (parts.Length >= 2 && !parts[1].Equals("Function", StringComparison.OrdinalIgnoreCase))
                    {
                        loco = parts[1];
                    }
                }
            }

            // Query real locomotive class from CurrentDrivableActor.ObjectClass / ObjectName (gives exact BR number e.g. RVP_DB_BR430_A_C!)
            double detectedClassVmax = 0.0;
            if (hasCda)
            {
                List<string> metaParts = new List<string>();
                foreach (string metaEp in new[] { "CurrentDrivableActor.ObjectClass", "CurrentDrivableActor.ObjectName", "CurrentDrivableActor.VehicleID" })
                {
                    Dictionary<string, object> mo = GetJsonDict("/get/" + metaEp, out tmpCode);
                    if (mo == null) continue;
                    Dictionary<string, object> mv = GetDict(mo, "Values") ?? mo;
                    if (mv == null) continue;
                    foreach (KeyValuePair<string, object> kv in mv)
                    {
                        string sv = kv.Value != null ? kv.Value.ToString().Trim() : "";
                        if (string.IsNullOrEmpty(sv) || sv.Equals("Success", StringComparison.OrdinalIgnoreCase)) continue;
                        if (sv.Equals("CurrentDrivableActor", StringComparison.OrdinalIgnoreCase) || sv.StartsWith("ModelChildActorComponent", StringComparison.OrdinalIgnoreCase)) continue;
                        bool dup = false;
                        for (int mi = 0; mi < metaParts.Count; mi++)
                        {
                            if (metaParts[mi].IndexOf(sv, StringComparison.OrdinalIgnoreCase) >= 0 || sv.IndexOf(metaParts[mi], StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                if (sv.Length > metaParts[mi].Length) metaParts[mi] = sv;
                                dup = true;
                                break;
                            }
                        }
                        if (!dup) metaParts.Add(sv);
                    }
                }
                if (metaParts.Count > 0)
                {
                    string rawClass = string.Join(" | ", metaParts.ToArray());
                    loco = rawClass;
                    detectedClassVmax = InferTrainClassVmaxKmh(rawClass);
                }
            }

            // Query CurrentFormation for full consist (every coupled locomotive + wagon ObjectClass, FormationLength, and any Mass/Length properties!)
            double formLenM = 0.0;
            double formMassT = 0.0;
            double formMaxSpdKmh = 0.0;
            double formCargoMassT = 0.0;
            List<string> formVehicles = new List<string>();
            List<TswFormationVehicleInfo> formVehicleDetails = new List<TswFormationVehicleInfo>();
            List<string> formEps = new List<string>();
            if (hasCda)
            {
                try
                {
                    Dictionary<string, object> fmList = GetJsonDict("/list/CurrentFormation", out tmpCode);
                    if (fmList != null)
                    {
                        List<string> fmChildNodes = new List<string>();
                        object fNodesObj;
                        if (fmList.TryGetValue("Nodes", out fNodesObj))
                        {
                            IEnumerable fNodesEnum = fNodesObj as IEnumerable;
                            if (fNodesEnum != null && !(fNodesObj is string))
                            {
                                foreach (object item in fNodesEnum)
                                {
                                    Dictionary<string, object> nd = item as Dictionary<string, object>;
                                    if (nd == null) continue;
                                    string nName = GetStr(nd, "Name");
                                    if (!string.IsNullOrEmpty(nName)) fmChildNodes.Add(nName);
                                }
                            }
                        }

                        string epFmLen = "";
                        string epFmMass = "";
                        object fEpsObj;
                        if (fmList.TryGetValue("Endpoints", out fEpsObj))
                        {
                            IEnumerable fEpsEnum = fEpsObj as IEnumerable;
                            if (fEpsEnum != null && !(fEpsObj is string))
                            {
                                foreach (object item in fEpsEnum)
                                {
                                    Dictionary<string, object> ed = item as Dictionary<string, object>;
                                    if (ed == null) continue;
                                    string eName = GetStr(ed, "Name");
                                    if (string.IsNullOrEmpty(eName)) continue;
                                    if (formEps.Count < 40) formEps.Add("CF." + eName);
                                    string el = eName.ToLowerInvariant();
                                    if (string.IsNullOrEmpty(epFmLen) && el.Contains("length")) epFmLen = "CurrentFormation." + eName;
                                    if (string.IsNullOrEmpty(epFmMass) && (el.Contains("mass") || el.Contains("weight"))) epFmMass = "CurrentFormation." + eName;
                                }
                            }
                        }
                        if (string.IsNullOrEmpty(epFmLen)) epFmLen = "CurrentFormation.FormationLength";

                        // Read FormationLength (could be meters, cm > 4000, or vehicle count if <= child count)
                        double? rawLen = ReadFirstNumEndpoint(epFmLen);
                        if (rawLen.HasValue && rawLen.Value > 0 && rawLen.Value < 1000000.0)
                        {
                            double lv = rawLen.Value;
                            if (lv > 4000.0) lv = lv / 100.0; // Unreal cm -> m
                            if (fmChildNodes.Count == 0 || lv >= fmChildNodes.Count * 8.0)
                            {
                                formLenM = lv;
                            }
                        }
                        if (!string.IsNullOrEmpty(epFmMass))
                        {
                            double? rawMass = ReadFirstNumEndpoint(epFmMass);
                            if (rawMass.HasValue && rawMass.Value > 0 && rawMass.Value < 100000000.0)
                            {
                                formMassT = rawMass.Value > 12000.0 ? (rawMass.Value / 1000.0) : rawMass.Value;
                            }
                        }

                        // Inspect first vehicle node to see if TSW exposes per-vehicle Mass / Weight / Length endpoints
                        string vehMassEp = "";
                        string vehLenEp = "";
                        string vehClsEp = "ObjectClass";
                        bool hasPhysComp = false;
                        if (fmChildNodes.Count > 0)
                        {
                            string v0Node = "CurrentFormation/" + fmChildNodes[0];
                            double? exactFormLen = ReadFirstNumEndpoint(v0Node + "/RailVehiclePhysicsComponent0.Function.GetFormationLength");
                            if (exactFormLen.HasValue && exactFormLen.Value > 0)
                            {
                                double fl = exactFormLen.Value;
                                if (fl > 4000.0) fl = fl / 100.0;
                                if (fl >= 5.0 && fl < 5000.0) formLenM = fl;
                            }
                            double? exactMaxSpd = ReadFirstNumEndpoint(v0Node + "/RailVehiclePhysicsComponent0.Function.GetFormationMaxSpeed");
                            if (exactMaxSpd.HasValue && exactMaxSpd.Value > 2.0)
                            {
                                if (exactMaxSpd.Value < 150.0) formMaxSpdKmh = exactMaxSpd.Value * 3.6;
                                else if (exactMaxSpd.Value <= 450.0) formMaxSpdKmh = exactMaxSpd.Value;
                            }
                            hasPhysComp = exactFormLen.HasValue
                                || exactMaxSpd.HasValue
                                || ReadFirstNumEndpoint(v0Node + "/RailVehiclePhysicsComponent0.Function.GetLengthBetweenCouplers").HasValue
                                || ReadFirstNumEndpoint(v0Node + "/RailVehiclePhysicsComponent0.Function.GetLength").HasValue;

                            Dictionary<string, object> v0List = GetJsonDict("/list/" + v0Node, out tmpCode);
                            if (v0List != null)
                            {
                                object v0EpsObj;
                                if (v0List.TryGetValue("Endpoints", out v0EpsObj))
                                {
                                    IEnumerable v0EpsEnum = v0EpsObj as IEnumerable;
                                    if (v0EpsEnum != null && !(v0EpsObj is string))
                                    {
                                        foreach (object item in v0EpsEnum)
                                        {
                                            Dictionary<string, object> ed = item as Dictionary<string, object>;
                                            if (ed == null) continue;
                                            string eName = GetStr(ed, "Name");
                                            if (string.IsNullOrEmpty(eName)) continue;
                                            if (formEps.Count < 60) formEps.Add("V0." + eName);
                                            string el = eName.ToLowerInvariant();
                                            if (string.IsNullOrEmpty(vehMassEp) && (el.Contains("mass") || el.Contains("weight")) && !el.Contains("brake"))
                                                vehMassEp = eName;
                                            if (string.IsNullOrEmpty(vehLenEp) && el.Contains("length") && !el.Contains("platform"))
                                                vehLenEp = eName;
                                        }
                                    }
                                }
                            }
                        }

                        // Query every vehicle in formation (up to 64 vehicles)
                        int maxVeh = Math.Min(fmChildNodes.Count, 64);
                        double sumMassT = 0.0;
                        double sumLenM = 0.0;
                        double sumPhysLenM = 0.0;
                        double sumCargoMassT = 0.0;
                        for (int vi = 0; vi < maxVeh; vi++)
                        {
                            string vNode = "CurrentFormation/" + fmChildNodes[vi];
                            string vCls = "";
                            foreach (string epN in new[] { vehClsEp, "ObjectName" })
                            {
                                Dictionary<string, object> vo = GetJsonDict("/get/" + vNode + "." + epN, out tmpCode);
                                if (vo == null) continue;
                                Dictionary<string, object> vv = GetDict(vo, "Values") ?? vo;
                                if (vv == null) continue;
                                foreach (KeyValuePair<string, object> kv in vv)
                                {
                                    string sv = kv.Value != null ? kv.Value.ToString().Trim() : "";
                                    if (!string.IsNullOrEmpty(sv) && !sv.Equals("Success", StringComparison.OrdinalIgnoreCase))
                                    {
                                        vCls = sv;
                                        break;
                                    }
                                }
                                if (!string.IsNullOrEmpty(vCls)) break;
                            }
                            if (!string.IsNullOrEmpty(vCls)) formVehicles.Add(vCls);

                            TswFormationVehicleInfo vInfo = new TswFormationVehicleInfo();
                            vInfo.vehicleClass = vCls;
                            vInfo.cargoLoad = -1.0;

                            if (hasPhysComp)
                            {
                                double? vCoupler = ReadFirstNumEndpoint(vNode + "/RailVehiclePhysicsComponent0.Function.GetLengthBetweenCouplers");
                                if (!vCoupler.HasValue || vCoupler.Value <= 0)
                                    vCoupler = ReadFirstNumEndpoint(vNode + "/RailVehiclePhysicsComponent0.Function.GetLength");
                                if (vCoupler.HasValue && vCoupler.Value > 0 && vCoupler.Value < 100000.0)
                                {
                                    double lm = vCoupler.Value > 200.0 ? (vCoupler.Value / 100.0) : vCoupler.Value;
                                    vInfo.lengthM = Math.Round(lm, 2);
                                    sumPhysLenM += lm;
                                }

                                double? vAx = ReadFirstNumEndpoint(vNode + "/RailVehiclePhysicsComponent0.Function.GetAxleCount");
                                if (vAx.HasValue && vAx.Value >= 1.0 && vAx.Value <= 24.0)
                                    vInfo.axleCount = (int)Math.Round(vAx.Value);

                                double? vCargoKg = ReadFirstNumEndpoint(vNode + "/RailVehiclePhysicsComponent0.Function.GetMassOfCargo");
                                if (vCargoKg.HasValue && vCargoKg.Value >= 0.0 && vCargoKg.Value < 500000.0)
                                {
                                    double cTons = vCargoKg.Value / 1000.0;
                                    vInfo.cargoMassT = Math.Round(cTons, 3);
                                    sumCargoMassT += cTons;
                                }
                            }

                            bool? emptyFlag = ReadFirstBoolEndpoint(vNode + ".Function.IsCargoEmpty");
                            if (emptyFlag.HasValue)
                            {
                                vInfo.hasCargoApi = true;
                                vInfo.isCargoEmpty = emptyFlag.Value;
                                if (vInfo.isCargoEmpty)
                                {
                                    vInfo.cargoLoad = 0.0;
                                }
                                else
                                {
                                    double? loadVal = ReadFirstNumEndpoint(vNode + ".Function.GetCargoLoad");
                                    if (loadVal.HasValue && loadVal.Value >= 0.0)
                                        vInfo.cargoLoad = Math.Round(Math.Max(0.0, Math.Min(1.0, loadVal.Value)), 3);
                                }
                            }
                            if (!vInfo.hasCargoApi && vInfo.cargoMassT > 0.05)
                            {
                                vInfo.hasCargoApi = true;
                                vInfo.isCargoEmpty = false;
                            }
                            formVehicleDetails.Add(vInfo);

                            if (!string.IsNullOrEmpty(vehMassEp))
                            {
                                double? vm = ReadFirstNumEndpoint(vNode + "." + vehMassEp);
                                if (vm.HasValue && vm.Value > 0 && vm.Value < 10000000.0)
                                    sumMassT += (vm.Value > 1000.0 ? (vm.Value / 1000.0) : vm.Value);
                            }
                            if (formLenM <= 0 && !string.IsNullOrEmpty(vehLenEp))
                            {
                                double? vl = ReadFirstNumEndpoint(vNode + "." + vehLenEp);
                                if (vl.HasValue && vl.Value > 0 && vl.Value < 100000.0)
                                    sumLenM += (vl.Value > 200.0 ? (vl.Value / 100.0) : vl.Value);
                            }
                        }
                        if (formMassT <= 0 && sumMassT > 5.0) formMassT = sumMassT;
                        if (formLenM <= 0 && sumPhysLenM > 5.0) formLenM = sumPhysLenM;
                        if (formLenM <= 0 && sumLenM > 5.0) formLenM = sumLenM;
                        formCargoMassT = sumCargoMassT;

                        // If CurrentDrivableActor didn't yield a clean loco name, fall back to Formation[0]
                        if ((string.IsNullOrEmpty(loco) || loco.StartsWith("ModelChildActorComponent", StringComparison.OrdinalIgnoreCase)) && formVehicles.Count > 0)
                        {
                            loco = formVehicles[0];
                            if (detectedClassVmax <= 0) detectedClassVmax = InferTrainClassVmaxKmh(loco);
                        }
                    }
                }
                catch { }
            }

            // Direct probe fallbacks for standard TSW HUD_Get* functions (in case /list omitted nested functions)
            if (hasCda)
            {
                if (string.IsNullOrEmpty(epTractive))
                {
                    epTractive = ProbeFirstValid(
                        "CurrentDrivableActor.Function.HUD_GetTractiveEffort",
                        "CurrentDrivableActor.Function.HUD_GetAmmeter");
                }
                if (string.IsNullOrEmpty(epPower))
                {
                    epPower = ProbeFirstValid(
                        "CurrentDrivableActor.Function.HUD_GetPowerHandle",
                        "CurrentDrivableActor.Function.HUD_GetThrottle",
                        "CurrentDrivableActor.Function.HUD_GetAcceleration");
                }
                if (string.IsNullOrEmpty(epBrake))
                {
                    epBrake = ProbeFirstValid(
                        "CurrentDrivableActor.Function.HUD_GetTrainBrakeHandle",
                        "CurrentDrivableActor.Function.HUD_GetBrakeHandle",
                        "CurrentDrivableActor.Function.HUD_GetTrainBrake",
                        "CurrentDrivableActor.Function.HUD_GetDynamicBrake");
                }
                if (string.IsNullOrEmpty(epRev))
                {
                    epRev = ProbeFirstValid(
                        "CurrentDrivableActor.Function.HUD_GetDirection",
                        "CurrentDrivableActor.Function.HUD_GetReverser");
                }
                if (string.IsNullOrEmpty(epPipe))
                {
                    epPipe = ProbeFirstValid(
                        "CurrentDrivableActor.Property.SimPara_BrakePipe_PressureBarG",
                        "CurrentDrivableActor.Function.HUD_GetBrakePipe",
                        "CurrentDrivableActor.Function.HUD_GetBrakePipePressure",
                        "CurrentDrivableActor.Function.HUD_GetBrakeCylinderPressure");
                }
                if (string.IsNullOrEmpty(epGrad))
                {
                    epGrad = ProbeFirstValid(
                        "CurrentDrivableActor.Function.HUD_GetGradient",
                        "CurrentDrivableActor.Function.HUD_GetIncline");
                }
                if (string.IsNullOrEmpty(epSpeedLim))
                {
                    epSpeedLim = ProbeFirstValid("CurrentDrivableActor.Function.HUD_GetSpeedLimit");
                }
                if (string.IsNullOrEmpty(epSifa))
                {
                    string hudAlert = ProbeFirstValid("CurrentDrivableActor.Function.HUD_GetAlerter");
                    if (!string.IsNullOrEmpty(hudAlert))
                    {
                        epSifa = hudAlert;
                        sifaEpIsGenericHud = true;
                    }
                }
                if (string.IsNullOrEmpty(epAfbTarget))
                {
                    epAfbTarget = ProbeFirstValid("CurrentDrivableActor.Function.HUD_GetSpeedControlTarget");
                }
            }
            if (string.IsNullOrEmpty(epDa))
            {
                epDa = ProbeFirstValid("DriverAid.Data");
            }

            Dictionary<string, string> bound = new Dictionary<string, string>();
            if (!string.IsNullOrEmpty(epSpeed)) bound["speed"] = epSpeed;
            if (!string.IsNullOrEmpty(epTractive)) bound["tractive"] = epTractive;
            if (!string.IsNullOrEmpty(epPower)) bound["power"] = epPower;
            if (!string.IsNullOrEmpty(epBrake)) bound["brake"] = epBrake;
            if (!string.IsNullOrEmpty(epRev)) bound["reverser"] = epRev;
            if (!string.IsNullOrEmpty(epPipe)) bound["brakePipe"] = epPipe;
            if (!string.IsNullOrEmpty(epPzb)) bound["pzb"] = epPzb;
            else if (!string.IsNullOrEmpty(epIndusiActive)) bound["pzb"] = epIndusiActive;
            if (!string.IsNullOrEmpty(epPzbEnabled)) bound["pzbEnabled"] = epPzbEnabled;
            if (!string.IsNullOrEmpty(epPzbMaxSpd)) bound["pzbMaxSpd"] = epPzbMaxSpd;
            if (!string.IsNullOrEmpty(epPzbMode)) bound["pzbMode"] = epPzbMode;
            if (!string.IsNullOrEmpty(epPzbInfluence)) bound["pzbInfluence"] = epPzbInfluence;
            if (!string.IsNullOrEmpty(epPzb1000)) bound["pzb1000"] = epPzb1000;
            if (!string.IsNullOrEmpty(epPzb500)) bound["pzb500"] = epPzb500;
            if (!string.IsNullOrEmpty(epIndusiActive)) bound["indusiActive"] = epIndusiActive;
            if (!string.IsNullOrEmpty(epIndusiMode)) bound["indusiMode"] = epIndusiMode;
            if (!string.IsNullOrEmpty(epIndusiBlueLight)) bound["indusiBlueLight"] = epIndusiBlueLight;
            if (!string.IsNullOrEmpty(epIndusiYellowLight)) bound["indusiYellowLight"] = epIndusiYellowLight;
            if (!string.IsNullOrEmpty(epIndusiYellowFlash)) bound["indusiYellowFlash"] = epIndusiYellowFlash;
            if (!string.IsNullOrEmpty(epIndusiOpActive)) bound["indusiOpActive"] = epIndusiOpActive;
            if (!string.IsNullOrEmpty(epIndusiVigilance)) bound["indusiVigilance"] = epIndusiVigilance;
            if (!string.IsNullOrEmpty(epIndusiEmerg)) bound["indusiEmerg"] = epIndusiEmerg;
            if (!string.IsNullOrEmpty(epIndusiBrakeVented)) bound["indusiBrakeVented"] = epIndusiBrakeVented;
            if (!string.IsNullOrEmpty(epIndusiBefehl)) bound["indusiBefehl"] = epIndusiBefehl;
            if (!string.IsNullOrEmpty(epIndusi1000Speed)) bound["indusi1000Speed"] = epIndusi1000Speed;
            if (!string.IsNullOrEmpty(epIndusi500Speed)) bound["indusi500Speed"] = epIndusi500Speed;
            if (!string.IsNullOrEmpty(epIndusi500Active)) bound["indusi500Active"] = epIndusi500Active;
            if (!string.IsNullOrEmpty(epIndusiRestricted)) bound["indusiRestricted"] = epIndusiRestricted;
            if (!string.IsNullOrEmpty(epLzb)) bound["lzb"] = epLzb;
            if (!string.IsNullOrEmpty(epLzbMaxSpd)) bound["lzbMaxSpd"] = epLzbMaxSpd;
            if (!string.IsNullOrEmpty(epLzbTargetSpd)) bound["lzbTargetSpd"] = epLzbTargetSpd;
            if (!string.IsNullOrEmpty(epLzbTargetDist)) bound["lzbTargetDist"] = epLzbTargetDist;
            if (!string.IsNullOrEmpty(epLzbShowBar)) bound["lzbShowBar"] = epLzbShowBar;
            if (!string.IsNullOrEmpty(epLzbTargetActive)) bound["lzbTargetActive"] = epLzbTargetActive;
            if (!string.IsNullOrEmpty(epLzbOverspeed)) bound["lzbOverspeed"] = epLzbOverspeed;
            if (!string.IsNullOrEmpty(epLzbEnde)) bound["lzbEnde"] = epLzbEnde;
            if (!string.IsNullOrEmpty(epEtcs)) bound["etcs"] = epEtcs;
            if (!string.IsNullOrEmpty(epSifa)) bound["sifa"] = epSifa;
            if (!string.IsNullOrEmpty(epSifaEnabled)) bound["sifaEnabled"] = epSifaEnabled;
            if (!string.IsNullOrEmpty(epSifaPedal)) bound["sifaPedal"] = epSifaPedal;
            if (!string.IsNullOrEmpty(epSifaPedalAlt)) bound["sifaPedalAlt"] = epSifaPedalAlt;
            if (!string.IsNullOrEmpty(epAfb)) bound["afb"] = epAfb;
            if (!string.IsNullOrEmpty(epAfbTarget)) bound["afbTarget"] = epAfbTarget;
            if (!string.IsNullOrEmpty(epAfbLever)) bound["afbPreselect"] = epAfbLever;
            if (!string.IsNullOrEmpty(epGntEnabled)) bound["gntEnabled"] = epGntEnabled;
            if (!string.IsNullOrEmpty(epGnt)) bound["gnt"] = epGnt;
            if (!string.IsNullOrEmpty(epNeitec)) bound["neitec"] = epNeitec;

            string pzbVariant = "";
            if (foundIndusi) pzbVariant = foundI60R ? "I60R" : "I60";
            else if (foundPzb90 || !string.IsNullOrEmpty(epPzb)) pzbVariant = "PZB90";

            string newCabSig = loco + "|" + pzbVariant + "|" + epPzb + "|" + epIndusiActive + "|" + epLzb + "|" + epSifaPedal + "|" + epAfbLever + "|" + paths.Count;

            HashSet<string> objIdxSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int pi = 0; pi < paths.Count; pi++)
            {
                string pRaw = paths[pi];
                if (string.IsNullOrEmpty(pRaw)) continue;
                string pNorm = pRaw.StartsWith("Root/", StringComparison.OrdinalIgnoreCase) ? pRaw.Substring(5) : pRaw;
                if (!pNorm.StartsWith("Objectives/", StringComparison.OrdinalIgnoreCase)) continue;
                string rest = pNorm.Substring("Objectives/".Length);
                if (rest.Length == 0) continue;
                bool allDigits = true;
                for (int ci = 0; ci < rest.Length; ci++)
                {
                    if (rest[ci] < '0' || rest[ci] > '9') { allDigits = false; break; }
                }
                if (allDigits) objIdxSet.Add(rest);
            }
            int discoveredObjCount = objIdxSet.Count;

            lock (_lock)
            {
                bool afbLeverChanged = !string.Equals(_epAfbLever, epAfbLever, StringComparison.OrdinalIgnoreCase)
                    || !string.Equals(_epAfbLeverAlt, epAfbLeverAlt, StringComparison.OrdinalIgnoreCase);
                if (newCabSig != _lastCabSignature)
                {
                    _lastCabSignature = newCabSig;
                    _sifaGenericConfirmed = false;
                    _pzbMaxSpdIsKmh = false;
                    afbLeverChanged = true;
                    ClearIndusiStateLocked(false);
                }
                if (!foundIndusi)
                {
                    ClearIndusiStateLocked(true);
                }
                _pzbVariant = pzbVariant;
                _epIndusiActive = epIndusiActive;
                _epIndusiMode = epIndusiMode;
                _epIndusiBlueLight = epIndusiBlueLight;
                _epIndusiYellowLight = epIndusiYellowLight;
                _epIndusiYellowFlash = epIndusiYellowFlash;
                _epIndusiOpActive = epIndusiOpActive;
                _epIndusiVigilance = epIndusiVigilance;
                _epIndusiEmerg = epIndusiEmerg;
                _epIndusiBrakeVented = epIndusiBrakeVented;
                _epIndusiBefehl = epIndusiBefehl;
                _epIndusi1000Speed = epIndusi1000Speed;
                _epIndusi500Speed = epIndusi500Speed;
                _epIndusi500Active = epIndusi500Active;
                _epIndusiRestricted = epIndusiRestricted;
                _epTrackData = epTrack;
                _epDriverAidData = epDa;
                _epPlayerInfo = epPlayer;
                _epTimeOfDay = epTime;
                _epSpeed = epSpeed;
                _epSpeedLimit = epSpeedLim;
                _epGradient = epGrad;
                _epPower = epPower;
                _epTractive = epTractive;
                _epBrake = epBrake;
                _epReverser = epRev;
                _epBrakePipe = epPipe;
                _epSlipping = epSlip;
                _epPzb = epPzb;
                _epPzbEnabled = epPzbEnabled;
                _epPzbMaxSpd = epPzbMaxSpd;
                _epPzbMode = epPzbMode;
                _epPzbInfluence = epPzbInfluence;
                _epPzb1000 = epPzb1000;
                _epPzb500 = epPzb500;
                _epPzbRestr = epPzbRestr;
                _epPzbBef40 = epPzbBef40;
                _epPzbEmerg = epPzbEmerg;
                _epLzb = epLzb;
                _epLzbMaxSpd = epLzbMaxSpd;
                _epLzbTargetSpd = epLzbTargetSpd;
                _epLzbTargetDist = epLzbTargetDist;
                _epLzbShowBar = epLzbShowBar;
                _epLzbTargetActive = epLzbTargetActive;
                _epLzbOverspeed = epLzbOverspeed;
                _epLzbEnde = epLzbEnde;
                _epEtcs = epEtcs;
                _epSifa = epSifa;
                _sifaEpIsGenericHud = sifaEpIsGenericHud;
                _epSifaEnabled = epSifaEnabled;
                _epSifaPedal = epSifaPedal;
                _epSifaPedalAlt = epSifaPedalAlt;
                _epAfb = epAfb;
                _epAfbTarget = epAfbTarget;
                _epAfbLever = epAfbLever;
                _epAfbLeverAlt = epAfbLeverAlt;
                if (afbLeverChanged || string.IsNullOrEmpty(epAfbLever))
                {
                    _afbPreselectKmh = -1.0;
                    _afbLeverLast1 = -1.0;
                    _afbLeverLast2 = -1.0;
                    _afbLeverActiveSlot = 0;
                    _afbLever1Invalid = false;
                    _afbLever2Invalid = false;
                    _afbLeverEverNonZero = false;
                }
                _epGntEnabled = epGntEnabled;
                _epGnt = epGnt;
                _epGntPermSpd = epGntPermSpd;
                _epGntBrakeCurve = epGntBrakeCurve;
                _epNeitec = epNeitec;
                _epDoors = epDoors;
                if (string.IsNullOrEmpty(epLzb)) _lzbHasLiveState = false;
                _boundEndpoints = bound;
                if (!string.IsNullOrEmpty(loco)) _locoName = loco;
                _locoClassVmaxKmh = detectedClassVmax;
                if (formVehicles.Count > 0 || formLenM > 0 || formEps.Count > 0 || formVehicleDetails.Count > 0 || formMaxSpdKmh > 0)
                {
                    _formationLengthM = formLenM;
                    _formationMassT = formMassT;
                    _discoveredFormationMaxSpeedKmh = formMaxSpdKmh;
                    if (formMaxSpdKmh > 0) _formationMaxSpeedKmh = formMaxSpdKmh;
                    _formationCargoMassT = formCargoMassT;
                    _formationVehicles = formVehicles;
                    _formationVehicleDetails = formVehicleDetails;
                    _formationEndpoints = formEps;
                }

                _discoveredNodes = paths.Count > 240 ? paths.GetRange(0, 240) : paths;
                if (discoveredObjCount != _objectiveCount)
                {
                    _objectiveCount = discoveredObjCount;
                    _lastObjectivePollUtc = DateTime.MinValue;
                    if (discoveredObjCount == 0)
                    {
                        _objectiveCurrent = -1;
                        _objectiveCompleted = "";
                    }
                }
            }
        }

        private void CollectNodePaths(Dictionary<string, object> node, string prefix, List<string> acc, int depth)
        {
            if (node == null || depth > 4 || acc.Count > 400) return;

            string nodePath = GetStr(node, "NodePath");
            if (!string.IsNullOrEmpty(nodePath) && !acc.Contains(nodePath))
            {
                acc.Add(nodePath);
            }

            object nodesObj;
            if (node.TryGetValue("Nodes", out nodesObj))
            {
                IEnumerable items = nodesObj as IEnumerable;
                if (items != null)
                {
                    foreach (object item in items)
                    {
                        Dictionary<string, object> child = item as Dictionary<string, object>;
                        if (child == null) continue;
                        string childPath = GetStr(child, "NodePath");
                        string childName = GetStr(child, "Name");
                        string full = !string.IsNullOrEmpty(childPath)
                            ? childPath
                            : (!string.IsNullOrEmpty(prefix) && !string.IsNullOrEmpty(childName) ? prefix + "." + childName : childName);
                        if (!string.IsNullOrEmpty(full) && !acc.Contains(full))
                        {
                            acc.Add(full);
                        }
                        CollectNodePaths(child, full, acc, depth + 1);
                    }
                }
            }

            object endpointsObj;
            if (node.TryGetValue("Endpoints", out endpointsObj))
            {
                IEnumerable items = endpointsObj as IEnumerable;
                if (items != null)
                {
                    foreach (object item in items)
                    {
                        Dictionary<string, object> ep = item as Dictionary<string, object>;
                        if (ep == null) continue;
                        string name = GetStr(ep, "Name");
                        if (!string.IsNullOrEmpty(name))
                        {
                            string full = string.IsNullOrEmpty(prefix) ? name : (prefix + "." + name);
                            if (!acc.Contains(full)) acc.Add(full);
                        }
                    }
                }
            }
        }

        private void ParseTimeOfDay(Dictionary<string, object> root)
        {
            if (root == null) return;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            string iso = FirstStr(vals, "LocalTimeISO8601", "ISO8601", "LocalTime", "DateTime", "Time");
            if (!string.IsNullOrEmpty(iso))
            {
                string hhmmss = "";
                int tIdx = iso.IndexOf('T');
                if (tIdx >= 0 && iso.Length >= tIdx + 9)
                {
                    hhmmss = iso.Substring(tIdx + 1, 8);
                }
                else if (iso.Length >= 8 && iso[2] == ':')
                {
                    hhmmss = iso.Substring(0, 8);
                }
                lock (_lock)
                {
                    _simTimeIso = iso;
                    if (!string.IsNullOrEmpty(hhmmss)) _simTime = hhmmss;
                }
                return;
            }

            // Fallback: Hour/Minute/Second numeric fields
            double? h = FirstNum(vals, "Hour", "Hours");
            double? m = FirstNum(vals, "Minute", "Minutes");
            double? s = FirstNum(vals, "Second", "Seconds");
            if (h.HasValue && m.HasValue)
            {
                lock (_lock)
                {
                    _simTime = string.Format("{0:00}:{1:00}:{2:00}", (int)h.Value, (int)m.Value, s.HasValue ? (int)s.Value : 0);
                }
            }
        }

        public List<TswGpsSample> DrainGpsSamples(long afterSeq)
        {
            List<TswGpsSample> outList = new List<TswGpsSample>();
            lock (_lock)
            {
                int removeCount = 0;
                for (int i = 0; i < _gpsRing.Count; i++)
                {
                    TswGpsSample s = _gpsRing[i];
                    if (s.seq > afterSeq) outList.Add(s);
                    removeCount++;
                }
                if (removeCount > 0)
                {
                    _gpsRing.RemoveRange(0, removeCount);
                }
            }
            return outList;
        }

        public TswGpsSample[] PeekRecentGpsSamples(int maxCount)
        {
            lock (_lock)
            {
                int n = _gpsRing.Count;
                if (n == 0 || maxCount <= 0) return new TswGpsSample[0];
                int take = Math.Min(n, maxCount);
                TswGpsSample[] arr = new TswGpsSample[take];
                _gpsRing.CopyTo(n - take, arr, 0, take);
                return arr;
            }
        }

        private static double GeoDistM(double latA, double lonA, double latB, double lonB)
        {
            double cosL = Math.Cos(((latA + latB) * 0.5) * Math.PI / 180.0);
            double dy = (latB - latA) * 111132.0;
            double dx = (lonB - lonA) * 111320.0 * cosL;
            return Math.Sqrt(dx * dx + dy * dy);
        }

        private void RecordGpsSampleLocked(bool apiReportsFreecam)
        {
            long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            _gpsSampleTimestamps.Enqueue(nowMs);
            long cutoff = nowMs - 2000;
            while (_gpsSampleTimestamps.Count > 0 && _gpsSampleTimestamps.Peek() < cutoff)
            {
                _gpsSampleTimestamps.Dequeue();
            }
            _gpsHz = _gpsSampleTimestamps.Count / 2.0;

            if (!_inCab || Math.Abs(_lat) <= 1.0 || Math.Abs(_lon) <= 1.0)
            {
                _freecamActive = false;
                _lastValidTsMs = 0;
                _prevRawTsMs = 0;
                _freecamStableTicks = 0;
                return;
            }

            if (_prevRawTsMs > 0)
            {
                double jumpCheckM = GeoDistM(_prevRawLat, _prevRawLon, _lat, _lon);
                if (jumpCheckM > 5000.0)
                {
                    // Route/service teleport (>5 km): reset kinematic baseline cleanly
                    _freecamActive = false;
                    _lastValidTsMs = 0;
                    _freecamStableTicks = 0;
                }
            }

            if (_lastValidTsMs > 0)
            {
                double rawStepM = (_prevRawTsMs > 0) ? GeoDistM(_prevRawLat, _prevRawLon, _lat, _lon) : 0.0;
                double dtRawSec = (_prevRawTsMs > 0) ? Math.Max(0.05, (nowMs - _prevRawTsMs) / 1000.0) : 0.05;
                double odoStepM = (_prevRawTsMs > 0) ? Math.Abs(_odometerKm - _prevRawOdoKm) * 1000.0 : 0.0;
                double maxPhysStepM = Math.Max(odoStepM, (Math.Max(_speedKmh, _lastValidSpeedKmh) / 3.6) * dtRawSec);

                double dtValidSec = Math.Max(0.05, (nowMs - _lastValidTsMs) / 1000.0);
                double distFromValidM = GeoDistM(_lastValidLat, _lastValidLon, _lat, _lon);
                double odoFromValidM = Math.Abs(_odometerKm - _lastValidOdoKm) * 1000.0;
                double maxPhysFromValidM = Math.Max(odoFromValidM, (Math.Max(_speedKmh, _lastValidSpeedKmh) / 3.6) * dtValidSec);

                if (apiReportsFreecam
                    || (_speedKmh < 1.2 && distFromValidM > 6.0)
                    || (rawStepM > maxPhysStepM + 20.0)
                    || (distFromValidM > maxPhysFromValidM + 35.0))
                {
                    _freecamActive = true;
                    _freecamStableTicks = 0;
                }
                else if (_freecamActive)
                {
                    bool backNearTrain = (distFromValidM <= maxPhysFromValidM + 18.0) && (_speedKmh >= 1.2 || distFromValidM <= 6.0);
                    bool movingWithTrain = (_speedKmh >= 1.5 && Math.Abs(rawStepM - odoStepM) <= Math.Max(4.0, odoStepM * 0.35) && rawStepM <= maxPhysStepM + 10.0);
                    if (backNearTrain) _freecamStableTicks += 2;
                    else if (movingWithTrain) _freecamStableTicks += 1;
                    else _freecamStableTicks = 0;

                    if (_freecamStableTicks >= 6)
                    {
                        _freecamActive = false;
                        _freecamStableTicks = 0;
                    }
                }
            }
            else if (apiReportsFreecam)
            {
                _freecamActive = true;
                _freecamStableTicks = 0;
            }

            _prevRawLat = _lat;
            _prevRawLon = _lon;
            _prevRawOdoKm = _odometerKm;
            _prevRawTsMs = nowMs;

            if (_freecamActive) return;

            _lastValidLat = _lat;
            _lastValidLon = _lon;
            _lastValidOdoKm = _odometerKm;
            _lastValidSpeedKmh = _speedKmh;
            _lastValidTsMs = nowMs;

            double stepM = 99999.0;
            double hdgDiff = 180.0;
            if (_lastRecTsMs > 0)
            {
                stepM = GeoDistM(_lastRecLat, _lastRecLon, _lat, _lon);
                double dh = Math.Abs(_heading - _lastRecHeading) % 360.0;
                hdgDiff = dh > 180.0 ? (360.0 - dh) : dh;
            }

            bool shouldRecord = (_lastRecTsMs == 0)
                || (stepM >= 3.0)
                || (_speedKmh >= 1.0 && hdgDiff >= 3.0)
                || (_speedKmh >= 1.0 && (nowMs - _lastRecTsMs) >= 5000);
            if (!shouldRecord) return;

            TswGpsSample smp = new TswGpsSample();
            smp.seq = ++_gpsSeqCounter;
            smp.tsMs = nowMs;
            smp.lat = Math.Round(_lat, 7);
            smp.lon = Math.Round(_lon, 7);
            smp.heading = Math.Round(_heading, 1);
            smp.speedKmh = Math.Round(_speedKmh, 1);
            smp.odometerKm = Math.Round(_odometerKm, 4);
            smp.speedLimitKmh = Math.Round(_speedLimitKmh, 0);
            smp.lzbActive = (_lzbActive || _etcsActive);
            smp.nearestSignalDistM = (_signalDistsM != null && _signalDistsM.Count > 0) ? _signalDistsM[0] : -1.0;

            _gpsRing.Add(smp);
            if (_gpsRing.Count > 4000)
            {
                _gpsRing.RemoveAt(0);
            }
            _lastRecLat = _lat;
            _lastRecLon = _lon;
            _lastRecHeading = _heading;
            _lastRecTsMs = nowMs;
        }

        private void ParsePlayerInfo(Dictionary<string, object> root, bool checkMeta)
        {
            if (root == null) return;
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            Dictionary<string, object> geo = GetDict(vals, "geoLocation") ?? GetDict(vals, "GeoLocation") ?? vals;

            double? lat = FirstNum(geo, "latitude", "Latitude", "lat");
            double? lon = FirstNum(geo, "longitude", "Longitude", "lon", "lng");
            double? heading = FirstNum(vals, "heading", "Heading", "yaw");
            string route = checkMeta ? FirstStr(vals, "routeName", "RouteName", "route", "mapName") : null;
            string svcName = checkMeta ? FirstStr(vals, "currentServiceName", "serviceName", "ServiceName") : null;

            string camMode = FirstStr(vals, "cameraMode", "CameraMode", "activeCamera") ?? "";
            bool isFreeCamFlag = false;
            object fcObj;
            if (vals.TryGetValue("isFreeCamera", out fcObj) && fcObj != null) isFreeCamFlag = ToBool(fcObj);
            else if (vals.TryGetValue("freeCamera", out fcObj) && fcObj != null) isFreeCamFlag = ToBool(fcObj);
            string camLow = camMode.ToLowerInvariant();
            bool apiReportsFreecam = isFreeCamFlag || camLow.Contains("free") || camLow.Contains("external") || camLow.Contains("fly");

            lock (_lock)
            {
                if (lat.HasValue) _lat = lat.Value;
                if (lon.HasValue) _lon = lon.Value;
                if (heading.HasValue) _heading = heading.Value;
                if (checkMeta && !string.IsNullOrEmpty(route)) _routeName = route;
                if (checkMeta && svcName != null)
                {
                    string cleanSvc = svcName.Trim();
                    if (!cleanSvc.Equals(_serviceName, StringComparison.Ordinal))
                    {
                        if (!string.IsNullOrEmpty(_serviceName))
                        {
                            _lastDiscoveryUtc = DateTime.MinValue;
                            _freecamActive = false;
                            _lastValidTsMs = 0;
                            _prevRawTsMs = 0;
                            _freecamStableTicks = 0;
                        }
                        _lastObjectivePollUtc = DateTime.MinValue;
                        _serviceName = cleanSvc;
                    }
                }
                if (lat.HasValue && lon.HasValue)
                {
                    RecordGpsSampleLocked(apiReportsFreecam);
                }
            }
        }

        private bool ParseSpeedNode(Dictionary<string, object> root)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null || vals.Count == 0) return false;

            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                string k = kv.Key.ToLowerInvariant();
                double spd = Math.Abs(num.Value);
                if (k.Contains("kmh") || k.Contains("km/h"))
                {
                    lock (_lock) { _speedKmh = spd; }
                    return true;
                }
                if (k.Contains("mph"))
                {
                    lock (_lock) { _speedKmh = spd * 1.60934; }
                    return true;
                }
                // Default TSW HUD_GetSpeed returns Speed (ms) in meters/second
                if (k.Contains("ms") || k.Contains("m/s") || k.Contains("speed") || k == "returnvalue")
                {
                    lock (_lock) { _speedKmh = spd * 3.6; }
                    return true;
                }
            }
            return false;
        }

        private void ParseSpeedLimitNode(Dictionary<string, object> root)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue || num.Value <= 0) continue;
                string k = kv.Key.ToLowerInvariant();
                double kmh = k.Contains("kmh") ? num.Value : (k.Contains("mph") ? num.Value * 1.60934 : (num.Value < 125 ? num.Value * 3.6 : num.Value));
                lock (_lock) { _speedLimitKmh = kmh; }
                return;
            }
        }

        private void ParseGradientNode(Dictionary<string, object> root)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                string k = kv.Key.ToLowerInvariant();
                // TSW gradient is usually percent (e.g. 1.2% = 12.0‰)
                double permille = k.Contains("permille") ? num.Value : (Math.Abs(num.Value) <= 6.0 ? num.Value * 10.0 : num.Value);
                lock (_lock) { _gradientPermille = permille; }
                return;
            }
        }

        private void ParseControlNode(Dictionary<string, object> root, string target)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return;
            foreach (KeyValuePair<string, object> kv in vals)
            {
                if (target == "slip" || target == "pzb" || target == "lzb" || target == "etcs" || target == "sifa" || target == "doors" || target == "gnt" || target == "neitec")
                {
                    bool b = ToBool(kv.Value);
                    lock (_lock)
                    {
                        if (target == "slip") _isSlipping = b;
                        else if (target == "pzb") _pzbActive = b;
                        else if (target == "lzb") _lzbActive = b;
                        else if (target == "etcs") _etcsActive = b;
                        else if (target == "sifa") _sifaActive = b;
                        else if (target == "doors") _doorsOpen = b;
                        else if (target == "gnt") _gntActive = b;
                        else if (target == "neitec") _neitecActive = b;
                    }
                    return;
                }
                if (target == "afb")
                {
                    double? afbVal = ToDouble(kv.Value);
                    bool afbOn = ToBool(kv.Value);
                    lock (_lock)
                    {
                        _afbActive = afbOn;
                        if (afbVal.HasValue && afbVal.Value > 5.0) _afbTargetKmh = afbVal.Value;
                    }
                    return;
                }
                double? num = ToDouble(kv.Value);
                if (!num.HasValue) continue;
                double v = num.Value;
                lock (_lock)
                {
                    if (target == "tractive")
                    {
                        // TSW HUD_GetTractiveEffort is typically -1..1 (or kN up to ~300)
                        double pct = (Math.Abs(v) <= 1.05) ? v * 100.0 : (Math.Abs(v) <= 100.0 ? v : Math.Max(-100.0, Math.Min(100.0, (v / 300.0) * 100.0)));
                        _tractiveEffortPct = pct;
                        if (pct >= 0) _powerPct = pct;
                        else _brakePct = Math.Max(_brakePct, Math.Abs(pct));
                    }
                    else if (target == "power")
                    {
                        double pct = (Math.Abs(v) <= 1.05) ? v * 100.0 : v;
                        _powerPct = Math.Max(0.0, pct);
                        if (string.IsNullOrEmpty(_epTractive)) _tractiveEffortPct = pct;
                    }
                    else if (target == "brake")
                    {
                        double pct = (Math.Abs(v) <= 1.05) ? Math.Abs(v) * 100.0 : Math.Abs(v);
                        _brakePct = Math.Min(100.0, pct);
                        if (string.IsNullOrEmpty(_epTractive) && pct > 2.0 && _powerPct < 2.0) _tractiveEffortPct = -pct;
                    }
                    else if (target == "reverser") _reverser = v > 0.2 ? 1 : (v < -0.2 ? -1 : 0);
                    else if (target == "brakepipe") _brakePipeBar = v > 20.0 ? (v * 0.0689476) : v; // convert PSI -> bar if > 20
                }
                return;
            }
        }

        private void ParseTrackData(Dictionary<string, object> root, bool replaceEvents)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return;

            List<string> keys = new List<string>();
            foreach (string k in vals.Keys) keys.Add(k);

            double curOdo;
            double curLat;
            double curLon;
            lock (_lock) { curOdo = _odometerKm; curLat = _lat; curLon = _lon; }

            // Scalar telemetry inside TrackData / DriverAid.Data
            double? curSpd = FirstNum(vals, "speed", "currentSpeed", "playerSpeed", "speedMs", "speedKmh");
            double? curLim = FirstNum(vals, "speedLimit", "currentSpeedLimit", "activeSpeedLimit", "limit");
            double? nextLim = FirstNum(vals, "nextSpeedLimit", "upcomingSpeedLimit");
            double? nextLimDist = FirstNum(vals, "distanceToNextSpeedLimit", "nextSpeedLimitDistance", "speedLimitDistance");
            double? grad = FirstNum(vals, "gradient", "incline", "slope", "currentGradient");
            double? sigDist = FirstNum(vals, "distanceToSignal", "distanceToNextSignal", "nextSignalDistance");
            string sigAspect = FirstStr(vals, "signalAspect", "nextSignalAspect", "signalAspectClass", "signalState");

            List<TswTrackEvent> parsedEvents = new List<TswTrackEvent>();
            string stSample = null;
            string mkSample = null;

            // Parse any arrays inside Values (stations, speedLimits, signals, markers, gradients, trackItems, etc.)
            foreach (KeyValuePair<string, object> kv in vals)
            {
                string keyLow = kv.Key.ToLowerInvariant();
                IEnumerable list = kv.Value as IEnumerable;
                if (list == null || kv.Value is string || kv.Value is IDictionary) continue;

                // Capture compact sample (first 2 items) for live stations/markers diagnostics
                if (keyLow == "stations" || keyLow == "markers")
                {
                    List<object> sampleItems = new List<object>();
                    foreach (object it in list)
                    {
                        sampleItems.Add(it);
                        if (sampleItems.Count >= 2) break;
                    }
                    try
                    {
                        string sJson = _json.Serialize(sampleItems);
                        if (sJson.Length > 700) sJson = sJson.Substring(0, 700) + "...";
                        if (keyLow == "stations") stSample = sJson;
                        else mkSample = sJson;
                    }
                    catch { }
                }

                foreach (object item in list)
                {
                    Dictionary<string, object> d = item as Dictionary<string, object>;
                    if (d == null) continue;

                    // 1) Distance in meters
                    double? dist = FirstNum(d,
                        "distance", "distanceM", "distanceTo", "distanceMeters", "dist", "offset",
                        "distanceToStation", "distanceToMarker", "stationDistance", "markerDistance", "distanceAlongTrack");

                    // 2) Distance in centimeters (common in Unreal Engine / TSW APIs)
                    if (!dist.HasValue)
                    {
                        double? distCm = FirstNum(d,
                            "distanceCM", "distanceCm", "distanceToStationCM", "distanceToMarkerCM",
                            "distCm", "distanceInCentimeters", "distanceToLocationCM");
                        if (distCm.HasValue) dist = distCm.Value / 100.0;
                    }

                    // 3) Fallback: compute Haversine distance from item's GPS coordinates if present
                    if (!dist.HasValue && Math.Abs(curLat) > 1.0 && Math.Abs(curLon) > 1.0)
                    {
                        Dictionary<string, object> geo = GetDict(d, "geoLocation") ?? GetDict(d, "location") ?? GetDict(d, "position") ?? d;
                        double? iLat = FirstNum(geo, "latitude", "lat", "Latitude", "Lat");
                        double? iLon = FirstNum(geo, "longitude", "lon", "lng", "Longitude", "Lon");
                        if (iLat.HasValue && iLon.HasValue && Math.Abs(iLat.Value) > 1.0)
                        {
                            dist = HaversineMeters(curLat, curLon, iLat.Value, iLon.Value);
                        }
                    }

                    if (!dist.HasValue) continue;
                    // Skip items far behind or > 80 km away
                    if (dist.Value < -150 || dist.Value > 80000) continue;

                    TswTrackEvent ev = new TswTrackEvent();
                    ev.distanceM = Math.Round(dist.Value, 0);
                    ev.km = Math.Round(curOdo + (dist.Value / 1000.0), 2);
                    ev.aspect = "none";

                    if (keyLow.Contains("station") || keyLow.Contains("stop") || keyLow.Contains("marker"))
                    {
                        string mType = FirstStr(d, "markerType", "stationType", "type", "subType", "category");
                        string stName = FirstStr(d, "stationName");
                        string mkName = FirstStr(d, "markerName", "displayName", "name", "label", "title", "text", "objectiveName");
                        string mName = !string.IsNullOrEmpty(stName) ? stName : mkName;
                        double? mSpd = FirstNum(d, "speedLimit", "targetSpeed", "maxSpeed", "limit", "speed");
                        string mCheck = (mType + " " + mName).ToLowerInvariant();
                        bool isSpeedMarker = keyLow.Contains("marker") && (mSpd.HasValue || mCheck.Contains("speed") || mCheck.Contains("tsr") || mCheck.Contains("limit"));
                        if (isSpeedMarker)
                        {
                            ev.kind = "speed";
                            double kmh = mSpd.HasValue ? NormalizeMsOrKmh(mSpd.Value) : 0;
                            ev.speedKmh = Math.Round(kmh, 0);
                            ev.label = kmh > 0 ? ("Vmax " + kmh.ToString("0") + " km/h") : (string.IsNullOrEmpty(mName) ? "Vmax" : mName);
                            bool isLaM = mCheck.Contains("temp") || mCheck.Contains("tsr") || mCheck.Contains("la ") || mCheck.Contains("caution") || mCheck.Contains("baustelle");
                            ev.detail = isLaM ? "La \u00B7 Langsamfahrstelle" : (string.IsNullOrEmpty(mType) ? "TSW Live-Vmax" : mType);
                        }
                        else
                        {
                            // Skip anonymous unnamed platform polygons in TrackData.stations (stationName="" & markerName="")
                            if (string.IsNullOrEmpty(mName)) continue;

                            // In TSW 7, markerType=="Destination" are internal routing/siding waypoints (e.g. "Gleis 202-2", "nach Fürth S-Bahn"), NOT passenger stops!
                            if (mType.Equals("Destination", StringComparison.OrdinalIgnoreCase)) continue;

                            bool isPlatform = mType.Equals("Platform", StringComparison.OrdinalIgnoreCase)
                                || (!string.IsNullOrEmpty(stName) && !keyLow.Contains("marker"))
                                || keyLow.Contains("stop");
                            if (!isPlatform) continue;

                            ev.kind = "station";
                            ev.label = mName;
                            string platInfo = (!string.IsNullOrEmpty(mkName) && !mkName.Equals(mName, StringComparison.OrdinalIgnoreCase)) ? mkName : "";
                            ev.detail = !string.IsNullOrEmpty(platInfo)
                                ? platInfo
                                : FirstStr(d, "platform", "platformName", "track");
                            ev.schedTime = FirstStr(d, "arrivalTime", "scheduledTime", "time", "departureTime", "eta");

                            // TSW TrackData: stations[] reports platform ENTRY (start) + platformLength (cm),
                            // while markers[] reports platform EXIT (far end / H-Tafel) + platformLength (cm).
                            // Center both onto authentic DB Bahnsteigmitte (platform center) so Asig at the platform end
                            // always lies strictly AFTER the station and never gets misclassified as Esig/Bksig!
                            double? rawPlatLen = FirstNum(d, "platformLength", "platformLengthCM", "lengthCM", "length");
                            double platLenM = 0;
                            if (rawPlatLen.HasValue && rawPlatLen.Value > 0)
                            {
                                platLenM = rawPlatLen.Value > 1200.0 ? (rawPlatLen.Value / 100.0) : rawPlatLen.Value;
                            }
                            if (platLenM >= 20.0 && platLenM <= 1500.0)
                            {
                                ev.platformLengthM = Math.Round(platLenM, 0);
                                double halfShiftM = Math.Min(platLenM, 450.0) * 0.5;
                                double centeredDistM = keyLow.Contains("marker")
                                    ? (dist.Value - halfShiftM)
                                    : (dist.Value + halfShiftM);
                                ev.distanceM = Math.Round(centeredDistM, 0);
                                ev.km = Math.Round(curOdo + (centeredDistM / 1000.0), 2);
                            }

                            // Deduplicate stations[] vs richer markers[] entries for the same platform (now both centered to ~0m delta!)
                            int dupIdx = parsedEvents.FindIndex(x => x.kind == "station" && Math.Abs(x.distanceM - ev.distanceM) < 250);
                            if (dupIdx >= 0)
                            {
                                // Prefer the markers[] entry (usually includes exact platform number like "Bstg 1")
                                if (keyLow.Contains("marker") || string.IsNullOrEmpty(parsedEvents[dupIdx].detail))
                                {
                                    parsedEvents[dupIdx] = ev;
                                }
                                continue;
                            }
                        }
                    }
                    else if (keyLow.Contains("speed"))
                    {
                        ev.kind = "speed";
                        double? spdVal = FirstNum(d, "speedLimit", "speed", "limit", "value", "maxSpeed");
                        double kmh = spdVal.HasValue ? NormalizeSpeedLimit(spdVal.Value) : 0;
                        ev.speedKmh = Math.Round(kmh, 0);
                        ev.label = kmh > 0 ? kmh.ToString("0") + " km/h" : "Vmax";
                        ev.detail = "Lf / V-Wechsel";
                    }
                    else if (keyLow.Contains("signal"))
                    {
                        ev.kind = "signal";
                        string asp = FirstStr(d, "value", "signalAspectClass", "aspect", "signalAspect", "aspectClass", "state", "name");
                        ev.aspect = ClassifySignalAspect(asp);
                        ev.label = string.IsNullOrEmpty(asp) ? "Signal" : asp;
                        ev.detail = FirstStr(d, "type", "signalType", "id");
                    }
                    else if (keyLow.Contains("grad") || keyLow.Contains("incline") || keyLow.Contains("slope"))
                    {
                        ev.kind = "gradient";
                        double? gVal = FirstNum(d, "gradient", "incline", "slope", "value");
                        double pm = gVal.HasValue ? (Math.Abs(gVal.Value) <= 6.0 ? gVal.Value * 10.0 : gVal.Value) : 0;
                        ev.gradientPermille = Math.Round(pm, 1);
                        ev.label = (pm >= 0 ? "+" : "") + pm.ToString("0.0", CultureInfo.InvariantCulture) + "‰";
                        ev.detail = pm > 1.5 ? "Steigung" : (pm < -1.5 ? "Gefälle" : "Ebene");
                    }
                    else
                    {
                        continue;
                    }

                    parsedEvents.Add(ev);
                }
            }

            // Synthesize upcoming speed limit & signal events from scalar fields if arrays didn't include them
            if (nextLim.HasValue && nextLimDist.HasValue && nextLimDist.Value >= 0)
            {
                double nLimKmh = NormalizeSpeedLimit(nextLim.Value);
                bool alreadyHas = parsedEvents.Exists(e => e.kind == "speed" && Math.Abs(e.distanceM - nextLimDist.Value) < 50);
                if (!alreadyHas && nLimKmh > 0)
                {
                    parsedEvents.Add(new TswTrackEvent
                    {
                        kind = "speed",
                        distanceM = Math.Round(nextLimDist.Value, 0),
                        km = Math.Round(curOdo + nextLimDist.Value / 1000.0, 2),
                        speedKmh = Math.Round(nLimKmh, 0),
                        label = nLimKmh.ToString("0") + " km/h",
                        detail = "Ankündigung V-Wechsel",
                        aspect = "none"
                    });
                }
            }

            if (sigDist.HasValue && sigDist.Value >= 0 && !string.IsNullOrEmpty(sigAspect))
            {
                bool alreadyHas = parsedEvents.Exists(e => e.kind == "signal" && Math.Abs(e.distanceM - sigDist.Value) < 50);
                if (!alreadyHas)
                {
                    parsedEvents.Add(new TswTrackEvent
                    {
                        kind = "signal",
                        distanceM = Math.Round(sigDist.Value, 0),
                        km = Math.Round(curOdo + sigDist.Value / 1000.0, 2),
                        label = sigAspect,
                        detail = "Haupt-/Vorsignal",
                        aspect = ClassifySignalAspect(sigAspect)
                    });
                }
            }

            parsedEvents.Sort((a, b) => a.distanceM.CompareTo(b.distanceM));

            // Update closest upcoming speed & signal from sorted events if scalars were missing
            TswTrackEvent nearestSpeed = parsedEvents.Find(e => e.kind == "speed" && e.distanceM >= 0);
            TswTrackEvent nearestSignal = parsedEvents.Find(e => e.kind == "signal" && e.distanceM >= 0);

            lock (_lock)
            {
                if (curSpd.HasValue && _speedKmh <= 0.1)
                {
                    _speedKmh = Math.Abs(curSpd.Value) < 125 ? Math.Abs(curSpd.Value) * 3.6 : Math.Abs(curSpd.Value);
                }
                if (curLim.HasValue && curLim.Value > 0)
                {
                    _speedLimitKmh = NormalizeSpeedLimit(curLim.Value);
                }
                if (nextLim.HasValue && nextLim.Value > 0)
                {
                    _nextSpeedLimitKmh = NormalizeSpeedLimit(nextLim.Value);
                    _nextSpeedLimitDistM = nextLimDist.HasValue ? nextLimDist.Value : -1;
                }
                else if (nearestSpeed != null)
                {
                    _nextSpeedLimitKmh = nearestSpeed.speedKmh;
                    _nextSpeedLimitDistM = nearestSpeed.distanceM;
                }

                if (grad.HasValue)
                {
                    _gradientPermille = Math.Abs(grad.Value) <= 6.0 ? grad.Value * 10.0 : grad.Value;
                }

                if (!string.IsNullOrEmpty(sigAspect))
                {
                    _nextSignalAspect = ClassifySignalAspect(sigAspect);
                    _nextSignalLabel = sigAspect;
                    _nextSignalDistM = sigDist.HasValue ? sigDist.Value : -1;
                }
                else if (nearestSignal != null)
                {
                    _nextSignalAspect = nearestSignal.aspect;
                    _nextSignalLabel = nearestSignal.label;
                    _nextSignalDistM = nearestSignal.distanceM;
                }

                if (replaceEvents || parsedEvents.Count > 0)
                {
                    _events = parsedEvents;
                }
                if (keys.Count > 0)
                {
                    _trackDataKeys = keys;
                }
                if (stSample != null) _stationsSample = stSample;
                if (mkSample != null) _markersSample = mkSample;
            }
        }

        private static List<TswTrackEvent> FilterShortUpwardSpeedSpikes(
            List<TswTrackEvent> rawSpeeds,
            double curLimitKmh,
            double minUpwardSpanM)
        {
            List<TswTrackEvent> sorted = new List<TswTrackEvent>();
            if (rawSpeeds == null || rawSpeeds.Count == 0) return sorted;

            for (int i = 0; i < rawSpeeds.Count; i++)
            {
                TswTrackEvent ev = rawSpeeds[i];
                if (ev != null && ev.speedKmh > 0 && ev.distanceM >= 0)
                {
                    sorted.Add(ev);
                }
            }
            if (sorted.Count == 0) return sorted;

            sorted.Sort(delegate(TswTrackEvent a, TswTrackEvent b)
            {
                return a.distanceM.CompareTo(b.distanceM);
            });

            List<TswTrackEvent> list = new List<TswTrackEvent>(sorted.Count);
            for (int i = 0; i < sorted.Count; i++)
            {
                TswTrackEvent cur = sorted[i];
                if (list.Count > 0)
                {
                    TswTrackEvent prev = list[list.Count - 1];
                    double dd = cur.distanceM - prev.distanceM;
                    if (dd < 3.0)
                    {
                        bool prevLa = (prev.detail ?? "").StartsWith("La", StringComparison.OrdinalIgnoreCase);
                        bool curLa = (cur.detail ?? "").StartsWith("La", StringComparison.OrdinalIgnoreCase);
                        if (prevLa && !curLa) cur.detail = prev.detail;
                        list[list.Count - 1] = cur;
                        continue;
                    }
                    if (Math.Abs(prev.speedKmh - cur.speedKmh) < 1.5 && dd < 40.0)
                    {
                        continue;
                    }
                }
                list.Add(cur);
            }

            double minSpan = minUpwardSpanM >= 40.0 ? minUpwardSpanM : 140.0;
            bool changed = true;
            int guard = 0;
            while (changed && guard < 64)
            {
                changed = false;
                guard++;

                // Collapse consecutive identical speeds against curLimitKmh
                List<TswTrackEvent> collapsed = new List<TswTrackEvent>(list.Count);
                double prevKmh = curLimitKmh > 0.0 ? curLimitKmh : 0.0;
                for (int i = 0; i < list.Count; i++)
                {
                    TswTrackEvent ev = list[i];
                    if (prevKmh > 0.0 && Math.Abs(ev.speedKmh - prevKmh) < 1.5)
                    {
                        continue;
                    }
                    collapsed.Add(ev);
                    prevKmh = ev.speedKmh;
                }
                if (collapsed.Count != list.Count)
                {
                    list = collapsed;
                    changed = true;
                }

                for (int i = 0; i < list.Count - 1; i++)
                {
                    TswTrackEvent z = list[i];
                    if ((z.detail ?? "").StartsWith("La", StringComparison.OrdinalIgnoreCase)) continue;
                    double pKmh = (i == 0) ? curLimitKmh : list[i - 1].speedKmh;
                    if (pKmh <= 0.0) continue;
                    double cKmh = z.speedKmh;
                    double nKmh = list[i + 1].speedKmh;
                    double spanM = list[i + 1].distanceM - z.distanceM;
                    if (cKmh > pKmh + 1.0 && nKmh < cKmh - 1.0 && spanM < minSpan)
                    {
                        list.RemoveAt(i);
                        changed = true;
                        break;
                    }
                }
            }
            return list;
        }

        private void ParseDriverAidData(Dictionary<string, object> root)
        {
            Dictionary<string, object> vals = GetDict(root, "Values") ?? root;
            if (vals == null) return;

            string sampleJson = "";
            try
            {
                sampleJson = _json.Serialize(vals);
                if (sampleJson.Length > 650) sampleJson = sampleJson.Substring(0, 650) + "...";
            }
            catch { }

            // In TSW DriverAid.Data, speedLimit / nextSpeedLimit / trackMaxSpeed are nested {"value": m/s} objects,
            // and distanceToNextSpeedLimit / distanceToSignal are in Unreal Engine centimeters!
            double? rawCurLim = FirstNum(vals, "speedLimit", "currentSpeedLimit", "trackMaxSpeed", "activeSpeedLimit");
            double? rawFormMax = FirstNum(vals, "formationMaxSpeed", "serviceMaxSpeed");
            double? rawNextLim = FirstNum(vals, "nextSpeedLimit", "upcomingSpeedLimit");
            double? rawNextDist = FirstNum(vals, "distanceToNextSpeedLimit", "nextSpeedLimitDistance", "speedLimitDistance");
            double? rawGrad = FirstNum(vals, "gradient", "incline", "slope");
            string nextLimSrc = FirstStr(vals, "nextSpeedLimitSource", "upcomingSpeedLimitSource", "nextRestrictionType");

            bool speedSeen = true;
            object seenObj;
            if (vals.TryGetValue("speedLimitSeen", out seenObj) && seenObj is bool)
            {
                speedSeen = (bool)seenObj;
            }

            double curKmh = (rawCurLim.HasValue && rawCurLim.Value > 0.1 && rawCurLim.Value < 1000.0)
                ? NormalizeMsOrKmh(rawCurLim.Value)
                : 0.0;
            double formKmh = (rawFormMax.HasValue && rawFormMax.Value > 3.0 && rawFormMax.Value < 150.0)
                ? NormalizeMsOrKmh(rawFormMax.Value)
                : 0.0;
            double nextKmh = (speedSeen && rawNextLim.HasValue && rawNextLim.Value > 0.1 && rawNextLim.Value < 1000.0)
                ? NormalizeMsOrKmh(rawNextLim.Value)
                : 0.0;
            // Convert Unreal Engine centimeters -> meters
            double nextDistM = (speedSeen && rawNextDist.HasValue && rawNextDist.Value >= 0 && rawNextDist.Value < 1e8)
                ? Math.Round(rawNextDist.Value / 100.0, 0)
                : -1.0;

            // Also parse TSW 7 nextSpeedLimits[] array (multiple upcoming limits within 10km!)
            List<TswTrackEvent> extraSpeeds = new List<TswTrackEvent>();
            object nslObj;
            if (vals.TryGetValue("nextSpeedLimits", out nslObj))
            {
                IEnumerable nslList = nslObj as IEnumerable;
                if (nslList != null && !(nslObj is string))
                {
                    foreach (object item in nslList)
                    {
                        Dictionary<string, object> d = item as Dictionary<string, object>;
                        if (d == null) continue;
                        double? sVal = FirstNum(d, "speedLimit", "value", "speed", "limit");
                        double? dRaw = FirstNum(d, "distanceToNextSpeedLimit", "distance", "distanceCM", "distanceToSpeedLimit");
                        if (!sVal.HasValue || !dRaw.HasValue || dRaw.Value < 0 || dRaw.Value > 1e8) continue;
                        double sKmh = NormalizeMsOrKmh(sVal.Value);
                        double dM = Math.Round(dRaw.Value / 100.0, 0);
                        if (sKmh <= 0) continue;
                        string srcStr = FirstStr(d, "restrictionType", "source", "speedLimitSource", "type");
                        string srcLow = (srcStr ?? "").ToLowerInvariant();
                        bool isTempFlag = false;
                        object tmpFlagObj;
                        if ((d.TryGetValue("bIsTemporary", out tmpFlagObj) || d.TryGetValue("isTemporary", out tmpFlagObj) || d.TryGetValue("isTSR", out tmpFlagObj)) && ToBool(tmpFlagObj))
                        {
                            isTempFlag = true;
                        }
                        bool isLaItem = isTempFlag || (!string.IsNullOrEmpty(srcLow) && (srcLow.Contains("temp") || srcLow.Contains("tsr") || srcLow.Contains("caution") || srcLow.Contains("work") || srcLow == "la"));
                        extraSpeeds.Add(new TswTrackEvent
                        {
                            kind = "speed",
                            distanceM = dM,
                            km = 0,
                            speedKmh = sKmh,
                            label = "Vmax " + sKmh.ToString("0") + " km/h",
                            detail = isLaItem ? "La \u00B7 Langsamfahrstelle" : "TSW Live-Vmax",
                            aspect = "none"
                        });
                    }
                }
            }

            // Extract live signal positions (cm -> m) AND signal aspects from DriverAid.Data (only shown in HUD when user selects Button 3 'Aspekte')
            List<double> liveSigDists = new List<double>();
            List<TswTrackEvent> liveSigEvents = new List<TswTrackEvent>();
            bool sigSeen = true;
            object sigSeenObj;
            if (vals.TryGetValue("signalSeen", out sigSeenObj) && sigSeenObj is bool)
            {
                sigSeen = (bool)sigSeenObj;
            }
            if (sigSeen)
            {
                double? rawSigDist = FirstNum(vals, "distanceToSignal", "nextSignalDistance");
                if (rawSigDist.HasValue && rawSigDist.Value >= 0 && rawSigDist.Value < 1e7)
                {
                    double sm = Math.Round(rawSigDist.Value / 100.0, 0);
                    if (sm >= 0 && sm <= 9500)
                    {
                        liveSigDists.Add(sm);
                        string topAspRaw = FirstStr(vals, "signalAspectClass", "signalAspect", "nextSignalAspect", "aspect", "signalState");
                        string topAsp = ClassifySignalAspect(topAspRaw);
                        liveSigEvents.Add(new TswTrackEvent
                        {
                            kind = "signal",
                            distanceM = sm,
                            km = 0,
                            aspect = topAsp,
                            label = string.IsNullOrEmpty(topAspRaw) ? "Signal" : topAspRaw,
                            detail = "DriverAid"
                        });
                    }
                }
            }
            object nsObj;
            if (vals.TryGetValue("nextSignals", out nsObj))
            {
                IEnumerable nsList = nsObj as IEnumerable;
                if (nsList != null && !(nsObj is string))
                {
                    foreach (object item in nsList)
                    {
                        Dictionary<string, object> d = item as Dictionary<string, object>;
                        if (d == null) continue;
                        double? sdRaw = FirstNum(d, "distanceToNextSignal", "distanceToSignal", "distance", "distanceCM");
                        if (!sdRaw.HasValue || sdRaw.Value < 0 || sdRaw.Value >= 1e7) continue;
                        double sm = Math.Round(sdRaw.Value / 100.0, 0);
                        if (sm < 0 || sm > 9500) continue;
                        string itemAspRaw = FirstStr(d, "value", "signalAspectClass", "signalAspect", "aspect", "aspectClass", "state");
                        string itemAsp = ClassifySignalAspect(itemAspRaw);

                        bool dup = false;
                        for (int li = 0; li < liveSigEvents.Count; li++)
                        {
                            if (Math.Abs(liveSigEvents[li].distanceM - sm) < 20)
                            {
                                dup = true;
                                if ((liveSigEvents[li].aspect == "none" || string.IsNullOrEmpty(liveSigEvents[li].aspect)) && itemAsp != "none")
                                {
                                    liveSigEvents[li].aspect = itemAsp;
                                    if (!string.IsNullOrEmpty(itemAspRaw)) liveSigEvents[li].label = itemAspRaw;
                                }
                                break;
                            }
                        }
                        if (!dup)
                        {
                            liveSigDists.Add(sm);
                            liveSigEvents.Add(new TswTrackEvent
                            {
                                kind = "signal",
                                distanceM = sm,
                                km = 0,
                                aspect = itemAsp,
                                label = string.IsNullOrEmpty(itemAspRaw) ? "Signal" : itemAspRaw,
                                detail = "DriverAid"
                            });
                        }
                    }
                }
            }
            liveSigDists.Sort();
            liveSigEvents.Sort((a, b) => a.distanceM.CompareTo(b.distanceM));

            lock (_lock)
            {
                _signalDistsM = liveSigDists;
                _events.RemoveAll(e => e.kind == "signal");
                for (int si = 0; si < liveSigEvents.Count; si++)
                {
                    TswTrackEvent sev = liveSigEvents[si];
                    sev.km = Math.Round(_odometerKm + sev.distanceM / 1000.0, 2);
                    _events.Add(sev);
                }
                if (liveSigEvents.Count > 0)
                {
                    _nextSignalAspect = liveSigEvents[0].aspect;
                    _nextSignalLabel = liveSigEvents[0].label;
                    _nextSignalDistM = liveSigEvents[0].distanceM;
                }
                else if (!sigSeen)
                {
                    _nextSignalAspect = "none";
                    _nextSignalLabel = "";
                    _nextSignalDistM = -1;
                }
                if (!string.IsNullOrEmpty(sampleJson)) _driverAidSample = sampleJson;
                if (curKmh > 0) _speedLimitKmh = curKmh;
                _formationMaxSpeedKmh = (formKmh >= 30.0 && formKmh <= 350.0) ? formKmh : _discoveredFormationMaxSpeedKmh;

                double effCurKmh = _speedLimitKmh;
                double minUpwardSpanM = (_formationLengthM >= 40.0 && _formationLengthM <= 1500.0)
                    ? Math.Max(100.0, _formationLengthM)
                    : 140.0;

                List<TswTrackEvent> spdInput = new List<TswTrackEvent>();
                if (extraSpeeds.Count > 0)
                {
                    for (int i = 0; i < extraSpeeds.Count; i++)
                    {
                        TswTrackEvent es = extraSpeeds[i];
                        es.km = Math.Round(_odometerKm + es.distanceM / 1000.0, 2);
                        spdInput.Add(es);
                    }
                    // Preserve existing TrackData La speed markers not covered by extraSpeeds
                    for (int i = 0; i < _events.Count; i++)
                    {
                        TswTrackEvent oldEv = _events[i];
                        if (oldEv.kind == "speed" && (oldEv.detail ?? "").StartsWith("La", StringComparison.OrdinalIgnoreCase))
                        {
                            bool dup = spdInput.Exists(e => Math.Abs(e.distanceM - oldEv.distanceM) < 60.0);
                            if (!dup) spdInput.Add(oldEv);
                        }
                    }
                }
                else
                {
                    for (int i = 0; i < _events.Count; i++)
                    {
                        if (_events[i].kind == "speed") spdInput.Add(_events[i]);
                    }
                }

                if (nextKmh > 0 && nextDistM >= 0)
                {
                    string nlLow = (nextLimSrc ?? "").ToLowerInvariant();
                    bool isLa = !string.IsNullOrEmpty(nlLow) && (nlLow.Contains("temp") || nlLow.Contains("tsr") || nlLow.Contains("caution") || nlLow.Contains("work"));
                    int exIdx = spdInput.FindIndex(e => Math.Abs(e.distanceM - nextDistM) < 15.0 || (Math.Abs(e.distanceM - nextDistM) < 80.0 && Math.Abs(e.speedKmh - nextKmh) < 2.0));
                    if (exIdx < 0)
                    {
                        spdInput.Add(new TswTrackEvent
                        {
                            kind = "speed",
                            distanceM = nextDistM,
                            km = Math.Round(_odometerKm + nextDistM / 1000.0, 2),
                            speedKmh = nextKmh,
                            label = "Vmax " + nextKmh.ToString("0") + " km/h",
                            detail = isLa ? "La \u00B7 Langsamfahrstelle" : "TSW Live-Vmax",
                            aspect = "none"
                        });
                    }
                    else if (isLa)
                    {
                        spdInput[exIdx].detail = "La \u00B7 Langsamfahrstelle";
                    }
                }

                List<TswTrackEvent> cleanedSpeeds = FilterShortUpwardSpeedSpikes(spdInput, effCurKmh, minUpwardSpanM);

                _events.RemoveAll(e => e.kind == "speed");
                for (int i = 0; i < cleanedSpeeds.Count; i++)
                {
                    _events.Add(cleanedSpeeds[i]);
                }

                if (cleanedSpeeds.Count > 0 && (extraSpeeds.Count > 0 || (nextKmh > 0 && nextDistM >= 0)))
                {
                    _nextSpeedLimitKmh = cleanedSpeeds[0].speedKmh;
                    _nextSpeedLimitDistM = cleanedSpeeds[0].distanceM;
                }
                else if (!speedSeen || extraSpeeds.Count > 0 || (nextKmh > 0 && nextDistM >= 0))
                {
                    _nextSpeedLimitDistM = -1;
                }
                _events.Sort((a, b) => a.distanceM.CompareTo(b.distanceM));

                if (rawGrad.HasValue && Math.Abs(rawGrad.Value) < 1000.0)
                {
                    _gradientPermille = Math.Abs(rawGrad.Value) <= 6.0 ? rawGrad.Value * 10.0 : rawGrad.Value;
                }
            }
        }

        private static double InferTrainClassVmaxKmh(string rawClass)
        {
            if (string.IsNullOrEmpty(rawClass)) return 0.0;
            string s = rawClass.ToUpperInvariant();
            // Explicit real-world DB/OEBB/SBB train Vmax lookup (Unreal class names use underscores like RVP_DB_BR430_A_C, so avoid \b!)
            if (Regex.IsMatch(s, @"(?:BR|DB|ET)[_\-\s]*430(?![0-9])|(?<![0-9])430[_\-](?:A|B|C|M|E|DT)")) return 140.0;
            if (Regex.IsMatch(s, @"(?:BR|DB|ET)[_\-\s]*(422|423|424)(?![0-9])")) return 140.0;
            if (Regex.IsMatch(s, @"(?:BR|DB|ET)[_\-\s]*420(?![0-9])")) return 120.0;
            if (Regex.IsMatch(s, @"(?:BR|DB)[_\-\s]*(474|481)(?![0-9])")) return 100.0;
            if (Regex.IsMatch(s, @"(?:BR|DB)[_\-\s]*(363|365)(?![0-9])|(?<![A-Z0-9])V60(?![0-9])")) return 60.0;
            if (Regex.IsMatch(s, @"(?:BR|DB)[_\-\s]*G6(?![0-9])|VOSSLOH[_\-\s]*G6(?![0-9])")) return 80.0;
            if (Regex.IsMatch(s, @"(?:BR|DB|DR)[_\-\s]*(194|E94)(?![0-9])|(?<![A-Z0-9])E94(?![0-9])")) return 90.0;
            if (Regex.IsMatch(s, @"(?:BR|DB|DR)[_\-\s]*(155|204|294)(?![0-9])")) return 100.0;
            if (Regex.IsMatch(s, @"(?:BR|DB)[_\-\s]*(139|140)(?![0-9])")) return 110.0;
            if (Regex.IsMatch(s, @"(?:BR|DB|DR)[_\-\s]*(143|151|232|628|642|648)(?![0-9])")) return 120.0;
            if (Regex.IsMatch(s, @"(?:BR|DB)[_\-\s]*(110|115|145|185|187|189|218)(?![0-9])")) return 140.0;
            return 0.0;
        }

        private static double NormalizeMsOrKmh(double raw)
        {
            if (raw <= 0 || raw > 1000.0) return 0;
            // DriverAid.Data speedLimit.value is strictly m/s (e.g. 13.8889 m/s = 50 km/h, 41.6667 = 150, 83.3333 = 300)
            double kmh = raw <= 115.0 ? (raw * 3.6) : raw;
            double rounded5 = Math.Round(kmh / 5.0) * 5.0;
            return Math.Abs(kmh - rounded5) <= 1.2 ? rounded5 : Math.Round(kmh, 0);
        }

        private static double HaversineMeters(double lat1, double lon1, double lat2, double lon2)
        {
            double r = 6371000.0;
            double toRad = Math.PI / 180.0;
            double dLat = (lat2 - lat1) * toRad;
            double dLon = (lon2 - lon1) * toRad;
            double a = Math.Sin(dLat / 2.0) * Math.Sin(dLat / 2.0)
                + Math.Cos(lat1 * toRad) * Math.Cos(lat2 * toRad) * Math.Sin(dLon / 2.0) * Math.Sin(dLon / 2.0);
            return 2.0 * r * Math.Atan2(Math.Sqrt(a), Math.Sqrt(Math.Max(0.0, 1.0 - a)));
        }

        private static double NormalizeSpeedLimit(double raw)
        {
            // TSW speed limits in TrackData are commonly m/s (e.g. 44.44 m/s = 160 km/h) or already km/h
            if (raw <= 0) return 0;
            if (raw <= 95.0 && (Math.Abs(raw - Math.Round(raw)) > 0.05 || raw % 5 != 0))
            {
                return Math.Round((raw * 3.6) / 5.0) * 5.0;
            }
            return raw;
        }

        private static string ClassifySignalAspect(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "none";
            string s = raw.Trim().ToLowerInvariant();
            int enumSep = s.LastIndexOf("::", StringComparison.Ordinal);
            if (enumSep >= 0) s = s.Substring(enumSep + 2).Trim();
            if (s.Contains("stop") || s.Contains("danger") || s.Contains("red") || s.Contains("hp0") || s.Contains("sh0")) return "red";
            if (s.Contains("double") || s.Contains("vr2") || s.Contains("hp2") || s.Contains("preliminary")) return "double_yellow";
            if (s.Contains("caution") || s.Contains("warn") || s.Contains("yellow") || s.Contains("amber") || s.Contains("approach") || s.Contains("restrict") || s.Contains("slow") || s.Contains("vr0") || s.Contains("ks2")) return "yellow";
            if (s.Contains("proceed") || s.Contains("clear") || s.Contains("green") || s.Contains("hp1") || s.Contains("vr1") || s.Contains("ks1")) return "green";
            if (s.Contains("sh1") || s.Contains("white")) return "white";
            return "none";
        }

        private static Dictionary<string, object> GetDict(Dictionary<string, object> d, string key)
        {
            if (d == null) return null;
            object val;
            if (d.TryGetValue(key, out val)) return val as Dictionary<string, object>;
            foreach (KeyValuePair<string, object> kv in d)
            {
                if (kv.Key.Equals(key, StringComparison.OrdinalIgnoreCase))
                {
                    return kv.Value as Dictionary<string, object>;
                }
            }
            return null;
        }

        private static string ExtractStringValue(object val)
        {
            if (val == null) return "";
            Dictionary<string, object> dict = val as Dictionary<string, object>;
            if (dict != null)
            {
                object inner;
                if (dict.TryGetValue("value", out inner) || dict.TryGetValue("Value", out inner) ||
                    dict.TryGetValue("text", out inner) || dict.TryGetValue("name", out inner))
                {
                    return ExtractStringValue(inner);
                }
                return "";
            }
            return val.ToString();
        }

        private static string GetStr(Dictionary<string, object> d, string key)
        {
            if (d == null) return "";
            object val;
            if (d.TryGetValue(key, out val) && val != null) return ExtractStringValue(val);
            foreach (KeyValuePair<string, object> kv in d)
            {
                if (kv.Key.Equals(key, StringComparison.OrdinalIgnoreCase) && kv.Value != null)
                {
                    return ExtractStringValue(kv.Value);
                }
            }
            return "";
        }

        private static string FirstStr(Dictionary<string, object> d, params string[] keys)
        {
            if (d == null) return "";
            foreach (string k in keys)
            {
                string v = GetStr(d, k);
                if (!string.IsNullOrEmpty(v)) return v;
            }
            return "";
        }

        private static double? FirstNum(Dictionary<string, object> d, params string[] keys)
        {
            if (d == null) return null;
            foreach (string k in keys)
            {
                foreach (KeyValuePair<string, object> kv in d)
                {
                    if (kv.Key.Equals(k, StringComparison.OrdinalIgnoreCase))
                    {
                        double? n = ToDouble(kv.Value);
                        if (n.HasValue) return n;
                    }
                }
            }
            return null;
        }

        private static double? ToDouble(object val)
        {
            if (val == null || val is bool) return null;
            // Unwrap Unreal Engine / TSW nested {"value": 13.8889} objects automatically!
            Dictionary<string, object> dict = val as Dictionary<string, object>;
            if (dict != null)
            {
                object inner;
                if (dict.TryGetValue("value", out inner) || dict.TryGetValue("Value", out inner))
                {
                    return ToDouble(inner);
                }
                return null;
            }
            try
            {
                double res;
                if (val is double) res = (double)val;
                else if (val is int) res = (double)(int)val;
                else if (val is long) res = (double)(long)val;
                else if (val is decimal) res = (double)(decimal)val;
                else if (!double.TryParse(val.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out res)) return null;

                if (double.IsNaN(res) || double.IsInfinity(res) || Math.Abs(res) > 1e12) return null;
                return res;
            }
            catch { }
            return null;
        }

        private static bool? TryToBool(object val)
        {
            if (val == null) return null;
            if (val is bool) return (bool)val;
            Dictionary<string, object> dict = val as Dictionary<string, object>;
            if (dict != null)
            {
                object inner;
                if (dict.TryGetValue("value", out inner) || dict.TryGetValue("Value", out inner))
                {
                    return TryToBool(inner);
                }
                return null;
            }
            string s = val as string;
            if (s != null)
            {
                string sl = s.Trim().ToLowerInvariant();
                int enumSep = sl.LastIndexOf("::", StringComparison.Ordinal);
                if (enumSep >= 0) sl = sl.Substring(enumSep + 2).Trim();
                if (sl == "true" || sl == "1" || sl == "on" || sl == "active" || sl == "enabled" || sl == "ready" || sl == "running" || sl == "engaged" || sl == "yes" || sl == "warning" || sl == "alert" || sl == "light" || sl == "emergency" || sl == "brake") return true;
                if (sl == "false" || sl == "0" || sl == "off" || sl == "inactive" || sl == "disabled" || sl == "isolated" || sl == "standby" || sl == "no" || sl == "none" || sl == "idle" || sl == "normal" || sl == "") return false;
                double ds;
                if (double.TryParse(sl, NumberStyles.Float, CultureInfo.InvariantCulture, out ds)) return ds > 0.5;
                return null;
            }
            double? num = ToDouble(val);
            if (num.HasValue) return num.Value > 0.5;
            return null;
        }

        private static bool ToBool(object val)
        {
            bool? parsed = TryToBool(val);
            return parsed.HasValue ? parsed.Value : false;
        }
    }
}
