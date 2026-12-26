using System.Buffers.Binary;
using System.Text;
using static GisFiles;

internal static class GeoPackage
{
    const string CrsError="GeoPackage · перепроецируйте выбранную таблицу в WGS 84 (EPSG:4326).";
    static string Identifier(string name)
    {
        Require(name.Length is >0 and <=255&&!name.Any(char.IsControl),"Недопустимое имя в GeoPackage.");
        return "\""+name.Replace("\"","\"\"")+"\"";
    }
    static void CheckTable(Sqlite db,string table)
    {
        bool ok=false;
        db.Visit("SELECT type FROM pragma_table_list(?) WHERE schema='main' LIMIT 1",r=>ok=r.Text(0)=="table",table);
        Require(ok,"Нужна обычная векторная таблица GeoPackage.");
        // Do not evaluate expressions supplied by an imported schema, even in metadata.
        db.Visit("SELECT hidden FROM pragma_table_xinfo(?,'main') WHERE hidden<>0 LIMIT 1",r=>ok=false,table);
        Require(ok,"Таблицы GeoPackage с вычисляемыми или скрытыми столбцами не поддерживаются.");
    }
    static string[] Tables(Sqlite db)
    {
        RequireId(db);
        foreach(var table in new[]{"gpkg_contents","gpkg_geometry_columns","gpkg_spatial_ref_sys"})CheckTable(db,table);
        var names=new List<string>();
        db.Visit("SELECT table_name FROM gpkg_contents WHERE data_type='features' LIMIT 101",r=>{
            var name=r.Text(0);Identifier(name);
            Require(!names.Contains(name));
            names.Add(name);
        });
        Require(names.Count is >0 and <=100,"Нужно от 1 до 100 векторных таблиц.");
        return names.ToArray();
    }
    static void RequireId(Sqlite db)
    {
        bool ok=false;
        db.Visit("PRAGMA application_id",r=>ok=r.Text(0)=="1196444487");
        Require(ok,"Нужен GeoPackage 1.2 или новее.");
    }
    internal static string[] Tables(byte[] bytes)
    {
        using var db=new Sqlite(bytes);
        return Tables(db);
    }
    internal static List<GisRow> Read(byte[] bytes,string table)
    {
        using var db=new Sqlite(bytes);
        Require(Tables(db).Contains(table),"Таблица не найдена.");
        CheckTable(db,table);
        string column=null,geometry=null;
        db.Visit("""
            SELECT g.column_name,g.geometry_type_name,g.srs_id,c.srs_id,s.organization,s.organization_coordsys_id
            FROM gpkg_geometry_columns g JOIN gpkg_contents c ON c.table_name=g.table_name
            JOIN gpkg_spatial_ref_sys s ON s.srs_id=g.srs_id WHERE g.table_name=? LIMIT 2
            """,r=>{
            Require(column==null,"У таблицы более одного столбца геометрии.");
            column=r.Text(0);geometry=r.Text(1).ToUpperInvariant();Identifier(column);
            Require(r.Text(2)=="4326"&&r.Text(3)=="4326"&&r.Text(4).ToUpperInvariant()=="EPSG"&&r.Text(5)=="4326",CrsError);
        },table);
        Require(column!=null,CrsError);
        var result=new List<GisRow>();int vertices=0;
        db.Visit($"SELECT * FROM {Identifier(table)} LIMIT 50001",r=>{
            Require(result.Count<MaxRows,"В таблице более 50 000 объектов.");
            byte[] blob=null;var props=new Dictionary<string,object>();
            for(int i=0;i<r.Count;i++){
                string name=r.Name(i),key=name.ToLowerInvariant();
                if(name==column)blob=r.Blob(i);
                else if(Fields.Contains(key))Set(props,key,r.Text(i));
            }
            Require(blob!=null,"Столбец геометрии не найден.");
            var row=ReadGeometry(blob,props,result.Count+1,ref vertices);
            Require(geometry=="GEOMETRY"||geometry==row.Type.ToUpperInvariant(),"Тип геометрии не совпадает с объявленным.");
            result.Add(row);
        });
        return result;
    }

    // GeoPackageBinary header, optional envelope, then independent WKB byte order.
    static GisRow ReadGeometry(byte[] bytes,Dictionary<string,object> props,int index,ref int vertices)
    {
        string msg=$"Объект {index} · ";
        using var r=new BinaryReader(new MemoryStream(bytes));
        Require(r.ReadByte()=='G'&&r.ReadByte()=='P'&&r.ReadByte()==0,msg+"неверный заголовок GeoPackage.");
        byte flags=r.ReadByte();
        Require((flags&0xf0)==0,msg+"пустая или расширенная геометрия.");
        bool little=(flags&1)!=0;
        int Integer()=>little?r.ReadInt32():BinaryPrimitives.ReverseEndianness(r.ReadInt32());
        double Number()=>little?r.ReadDouble():BitConverter.Int64BitsToDouble(BinaryPrimitives.ReverseEndianness(r.ReadInt64()));
        Require(Integer()==4326,CrsError);
        r.BaseStream.Position+=((flags>>1)&7) switch { 0=>0,1=>32,2 or 3=>48,4=>64,_=>throw new InvalidDataException(msg+"неверная рамка.") };
        byte order=r.ReadByte();Require(order<=1);little=order==1;
        int type=Integer() switch {
            1=>1,2=>3,3=>5,_=>throw new InvalidDataException(msg+"нужна простая 2D-геометрия без частей, кривых, Z и M.")
        };
        if(type==5)Require(Integer()==1,msg+"отверстия не поддерживаются.");
        int n=type==1?1:Integer();
        Require(n>0&&n<=MaxVertices-vertices&&n*16L==bytes.Length-r.BaseStream.Position,msg+"проверьте число вершин.");
        vertices+=n;
        var points=new double[n][];
        for(int i=0;i<n;i++)points[i]=[Number(),Number()];
        return new(type,points,props);
    }
    static byte[] Geometry(GisRow row)
    {
        using var bytes=new MemoryStream();
        using var w=new BinaryWriter(bytes);
        w.Write("GP"u8);w.Write((byte)0);w.Write((byte)1);w.Write(4326);
        w.Write((byte)1);w.Write(row.Shape switch {1=>1,3=>2,_=>3});
        if(row.Shape==5)w.Write(1);
        if(row.Shape!=1)w.Write(row.Points.Length);
        foreach(var p in row.Points){w.Write(p[0]);w.Write(p[1]);}
        return bytes.ToArray();
    }
    internal static byte[] Write(List<GisRow> rows)
    {
        using var db=new Sqlite();
        db.Run("PRAGMA application_id=1196444487");
        db.Run("PRAGMA user_version=10300");
        db.Run("BEGIN");
        db.Run("""
            CREATE TABLE gpkg_spatial_ref_sys(srs_name TEXT NOT NULL,srs_id INTEGER PRIMARY KEY,
            organization TEXT NOT NULL,organization_coordsys_id INTEGER NOT NULL,definition TEXT NOT NULL,description TEXT)
            """);
        db.Run("""
            INSERT INTO gpkg_spatial_ref_sys VALUES
            ('Undefined Cartesian',-1,'NONE',-1,'undefined',NULL),
            ('Undefined Geographic',0,'NONE',0,'undefined',NULL),
            ('WGS 84',4326,'EPSG',4326,?,NULL)
            """,Wgs);
        db.Run("""
            CREATE TABLE gpkg_contents(table_name TEXT PRIMARY KEY,data_type TEXT NOT NULL,identifier TEXT UNIQUE,
            description TEXT DEFAULT '',last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
            min_x DOUBLE,min_y DOUBLE,max_x DOUBLE,max_y DOUBLE,srs_id INTEGER REFERENCES gpkg_spatial_ref_sys(srs_id))
            """);
        db.Run("""
            CREATE TABLE gpkg_geometry_columns(table_name TEXT NOT NULL UNIQUE REFERENCES gpkg_contents(table_name),
            column_name TEXT NOT NULL,geometry_type_name TEXT NOT NULL,srs_id INTEGER NOT NULL REFERENCES gpkg_spatial_ref_sys(srs_id),
            z TINYINT NOT NULL,m TINYINT NOT NULL,PRIMARY KEY(table_name,column_name))
            """);
        string type=rows.All(r=>r.Shape==rows[0].Shape)?rows[0].Type.ToUpperInvariant():"GEOMETRY";
        db.Run("INSERT INTO gpkg_contents(table_name,data_type,identifier,srs_id) VALUES('objects','features','GeoLoom',4326)");
        db.Run("INSERT INTO gpkg_geometry_columns VALUES('objects','geom',?,4326,0,0)",type);
        string attrs=string.Join(",",Fields.Select(f=>Identifier(f)+(f is "level" or "value"?" REAL":" TEXT")));
        db.Run($"CREATE TABLE objects(fid INTEGER PRIMARY KEY,geom {type} NOT NULL,{attrs})");
        string insert="INSERT INTO objects VALUES(NULL,?"+string.Concat(Fields.Select(_=>",?"))+")";
        foreach(var row in rows)db.Run(insert,[Geometry(row),..Fields.Select(f=>row.Props.GetValueOrDefault(f))]);
        db.Run("COMMIT");
        return db.Snapshot();
    }
}
