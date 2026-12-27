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
        bool qa = args.Contains("--qa");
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
#if RENDER_LAB
        var folder = Path.Combine(AppContext.BaseDirectory, "profiles", Guid.NewGuid().ToString("N"));
        form.Text += " · Тест рельефа";
        bool benchmark = !qa && args.Contains("--terrain-benchmark");
        if(benchmark){
            form.WindowState = FormWindowState.Normal;
            form.FormBorderStyle = FormBorderStyle.None;
            form.StartPosition = FormStartPosition.Manual;
            form.Location = Point.Empty;
            form.ClientSize = new Size(1920,992);
        }
#else
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "GeoLoom", qa ? "DesktopTests" : "Desktop");
#endif
        var archiveDir = Path.Combine(folder, "Logs");
        using var archive = new SessionArchive(archiveDir, message => {
            if (form.IsHandleCreated && !form.IsDisposed)
                form.BeginInvoke(new Action(() => HostLog("warn", "Ошибка архива журнала", new { message })));
        });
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
        static bool IsAllowedAssetUrl(string url) {
            return Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https" && u.Host == "github.com"
                && u.AbsolutePath.StartsWith("/mtul-design/GeoLoom/releases/download/", StringComparison.Ordinal);
        }
        async Task InstallUpdate(string version, string installerUrl, string checksumUrl, string releaseUrl) {
            try {
                if (!IsAllowedAssetUrl(installerUrl) || !IsAllowedAssetUrl(checksumUrl))
                    throw new InvalidOperationException("Недопустимый адрес файла обновления");
                string safeVersion = Regex.Replace(version ?? "", "[^0-9A-Za-z._-]", "_");
                if (safeVersion.Length == 0) safeVersion = "update";
                PostUpdateState("downloading", "Скачивание установщика…");
                HostLog("info", "Скачивание обновления", new { version, installerUrl, checksumUrl, releaseUrl });
                using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
                http.DefaultRequestHeaders.UserAgent.ParseAdd("GeoLoom/" + appVersion);
                string shaText = await http.GetStringAsync(checksumUrl);
                var match = Regex.Match(shaText, @"[0-9a-fA-F]{64}");
                if (!match.Success) throw new InvalidOperationException("В файле .sha256 не найдена контрольная сумма");
                string expected = match.Value.ToLowerInvariant();
                string tempDir = Path.Combine(Path.GetTempPath(), "GeoLoom-Update");
                Directory.CreateDirectory(tempDir);
                string tempFile = Path.Combine(tempDir, "GeoLoom-Setup-" + safeVersion + ".exe");
                PostUpdateState("downloading", "Загрузка установщика и проверка SHA-256…");
                using (var resp = await http.GetAsync(installerUrl, HttpCompletionOption.ResponseHeadersRead)) {
                    if (!resp.IsSuccessStatusCode) throw new InvalidOperationException("HTTP " + (int)resp.StatusCode + " при загрузке установщика");
                    if (resp.Content.Headers.ContentLength is > 300L * 1024 * 1024) throw new InvalidOperationException("Установщик слишком большой");
                    await using var fs = File.Create(tempFile);
                    await using var stream = await resp.Content.ReadAsStreamAsync();
                    var buffer = new byte[81920];
                    long total = 0;
                    int read;
                    while ((read = await stream.ReadAsync(buffer, 0, buffer.Length)) > 0) {
                        total += read;
                        if (total > 300L * 1024 * 1024) throw new InvalidOperationException("Установщик слишком большой");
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
                string targetExe = Environment.ProcessPath ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "GeoLoom", "GeoLoom.exe");
                string ps = "$ErrorActionPreference='SilentlyContinue'; Wait-Process -Id " + Environment.ProcessId
                    + " -ErrorAction SilentlyContinue; Start-Process -FilePath '" + tempFile.Replace("'", "''") + "' -ArgumentList '/S' -Wait; Start-Process -FilePath '"
                    + targetExe.Replace("'", "''") + "'";
                string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(ps));
                Process.Start(new ProcessStartInfo("powershell.exe", "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + encoded) {
                    UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
                });
                HostLog("info", "Запуск установщика обновления", new { version, target = targetExe });
                await Task.Delay(350);
                try { form.BeginInvoke(new Action(() => form.Close())); } catch { }
            } catch (Exception ex) {
                HostLog("error", "Ошибка установки обновления", new { message = ex.Message });
                PostUpdateState("error", ex.Message);
            }
        }
        Application.ThreadException += (_, e) => HostLog("error", "Необработанная ошибка интерфейса", new { message = e.Exception.Message, stack = e.Exception.StackTrace });
        AppDomain.CurrentDomain.UnhandledException += (_, e) => HostLog("error", "Необработанное исключение", new { message = (e.ExceptionObject as Exception)?.Message ?? String.Empty });
        HostLog("info", "Запуск приложения", new { qa, version = appFullVersion, exe = Environment.ProcessPath, framework = Environment.Version.ToString() });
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
                HostLog("info", "Инициализация WebView2", new { profile = folder, appDir = Path.Combine(AppContext.BaseDirectory, "app") });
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
                    AdditionalBrowserArguments = $"--disk-cache-size={networkBytes}"
                };
                var env = await CoreWebView2Environment.CreateAsync(null,folder,browserOptions);
                await view.EnsureCoreWebView2Async(env);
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
                        HostLog("debug", "Процессы WebView2", new { processes, lowMemory });
                    } catch (Exception ex) {
                        samples.Stop();
                        HostLog("warn", "Статистика WebView2 недоступна", new { ex.Message });
                    }
                };
                samples.Start();
                string hostInfoScript = "window.__geoLoomAppInfo=" + JsonSerializer.Serialize(new {
                    version = appVersion, fullVersion = appFullVersion, revision = appFullVersion.Contains('+') ? appFullVersion.Split('+')[1] : "",
                    repo = "mtul-design/GeoLoom", host = true, canInstall = true, sessionArchive = true, cacheBudgetMB = budget
                }) + ";";
#if RENDER_LAB
                hostInfoScript += "window.__geoLoomAppInfo.canInstall=false;window.__geoLoomAppInfo.renderLab=true;";
                if(benchmark) {
                    var config = Environment.GetEnvironmentVariable("GEOLOOM_LAB") ?? "{}";
                    if(config.Length > 1024) throw new InvalidDataException("RenderLab config");
                    string Resource(string name) {
                        using var reader = new StreamReader(typeof(Program).Assembly.GetManifestResourceStream(name));
                        return reader.ReadToEnd();
                    }
                    var script = "(()=>{if(location.href!=='https://atlas.geoloom.local/index.html'||top!==self)return;"
                        + "const cfg=JSON.parse(" + JsonSerializer.Serialize(config) + ");"
                        + Resource("route.js") + "\n" + Resource("diagnostics.js") + "\n" + Resource("probe.js") + "\n})();";
                    await core.AddScriptToExecuteOnDocumentCreatedAsync(script);
                    var sample = new System.Windows.Forms.Timer { Interval=500 };
                    var peaks = new Dictionary<string,long>();
                    var memory = new List<long[]>();
                    sample.Tick += (_,_)=>{
                        using var host=Process.GetCurrentProcess();
                        long total=host.PrivateMemorySize64;
                        foreach(var p in env.GetProcessInfos()){
                            try {
                                using var proc=Process.GetProcessById(p.ProcessId);
                                total+=proc.PrivateMemorySize64;
                                if(p.Kind==CoreWebView2ProcessKind.Gpu) peaks["gpuPid"]=proc.Id;
                            } catch(ArgumentException){} catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
                        }
                        if(memory.Count < 4096)
                            memory.Add([DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),total]);
                        peaks["privateBytes"]=Math.Max(total,peaks.GetValueOrDefault("privateBytes"));
                    };
                    sample.Start();
                    form.FormClosed+=(_,_)=>sample.Dispose();
                    core.WebMessageReceived+=(_,e)=>{
                        if(e.Source!="https://atlas.geoloom.local/index.html")return;
                        var raw=e.WebMessageAsJson;
                        if(raw=="{\"type\":\"labCapture\"}" && peaks.TryGetValue("gpuPid",out var pid)){
                            File.WriteAllText(Path.Combine(folder,"gpu.pid"),pid.ToString());
                            return;
                        }
                        if(!raw.StartsWith("{\"type\":\"labResult\","))return;
                        if(raw.Length>8_000_000)
                            raw = JsonSerializer.Serialize(new { error="RenderLab message exceeds 8M characters" });
                        sample.Stop();
                        File.WriteAllText(Path.Combine(folder,"result.json"),JsonSerializer.Serialize(new {
                            browser=env.BrowserVersionString,peaks,memory,result=JsonSerializer.Deserialize<JsonElement>(raw)
                        }));
                        form.BeginInvoke(new Action(form.Close));
                    };
                }
#endif
                await core.AddScriptToExecuteOnDocumentCreatedAsync(hostLoggerScript + "\n" + hostInfoScript);
                HostLog("info", "WebView2 готов", new { browser = env.BrowserVersionString, version = appFullVersion });
                core.ProcessFailed += (_, e) => HostLog("error", "Сбой процесса WebView2", new { kind = e.ProcessFailedKind.ToString(), reason = e.Reason.ToString() });
                core.SetVirtualHostNameToFolderMapping("atlas.geoloom.local",Path.Combine(AppContext.BaseDirectory,"app"),CoreWebView2HostResourceAccessKind.DenyCors);
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                // Only user clicks on known data sources may leave WebView2.
                var sources = new HashSet<string> {
                    "https://www.geonames.org/", "https://creativecommons.org/licenses/by/4.0/",
                    "https://www.ecmwf.int/en/forecasts/datasets/open-data",
                    "https://www.naturalearthdata.com/", "https://www.openstreetmap.org/",
                    "https://registry.opendata.aws/terrain-tiles/", "https://nakarte.me/",
                    "https://opentopomap.org/", "https://www.arcgis.com/",
                    "https://wikimapia.org/", "https://esa-worldcover.org/", "https://earthdata.nasa.gov/"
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
                    if(pageLoaded) FlushHostLogs();
                };
                if(qa) core.DocumentTitleChanged += (_,_)=>{ form.Text="GeoLoom QA · "+core.DocumentTitle; HostLog("info", "Заголовок QA", new { title = core.DocumentTitle }); };
                var exchange=new GisDialog(form,core);
                core.WebMessageReceived += async (_,e)=>{
                    if(e.Source!=page)return;
                    string json=e.WebMessageAsJson;
                    if(json.Length>100_000_000)return;
                    try {
                        using var data=JsonDocument.Parse(json);
                        if(!data.RootElement.TryGetProperty("type",out var type)||type.ValueKind!=JsonValueKind.String)return;
                        string messageType=type.GetString();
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
#if RENDER_LAB
                        if(messageType=="updateInstall")return;
#endif
                        if(messageType=="updateInstall"){
                            string version=data.RootElement.TryGetProperty("version",out var v)&&v.ValueKind==JsonValueKind.String?v.GetString():"";
                            string installerUrl=data.RootElement.TryGetProperty("installerUrl",out var iu)&&iu.ValueKind==JsonValueKind.String?iu.GetString():"";
                            string checksumUrl=data.RootElement.TryGetProperty("checksumUrl",out var cu)&&cu.ValueKind==JsonValueKind.String?cu.GetString():"";
                            string releaseUrl=data.RootElement.TryGetProperty("releaseUrl",out var ru)&&ru.ValueKind==JsonValueKind.String?ru.GetString():"";
                            HostLog("info", "Получен запрос установки обновления", new { version, installerUrl, checksumUrl, releaseUrl });
                            _ = Task.Run(()=>InstallUpdate(version,installerUrl,checksumUrl,releaseUrl));
                            return;
                        }
                    } catch(Exception){ HostLog("warn","Некорректное сообщение страницы"); }
                };
                core.Navigate(page);
            } catch(Exception ex) {
                if(!form.IsDisposed) {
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
