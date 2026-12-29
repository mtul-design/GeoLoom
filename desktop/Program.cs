using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool qaVulkan = args.Contains("--qa-vulkan");
        bool d3d = args.Contains("--qa-d3d11");
        bool terrainTest = qaVulkan || d3d;
        bool qa = terrainTest || args.Contains("--qa");
        bool safe = !qa && args.Contains("--safe");
        bool vulkan = qaVulkan || args.Contains("--vulkan");
        if (safe && args.Length == 3 && args[1] == "--after" && int.TryParse(args[2], out int parent)) {
            try {
                using var prior = Process.GetProcessById(parent);
                if (prior.ProcessName == "GeoLoom" && !prior.WaitForExit(10000)) {
                    MessageBox.Show("Предыдущее окно ещё открыто. Закройте его и повторите запуск с --safe.");
                    return;
                }
            } catch (ArgumentException) { /* Parent has already exited. */ }
        }
        bool soak = terrainTest && args.Contains("--qa-soak");
        string backend = safe ? "Auto" : vulkan ? "Vulkan" : "D3D11";
        // Keep the active RC workspace. Stable upgrades and fresh installs use Desktop.
        string rootProfile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GeoLoom");
        string userProfile = Directory.Exists(Path.Combine(rootProfile, "UnifiedRC1")) ? "UnifiedRC1" : "Desktop";
        string profile = soak ? "UnifiedRC1SoakTests" : d3d ? "UnifiedRC1D3DTests"
            : terrainTest ? "UnifiedRC1TerrainTests" : qa ? "UnifiedRC1Tests" : File.Exists(Path.Combine(AppContext.BaseDirectory,"camera-test.profile")) ? "CameraTest" : userProfile;
        string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "GeoLoom", profile);
        string appFullVersion = Application.ProductVersion;
        string appVersion = appFullVersion.Split('+')[0];
        var form = new Form {
            Text = qa ? "GeoLoom QA" : "GeoLoom — Атлас",
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
            MinimumSize = new Size(800, 560),
            WindowState = FormWindowState.Maximized,
            BackColor = Color.FromArgb(17,30,44)
        };
        var view = new WebView2 {Dock = DockStyle.Fill, DefaultBackgroundColor = form.BackColor};
        form.Controls.Add(view);
        CoreWebView2 core = null;
        bool lowMemory = false;
        bool pageLoaded = false;
        var archiveFlushed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var hostLogQueue = new List<string>();
        const string hostLoggerScript = """
            window.__geoLoomHostQueue = window.__geoLoomHostQueue || [];
            window.__geoLoomHostLog = function(level, message, data) {
              window.__geoLoomHostQueue.push({level: level, message: String(message == null ? '' : message), data: data});
            };
            """;
        void HostLog(string level, string message, object data = null) {
            string arg = data == null ? "undefined" : JsonSerializer.Serialize(data);
            string script = "window.__geoLoomHostLog&&window.__geoLoomHostLog(" + JsonSerializer.Serialize(level) + "," + JsonSerializer.Serialize(message) + "," + arg + ")";
            if (core == null || !pageLoaded) { lock (hostLogQueue) hostLogQueue.Add(script); return; }
            try { _ = core.ExecuteScriptAsync(script); } catch { }
        }
        var archiveDir = Path.Combine(folder, "Logs");
        using var archive = new SessionArchive(archiveDir, message => {
            if (form.IsHandleCreated && !form.IsDisposed)
                form.BeginInvoke(new Action(() => HostLog("warn", "Ошибка архива журнала", new { message })));
        });
        using var qaDeadline = new System.Windows.Forms.Timer { Interval = soak ? 3_600_000 : 150_000 };
        bool qaFinished = false;
        void FinishQa(bool ok, string reason) {
            if (!qa || qaFinished) return;
            qaFinished = true;
            qaDeadline.Stop();
            Environment.ExitCode = ok ? 0 : 1;
            archive.Append(JsonSerializer.Serialize(new { qaResult = ok, backend, reason }) + "\n");
            form.BeginInvoke(new Action(form.Close));
        }
        if (qa) {
            Environment.ExitCode = 2; // Early close is never a successful QA.
            qaDeadline.Tick += (_, _) => FinishQa(false, "timeout");
            qaDeadline.Start();
        }
        var recovery = new Button { Dock = DockStyle.Top, AutoSize = true, Visible = false,
            UseVisualStyleBackColor = true, TabIndex = 0 };
        form.Controls.Add(recovery);
        recovery.Click += (_, _) => {
            if (MessageBox.Show(form, "Несохранённые изменения могут быть потеряны. Закройте другие окна GeoLoom, затем подтвердите перезапуск с автоматическим выбором графики.",
                    "Восстановление GeoLoom", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
            try {
                Process.Start(new ProcessStartInfo(Application.ExecutablePath) {
                    ArgumentList = { "--safe", "--after", Environment.ProcessId.ToString() }, UseShellExecute = false
                });
                form.Close();
            } catch (Exception ex) {
                MessageBox.Show(form, "Не удалось перезапустить GeoLoom. Запустите GeoLoom.exe --safe вручную. " + ex.GetType().Name);
            }
        };
        void Failure(string kind, string reason, string notice) {
            archive.Append(JsonSerializer.Serialize(new { level = "error", kind, reason }) + "\n");
            if (qa) { FinishQa(false, kind); return; }
            recovery.Text = notice + " · &Перезапустить с автоматическим выбором графики (Alt+П)";
            recovery.Visible = true;
            recovery.BringToFront();
        }
        void FlushHostLogs() {
            List<string> pending;
            lock (hostLogQueue) { pending = new List<string>(hostLogQueue); hostLogQueue.Clear(); }
            foreach (var script in pending) { try { _ = core.ExecuteScriptAsync(script); } catch { } }
        }
        void SendUpdateState(string state, string message) {
            if (core == null) return;
            try {
                string payload = JsonSerializer.Serialize(new { state, message });
                _ = core.ExecuteScriptAsync("window.__geoLoomUpdateState&&window.__geoLoomUpdateState(" + payload + ")");
            } catch { }
        }
        void PostUpdateState(string state, string message) {
            try { if (!form.IsDisposed) form.BeginInvoke(new Action(() => SendUpdateState(state, message))); } catch { }
        }
        bool installingUpdate = false;
        async Task InstallUpdate(string version, string installerUrl, string checksumUrl, string releaseUrl) {
            try {
                string safeVersion = version;
                PostUpdateState("downloading", "Загрузка данных выпуска…");
                using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd("GeoLoom/" + appVersion);
                using var release = JsonDocument.Parse(await http.GetStringAsync("https://api.github.com/repos/mtul-design/GeoLoom/releases/latest"));
                var info = release.RootElement;
                if (info.GetProperty("draft").GetBoolean() || info.GetProperty("prerelease").GetBoolean() ||
                    info.GetProperty("html_url").GetString() != releaseUrl ||
                    !info.GetProperty("assets").EnumerateArray().Any(a=>a.GetProperty("browser_download_url").GetString()==installerUrl) ||
                    !info.GetProperty("assets").EnumerateArray().Any(a=>a.GetProperty("browser_download_url").GetString()==checksumUrl))
                    throw new InvalidOperationException("Состав выпуска изменился. Проверьте обновления ещё раз.");
                PostUpdateState("downloading", "Скачивание установщика…");
                HostLog("info", "Скачивание обновления", new { version, installerUrl, checksumUrl, releaseUrl });
                string shaText = await http.GetStringAsync(checksumUrl);
                var match = Regex.Match(shaText, @"[0-9a-fA-F]{64}");
                if (!match.Success) throw new InvalidOperationException("В файле .sha256 не найдена контрольная сумма");
                string expected = match.Value.ToLowerInvariant();
                string tempDir = Path.Combine(Path.GetTempPath(), "GeoLoom-Update", Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(tempDir);
                string tempFile = Path.Combine(tempDir, "GeoLoom-Setup-" + safeVersion + ".exe");
                PostUpdateState("downloading", "Загрузка установщика и проверка SHA-256…");
                using (var resp = await http.GetAsync(installerUrl, HttpCompletionOption.ResponseHeadersRead)) {
                    if (!resp.IsSuccessStatusCode) throw new InvalidOperationException("HTTP " + (int)resp.StatusCode + " при загрузке установщика");
                    if (resp.Content.Headers.ContentLength is > 1024L * 1024 * 1024) throw new InvalidOperationException("Установщик слишком большой");
                    await using var fs = File.Create(tempFile);
                    await using var stream = await resp.Content.ReadAsStreamAsync();
                    var buffer = new byte[81920];
                    long total = 0;
                    int read;
                    while ((read = await stream.ReadAsync(buffer, 0, buffer.Length)) > 0) {
                        total += read;
                        if (total > 1024L * 1024 * 1024) throw new InvalidOperationException("Установщик слишком большой");
                        await fs.WriteAsync(buffer, 0, read);
                    }
                }
                PostUpdateState("verifying", "Проверка SHA-256…");
                string actual;
                await using (var fs = File.OpenRead(tempFile)) actual = Convert.ToHexString(await SHA256.HashDataAsync(fs)).ToLowerInvariant();
                if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(actual), Encoding.ASCII.GetBytes(expected))) {
                    try { File.Delete(tempFile); } catch { }
                    throw new InvalidOperationException("SHA-256 установщика не совпадает: получено " + actual);
                }
                long bytes = new FileInfo(tempFile).Length;
                HostLog("info", "Обновление скачано и проверено", new { version, file = tempFile, sha256 = actual, bytes });
                PostUpdateState("installing", "Устанавливаем GeoLoom " + version + "… Приложение закроется и перезапустится.");
                string targetExe = Environment.ProcessPath!;
                string targetDir = Path.GetDirectoryName(targetExe)!;
                // NSIS requires /D= as the last unquoted argument, including when the path contains spaces.
                static string Quote(string value) => "'" + value.Replace("'", "''") + "'";
                string ps = "$ErrorActionPreference='Stop'; Wait-Process -Id " + Environment.ProcessId
                    + " -ErrorAction SilentlyContinue; $file=" + Quote(tempFile) + "; $exe=" + Quote(targetExe)
                    + "; try { if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne " + Quote(actual)
                    + ") { throw 'SHA-256' }; $setup=Start-Process -FilePath $file -ArgumentList "
                    + Quote("/S /D=" + targetDir) + " -PassThru -Wait; if ($setup.ExitCode -ne 0) {throw $setup.ExitCode} }"
                    + " catch { Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show('Обновление не установлено. Закройте другие окна GeoLoom и повторите проверку.', 'GeoLoom') };"
                    + " if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory " + Quote(targetDir) + " }";
                string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(ps));
                Process.Start(new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + encoded) {
                    UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
                });
                HostLog("info", "Запуск установщика обновления", new { version, target = targetExe });
                await Task.Delay(350);
                try { form.BeginInvoke(new Action(() => form.Close())); } catch { }
            } catch (Exception ex) {
                HostLog("error", "Ошибка установки обновления", new { message = ex.Message });
                installingUpdate=false;
                PostUpdateState("error", ex.Message);
            }
        }
        Application.ThreadException += (_, e) => HostLog("error", "Необработанная ошибка интерфейса", new { message = e.Exception.Message, stack = e.Exception.StackTrace });
        AppDomain.CurrentDomain.UnhandledException += (_, e) => HostLog("error", "Необработанное исключение", new { message = (e.ExceptionObject as Exception)?.Message ?? String.Empty });
        HostLog("info", "Запуск приложения", new { qa, version = appFullVersion, channel = "desktop", framework = Environment.Version.ToString() });
        void SetLowMemory(bool want) {
            if (core == null || lowMemory == want) return;
            lowMemory = want;
            try { core.MemoryUsageTargetLevel = want ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; HostLog("info", "Режим памяти WebView2: " + (want ? "Low" : "Normal")); }
            catch (Exception ex) { HostLog("warn", "Не удалось изменить режим памяти", new { message = ex.Message }); }
        }
        var lowTimer = new System.Windows.Forms.Timer { Interval = 5000 };
        lowTimer.Tick += (_,_) => { lowTimer.Stop(); if (!form.ContainsFocus || form.WindowState == FormWindowState.Minimized) SetLowMemory(true); };
        form.Resize += (_,_) => {
            if (form.WindowState == FormWindowState.Minimized) SetLowMemory(true);
            else if (form.WindowState == FormWindowState.Normal && form.ContainsFocus) SetLowMemory(false);
        };
        form.Deactivate += (_,_) => { if (form.WindowState == FormWindowState.Minimized) SetLowMemory(true); else lowTimer.Start(); };
        form.Activated += (_,_) => { lowTimer.Stop(); if (form.WindowState != FormWindowState.Minimized) SetLowMemory(false); };
        form.Shown += async (_,_) => {
            try {
                HostLog("info", "Инициализация WebView2", new { backend, profileName = profile });
                // The browser cache covers every HTTP layer, including vector tiles and DEM.
                // Keep one quarter of the budget for offline imagery and forecast fields.
                var budgetFile = Path.Combine(folder, "cache-limit-mb.txt");
                int budget = 500;
                try {
                    if (File.Exists(budgetFile) && int.TryParse(File.ReadAllText(budgetFile), out int saved)
                        && saved is >= 100 and <= 2048) budget = saved;
                } catch (Exception ex) { HostLog("warn", "Не удалось прочитать лимит кэша", new { ex.Message }); }
                int networkBytes = budget * 786432;
                var browserOptions = new CoreWebView2EnvironmentOptions {
                    AdditionalBrowserArguments = $"--disk-cache-size={networkBytes}" + (safe ? "" : vulkan
                        ? " --use-angle=vulkan --enable-features=Vulkan" : " --use-angle=d3d11")
                };
                var env = await CoreWebView2Environment.CreateAsync(null,folder,browserOptions);
                var controller = env.CreateCoreWebView2ControllerOptions();
                controller.IsInPrivateModeEnabled = qa;
                await view.EnsureCoreWebView2Async(env, controller);
                core = view.CoreWebView2;
                var samples = new System.Windows.Forms.Timer { Interval = 5000 };
                form.FormClosed += (_, _) => samples.Dispose();
                samples.Tick += (_, _) => {
                    if (!pageLoaded || form.WindowState == FormWindowState.Minimized) return;
                    try {
                        var processes = new List<object>();
                        foreach (var info in env.GetProcessInfos()) {
                            try {
                                using var proc = Process.GetProcessById(info.ProcessId);
                                processes.Add(new {
                                    kind = info.Kind.ToString(), pid = proc.Id,
                                    privateMiB = proc.PrivateMemorySize64 / 1048576,
                                    workingSetMiB = proc.WorkingSet64 / 1048576,
                                    cpuMs = (long)proc.TotalProcessorTime.TotalMilliseconds
                                });
                            } catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) {
                                // A WebView process may exit between enumeration and sampling.
                            }
                        }
                        using var host = Process.GetCurrentProcess();
                        processes.Insert(0,new { kind="Host", pid=host.Id, privateMiB=host.PrivateMemorySize64/1048576,
                            workingSetMiB=host.WorkingSet64/1048576, cpuMs=(long)host.TotalProcessorTime.TotalMilliseconds });
                        HostLog("debug", "Процессы WebView2", new { processes, lowMemory });
                    } catch (Exception ex) {
                        samples.Stop();
                        HostLog("warn", "Статистика WebView2 недоступна", new { ex.Message });
                    }
                };
                if(qa) samples.Start();
                // The public installer targets the stable desktop installation.
                bool canInstall = !qa && Environment.ProcessPath != null;
                string hostInfoScript = "window.__geoLoomAppInfo=" + JsonSerializer.Serialize(new {
                    version = appVersion, fullVersion = appFullVersion, revision = appFullVersion.Contains('+') ? appFullVersion.Split('+')[1] : "",
                    channel = "desktop", profile, backend, qaQuality = args.Contains("--low") ? "low" : args.Contains("--medium") ? "medium" : "high",
                    repo = "mtul-design/GeoLoom", host = true, terrainTest, canInstall, sessionArchive = true, cacheBudgetMB = budget
                }) + ";";
                await core.AddScriptToExecuteOnDocumentCreatedAsync(hostLoggerScript + "\n" + hostInfoScript);
                HostLog("info", "WebView2 готов", new { browser = env.BrowserVersionString, version = appFullVersion });
                core.ProcessFailed += (_, e) => {
                    string kind = e.ProcessFailedKind.ToString(), reason = e.Reason.ToString();
                    switch (e.ProcessFailedKind) {
                        case CoreWebView2ProcessFailedKind.GpuProcessExited:
                            Failure(kind, reason, "Сбой GPU. Дождитесь восстановления карты"); break;
                        case CoreWebView2ProcessFailedKind.BrowserProcessExited:
                            pageLoaded = false;
                            Failure(kind, reason, "Процесс браузера завершён"); break;
                        case CoreWebView2ProcessFailedKind.RenderProcessExited:
                        case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive:
                            pageLoaded = false;
                            Failure(kind, reason, "Страница карты не отвечает"); break;
                        default:
                            HostLog("warn", "Сбой вспомогательного процесса WebView2", new { kind, reason }); break;
                    }
                };
                core.SetVirtualHostNameToFolderMapping("atlas.geoloom.local",Path.Combine(AppContext.BaseDirectory,"app"),CoreWebView2HostResourceAccessKind.DenyCors);
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                // Only user clicks on known data sources may leave WebView2.
                var sources = new HashSet<string> {
                    "https://www.hydrosheds.org/products/hydrolakes",
                    "https://doi.org/10.6084/m9.figshare.13402070",
                    "https://zenodo.org/records/15869612",
                    "https://maps.eox.at/", "https://www.esri.com/", "https://www.openstreetmap.org/copyright",
                    "https://www.geonames.org/", "https://creativecommons.org/licenses/by/4.0/",
                    "https://www.ecmwf.int/en/forecasts/datasets/open-data",
                    "https://www.naturalearthdata.com/", "https://www.openstreetmap.org/",
                    "https://registry.opendata.aws/terrain-tiles/", "https://nakarte.me/",
                    "https://opentopomap.org/", "https://www.arcgis.com/",
                    "https://wikimapia.org/", "https://esa-worldcover.org/", "https://earthdata.nasa.gov/",
                    "https://cloudless.eox.at/",
                    "https://www.openstreetmap.org/copyright", "https://creativecommons.org/licenses/by-sa/3.0/",
                    "https://earthdata.nasa.gov/gibs",
                    "https://opentopomap.org/about", "https://mapterhorn.com/attribution",
                    "https://nasa-gibs.github.io/gibs-api-docs/",
                    "https://www.gebco.net/", "https://www.gebco.net/data-products/gebco-web-services/web-map-service",
                    "https://emodnet.ec.europa.eu/",
                    "https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products",
                    "https://global-surface-water.appspot.com/",
                    "https://soilgrids.org/", "https://www.isric.org/explore/soilgrids",
                    "https://macrostrat.org/",
                    "https://www.ncei.noaa.gov/products/etopo-global-relief-model",
                    "https://www.dwd.de/", "https://www.dwd.de/EN/ourservices/opendata/opendata.html",
                    "https://www.gloh2o.org/koppen",
                    "https://www.worldpop.org/", "https://ourairports.com/data/",
                    "https://earthquake.usgs.gov/", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php"
                };
                core.NewWindowRequested += (_,e)=>{
                    e.Handled=true;
                    bool allowed=e.IsUserInitiated && (sources.Contains(e.Uri) || e.Uri.StartsWith("https://github.com/mtul-design/GeoLoom/", StringComparison.OrdinalIgnoreCase));
                    if(!allowed){
                        HostLog("warn", "Внешняя ссылка заблокирована", new { uri = e.Uri, userInitiated = e.IsUserInitiated });
                        return;
                    }
                    HostLog("info", "Открытие внешней ссылки", new { uri = e.Uri });
                    try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri){UseShellExecute=true}); HostLog("info", "Внешняя ссылка передана браузеру", new { uri = e.Uri }); }
                    catch(Exception ex){ HostLog("error", "Ошибка открытия внешней ссылки", new { uri = e.Uri, message = ex.Message }); MessageBox.Show(form,ex.Message,"Ошибка открытия источника");}
                };
                string page = "https://atlas.geoloom.local/"+(qa?"qa.html":"index.html");
                core.NavigationStarting += (_,e)=>{
                    e.Cancel=e.Uri!=page;
                    if(e.Cancel) HostLog("warn", "Навигация заблокирована", new { uri = e.Uri });
                    else HostLog("info", "Навигация", new { uri = e.Uri, qa });
                };
                core.NavigationCompleted += (_,e)=>{
                    if(e.IsSuccess){ pageLoaded=true; FlushHostLogs(); }
                    HostLog(e.IsSuccess ? "info" : "error", e.IsSuccess ? "Страница загружена" : "Ошибка загрузки страницы", new { uri = page, status = e.WebErrorStatus.ToString() });
                    if(!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) {
                        pageLoaded=false;
                        Failure("navigation", e.WebErrorStatus.ToString(), "Не удалось открыть карту");
                    }
                };
                if(qa) core.DocumentTitleChanged += (_,_)=>{
                    string title = core.DocumentTitle;
                    form.Text="GeoLoom QA · "+title;
                    HostLog("info", "Заголовок QA", new { title });
                    if (title.StartsWith("QA ") || title=="Atlas QA error") FinishQa(false, "script");
                    else if (terrainTest ? title.StartsWith("Atlas QA "+backend+" OK ") : title=="Atlas QA Don")
                        FinishQa(true, "completed");
                };
                var exchange=new GisDialog(form,core);
                core.WebMessageReceived += async (_,e)=>{
                    if(e.Source!=page)return;
                    string json=e.WebMessageAsJson;
                    if(json.Length>100_000_000)return;
                    try {
                        using var data=JsonDocument.Parse(json);
                        if(!data.RootElement.TryGetProperty("type",out var type)||type.ValueKind!=JsonValueKind.String)return;
                        string messageType=type.GetString();
                        if(messageType!="gis" && json.Length>1_048_576)return;
                        if (messageType == "mapRenderer") {
                            string renderer = data.RootElement.GetProperty("renderer").GetString() ?? "";
                            if (renderer.Length > 512) return;
                            bool hardware = !Regex.IsMatch(renderer, "SwiftShader|llvmpipe|software|basic render|warp", RegexOptions.IgnoreCase)
                                && renderer.Contains("ANGLE",StringComparison.OrdinalIgnoreCase);
                            bool confirmed = hardware && (safe || renderer.Contains(vulkan ? "Vulkan" : "Direct3D11", StringComparison.OrdinalIgnoreCase));
                            HostLog(confirmed ? "info" : "warn", "Графический движок карты", new { requested = backend, renderer, confirmed });
                            if (!qa) form.Text = "GeoLoom · Desktop · " + (confirmed ? backend : backend + " не подтверждён");
                            if (!qa && !safe && !confirmed) Failure("backend", "unconfirmed", vulkan ? "Аппаратный Vulkan не подтверждён" : "Аппаратный Direct3D11 не подтверждён");
                            return;
                        }
                        if(messageType=="gis"){
                            await exchange.Handle(data.RootElement);
                            return;
                        }
                        if(messageType=="setCacheBudget" || messageType=="clearNetworkCache"){
                            try {
                                if(messageType=="setCacheBudget"){
                                    if(!data.RootElement.TryGetProperty("mb",out var mb) ||
                                       !mb.TryGetInt32(out int value) || value is < 100 or > 2048) return;
                                    File.WriteAllText(budgetFile+".tmp",value.ToString(System.Globalization.CultureInfo.InvariantCulture));
                                    File.Move(budgetFile+".tmp",budgetFile,true);
                                } else {
                                    await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);
                                }
                                core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type=messageType, ok=true }));
                            } catch(Exception ex){
                                HostLog("warn","Не удалось изменить кэш",new { ex.Message });
                                core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type=messageType, ok=false }));
                            }
                            return;
                        }
                        if(messageType=="logBatch"){
                            var lines = new StringBuilder();
                            foreach(var entry in data.RootElement.GetProperty("entries").EnumerateArray()){
                                if(entry.ValueKind==JsonValueKind.Object)
                                    lines.Append(entry.GetRawText()).Append('\n');
                            }
                            if(lines.Length>0) archive.Append(lines.ToString());
                            return;
                        }
                        if(messageType=="archiveFlushed"){ archiveFlushed.TrySetResult(true); return; }
                        if(messageType=="clearLogArchive"){ archive.Append(""); return; }
                        if(messageType=="openLogArchive"){
                            Directory.CreateDirectory(archive.Folder);
                            Process.Start(new ProcessStartInfo(archive.Folder){UseShellExecute=true});
                            return;
                        }
                        if(canInstall && messageType=="updateInstall"){
                            string version=data.RootElement.TryGetProperty("version",out var v)&&v.ValueKind==JsonValueKind.String?v.GetString():"";
                            string installerUrl=data.RootElement.TryGetProperty("installerUrl",out var iu)&&iu.ValueKind==JsonValueKind.String?iu.GetString():"";
                            string checksumUrl=data.RootElement.TryGetProperty("checksumUrl",out var cu)&&cu.ValueKind==JsonValueKind.String?cu.GetString():"";
                            string releaseUrl=data.RootElement.TryGetProperty("releaseUrl",out var ru)&&ru.ValueKind==JsonValueKind.String?ru.GetString():"";
                            if(installingUpdate)return;
                            string tag = releaseUrl.EndsWith("/v"+version,StringComparison.Ordinal) ? "v"+version : version;
                            const string root = "https://github.com/mtul-design/GeoLoom/releases/";
                            string asset = root+"download/"+tag+"/GeoLoom-Setup-"+version;
                            if (!Regex.IsMatch(version, @"^\d+\.\d+\.\d+\z") ||
                                !Version.TryParse(version, out var next) || !Version.TryParse(appVersion.Split('-')[0], out var current) ||
                                next < current || (next == current && !appVersion.Contains('-')) ||
                                releaseUrl != root+"tag/"+tag || installerUrl != asset+".exe" || checksumUrl != asset+".sha256") {
                                SendUpdateState("error","Недопустимая версия или адрес установки."); return;
                            }
                            if(Process.GetProcessesByName("GeoLoom").Length>1){
                                SendUpdateState("error","Закройте остальные окна GeoLoom и повторите проверку.");return;
                            }
                            installingUpdate=true;
                            if(MessageBox.Show(form,"Сохраните изменения перед установкой. GeoLoom "+version+
                                " заменит текущую сборку и обновит ярлыки Windows. После проверки SHA-256 приложение перезапустится. Продолжить?",
                                "Обновление GeoLoom",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                                installingUpdate=false;SendUpdateState("available","");return;
                            }
                            await InstallUpdate(version,installerUrl,checksumUrl,releaseUrl);
                            return;
                        }
                    } catch(Exception){ HostLog("warn","Некорректное сообщение страницы"); }
                };
                core.Navigate(page);
            } catch(Exception ex) {
                if(!form.IsDisposed) {
                    if(qa){ FinishQa(false, ex.GetType().Name); return; }
                    Failure("initialization", ex.GetType().Name, "Не удалось запустить карту");
                    if(ex is WebView2RuntimeNotFoundException)
                        MessageBox.Show(form,"Для работы GeoLoom нужен Microsoft Edge WebView2 Runtime.\n\nУстановите его и запустите GeoLoom снова:\nhttps://go.microsoft.com/fwlink/p/?LinkId=2124703","GeoLoom — не найден WebView2 Runtime",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                    else MessageBox.Show(form,ex.Message,"Ошибка запуска GeoLoom");
                }
            }
        };
        bool closing = false, flushed = false;
        form.FormClosing += async (_, e) => {
            if (flushed || core == null || e.CloseReason == CloseReason.WindowsShutDown) return;
            e.Cancel = true;
            if (closing) return;
            closing = true;
            try {
                _ = core.ExecuteScriptAsync("window.__geoLoomFlushArchive?.()");
                await archiveFlushed.Task.WaitAsync(TimeSpan.FromSeconds(2));
            } catch (Exception ex) { Debug.WriteLine(ex.Message); }
            flushed = true;
            if (!form.IsDisposed) form.BeginInvoke(new Action(form.Close));
        };
        Application.Run(form);
    }
}
