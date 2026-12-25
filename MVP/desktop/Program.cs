using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text.Json;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool qa = args.Contains("--qa");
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
        void FlushHostLogs() {
            List<string> pending;
            lock (hostLogQueue) { pending = new List<string>(hostLogQueue); hostLogQueue.Clear(); }
            foreach (var script in pending) { try { _ = core.ExecuteScriptAsync(script); } catch { } }
        }
        Application.ThreadException += (_, e) => HostLog("error", "Необработанная ошибка интерфейса", new { message = e.Exception.Message, stack = e.Exception.StackTrace });
        AppDomain.CurrentDomain.UnhandledException += (_, e) => HostLog("error", "Необработанное исключение", new { message = (e.ExceptionObject as Exception)?.Message ?? String.Empty });
        HostLog("info", "Запуск приложения", new { qa, exe = Environment.ProcessPath, framework = Environment.Version.ToString() });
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
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GeoLoom",qa?"DesktopTests":"Desktop");
                HostLog("info", "Инициализация WebView2", new { profile = folder, appDir = Path.Combine(AppContext.BaseDirectory, "app") });
                var env = await CoreWebView2Environment.CreateAsync(null,folder);
                await view.EnsureCoreWebView2Async(env);
                core = view.CoreWebView2;
                await core.AddScriptToExecuteOnDocumentCreatedAsync(hostLoggerScript);
                HostLog("info", "WebView2 готов", new { browser = env.BrowserVersionString });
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
                    "https://wikimapia.org/", "https://esa-worldcover.org/", "https://earthdata.nasa.gov/"
                };
                core.NewWindowRequested += (_,e)=>{
                    e.Handled=true;
                    if(!e.IsUserInitiated || !sources.Contains(e.Uri)){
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
                core.WebMessageReceived += (_,e)=>{
                    if(e.Source!=page)return;
                    string json=e.WebMessageAsJson;
                    try {
                        using var data=JsonDocument.Parse(json);
                        if(!data.RootElement.TryGetProperty("type",out var type)||type.GetString()!="FeatureCollection")return;
                        int features=data.RootElement.TryGetProperty("features",out var fa)&&fa.ValueKind==JsonValueKind.Array?fa.GetArrayLength():0;
                        HostLog("info", "Получен экспорт GeoJSON от страницы", new { features, bytes = json.Length });
                        form.BeginInvoke(new Action(()=>{
                            using var dialog = new SaveFileDialog { Filter="GeoJSON (*.geojson)|*.geojson", FileName="GeoLoom.geojson",DefaultExt="geojson"};
                            if(dialog.ShowDialog(form)!=DialogResult.OK){ HostLog("info", "Сохранение экспорта отменено"); return; }
                            try { File.WriteAllText(dialog.FileName,json); HostLog("info", "Экспорт сохранён", new { file = dialog.FileName, bytes = json.Length }); }
                            catch(Exception ex){ HostLog("error", "Не удалось сохранить карту", new { file = dialog.FileName, message = ex.Message }); MessageBox.Show(form,ex.Message,"Не удалось сохранить карту"); }
                        }));
                    } catch(Exception ex){ HostLog("warn", "Некорректное сообщение страницы", new { message = ex.Message }); }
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
        Application.Run(form);
    }
}
