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
        void SetLowMemory(bool want) {
            if (core == null || lowMemory == want) return;
            lowMemory = want;
            try { core.MemoryUsageTargetLevel = want ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; }
            catch { }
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
                var env = await CoreWebView2Environment.CreateAsync(null,folder);
                await view.EnsureCoreWebView2Async(env);
                core = view.CoreWebView2;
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
                    if(!e.IsUserInitiated || !sources.Contains(e.Uri))return;
                    try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri){UseShellExecute=true}); }
                    catch(Exception ex){MessageBox.Show(form,ex.Message,"Ошибка открытия источника");}
                };
                string page = "https://atlas.geoloom.local/"+(qa?"qa.html":"index.html");
                core.NavigationStarting += (_,e)=>e.Cancel=e.Uri!=page;
                if(qa) core.DocumentTitleChanged += (_,_)=>form.Text="GeoLoom QA · "+core.DocumentTitle;
                core.WebMessageReceived += (_,e)=>{
                    if(e.Source!=page)return;
                    string json=e.WebMessageAsJson;
                    using var data=JsonDocument.Parse(json);
                    if(!data.RootElement.TryGetProperty("type",out var type)||type.GetString()!="FeatureCollection")return;
                    form.BeginInvoke(new Action(()=>{
                        using var dialog = new SaveFileDialog { Filter="GeoJSON (*.geojson)|*.geojson", FileName="GeoLoom.geojson",DefaultExt="geojson"};
                        if(dialog.ShowDialog(form)!=DialogResult.OK)return;
                        try { File.WriteAllText(dialog.FileName,json); }
                        catch(Exception ex){MessageBox.Show(form,ex.Message,"Не удалось сохранить карту");}
                    }));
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
