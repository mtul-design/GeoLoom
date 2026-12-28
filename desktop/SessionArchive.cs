using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Channels;

// One file per desktop launch. Only the single consumer touches the log files.
internal sealed class SessionArchive : IDisposable
{
    private static readonly Regex OwnFile = new(
        @"^GeoLoom-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}-[a-f0-9]{12}\.jsonl$");
    private readonly Channel<string> queue = Channel.CreateBounded<string>(256);
    private readonly Task worker;
    private readonly string path;
    private readonly Action<string> report;
    private int warned;
    private const int Limit = 16 * 1024 * 1024;
    private long dropped;
    public long DroppedBatches => Interlocked.Read(ref dropped);
    public string Folder { get; }

    public SessionArchive(string folder, Action<string> reportError)
    {
        Folder = folder;
        report = reportError;
        var id = Guid.NewGuid().ToString("N")[..12];
        path = Path.Combine(folder, $"GeoLoom-{DateTime.Now:yyyy-MM-dd_HH-mm-ss-fff}-{id}.jsonl");
        worker = Task.Run(WriteBatches);
    }

    public void Append(string lines)
    {
        if (lines.Length > Limit || !queue.Writer.TryWrite(lines)) {
            Interlocked.Increment(ref dropped);
            Warn("Очередь заполнена или пакет слишком велик, часть записей пропущена");
        }
    }

    private void Warn(string message)
    {
        if (Interlocked.Exchange(ref warned, 1) == 0) report(message);
    }

    private async Task WriteBatches()
    {
        bool rotate = true;
        int remaining = Limit;
        await foreach (var lines in queue.Reader.ReadAllAsync())
        {
            try {
                Directory.CreateDirectory(Folder);
                int bytes = Encoding.UTF8.GetByteCount(lines);
                if (bytes > remaining) {
                    Interlocked.Increment(ref dropped);
                    Warn("Достигнут лимит журнала 16 МиБ, часть записей пропущена");
                    continue;
                }
                if (bytes != 0) {
                    remaining -= bytes;
                    await File.AppendAllTextAsync(path, lines, new UTF8Encoding(false));
                }
                if (!rotate && lines.Length != 0) continue;
                var files = new DirectoryInfo(Folder).EnumerateFiles("GeoLoom-*.jsonl")
                    .Where(f => OwnFile.IsMatch(f.Name))
                    .OrderByDescending(f => f.CreationTimeUtc).ThenByDescending(f => f.Name).ToArray();
                // An empty batch is an explicit user request to clear the archive.
                foreach (var file in files.Skip(lines.Length == 0 ? 0 : 5)) file.Delete();
                rotate = lines.Length == 0;
                if (rotate) remaining = Limit;
            } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) {
                Interlocked.Increment(ref dropped);
                Warn("Журнал недоступен (" + ex.GetType().Name + ")");
            }
        }
    }

    public void Dispose()
    {
        queue.Writer.TryComplete();
        worker.GetAwaiter().GetResult();
    }
}
