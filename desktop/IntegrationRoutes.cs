using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

internal sealed partial class IntegrationHost
{
    const int MaxBody = 1_048_576;
    readonly ConcurrentDictionary<string,TaskCompletionSource<Reply>> pending = new();
    readonly SemaphoreSlim commands = new(8);
    readonly Queue<long> requests = new();
    int confirming;
    sealed record Reply(int Status, JsonElement Result);
    sealed record Route(string Name, string[] Required, string Confirmation=null);

    static Route Match(string method, string path)
    {
        var parts = path.Split('/');
        if (parts.Length is 3 or 4 && Regex.IsMatch(parts[^1],@"\A[A-Za-z0-9_-]{1,128}\z"))
        {
            if (parts.Length==3 && parts[1] is "layers" or "objects") path="/"+parts[1]+"/{id}";
            if (parts.Length==4 && parts[1]=="export" && parts[2]=="jobs") path="/export/jobs/{id}";
        }
        var name = method+" "+path;
        return name switch {
            "GET /status" or "GET /version" or "GET /capabilities" or "GET /performance" or "GET /cache/stats"
            or "GET /camera" or "GET /map/state" or "GET /map/bounds" or "POST /map/project" or "POST /map/unproject"
            or "GET /layers" or "GET /layers/{id}" or "GET /terrain/elevation" or "POST /terrain/elevations"
            or "POST /terrain/profile" or "POST /terrain/raycast" or "POST /measure/distance" or "POST /measure/area"
            or "POST /measure/azimuth" or "GET /events" => new(name,["map"]),
            "POST /camera/set" or "POST /camera/fly-to" or "POST /camera/look-at" or "POST /camera/orbit"
            or "POST /camera/zoom" or "POST /camera/stop" or "POST /camera/reset" => new(name,["camera"]),
            "POST /map/terrain" => new(name,["layers","camera"]),
            "POST /map/base" or "POST /map/settings"
            or "POST /layers" or "PATCH /layers/{id}" => new(name,["layers"]),
            "DELETE /layers/{id}" => new(name,["layers","read","delete"],"Удалить слой "+parts[^1]),
            "GET /objects" or "GET /objects/{id}" => new(name,["read"]),
            "POST /objects" or "PATCH /objects/{id}" => new(name,["read","write"]),
            "DELETE /objects/{id}" => new(name,["read","delete"],"В корзину · "+parts[^1]),
            "POST /export/image" or "POST /export/geojson" or "GET /export/jobs/{id}"
            or "DELETE /export/jobs/{id}" => new(name,["read","export"]),
            "POST /history/undo" or "POST /history/redo" =>
                new(name,["layers","read","write","delete"],path.EndsWith("undo")?"Отменить действие":"Повторить действие"),
            _ => null
        };
    }

    bool RateLimited()
    {
        lock(requests)
        {
            var now = Environment.TickCount64;
            while (requests.TryPeek(out var first) && now-first>=1000) requests.Dequeue();
            if (requests.Count>=60) return true;
            requests.Enqueue(now);
            return false;
        }
    }

    Grant Authorize(string header)
    {
        if(header is not {Length:71} || !header.StartsWith("Bearer ",StringComparison.OrdinalIgnoreCase)) return null;
        var hash = Hash(header[7..]);
        return settings.Tokens.FirstOrDefault(t=>CryptographicOperations.FixedTimeEquals(t.Hash,hash));
    }

    static async Task<JsonElement> Parse(HttpRequest request, string path, CancellationToken token)
    {
        if (request.ContentLength>MaxBody) throw new BadHttpRequestException("size",413);
        if (request.Method=="GET" || request.Method=="DELETE")
        {
            if (request.HttpContext.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody==true)
                throw new JsonException();
            var fields = new Dictionary<string,double>();
            foreach (var (key,value) in request.Query)
            {
                if (value.Count!=1 || !((path=="/terrain/elevation" && key is "lng" or "lat")
                    || (path=="/objects" && key is "offset" or "limit" or "visible"))
                    || !double.TryParse(value[0],NumberStyles.Float,CultureInfo.InvariantCulture,out var number)
                    || !double.IsFinite(number)) throw new JsonException();
                fields.Add(key,number);
            }
            return JsonSerializer.SerializeToElement(fields);
        }
        if (request.QueryString.HasValue) throw new JsonException();
        if (request.HttpContext.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody!=true)
            return JsonSerializer.SerializeToElement(new {});
        if (!request.HasJsonContentType()) throw new BadHttpRequestException("format",415);
        var body = await JsonSerializer.DeserializeAsync<JsonElement>(request.Body,new JsonSerializerOptions {
            AllowDuplicateProperties=false, MaxDepth=24
        }, token);
        if (body.ValueKind!=JsonValueKind.Object) throw new JsonException();
        return body;
    }

    async Task Serve(HttpContext context,int port,CancellationToken stop)
    {
        var req = context.Request;
        var res = context.Response;
        res.Headers.CacheControl="no-store";
        res.Headers.XContentTypeOptions="nosniff";
        string requestId=Guid.NewGuid().ToString("N"), label="HTTP";
        using var lifetime = CancellationTokenSource.CreateLinkedTokenSource(stop,context.RequestAborted);
        lifetime.CancelAfter(TimeSpan.FromSeconds(60));
        var token = lifetime.Token;
        Task Fail(int status,string code)
        {
            if (req.ContentLength>MaxBody || status==413) res.Headers.Connection="close";
            res.StatusCode=status;
            return res.WriteAsJsonAsync(new {error=new {code,message=code}}, token);
        }
        try
        {
            if (RateLimited()) { await Fail(429,"rate_limited"); return; }
            if (req.Host.Value!=$"127.0.0.1:{port}" || req.Headers.ContainsKey("Origin")
                || req.Headers.ContainsKey("Sec-Fetch-Site")) { await Fail(403,"origin_denied"); return; }
            var grant=Authorize(req.Headers.Authorization.ToString());
            if (grant==null) { await Fail(401,"unauthorized"); return; }
            var client=req.Headers["X-GeoLoom-Client"].ToString();
            if (grant.Mcp ? client!="mcp" || !settings.Mcp : client!="" || !settings.Api)
                { await Fail(403,"transport_disabled"); return; }
            string path=req.Path.Value;
            if (path.Length>200 || !path.StartsWith("/api/v1/",StringComparison.Ordinal)
                || context.Features.Get<IHttpRequestFeature>()?.RawTarget!=path+req.QueryString.Value)
                { await Fail(404,"unknown_route"); return; }
            path=path[7..];
            var route=Match(req.Method,path);
            if (route==null) { await Fail(404,"unknown_route"); return; }
            label=(grant.Mcp?"MCP ":"API ")+grant.Id+" · "+route.Name;
            if(!grant.Allows(route.Required)) { await Fail(403,"permission_denied"); return; }
            active[requestId]=label;
            var body=await Parse(req,path,token);
            if (!settings.Tokens.Contains(grant)) { await Fail(401,"revoked"); return; }
            if (path=="/events")
            {
                lifetime.CancelAfter(Timeout.Infinite);
                await Stream(context,requestId,grant,token);
                return;
            }
            if (path=="/status") { await res.WriteAsJsonAsync(new {status="running",version,apiVersion=1},token); return; }
            if (path=="/version") { await res.WriteAsJsonAsync(new {version,apiVersion=1},token); return; }
            if (!commands.Wait(0)) { await Fail(429,"busy"); return; }
            try
            {
                var reply=await Request(requestId,req.Method,path,body,grant,route.Confirmation,token);
                if (!settings.Tokens.Contains(grant)) { await Fail(401,"revoked"); return; }
                res.StatusCode=reply.Status;
                await res.WriteAsJsonAsync(reply.Result,token);
            }
            finally { commands.Release(); }
        }
        catch (BadHttpRequestException e) { await Fail(e.StatusCode,"invalid_request"); }
        catch (JsonException) { await Fail(400,"invalid_json"); }
        catch (OperationCanceledException) { context.Abort(); }
        catch (Exception)
        {
            if (!res.HasStarted) await Fail(503,"unavailable");
            else context.Abort();
        }
        finally
        {
            active.TryRemove(requestId,out _);
            audit.Enqueue($"{DateTime.Now:HH:mm:ss} · {res.StatusCode} · {label}");
            while(audit.Count>50) audit.TryDequeue(out _);
        }
    }

    async Task<Reply> Request(string requestId,string method,string path,JsonElement body,Grant grant,string prompt,CancellationToken token)
    {
        var tcs = new TaskCompletionSource<Reply>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending[requestId]=tcs;
        try
        {
            dispatch(()=>{
                try
                {
                    bool allowed=true;
                    if(token.IsCancellationRequested) return;
                    if(prompt!=null)
                    {
                        allowed=false;
                        if(Interlocked.Exchange(ref confirming,1)==0)
                        {
                            try { allowed=confirm(prompt); }
                            finally { Interlocked.Exchange(ref confirming,0); }
                        }
                    }
                    if(token.IsCancellationRequested) return;
                    if (!allowed || !settings.Tokens.Contains(grant))
                        tcs.TrySetResult(new(403,JsonSerializer.SerializeToElement(new {error=new {code="denied",message="Denied"}})));
                    else
                        post(JsonSerializer.Serialize(new {type="api-request",requestId,method,path,body}));
                }
                catch(Exception ex) { tcs.TrySetException(ex); }
            });
            return await tcs.Task.WaitAsync(token);
        }
        finally { pending.TryRemove(requestId,out _); }
    }

    void Resolve(JsonElement message)
    {
        if(!pending.TryGetValue(message.GetProperty("requestId").GetString(),out var tcs)) return;
        var status=message.GetProperty("status").GetInt32();
        var result=message.GetProperty("result");
        if(status is <200 or >599 || result.GetRawText().Length>90_000_000)
            tcs.TrySetException(new InvalidDataException());
        else tcs.TrySetResult(new(status,result.Clone()));
    }
}
