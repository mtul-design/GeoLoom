using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

internal sealed class DiskFullException : IOException { }
internal sealed record Release(string Version, long Build, string Channel, long Size, string Sha256, string Notes, int Schema) {
    public string Tag => "v" + Version + (Channel == "Stable" ? "" : "-" + Channel.ToLowerInvariant() + "." + Build);
    public string Url => "https://github.com/mtul-design/GeoLoom/releases/download/" + Tag + "/GeoLoom-" + Channel;
}
internal sealed record Slots(string Active, string Previous);

// No URL, filename, executable path or key is accepted from the WebView.
internal sealed class UpdateStore(string root, string channel, string version, long build, string publicKey) {
    public string Folder => Path.Combine(root, ".geoloom-" + channel);
    public string Package => Path.Combine(Folder, "ready.zip");
    private string Pointer => Path.Combine(Folder, "slots.json");
    private static bool ValidId(string id) => id=="base" || Guid.TryParseExact(id,"N",out _);
    public string Exe(string id) => !ValidId(id) ? throw new InvalidDataException()
        : Path.Combine(id=="base" ? root : Path.Combine(Folder,id),"GeoLoom.exe");

    public Slots Read() {
        if (!File.Exists(Pointer)) return new("base",null);
        var slots = JsonSerializer.Deserialize<Slots>(File.ReadAllBytes(Pointer));
        if (slots==null || !ValidId(slots.Active) || (slots.Previous!=null && !ValidId(slots.Previous)))
            throw new InvalidDataException();
        return slots;
    }
    public FileStream Lock() {
        Directory.CreateDirectory(Folder);
        return new FileStream(Path.Combine(Folder,"install.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
    }
    public void Log(string stage) {
        try {
            Directory.CreateDirectory(Folder);
            var file = Path.Combine(Folder,"update.log");
            if (File.Exists(file) && new FileInfo(file).Length>262144) File.Move(file,file+".1",true);
            File.AppendAllText(file,$"{DateTime.UtcNow:O} {stage}\n");
        } catch (Exception ex) { Debug.WriteLine(ex.GetType().Name); }
    }

    // The durable pointer stays on the last known working release until the startup handshake.
    public bool Switch(string id, Func<string,bool> start) {
        var before = Read();
        if (id==before.Active || !File.Exists(Exe(id))) throw new InvalidDataException();
        var temp = Pointer+".tmp";
        try {
            File.WriteAllBytes(temp,JsonSerializer.SerializeToUtf8Bytes(new Slots(id,before.Active)));
            if (!start(Exe(id))) { Log("startup-failed"); return false; }
            File.Move(temp,Pointer,true);
            Log("activated");
            if (before.Previous!=null && before.Previous!=id) RemoveSlot(before.Previous);
            return true;
        } finally { File.Delete(temp); }
    }

    public void RemoveSlot(string id) {
        if (id=="base" || !ValidId(id)) return;
        try {
            var slots = Read();
            if (id==slots.Active || id==slots.Previous) return;
            var directory = new DirectoryInfo(Path.Combine(Folder,id));
            if (directory.Exists && directory.LinkTarget==null && File.Exists(Path.Combine(directory.FullName,".update-slot")))
                directory.Delete(true);
        } catch { Log("slot-cleanup-failed"); }
    }

    public bool Newer(Release candidate) {
        int comparison = Version.Parse(candidate.Version).CompareTo(Version.Parse(version.Split('-')[0]));
        return comparison>0 || (comparison==0 && candidate.Build>build);
    }

    public Release Verify(byte[] data, byte[] signature) {
        using var key = RSA.Create();
        key.ImportSubjectPublicKeyInfo(Convert.FromBase64String(publicKey),out _);
        if (key.KeySize<3072 || !key.VerifyData(data,signature,HashAlgorithmName.SHA256,RSASignaturePadding.Pss))
            throw new CryptographicException();
        var item = JsonSerializer.Deserialize<Release>(data);
        if (item==null || item.Schema!=1 || item.Channel!=channel || item.Build<1 ||
            !Regex.IsMatch(item.Version??"", @"\A[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z") ||
            !Regex.IsMatch(item.Sha256??"", @"\A[0-9a-fA-F]{64}\z") || item.Size is <1 or >536870912 ||
            item.Notes?.Length>16384) throw new InvalidDataException();
        return item;
    }

    static async Task<byte[]> Fetch(HttpClient client,string url,int limit,CancellationToken token) {
        using var response = await client.GetAsync(url,HttpCompletionOption.ResponseHeadersRead,token);
        response.EnsureSuccessStatusCode();
        await response.Content.LoadIntoBufferAsync(limit,token);
        return await response.Content.ReadAsByteArrayAsync(token);
    }

    public async Task<Release> Find(HttpClient client,CancellationToken token) {
        const string api = "https://api.github.com/repos/mtul-design/GeoLoom/releases?per_page=50";
        using var list = JsonDocument.Parse(await Fetch(client,api,4*1024*1024,token));
        var suffix = channel=="Stable" ? "" : "-" + channel.ToLowerInvariant() + @"\.[0-9]{1,18}";
        var pattern = new Regex(@"\Av[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}" + suffix + @"\z");
        foreach (var item in list.RootElement.EnumerateArray()) {
            var tag = item.GetProperty("tag_name").GetString();
            if (!pattern.IsMatch(tag) || item.GetProperty("draft").GetBoolean() ||
                item.GetProperty("prerelease").GetBoolean()!=(channel!="Stable")) continue;
            var url = "https://github.com/mtul-design/GeoLoom/releases/download/" + tag + "/GeoLoom-" + channel;
            if (!item.GetProperty("assets").EnumerateArray().Any(a=>a.GetProperty("browser_download_url").GetString()==url+".json")) {
                if (Version.Parse(tag[1..].Split('-')[0])<=Version.Parse(version.Split('-')[0])) continue;
                throw new InvalidDataException();
            }
            var raw = await Fetch(client,url+".json",65536,token);
            var sig = await Fetch(client,url+".sig",2048,token);
            var release = Verify(raw,sig);
            if (release.Tag!=tag) throw new InvalidDataException();
            if (Newer(release)) {
                if (File.Exists(Package)) {
                    try {
                        if (Cached()!=release) File.Delete(Package);
                    } catch (Exception ex) when (ex is IOException or CryptographicException or JsonException or InvalidDataException) {
                        File.Delete(Package);
                    }
                }
                File.WriteAllBytes(Path.Combine(Folder,"release.json"),raw);
                File.WriteAllBytes(Path.Combine(Folder,"release.sig"),sig);
                return release;
            }
        }
        return null;
    }
    public Release Cached() {
        var r = Verify(File.ReadAllBytes(Path.Combine(Folder,"release.json")),File.ReadAllBytes(Path.Combine(Folder,"release.sig")));
        return Newer(r) ? r : null;
    }
    public static void Space(long available,long required) {
        if (available < required+67108864L) throw new DiskFullException();
    }
    private void CheckSpace(long required) => Space(new DriveInfo(Path.GetPathRoot(root)).AvailableFreeSpace, required);

    public static async Task Save(Stream input, Stream output, Release item, Action<long,long> progress, CancellationToken token) {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var timer = Stopwatch.StartNew();
        var buffer = new byte[131072];
        long received = 0, last = -300;
        int n;
        while ((n=await input.ReadAsync(buffer.AsMemory(),token))!=0) {
            received+=n;
            if (received>item.Size) throw new InvalidDataException();
            hash.AppendData(buffer,0,n);
            await output.WriteAsync(buffer.AsMemory(0,n),token);
            if (timer.ElapsedMilliseconds-last>=250) {
                last=timer.ElapsedMilliseconds;
                progress?.Invoke(received,received*1000/Math.Max(1,last));
            }
        }
        if (received!=item.Size) throw new EndOfStreamException();
        if (!hash.GetHashAndReset().SequenceEqual(Convert.FromHexString(item.Sha256))) throw new CryptographicException();
    }

    public async Task Download(HttpClient client, Release item, Action<long,long> progress, CancellationToken token) {
        CheckSpace(item.Size);
        var part = Package+".part";
        try {
            using var response = await client.GetAsync(item.Url+".zip",HttpCompletionOption.ResponseHeadersRead,token);
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength is long length && length!=item.Size) throw new InvalidDataException();
            await using var input = await response.Content.ReadAsStreamAsync(token);
            await using (var file = new FileStream(part,FileMode.Create,FileAccess.Write,FileShare.None,131072,true))
                await Save(input,file,item,progress,token);
            File.Move(part,Package,true);
        } finally { File.Delete(part); }
    }

    public string Extract(Stream stream, Release item) {
        if (stream.Length!=item.Size || !SHA256.HashData(stream).SequenceEqual(Convert.FromHexString(item.Sha256)))
            throw new CryptographicException();
        stream.Position=0;
        using var zip = new ZipArchive(stream,ZipArchiveMode.Read,true);
        if (zip.Entries.Count>20000) throw new InvalidDataException();
        long length = zip.Entries.Sum(e=>e.Length);
        if (length>2_147_483_648) throw new InvalidDataException();
        CheckSpace(length);
        string id = Guid.NewGuid().ToString("N");
        string target = Path.Combine(Folder,id);
        Directory.CreateDirectory(target);
        try {
            foreach (var entry in zip.Entries) {
                var name = entry.FullName;
                if (name.Contains(':') || name.Contains('\\') || name.StartsWith('/') ||
                    name.Split('/').Any(s=>s.EndsWith('.') || s.EndsWith(' '))) throw new InvalidDataException();
                var path = Path.GetFullPath(name,target);
                if (!path.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                if (name.EndsWith('/')) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                entry.ExtractToFile(path);
                if (new FileInfo(path).Length!=entry.Length) throw new InvalidDataException();
            }
            if (!File.Exists(Exe(id)) || !File.Exists(Path.Combine(target,"app","index.html"))) throw new InvalidDataException();
            File.WriteAllText(Path.Combine(target,".update-slot"),id);
            return id;
        } catch { Directory.Delete(target,true); throw; }
    }
}
