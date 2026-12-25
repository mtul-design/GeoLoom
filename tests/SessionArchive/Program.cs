using System.Text.Json;
var folder=Directory.CreateTempSubdirectory("GeoLoom-check").FullName;
var other=Path.Combine(folder,"GeoLoom-user.jsonl");
File.WriteAllText(other,"keep");
for(int i=1;i<=7;i++){
 using(var writer=new SessionArchive(folder, e=>throw new Exception(e))){
  for(int j=0;j<20;j++)writer.Append(JsonSerializer.Serialize(new {i,j})+"\n");
 }
 Thread.Sleep(20);
}
var files=Directory.GetFiles(folder,"GeoLoom-2*.jsonl").Order().ToArray();
if(files.Length!=5)throw new Exception("rotation");
for(int i=0;i<5;i++){
 var lines=File.ReadAllLines(files[i]);
 if(lines.Length!=20 || JsonDocument.Parse(lines[19]).RootElement.GetProperty("i").GetInt32()!=i+3)throw new Exception("lost batch");
}
using(var writer=new SessionArchive(folder,e=>throw new Exception(e)))writer.Append("");
if(Directory.GetFiles(folder).Length!=1||File.ReadAllText(other)!="keep")throw new Exception("unrelated file");
Console.WriteLine("7 launches, 5 retained, batches and clear OK");
