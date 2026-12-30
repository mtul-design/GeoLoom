using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

internal static class LiveBridge
{
    // Test executable only. This profile is disposable and never opens a user's map.
    internal static async Task Run(string folder)
    {
        Console.OutputEncoding = Console.InputEncoding = new UTF8Encoding(false);
        JsonElement state = default;
        void Output(string json)
        {
            var message = JsonSerializer.Deserialize<JsonElement>(json);
            if(message.GetProperty("type").GetString()=="integration-state") state=message;
            else Console.WriteLine(json);
        }

        using var host = new IntegrationHost(folder,"qa",a=>a(),_=>true,Output);
        using var slot = new TcpListener(IPAddress.Loopback,0);
        slot.Start();
        int port = ((IPEndPoint)slot.LocalEndpoint).Port;
        slot.Stop();
        await host.Handle(JsonSerializer.SerializeToElement(new {action="configure",api=true,mcp=true,port}));
        if(!state.GetProperty("running").GetBoolean()) throw new IOException("Unable to start isolated API");
        async Task<string> Issue(bool mcp)
        {
            await host.Handle(JsonSerializer.SerializeToElement(new {
                action="issue",mcp,scopes=new[]{"map","camera","layers","read","write","delete","export"}
            }));
            return state.GetProperty("secret").GetString() ?? throw new IOException("Unable to issue test grant");
        }
        // Only the parent process receives the ephemeral credentials through its private pipe.
        Console.WriteLine(JsonSerializer.Serialize(new {
            GEOLOOM_PORT=port.ToString(),GEOLOOM_TOKEN=await Issue(true),GEOLOOM_API_TOKEN=await Issue(false)
        }));
        while(await Console.In.ReadLineAsync() is string line)
        {
            var message = JsonSerializer.Deserialize<JsonElement>(line);
            if(message.GetProperty("type").GetString() is "api-event" or "api-response")
                await host.Handle(message);
        }
    }
}
