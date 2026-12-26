using System.Runtime.InteropServices;
using static GisFiles;

// Use Windows' built-in SQLite. The caller passes a snapshot and never a filename.
// No extensions or user SQL. Imported snapshots are opened read-only in memory.
internal sealed class Sqlite:IDisposable
{
    const string Lib="winsqlite3.dll";
    const UnmanagedType Utf=UnmanagedType.LPUTF8Str;
    [DllImport(Lib)] static extern int sqlite3_open_v2([MarshalAs(Utf)]string name,out nint db,int flags,nint vfs);
    [DllImport(Lib)] static extern int sqlite3_close_v2(nint db);
    [DllImport(Lib)] static extern int sqlite3_limit(nint db,int id,int value);
    [DllImport(Lib)] static extern int sqlite3_prepare_v2(nint db,[MarshalAs(Utf)]string sql,int length,out nint stmt,nint tail);
    [DllImport(Lib)] static extern int sqlite3_finalize(nint stmt);
    [DllImport(Lib)] static extern int sqlite3_step(nint stmt);
    [DllImport(Lib)] static extern int sqlite3_bind_text(nint stmt,int i,[MarshalAs(Utf)]string value,int length,nint destructor);
    [DllImport(Lib)] static extern int sqlite3_bind_blob(nint stmt,int i,byte[] value,int length,nint destructor);
    [DllImport(Lib)] static extern int sqlite3_bind_double(nint stmt,int i,double value);
    [DllImport(Lib)] static extern int sqlite3_column_count(nint stmt);
    [DllImport(Lib)] static extern nint sqlite3_column_name(nint stmt,int i);
    [DllImport(Lib)] static extern int sqlite3_column_bytes(nint stmt,int i);
    [DllImport(Lib)] static extern nint sqlite3_column_blob(nint stmt,int i);
    [DllImport(Lib)] static extern nint sqlite3_column_text(nint stmt,int i);
    [DllImport(Lib)] static extern int sqlite3_deserialize(nint db,string schema,nint bytes,long size,long capacity,uint flags);
    [DllImport(Lib)] static extern nint sqlite3_serialize(nint db,string schema,out long size,uint flags);
    [DllImport(Lib)] static extern void sqlite3_free(nint ptr);
    delegate int Progress(nint arg);
    [DllImport(Lib)] static extern void sqlite3_progress_handler(nint db,int steps,Progress handler,nint arg);

    readonly nint db;
    readonly Progress progress;
    GCHandle pin;
    int remaining=100_000;
    static void Ok(int status)=>Require(status==0,"Не удалось обработать SQLite. Проверьте структуру GeoPackage.");
    internal Sqlite(byte[] bytes=null)
    {
        try{
            Ok(sqlite3_open_v2(":memory:",out db,6,0));
            sqlite3_limit(db,0,Limit); // bytes per field/row
            sqlite3_limit(db,1,100_000); // SQL text
            sqlite3_limit(db,2,256); // columns
            sqlite3_limit(db,7,0); // ATTACH
            progress=_=>--remaining<0?1:0;
            sqlite3_progress_handler(db,1000,progress,0);
            if(bytes!=null){
                Require(bytes.Length>=100&&bytes.AsSpan(0,16).SequenceEqual("SQLite format 3\0"u8));
                pin=GCHandle.Alloc(bytes,GCHandleType.Pinned);
                Ok(sqlite3_deserialize(db,"main",pin.AddrOfPinnedObject(),bytes.Length,bytes.Length,4)); // READONLY
                Run("PRAGMA query_only=ON");
            }
            Run("PRAGMA trusted_schema=OFF");
            Run("PRAGMA temp_store=MEMORY");
        }catch{Dispose();throw;}
    }
    internal byte[] Snapshot()
    {
        var p=sqlite3_serialize(db,"main",out long size,0);
        try{
            Require(p!=0&&size is >0 and <=Limit,"GeoPackage превышает 32 МБ.");
            return Copy(p,(int)size);
        }finally{sqlite3_free(p);}
    }

    static byte[] Copy(nint ptr,int size)
    {
        Require(ptr!=0&&size is >0 and <=Limit);
        var bytes=new byte[size];Marshal.Copy(ptr,bytes,0,size);return bytes;
    }
    internal readonly record struct Row(nint Statement)
    {
        internal int Count=>sqlite3_column_count(Statement);
        internal string Name(int i)=>Marshal.PtrToStringUTF8(sqlite3_column_name(Statement,i));
        internal string Text(int i)
        {
            var ptr=sqlite3_column_text(Statement,i);
            if(ptr==0)return "";
            int size=sqlite3_column_bytes(Statement,i);
            Require(size<=65536,"Слишком длинный атрибут GeoPackage.");
            return size==0?"":Utf8.GetString(Copy(ptr,size));
        }
        internal byte[] Blob(int i)=>Copy(sqlite3_column_blob(Statement,i),sqlite3_column_bytes(Statement,i));
    }

    internal void Run(string sql,params object[] args)=>Visit(sql,null,args);
    internal void Visit(string sql,Action<Row> visit,params object[] args)
    {
        Ok(sqlite3_prepare_v2(db,sql,-1,out var stmt,0));
        try{
            for(int i=0;i<args.Length;i++){
                if(args[i] is byte[] bytes)Ok(sqlite3_bind_blob(stmt,i+1,bytes,bytes.Length,-1));
                else if(args[i] is double number)Ok(sqlite3_bind_double(stmt,i+1,number));
                else if(args[i] is string text)Ok(sqlite3_bind_text(stmt,i+1,text,Utf8.GetByteCount(text),-1));
            }
            int rc;
            while((rc=sqlite3_step(stmt))==100)visit?.Invoke(new(stmt));
            Require(rc==101,"Ошибка чтения GeoPackage или превышен лимит обработки.");
        }finally{sqlite3_finalize(stmt);}
    }
    public void Dispose()
    {
        if(db!=0)sqlite3_close_v2(db);
        if(pin.IsAllocated)pin.Free();
        GC.KeepAlive(progress);
    }
}
