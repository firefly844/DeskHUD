# TSW Companion Backend Module 99: HTTP Request Dispatcher
function Handle-AppRequest_tsw_ebula($req, $res, [string]$path) {
    if (-not $path.StartsWith("/api/tsw/", [System.StringComparison]::OrdinalIgnoreCase)) { return $false }
    if ($path.StartsWith("/api/tsw/pak/", [System.StringComparison]::OrdinalIgnoreCase)) {
        return (Handle-TswPakRequest $req $res $path)
    }
    if ($path.StartsWith("/api/tsw/editor/", [System.StringComparison]::OrdinalIgnoreCase) -or $path -eq "/api/tsw/segments/find-signal") {
        return (Handle-TswEditorRequest $req $res $path)
    }
    if ($path.StartsWith("/api/tsw/orm/", [System.StringComparison]::OrdinalIgnoreCase)) {
        return (Handle-TswOrmRequest $req $res $path)
    }
    if ($path.StartsWith("/api/tsw/fis/", [System.StringComparison]::OrdinalIgnoreCase)) {
        return (Handle-TswFisRequest $req $res $path)
    }
    if ($path -eq "/api/tsw/gps/flush" -or $path.StartsWith("/api/tsw/calib/", [System.StringComparison]::OrdinalIgnoreCase) -or $path.StartsWith("/api/tsw/network/", [System.StringComparison]::OrdinalIgnoreCase) -or $path -eq "/api/tsw/segments/draft" -or $path -eq "/api/tsw/geo/reproject-route") {
        return (Handle-TswCalibRequest $req $res $path)
    }
    return (Handle-TswTelemetryRequest $req $res $path)
}