using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

// The settings bridge is called only from the trusted top-level application page.
// The network side has no route to this control plane.
internal sealed partial class IntegrationHost : IDisposable
{
    sealed record Grant(string Id, bool Mcp, string[] Scopes, byte[] Hash)
    {
        public bool Allows(params string[] required) => required.All(Scopes.Contains);
    }
    sealed record Settings(bool Api, bool Mcp, int Port, Grant[] Tokens);
    static readonly string[] Permissions = ["map","camera","layers","read","write","delete","export"];
    readonly string file, version;
    readonly Action<Action> dispatch;
    readonly Func<string,bool> confirm;
    readonly Action<string> post;
    readonly ConcurrentDictionary<string,string> active = new();
    readonly ConcurrentQueue<string> audit = new();
    volatile Settings settings = new(false,false,8765,[]);
    FileStream profileLease;
    WebApplication server;
    CancellationTokenSource lifetime;
    string warning;
    bool disposed;

    public IntegrationHost(string folder, string version, Form form, Action<string> post)
        : this(folder, version, action => form.BeginInvoke(action),
            operation => MessageBox.Show(form, "Внешний клиент запрашивает операцию «" + operation +
                "». Разрешить её один раз?", "GeoLoom · Интеграции",
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes, post) {}

    internal IntegrationHost(string folder, string version, Action<Action> dispatch, Func<string,bool> confirm, Action<string> post)
    {
        this.version = version;
        this.dispatch = dispatch;
        this.confirm = confirm;
        this.post = post;
        file = Path.Combine(folder,"integrations.dat");
        // Two editors using the same profile must never keep divergent sets of revoked credentials.
        try
        {
            profileLease = new FileStream(file+".lock",FileMode.OpenOrCreate,FileAccess.ReadWrite,
                FileShare.None,1,FileOptions.DeleteOnClose);
        }
        catch (Exception)
        {
            warning = "Профиль занят другим окном или недоступен. Управляйте интеграциями в первом окне.";
            return;
        }
        if (!File.Exists(file)) return;
        try
        {
            var bytes = ProtectedData.Unprotect(File.ReadAllBytes(file),null,DataProtectionScope.CurrentUser);
            settings = JsonSerializer.Deserialize<Settings>(bytes) ?? throw new JsonException();
            Start();
        }
        catch (Exception)
        {
            settings = new(false,false,8765,[]);
            warning = "Настройки повреждены или недоступны. Интеграции отключены.";
        }
    }

    void Start()
    {
        if (!settings.Api && !settings.Mcp) return;
        try
        {
            var port = settings.Port;
            var builder = WebApplication.CreateEmptyBuilder(new WebApplicationOptions {
                ContentRootPath = AppContext.BaseDirectory
            });
            builder.Logging.ClearProviders();
            builder.WebHost.UseKestrelCore().UseSockets().ConfigureKestrel(o => {
                o.AddServerHeader = false;
                o.Limits.MaxConcurrentConnections = 32;
                o.Limits.MaxRequestBodySize = MaxBody;
                o.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(5);
                o.Limits.KeepAliveTimeout = TimeSpan.FromSeconds(15);
                o.Listen(IPAddress.Loopback,port);
            });
            server = builder.Build();
            lifetime = new();
            var token = lifetime.Token;
            server.Run(context => Serve(context,port,token));
            Task.Run(() => server.StartAsync()).GetAwaiter().GetResult();
        }
        catch(Exception)
        {
            Stop();
            warning = "Сервер не запущен. Проверьте, свободен ли выбранный порт.";
        }
    }

    void Stop()
    {
        if (server == null) return;
        lifetime?.Cancel();
        var previous = server;
        server = null;
        Task.Run(async () => {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            try { await previous.StopAsync(timeout.Token); }
            catch(OperationCanceledException) { }
            finally { await previous.DisposeAsync(); }
        }).GetAwaiter().GetResult();
        lifetime?.Dispose();
    }

    public void Dispose()
    {
        disposed = true;
        try { Stop(); }
        finally { profileLease?.Dispose(); }
    }

    void Save(Settings next)
    {
        byte[] bytes = ProtectedData.Protect(JsonSerializer.SerializeToUtf8Bytes(next),null,DataProtectionScope.CurrentUser);
        File.WriteAllBytes(file+".tmp",bytes);
        File.Move(file+".tmp",file,true);
        settings = next;
    }

    static byte[] Hash(string secret) => SHA256.HashData(Encoding.UTF8.GetBytes(secret));

    public async Task Handle(JsonElement message)
    {
        if (disposed) return;
        if (message.TryGetProperty("type", out var type))
        {
            if (type.GetString() == "api-response") { Resolve(message); return; }
            if (type.GetString() == "api-event") { Publish(message); return; }
            if (type.GetString() != "integrations") return;
        }
        if (message.GetRawText().Length > 4096) return;
        string secret = null, note = null;
        try
        {
            switch(profileLease==null?"state":message.GetProperty("action").GetString())
            {
                case "state": break;
                case "configure":
                    int port = message.GetProperty("port").GetInt32();
                    if (port is < 1024 or > 65535) throw new ArgumentException();
                    bool api = message.GetProperty("api").GetBoolean(), mcp = message.GetProperty("mcp").GetBoolean();
                    Save(settings with { Port=port,Api=api,Mcp=mcp });
                    warning = null;
                    Stop();
                    Start();
                    break;
                case "issue":
                    if (settings.Tokens.Length >= 32) { note="Отзовите один из 32 токенов."; break; }
                    bool isMcp = message.GetProperty("mcp").GetBoolean();
                    var scopes = message.GetProperty("scopes").EnumerateArray().Select(e=>e.GetString()).Distinct().ToArray();
                    if (scopes.Length==0 || scopes.Except(Permissions).Any()) throw new ArgumentException();
                    var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
                    var grant = new Grant(Convert.ToHexString(RandomNumberGenerator.GetBytes(8)),isMcp,scopes,Hash(key));
                    Save(settings with { Tokens=[..settings.Tokens,grant] });
                    secret = key;
                    break;
                case "revoke":
                    string id = message.GetProperty("id").GetString();
                    Save(settings with { Tokens=settings.Tokens.Where(t=>t.Id!=id).ToArray() });
                    foreach(var sub in subscribers.Values.Where(s=>s.Token.Id==id)) sub.Queue.Writer.TryComplete();
                    break;
                case "test":
                    if (server == null) { note="Сервер выключен."; break; }
                    using (var client = new HttpClient(new HttpClientHandler { UseProxy=false, AllowAutoRedirect=false }) {
                        Timeout=TimeSpan.FromSeconds(3)
                    })
                    using (var response = await client.GetAsync($"http://127.0.0.1:{settings.Port}/api/v1/status"))
                        note = response.StatusCode==HttpStatusCode.Unauthorized
                            ? "Сервер отвечает и требует токен." : "Проверка доступа не пройдена.";
                    break;
                default: return;
            }
        }
        catch(Exception) { note="Не удалось выполнить действие. Проверьте порт, разрешения и доступ к профилю."; }
        if (!disposed) post(JsonSerializer.Serialize(new {
            type="integration-state", running=server!=null, api=settings.Api, mcp=settings.Mcp, port=settings.Port,
            secret, note=note??warning, active=active.Values.ToArray(), log=audit.Reverse().ToArray(),
            tokens=settings.Tokens.Select(t=>new {id=t.Id, mcp=t.Mcp, scopes=t.Scopes}),
            script=Path.Combine(AppContext.BaseDirectory,"mcp_server","geoloom_mcp.py")
        }));
    }
}
