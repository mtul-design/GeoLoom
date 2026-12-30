using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;

void Assert(bool ok, string name) {
    if (!ok) throw new Exception(name);
    Console.WriteLine("OK " + name);
}
async Task Reject<T>(Func<Task> run, string name) where T:Exception {
    try { await run(); } catch (T) { Assert(true, name); return; }
    throw new Exception("accepted " + name);
}

if (args is ["--test-copy",var package,var trustedKey]) {
    var copy=Directory.CreateTempSubdirectory("GeoLoomSmoke-").FullName;
    try {
        var updater=new UpdateStore(copy,"Development","0.0.0",0,trustedKey);
        using var guard=updater.Lock();
        var manifest=updater.Verify(File.ReadAllBytes(package+".json"),File.ReadAllBytes(package+".sig"));
        using var input=File.OpenRead(package+".zip");
        var id=updater.Extract(input,manifest);
        // This is the extracted self-contained app. QA uses a different profile from the desktop app.
        bool ok=updater.Switch(id,exe=>{
            var info=new System.Diagnostics.ProcessStartInfo(exe) {
                UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(exe),
                WindowStyle=System.Diagnostics.ProcessWindowStyle.Hidden,ArgumentList={"--qa"}
            };
            string handshake=Guid.NewGuid().ToString("N");
            using var ready=new EventWaitHandle(false,EventResetMode.ManualReset,"GeoLoom-"+handshake);
            info.Environment["GEOLOOM_UPDATE_START"]=handshake;
            using var child=System.Diagnostics.Process.Start(info);
            if (!child.WaitForExit(150000)) { child.Kill(); child.WaitForExit(); return false; }
            bool started=ready.WaitOne(0);
            Console.WriteLine($"QA exit {child.ExitCode}, first frame {started}");
            return child.ExitCode==0 && started;
        });
        Assert(ok && updater.Read().Active==id,"real GeoLoom --qa launch before activation");
    } finally { Directory.Delete(copy,true); }
    return;
}
using var rsa = RSA.Create(3072);
var key = Convert.ToBase64String(rsa.ExportSubjectPublicKeyInfo());
var root = Directory.CreateTempSubdirectory("GeoLoomTest-").FullName;
try {
    var store = new UpdateStore(root, "Development", "1.0.8", 5, key);
    var profile = Path.Combine(root, "profile");
    File.WriteAllText(profile, "projects, layers & settings");
    File.WriteAllText(Path.Combine(root,"GeoLoom.exe"), "baseline");
    byte[] Zip(string exe = "GeoLoom.exe") {
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create))
            foreach (var f in new[]{exe,"app/index.html"}) {
                using var writer = new StreamWriter(zip.CreateEntry(f).Open());
                writer.Write("candidate");
            }
        return buffer.ToArray();
    }
    var bytes = Zip();
    var next = new Release("1.0.8", 6, "Development", bytes.Length, Convert.ToHexString(SHA256.HashData(bytes)), "notes", 1);
    byte[] Sign(byte[] b) => rsa.SignData(b,HashAlgorithmName.SHA256,RSASignaturePadding.Pss);
    Release Verify(Release release) {
        byte[] raw = JsonSerializer.SerializeToUtf8Bytes(release);
        return store.Verify(raw,Sign(raw));
    }
    Assert(Verify(next)==next,"signed manifest");
    Assert(!store.Newer(next with {Build=5}) && !store.Newer(next with {Version="1.0.7"}) && store.Newer(next), "no update, downgrade and newer build");
    await Reject<CryptographicException>(()=>Task.FromResult(store.Verify([1],Sign([2]))), "invalid signature");
    await Reject<InvalidDataException>(()=>Task.FromResult(Verify(next with {Channel="Stable"})), "channel mismatch");
    await Reject<InvalidDataException>(()=>Task.FromResult(Verify(next with {Schema=2})), "incompatible profile schema");
    await Reject<HttpRequestException>(()=>store.Find(new HttpClient(new Offline()), default), "GitHub unavailable");
    using var locked = store.Lock();
    var raw=JsonSerializer.SerializeToUtf8Bytes(next);
    byte[] Feed(bool draft=false)=>JsonSerializer.SerializeToUtf8Bytes(new[]{
        new { tag_name=next.Tag,draft,prerelease=true,assets=new[]{new { browser_download_url=next.Url+".json" }} }
    });
    const string api="https://api.github.com/repos/mtul-design/GeoLoom/releases?per_page=50";
    var assets=new Dictionary<string,byte[]> {
        [api]=Feed(true), [next.Url+".json"]=raw, [next.Url+".sig"]=Sign(raw), [next.Url+".zip"]=bytes
    };
    using var github=new HttpClient(new GitHub(assets));
    Assert(await store.Find(github,default)==null,"no eligible release");
    assets[api]=Feed();
    Assert(await store.Find(github,default)==next && store.Cached()==next,"signed release discovery and offline resume");
    assets[next.Url+".zip"]=bytes[..^1];
    await Reject<InvalidDataException>(()=>store.Download(github,next,null,default),"wrong Content-Length");
    Assert(!File.Exists(store.Package+".part") && !File.Exists(store.Package),"interrupted download leaves no files");
    assets[next.Url+".zip"]=bytes;
    await store.Download(github,next,null,default);
    Assert(File.ReadAllBytes(store.Package).SequenceEqual(bytes),"download and verify package");
    await Reject<IOException>(()=>Task.FromResult(store.Lock()),"concurrent installation");
    await Reject<IOException>(()=>Task.Run(()=>UpdateStore.Space(5,10)), "disk full");
    await Reject<UnauthorizedAccessException>(()=>Task.Run(()=>UpdateStore.Save(new MemoryStream(bytes),new Denied(),next,null,default)), "write denied");
    async Task Download(byte[] data, Release release, CancellationToken token=default) =>
        await UpdateStore.Save(new MemoryStream(data),Stream.Null,release,null,token);
    await Reject<OperationCanceledException>(()=>Download(bytes,next,new CancellationToken(true)), "cancel");
    await Reject<EndOfStreamException>(()=>Download(bytes[..^1],next), "interrupted");
    await Reject<CryptographicException>(()=>Download(bytes,next with {Sha256=new string('0',64)}), "wrong checksum");
    await Download(bytes,next);
    string Stage(byte[] data) => store.Extract(new MemoryStream(data),next with {Size=data.Length,Sha256=Convert.ToHexString(SHA256.HashData(data))});
    await Reject<InvalidDataException>(()=>Task.FromResult(Stage([1,2,3])), "corrupt package");
    await Reject<InvalidDataException>(()=>Task.FromResult(Stage(Zip("../GeoLoom.exe"))), "zip slip");
    string id = Stage(bytes);
    Assert(!store.Switch(id, _=>false) && store.Read().Active=="base", "failed start restores original");
    Assert(store.Switch(id, exe=>File.ReadAllText(exe)=="candidate") && store.Read().Previous=="base", "activate test copy");
    Assert(store.Switch("base", exe=>File.ReadAllText(exe)=="baseline"), "rollback");
    Assert(File.ReadAllText(profile)=="projects, layers & settings","profile intact");
} finally { Directory.Delete(root,true); }

sealed class GitHub(Dictionary<string,byte[]> contents) : HttpMessageHandler {
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token) =>
        Task.FromResult(new HttpResponseMessage { Content=new ByteArrayContent(contents[request.RequestUri.AbsoluteUri]) });
}
sealed class Offline : HttpMessageHandler {
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token) => throw new HttpRequestException();
}
sealed class Denied : MemoryStream {
    public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer,CancellationToken token=default) => throw new UnauthorizedAccessException();
}
