using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http;

internal sealed partial class IntegrationHost
{
    sealed record Subscription(Grant Token, Channel<string> Queue);
    readonly ConcurrentDictionary<string,Subscription> subscribers = new();

    void NotifySubscriptions()
    {
        dispatch(()=>{
            if(!disposed) post(JsonSerializer.Serialize(new {type="api-subscribe",enabled=!subscribers.IsEmpty}));
        });
    }

    async Task Stream(HttpContext context,string id,Grant grant,CancellationToken token)
    {
        var queue=Channel.CreateBounded<string>(new BoundedChannelOptions(32) {
            FullMode=BoundedChannelFullMode.DropOldest, SingleReader=true
        });
        subscribers[id]=new(grant,queue);
        try
        {
            NotifySubscriptions();
            context.Response.ContentType="text/event-stream";
            await context.Response.WriteAsync(": connected\n\n",token);
            while(!token.IsCancellationRequested && settings.Tokens.Contains(grant))
            {
                string text;
                using var heartbeat=CancellationTokenSource.CreateLinkedTokenSource(token);
                heartbeat.CancelAfter(TimeSpan.FromSeconds(10));
                try { text=await queue.Reader.ReadAsync(heartbeat.Token); }
                catch(OperationCanceledException) when(!token.IsCancellationRequested) { text=": alive\n\n"; }
                catch(ChannelClosedException) { break; }
                if (!settings.Tokens.Contains(grant)) break;
                await context.Response.WriteAsync(text,token);
            }
        }
        finally
        {
            subscribers.TryRemove(id,out _);
            if(!disposed) NotifySubscriptions();
        }
    }

    void Publish(JsonElement message)
    {
        if(subscribers.IsEmpty || message.GetRawText().Length>65536) return;
        var name=message.GetProperty("event").GetString();
        string[] required=name switch {
            "camera.changed" or "camera.stopped" or "map.loaded" or "tiles.loading" or "tiles.loaded" or
            "layer.changed" or "application.error" => [],
            "object.created" or "object.updated" or "object.deleted" or "selection.changed" => ["read"],
            "export.completed" => ["read","export"],
            _ => null
        };
        if(required==null) return;
        var data=JsonSerializer.Serialize(message.GetProperty("data"));
        foreach(var sub in subscribers.Values)
            if(sub.Token.Allows(required)) sub.Queue.Writer.TryWrite($"event: {name}\ndata: {data}\n\n");
    }
}
