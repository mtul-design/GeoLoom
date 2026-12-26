using System.Buffers.Binary;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using static GisFiles;

internal static class ShapeArchive
{
    static int Swap(int value)=>BinaryPrimitives.ReverseEndianness(value);
    static void Bounds(BinaryWriter w,IEnumerable<double[]> points)
    {
        double left=180,right=-180,bottom=90,top=-90;
        foreach(var p in points){
            left=Math.Min(left,p[0]);right=Math.Max(right,p[0]);
            bottom=Math.Min(bottom,p[1]);top=Math.Max(top,p[1]);
        }
        w.Write(left);w.Write(bottom);w.Write(right);w.Write(top);
    }

    internal static byte[] Write(List<GisRow> rows)
    {
        var shape=rows[0].Shape;
        Require(rows.All(r=>r.Shape==shape),"Shapefile требует один вид геометрии.");
        using var shp=new MemoryStream();
        using var shx=new MemoryStream();
        using var body=new BinaryWriter(shp);
        using var index=new BinaryWriter(shx);
        void Header(BinaryWriter w){
            w.Write(Swap(9994));w.Write(new byte[24]);w.Write(1000);w.Write(shape);
            Bounds(w,rows.SelectMany(r=>r.Points));w.Write(new byte[32]);
        }
        Header(body);Header(index);
        int sequence=0;
        foreach(var r in rows){
            int words=shape==1?10:24+8*r.Points.Length;
            index.Write(Swap((int)shp.Position/2));index.Write(Swap(words));
            body.Write(Swap(++sequence));body.Write(Swap(words));body.Write(shape);
            if(shape!=1){
                Bounds(body,r.Points);body.Write(1);body.Write(r.Points.Length);body.Write(0);
            }
            // ESRI exterior rings wind clockwise. Never reorder line vertices.
            double area=0;
            if(shape==5)for(int j=1;j<r.Points.Length;j++)
                area+=r.Points[j-1][0]*r.Points[j][1]-r.Points[j][0]*r.Points[j-1][1];
            foreach(var p in area>0?r.Points.Reverse():r.Points){body.Write(p[0]);body.Write(p[1]);}
        }
        shp.Position=shx.Position=24;body.Write(Swap((int)shp.Length/2));index.Write(Swap((int)shx.Length/2));
        var dbf=WriteDbf(rows);
        Require(shp.Length+shx.Length+dbf.Length+1024<=Limit,"После распаковки получится более 32 МБ.");
        using var output=new MemoryStream();
        using(var archive=new ZipArchive(output,ZipArchiveMode.Create,true)){
            void Add(string ext,byte[] content){
                using var stream=archive.CreateEntry("geoloom."+ext).Open();stream.Write(content);
            }
            Add("shp",shp.ToArray());Add("shx",shx.ToArray());Add("dbf",dbf);
            Add("cpg","UTF-8"u8.ToArray());Add("prj",Utf8.GetBytes(Wgs));
        }
        return output.ToArray();
    }
    static string Value(GisRow row,string key)=>Convert.ToString(row.Props.GetValueOrDefault(key),CultureInfo.InvariantCulture)??"";
    static byte[] WriteDbf(List<GisRow> rows)
    {
        using var dbf=new MemoryStream();
        using var w=new BinaryWriter(dbf);
        var widths=Fields.Select(key=>Math.Max(1,rows.Max(r=>Utf8.GetByteCount(Value(r,key))))).ToArray();
        Require(widths.Max()<=254,"Текст атрибута превышает 254 байта DBF. Выберите GeoPackage или GeoJSON.");
        Require((widths.Sum()+1)*rows.Count<=Limit,"Таблица DBF превышает 32 МБ.");
        var now=DateTime.UtcNow;
        w.Write((byte)3);w.Write((byte)(now.Year-1900));w.Write((byte)now.Month);w.Write((byte)now.Day);
        w.Write(rows.Count);w.Write((ushort)(33+32*Fields.Length));w.Write((ushort)(1+widths.Sum()));w.Write(new byte[20]);
        for(int i=0;i<Fields.Length;i++){
            w.Write(Encoding.ASCII.GetBytes(Fields[i].PadRight(11,'\0')));w.Write((byte)'C');
            w.Write(0);w.Write((byte)widths[i]);w.Write(new byte[15]);
        }
        w.Write((byte)13);
        foreach(var row in rows){
            w.Write((byte)' ');
            for(int i=0;i<Fields.Length;i++){
                var bytes=Utf8.GetBytes(Value(row,Fields[i]));w.Write(bytes);
                for(int j=bytes.Length;j<widths[i];j++)w.Write((byte)' ');
            }
        }
        w.Write((byte)26);return dbf.ToArray();
    }
    static Dictionary<string,object>[] ReadDbf(byte[] bytes,Encoding encoding)
    {
        using var r=new BinaryReader(new MemoryStream(bytes));
        Require(r.ReadByte()==3,"Поддерживается DBF III без memo.");
        r.ReadBytes(3);var n=r.ReadInt32();int start=r.ReadUInt16(),size=r.ReadUInt16();
        Require(n is >0 and <=MaxRows&&size>0&&start>=33&&(start-33)%32==0&&start+(long)n*size<=bytes.Length);
        r.BaseStream.Position=32;
        var cols=new List<(string name,int width)>();
        for(int i=0;i<(start-33)/32;i++){
            var desc=r.ReadBytes(32);
            var name=Encoding.ASCII.GetString(desc,0,11).TrimEnd('\0',' ').ToLowerInvariant();
            Require(desc[16]>0);cols.Add((name,desc[16]));
        }
        Require(cols.Sum(c=>c.width)+1==size&&r.ReadByte()==13);
        var props=new Dictionary<string,object>[n];
        for(int i=0;i<n;i++){
            Require(r.ReadByte()==' ',"В DBF есть удалённые записи. Уплотните таблицу перед импортом.");
            var p=props[i]=new();
            foreach(var (name,width) in cols){
                if(!Fields.Contains(name)){r.BaseStream.Position+=width;continue;}
                Set(p,name,encoding.GetString(r.ReadBytes(width)).Trim(' ','\0'));
            }
        }
        return props;
    }
    internal static List<GisRow> Read(byte[] data)
    {
        using var archive=new ZipArchive(new MemoryStream(data));
        Require(archive.Entries.Count is >0 and <=16,"В ZIP допускается до 16 файлов.");
        var parts=new Dictionary<string,byte[]>();
        string stem=null;long total=0;
        foreach(var e in archive.Entries){
            Require(e.FullName==e.Name&&!e.Name.Contains(':')&&!e.Name.Contains('\\'),"В ZIP нужны файлы в корне архива.");
            Require(e.Length<=Limit&&(total+=e.Length)<=Limit,"Размер распакованных данных превышает 32 МБ.");
            var ext=Path.GetExtension(e.Name).ToLowerInvariant();
            if(ext is not (".shp" or ".shx" or ".dbf" or ".prj" or ".cpg"))continue;
            stem??=Path.GetFileNameWithoutExtension(e.Name);
            Require(string.Equals(stem,Path.GetFileNameWithoutExtension(e.Name),StringComparison.OrdinalIgnoreCase)&&!parts.ContainsKey(ext),"В ZIP нужен один комплект Shapefile.");
            using var stream=e.Open();
            var bytes=new byte[(int)e.Length];stream.ReadExactly(bytes);
            Require(stream.ReadByte()==-1);parts.Add(ext,bytes);
        }
        Require(parts.ContainsKey(".shp")&&parts.ContainsKey(".shx")&&parts.ContainsKey(".dbf"),"Нет .shp, .shx или .dbf.");
        string Text(string ext)=>Utf8.GetString(parts.GetValueOrDefault(ext)??[]).Trim('\uFEFF',' ','\r','\n','\t');
        // Validate the complete ESRI/OGC WKT1 definition, including the numeric
        // boundaries and any optional EPSG identifiers. Never guess from a prefix.
        Require(parts.TryGetValue(".prj",out var projection)&&projection.Length<=65536,"Нужен файл .prj с WGS 84.");
        string wkt=Regex.Replace(Text(".prj"),@"[\s_""]","").ToUpperInvariant();
        const string wgs84=@"^GEOGCS\[(?:GCS)?WGS(?:19)?84,DATUM\[D?WGS(?:19)?84,"+
            @"SPHEROID\[WGS(?:19)?84,6378137(?:\.0+)?,298\.2572235630*(?:,AUTHORITY\[EPSG,7030\])?\]"+
            @"(?:,AUTHORITY\[EPSG,6326\])?\],PRIMEM\[GREENWICH,0(?:\.0+)?(?:,AUTHORITY\[EPSG,8901\])?\],"+
            @"UNIT\[DEGREE,0\.017453292519943(?:3|28|295)?0*(?:,AUTHORITY\[EPSG,9122\])?\]"+
            @"(?:,AUTHORITY\[EPSG,4326\])?\]$";
        Require(Regex.IsMatch(wkt,wgs84),
            "Нужен файл .prj с WGS 84 (EPSG:4326). Перепроецируйте слой.");
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var encoding=Text(".cpg").ToUpperInvariant() switch {
            "UTF-8" or "UTF8" or "65001" or ""=>Utf8,
            "1251" or "CP1251" or "WINDOWS-1251"=>Encoding.GetEncoding(1251),
            _=>throw new InvalidDataException("Сохраните таблицу DBF в UTF-8 или Windows-1251.")
        };
        var attrs=ReadDbf(parts[".dbf"],encoding);
        using var shp=new BinaryReader(new MemoryStream(parts[".shp"]));
        using var shx=new BinaryReader(new MemoryStream(parts[".shx"]));
        int Header(BinaryReader r){
            Require(r.BaseStream.Length>=100&&Swap(r.ReadInt32())==9994);
            r.BaseStream.Position=24;
            Require(Swap(r.ReadInt32())*2L==r.BaseStream.Length&&r.ReadInt32()==1000);
            int type=r.ReadInt32();r.BaseStream.Position=100;return type;
        }
        int shape=Header(shp);
        Require(shape==Header(shx)&&shx.BaseStream.Length==100+attrs.Length*8&&shape is 1 or 3 or 5,"Нужна 2D-точка, линия или полигон.");
        var rows=new List<GisRow>();int vertices=0;
        for(int i=0;i<attrs.Length;i++){
            Require(Swap(shx.ReadInt32())*2L==shp.BaseStream.Position&&Swap(shp.ReadInt32())==i+1);
            int words=Swap(shp.ReadInt32());
            Require(words==Swap(shx.ReadInt32())&&shp.ReadInt32()==shape);
            int count=1;
            if(shape!=1){
                shp.BaseStream.Position+=32;
                Require(shp.ReadInt32()==1,$"Объект {i+1} · части и отверстия не поддерживаются.");
                count=shp.ReadInt32();Require(shp.ReadInt32()==0);
            }
            Require(count>0&&count<=MaxVertices-vertices&&words==(shape==1?10:24+count*8));
            vertices+=count;
            var pts=new double[count][];
            for(int j=0;j<count;j++)pts[j]=[shp.ReadDouble(),shp.ReadDouble()];
            rows.Add(new(shape,pts,attrs[i]));
        }
        Require(shp.BaseStream.Position==shp.BaseStream.Length);
        return rows;
    }
}
