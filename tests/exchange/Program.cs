using System.IO.Compression;
using System.Text;
using System.Text.Json;

const string Folder="artifacts/exchange";
static void Reject(Action read) {
    try { read(); }
    catch (InvalidDataException) { return; }
    throw new Exception("Invalid input accepted.");
}
var json=File.ReadAllText(Path.Combine(Folder,"lines.geojson"));
foreach(var fmt in new[]{"zip","gpkg"}) {
    var bytes=GisFiles.Write(fmt,json);
    File.WriteAllBytes(Path.Combine(Folder,"lines."+fmt),bytes);
    var table=fmt=="gpkg"?GeoPackage.Tables(bytes).Single():null;
    var read=GisFiles.Read(fmt,bytes,table);
    using var orig=JsonDocument.Parse(json);
    using var doc=JsonDocument.Parse(JsonSerializer.Serialize(read));
    var features=doc.RootElement.GetProperty("features");
    if(features.GetArrayLength()!=2)throw new Exception("Line count");
    for(int i=0;i<2;i++) {
        var want=orig.RootElement.GetProperty("features")[i];
        foreach(var key in new[]{"kind","name"})
            if(features[i].GetProperty("properties").GetProperty(key).GetString()!=want.GetProperty("properties").GetProperty(key).GetString())
                throw new Exception(key);
        if(!JsonElement.DeepEquals(features[i].GetProperty("geometry"),want.GetProperty("geometry")))throw new Exception("Vertex loss");
    }
    Reject(()=>GisFiles.Read(fmt,new byte[100],table));
    if(fmt=="gpkg")Reject(()=>GisFiles.Read(fmt,bytes,"missing"));
    if(fmt=="zip"){
        // A non-Greenwich prime meridian must never be treated as WGS 84.
        using var altered=new MemoryStream();
        altered.Write(bytes);
        using(var clone=new ZipArchive(altered,ZipArchiveMode.Update,true)){
            clone.GetEntry("geoloom.prj").Delete();
            using var entry=clone.CreateEntry("geoloom.prj").Open();
            entry.Write(Encoding.UTF8.GetBytes(GisFiles.Wgs.Replace("Greenwich\",0","Greenwich\",0.5")));
        }
        Reject(()=>GisFiles.Read(fmt,altered.ToArray(),null));
    }
    Console.WriteLine(fmt+" round-trip passed");
}
var archive=new MemoryStream();
using(var zip=new ZipArchive(archive,ZipArchiveMode.Create,true)) {
    using var entry=zip.CreateEntry("data.shp").Open();
    for(int i=0;i<33;i++)entry.Write(new byte[1000000]);
}
Reject(()=>GisFiles.Read("zip",archive.ToArray(),null));
Console.WriteLine("Oversize archive rejected");

// Metadata in an untrusted file must be plain stored data, never an expression.
using(var db=new Sqlite()){
    db.Run("PRAGMA application_id=1196444487");
    db.Run("CREATE TABLE gpkg_contents(data_type TEXT,table_name TEXT AS ('objects'))");
    db.Run("INSERT INTO gpkg_contents(data_type) VALUES('features')");
    db.Run("CREATE TABLE gpkg_geometry_columns(column_name TEXT)");
    db.Run("CREATE TABLE gpkg_spatial_ref_sys(srs_id INTEGER)");
    var gpkg=db.Snapshot();
    Reject(()=>GeoPackage.Tables(gpkg));
}
Console.WriteLine("Computed metadata rejected");
