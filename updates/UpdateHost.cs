using System.Diagnostics;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

internal sealed class UpdateHost : IDisposable {
    static readonly Assembly Assembly = typeof(UpdateHost).Assembly;
    static string Meta(string name) => Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a=>a.Key==name)?.Value ?? "";
    public static readonly string Channel = Meta("UpdateChannel");
    public static readonly string Date = Meta("BuildDate");
    public static readonly long Build = long.Parse(Meta("BuildNumber"));
    public static readonly string Revision = Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+').ElementAtOrDefault(1) ?? "";
    static readonly string Key = Meta("UpdatePublicKey");
    static readonly DirectoryInfo Current = new(AppContext.BaseDirectory);
    static readonly bool IsSlot = Current.Parent?.Name==".geoloom-"+Channel && Guid.TryParseExact(Current.Name,"N",out _);
    static readonly string Root = IsSlot ? Current.Parent.Parent.FullName : Current.FullName;
    static readonly string Id = IsSlot ? Current.Name : "base";
    const string Handshake = "GEOLOOM_UPDATE_START";
    static string pendingSignal;
    static string[] restart = [];

    static Process Launch(string exe, string[] args, string signal=null) {
        var info = new ProcessStartInfo(exe) { UseShellExecute=false, WorkingDirectory=Path.GetDirectoryName(exe) };
        foreach (var arg in args) info.ArgumentList.Add(arg);
        if (signal!=null) info.Environment[Handshake]=signal;
        return Process.Start(info) ?? throw new IOException();
    }

    // Existing shortcuts continue to address the immutable original installation.
    public static bool Forward(string[] args) {
        restart = args.Where(a=>a is "--vulkan" or "--safe" or "--low" or "--medium").ToArray();
        pendingSignal = Environment.GetEnvironmentVariable(Handshake);
        Environment.SetEnvironmentVariable(Handshake,null);
        if (pendingSignal!=null || IsSlot || Key.Length==0) return false;
        var store = new UpdateStore(Root,Channel,"0.0.0",Build,Key);
        try {
            var active = store.Read().Active;
            if (active=="base") return false;
            using var child = Launch(store.Exe(active),args);
            return true;
        } catch {
            store.Log("fallback-base");
            MessageBox.Show("Не удалось запустить обновление. Открыта исходная версия GeoLoom.");
            return false;
        }
    }

    static void Signal() {
        if (!Guid.TryParseExact(pendingSignal,"N",out _)) return;
        try {
            using var ready=EventWaitHandle.OpenExisting("GeoLoom-"+pendingSignal);
            ready.Set();
        } catch (WaitHandleCannotBeOpenedException) { }
        pendingSignal=null;
    }

    readonly Form form;
    readonly Action<string> post;
    readonly UpdateStore store;
    readonly HttpClient http = new() { Timeout=TimeSpan.FromMinutes(10) };
    CancellationTokenSource active;
    Release latest;
    FileStream transaction;
    string target;
    bool disposed;
    public bool CanInstall { get; }
    public bool CanRollback {
        get {
            try { return CanInstall && store.Read().Previous is string id && File.Exists(store.Exe(id)); }
            catch { return false; }
        }
    }

    public UpdateHost(Form form, Action<string> post, string version, bool qa) {
        this.form=form;
        this.post=post;
        store=new(Root,Channel,version,Build,Key);
        CanInstall=!qa && Key.Length>0 && Environment.ProcessPath!=null;
        http.DefaultRequestHeaders.UserAgent.ParseAdd("GeoLoom/"+version);
    }

    void Send(string status, string message, long received=0, long speed=0) {
        if (disposed || form.IsDisposed) return;
        if (received==0) store.Log(status);
        post(JsonSerializer.Serialize(new { type="update",status,message,latest,received,speed,canRollback=CanRollback }));
    }

    static string Error(Exception error) => error switch {
        CryptographicException => "Подпись или SHA-256 не совпадает. Установка заблокирована.",
        HttpRequestException => "GitHub недоступен. Проверьте сеть и повторите попытку.",
        OperationCanceledException => "Время ожидания истекло. Повторите попытку.",
        EndOfStreamException => "Загрузка прервана. Попробуйте скачать пакет заново.",
        DiskFullException => "Недостаточно места. Освободите место на диске с GeoLoom.",
        UnauthorizedAccessException => "Нет прав на запись в папку GeoLoom.",
        IOException => "Файл занят или запись недоступна. Закройте другие окна GeoLoom и повторите.",
        _ => "Выпуск повреждён или несовместим с этой сборкой."
    };

    bool AnotherInstance() {
        foreach (var process in Process.GetProcessesByName("GeoLoom")) {
            using (process) {
                if (process.Id==Environment.ProcessId) continue;
                try {
                    var path=process.MainModule?.FileName;
                    if (path!=null && (path.Equals(store.Exe("base"),StringComparison.OrdinalIgnoreCase) ||
                        path.StartsWith(store.Folder+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))) return true;
                } catch (InvalidOperationException) { /* exited */ }
                catch (System.ComponentModel.Win32Exception) { /* another Windows user */ }
            }
        }
        return false;
    }

    // On the candidate's first launch the old process still owns the switch lock.
    // Wait asynchronously, leaving the renderer free to send its startup signal.
    readonly bool trial = pendingSignal!=null;
    async Task<FileStream> Acquire(CancellationToken token) {
        for (int attempt=0;;attempt++) {
            try { return store.Lock(); }
            catch (IOException) when (trial && attempt<90) { await Task.Delay(200,token); }
        }
    }

    public async Task Handle(JsonElement message) {
        var action=message.GetProperty("action").GetString();
        if (action=="started") { Signal(); return; }
        if (!CanInstall || transaction!=null || disposed) return;
        if (action=="cancel") { active?.Cancel(); return; }
        if (active!=null || action is not ("resume" or "check" or "download" or "install" or "rollback")) return;
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(action=="check"?25:600));
        active=cts;
        FileStream guard=null;
        try {
            guard=await Acquire(cts.Token);
            var slots=store.Read();
            if (slots.Active!=Id) { Send("error","Запустите текущую версию через основной ярлык."); return; }
            if (action=="check" || action=="resume") {
                if (action=="check") {
                    Send("checking","Проверка обновлений на GitHub…");
                    latest=null;
                    latest=await store.Find(http,cts.Token);
                } else if (File.Exists(Path.Combine(store.Folder,"release.json"))) {
                    latest=store.Cached();
                }
                if (latest==null) Send(action=="check"?"current":"idle",action=="check"?"Новых версий нет.":"Проверка доступна вручную.");
                else {
                    bool ready=File.Exists(store.Package) && new FileInfo(store.Package).Length==latest.Size;
                    Send(ready?"ready":"available",ready?"Пакет скачан. Перед запуском проверим его ещё раз.":"Доступно обновление.");
                }
            } else if (action=="download" && latest!=null) {
                Send("downloading","Получение пакета…");
                await store.Download(http,latest,(n,s)=>Send("downloading","Загрузка…",n,s),cts.Token);
                Send("ready","SHA-256 и подпись проверены. Можно установить обновление.");
            } else if ((action=="install" && latest!=null) || (action=="rollback" && slots.Previous!=null)) {
                if (AnotherInstance()) {
                    Send("error","Закройте остальные окна GeoLoom и повторите."); return;
                }
                bool back=action=="rollback";
                string prompt=back ? "Вернуться к предыдущей версии?" : $"Установить GeoLoom {latest.Version} ({latest.Build})?";
                if (MessageBox.Show(form,prompt+" Сохраните изменения. Приложение перезапустится.",
                    "GeoLoom",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) {
                    Send(latest!=null && File.Exists(store.Package)?"ready":"idle","Перезапуск отменён."); return;
                }
                Send("verifying","Проверка пакета и подготовка версии…");
                if (back) target=slots.Previous;
                else {
                    var verified=store.Cached();
                    if (verified!=latest) throw new InvalidDataException();
                    target=await Task.Run(()=>{
                        using var stream=File.OpenRead(store.Package);
                        return store.Extract(stream,verified);
                    },cts.Token);
                }
                if (disposed) { store.RemoveSlot(target); return; }
                Send("installing","Перезапуск и проверка карты…");
                transaction=guard;
                guard=null;
                form.Close();
            }
        } catch (Exception ex) {
            if (action=="install" && ex is CryptographicException or InvalidDataException) {
                try { File.Delete(store.Package); } catch { store.Log("cleanup-failed"); }
            }
            store.Log(ex.GetType().Name);
            if (ex is OperationCanceledException && cts.IsCancellationRequested && action=="download")
                Send("available","Загрузка остановлена. Можно начать заново.");
            else Send("error",Error(ex));
        } finally { guard?.Dispose(); active=null; }
    }

    public void Finish() {
        if (transaction==null) return;
        Process child=null;
        try {
            var token=Guid.NewGuid().ToString("N");
            using var ready=new EventWaitHandle(false,EventResetMode.ManualReset,"GeoLoom-"+token);
            bool success=store.Switch(target,exe=>{
                child=Launch(exe,restart,token);
                for (int i=0;i<180 && !child.HasExited;i++)
                    if (ready.WaitOne(500)) return !child.WaitForExit(1500);
                return false;
            });
            if (success) {
                try { File.Delete(store.Package); } catch { store.Log("cleanup-failed"); }
                return;
            }
        } catch (Exception ex) { store.Log("activation-failed "+ex.GetType().Name); }
        finally { transaction.Dispose(); transaction=null; }
        try {
            if (child!=null && !child.HasExited) {
                child.CloseMainWindow();
                if (!child.WaitForExit(5000)) { child.Kill(); child.WaitForExit(); }
            }
            store.RemoveSlot(target);
            MessageBox.Show("Новая версия не запустилась. Будет восстановлена предыдущая версия GeoLoom.");
            Launch(store.Exe(Id),restart);
        } catch { MessageBox.Show("Закройте GeoLoom и запустите приложение через прежний ярлык."); }
    }

    public void Dispose() {
        disposed=true;
        active?.Cancel();
        transaction?.Dispose();
        http.Dispose();
    }
}
