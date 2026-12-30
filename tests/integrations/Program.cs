using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

static void Require(bool condition, string message)
{
    if (!condition) throw new Exception(message);
}
var folder = Directory.CreateTempSubdirectory("GeoLoom-api-");
try
{
    if (args is ["--bridge"])
    {
        await LiveBridge.Run(folder.FullName);
        return;
    }
    JsonElement state = default;
    IntegrationHost host = null;
    void Post(string json)
    {
        var msg = JsonSerializer.Deserialize<JsonElement>(json);
        switch (msg.GetProperty("type").GetString())
        {
            case "integration-state": state = msg; break;
            case "api-request":
                _ = host.Handle(JsonSerializer.SerializeToElement(new {
                    type = "api-response", requestId = msg.GetProperty("requestId"),
                    status = 200, result = msg.GetProperty("body")
                }));
                break;
        }
    }
    IntegrationHost Create() => new(folder.FullName, "1.2.3", a => a(), _ => false, Post);
    async Task Settings(object request) => await host.Handle(JsonSerializer.SerializeToElement(request));
    using var first = host = Create();
    await Settings(new {action="state"});
    Require(!state.GetProperty("running").GetBoolean(), "default off");
    using var slot = new TcpListener(IPAddress.Loopback, 0);
    slot.Start();
    var port = ((IPEndPoint)slot.LocalEndpoint).Port;

    var start = new {action="configure", port, api=true, mcp=false};
    await Settings(start);
    Require(!state.GetProperty("running").GetBoolean(),"occupied port");
    slot.Stop();
    await Settings(start);
    Require(state.GetProperty("running").GetBoolean(),"server did not recover");
    await Settings(new {action="test"});
    Require(state.GetProperty("note").GetString().Contains("отвечает"),"connection probe");
    using var client = new HttpClient(new HttpClientHandler {UseProxy=false}) {
        BaseAddress = new Uri($"http://127.0.0.1:{port}/api/v1/"), Timeout=TimeSpan.FromSeconds(5)
    };
    async Task Expect(int status, string path="status", string method="GET", string body=null)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (body != null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        // Let Kestrel reject the declared size before a large write races connection close.
        if (request.Content?.Headers.ContentLength > 1_048_576) request.Headers.ExpectContinue = true;
        using var response = await client.SendAsync(request);
        Require((int)response.StatusCode == status, $"{method} {path}: {response.StatusCode} expected {status}");
    }
    await Expect(401);
    void Auth(string token) => client.DefaultRequestHeaders.Authorization = new("Bearer", token);
    Auth(new string('0',64));
    await Expect(401);
    await Settings(new {action="issue", mcp=false, scopes=new[]{"map"}});
    var secret = state.GetProperty("secret").GetString();
    var id = state.GetProperty("tokens")[0].GetProperty("id").GetString();
    Auth(secret);
    await Task.WhenAll(Expect(200), Expect(200,"version"), Expect(200,"camera"));
    await Expect(403,"camera/reset","POST","{}");
    var terrainToken = new {action="issue",mcp=false,scopes=new[]{"map","layers"}};
    await Settings(terrainToken);
    Auth(state.GetProperty("secret").GetString());
    await Expect(403,"map/terrain","POST","{\"enabled\":true}");
    Auth(secret);
    await Expect(403,"objects");
    await Expect(404,"execute","POST","{}");
    await Expect(400,"terrain/elevation?lng=NaN");
    await Expect(400,"measure/area","POST","{");
    await Expect(413,"measure/area","POST",new string(' ',1048577));
    client.DefaultRequestHeaders.Host = "example.invalid";
    await Expect(403);
    client.DefaultRequestHeaders.Host = null;
    client.DefaultRequestHeaders.Add("Origin","null");
    await Expect(403);
    client.DefaultRequestHeaders.Remove("Origin");
    client.DefaultRequestHeaders.Add("X-GeoLoom-Client","mcp");
    await Expect(403);
    client.DefaultRequestHeaders.Remove("X-GeoLoom-Client");
    await Settings(new {action="state"});
    Require(!state.ToString().Contains(secret), "token shown twice");
    Require(!File.ReadAllText(Path.Combine(folder.FullName,"integrations.dat")).Contains(secret), "plaintext");
    await Settings(new {action="configure",port,api=false,mcp=false});
    Require(!state.GetProperty("running").GetBoolean(), "stop");
    await Settings(start);
    await Expect(200);
    using (var other = Create())
    {
        await other.Handle(JsonSerializer.SerializeToElement(new {action="configure",port,api=false,mcp=false}));
        Require(state.GetProperty("note").GetString()!=null, "another instance must not change grants");
    }
    first.Dispose();
    using var second = host = Create();
    await Expect(200);
    using var sse = await client.GetAsync("events",HttpCompletionOption.ResponseHeadersRead);
    using var stream = new StreamReader(await sse.Content.ReadAsStreamAsync());
    Require(sse.IsSuccessStatusCode && await stream.ReadLineAsync() != null,"events");
    await host.Handle(JsonSerializer.SerializeToElement(new {type="api-event", @event="object.created", data=new {id="private"}}));
    await host.Handle(JsonSerializer.SerializeToElement(new {type="api-event", @event="camera.changed", data=new {zoom=6}}));
    Require(await stream.ReadLineAsync()=="", "event header");
    Require(await stream.ReadLineAsync()=="event: camera.changed","object event disclosed");
    await Settings(new {action="revoke",id});
    await Expect(401);
    try { await stream.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(3)); }
    catch(IOException) { }
    await Settings(new {action="configure",port,api=false,mcp=true});
    await Settings(new {action="issue",mcp=true,scopes=new[]{"map","camera","layers","read","write","delete"}});
    Auth(state.GetProperty("secret").GetString());
    await Expect(403);
    client.DefaultRequestHeaders.Add("X-GeoLoom-Client","mcp");
    await Expect(200,"camera/reset","POST","{}");
    await Expect(403,"history/undo","POST","{}");
    await Expect(403,"objects/a","DELETE");
    await Expect(403,"export/image","POST","{}");
    await Expect(400,"camera/set","POST","{\"x\":1,\"x\":2}");
    await Task.Delay(1050);
    for (int i=0;i<60;i++) await Expect(200);
    await Expect(429);
    Console.WriteLine("Integration host checks passed");
}
finally { folder.Delete(true); }
