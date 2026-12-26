using System.Globalization;
using System.Text;
using System.Text.Json;

internal record GisRow(int Shape, double[][] Points, Dictionary<string,object> Props)
{
    internal string Type => Shape switch { 1=>"Point", 3=>"LineString", 5=>"Polygon", _=>throw new InvalidDataException("Нужна точка, простая линия или полигон.") };
    internal object Feature => new {
        type="Feature", properties=Props,
        geometry=new { type=Type, coordinates=Shape switch { 1=>(object)Points[0], 3=>Points, _=>new[]{Points} } }
    };
    internal void Validate(int index)
    {
        if (Shape switch {1=>Points.Length!=1, 3=>Points.Length<2, 5=>Points.Length<4||!Points[0].SequenceEqual(Points[^1]), _=>true}
            || Points.Any(p=>p.Length!=2||!(Math.Abs(p[0])<=180&&Math.Abs(p[1])<=90)))
            throw new InvalidDataException($"Объект {index} · проверьте геометрию и координаты WGS 84.");
        if(Shape==5)Props["kind"]="polygon";
    }
}

internal static class GisFiles
{
    internal const int Limit=32_000_000, MaxRows=50_000, MaxVertices=1_000_000;
    internal const string Wgs="""GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]""";
    internal static readonly UTF8Encoding Utf8=new(false,true);
    internal static readonly string[] Fields=["name","kind","folder","note","type","value","level","unit","color"];
    internal static void Save(string path,byte[] bytes)
    {
        string tmp=Path.Combine(Path.GetDirectoryName(path),Path.GetRandomFileName());
        bool created=false;
        try{
            using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                created=true;output.Write(bytes);output.Flush(true);
            }
            File.Move(tmp,path,true);
            created=false;
        }finally{if(created)File.Delete(tmp);}
    }
    internal static void Require(bool ok,string message="Повреждён файл или неподдерживаемая структура данных.")
    {
        if(!ok)throw new InvalidDataException(message);
    }
    internal static void Set(Dictionary<string,object> p,string key,string text)
    {
        if(!Fields.Contains(key)||string.IsNullOrEmpty(text))return;
        if(key is "value" or "level"){
            Require(double.TryParse(text,NumberStyles.Float,CultureInfo.InvariantCulture,out double n)&&double.IsFinite(n),"Неверное число в атрибутах.");
            p[key]=n;
        }else p[key]=text;
    }
    internal static byte[] Write(string format,string data)
    {
        Require(Utf8.GetByteCount(data)<=Limit,"Размер файла превышает 32 МБ.");
        if(format is "csv" or "gpx" or "kml")return Utf8.GetBytes(data);
        using var doc=JsonDocument.Parse(data);
        var root=doc.RootElement;
        Require(root.GetProperty("type").GetString()=="FeatureCollection");
        var features=root.GetProperty("features");
        Require(features.GetArrayLength() is >0 and <=MaxRows);
        var rows=new List<GisRow>();
        int count=0;
        foreach(var f in features.EnumerateArray()){
            var g=f.GetProperty("geometry");
            var coords=g.GetProperty("coordinates");
            int shape=g.GetProperty("type").GetString() switch { "Point"=>1, "LineString"=>3,"Polygon"=>5,_=>0 };
            Require(shape!=0&&coords.ValueKind==JsonValueKind.Array);
            if(shape==5){Require(coords.GetArrayLength()==1);coords=coords[0];}
            count+=shape==1?1:coords.GetArrayLength();
            Require(count<=MaxVertices,"Слишком много вершин.");
            double[] Point(JsonElement c){
                Require(c.GetArrayLength()==2);
                return [c[0].GetDouble(),c[1].GetDouble()];
            }
            double[][] points=shape==1?[Point(coords)]:coords.EnumerateArray().Select(Point).ToArray();
            var props=new Dictionary<string,object>();
            foreach(var attr in f.GetProperty("properties").EnumerateObject())Set(props,attr.Name,attr.Value.ToString());
            var row=new GisRow(shape,points,props);
            row.Validate(rows.Count+1);
            rows.Add(row);
        }
        byte[] bytes=format switch {
            "geojson"=>Utf8.GetBytes(data), "zip"=>ShapeArchive.Write(rows), "gpkg"=>GeoPackage.Write(rows),
            _=>throw new InvalidDataException("Выберите формат.")
        };
        Require(bytes.Length<=Limit,"Размер файла превышает 32 МБ.");
        return bytes;
    }
    internal static object Read(string format,byte[] bytes,string table)
    {
        Require(bytes.Length<=Limit);
        try{
            var rows=format switch {
                "gpkg"=>GeoPackage.Read(bytes,table), "zip"=>ShapeArchive.Read(bytes),
                _=>throw new InvalidDataException("Выберите формат.")
            };
            Require(rows.Count is >0 and <=MaxRows,"Нужно от 1 до 50 000 объектов.");
            for(int i=0;i<rows.Count;i++)rows[i].Validate(i+1);
            return new {type="FeatureCollection",features=rows.Select(r=>r.Feature).ToArray()};
        }catch(Exception e) when(e is IOException or ArgumentException or OverflowException){
            throw new InvalidDataException("Повреждённый или неподдерживаемый файл.");
        }
    }
}
