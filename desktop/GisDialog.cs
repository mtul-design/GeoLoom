using System.Text.Json;
using Microsoft.Web.WebView2.Core;

internal sealed class GisDialog(Form owner, CoreWebView2 core)
{
    bool pending;
    internal async Task Handle(JsonElement message)
    {
        if(!message.TryGetProperty("id",out var token)||!token.TryGetInt32(out int id)||id<=0)return;
        void Reply(object result,string error=null)
        {
            if(owner.IsDisposed)return;
            try{
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new{type="gis",id,result,error}));
            }catch(InvalidOperationException){ /* The WebView closed during the dialog. */ }
        }
        if(pending){Reply(null,"Сначала завершите текущую операцию с файлом.");return;}
        pending=true;
        try{
            string action=message.GetProperty("action").GetString();
            string format=message.GetProperty("format").GetString();
            string data=message.GetProperty("data").GetString();
            GisFiles.Require(data is {Length:>0 and <=43_000_000},"Превышен размер файла.");
            if(action=="save"){
                var bytes=await Task.Run(()=>GisFiles.Write(format,data));
                if(owner.IsDisposed)return;
                using var dialog=new SaveFileDialog {
                    Filter=$"{format.ToUpperInvariant()} (*.{format})|*.{format}",
                    DefaultExt=format,FileName="GeoLoom."+format,RestoreDirectory=true,
                    OverwritePrompt=true,CheckPathExists=true
                };
                if(dialog.ShowDialog(owner)!=DialogResult.OK){Reply(false);return;}
                string path=dialog.FileName;
                GisFiles.Require(Path.GetExtension(path).Equals("."+format,StringComparison.OrdinalIgnoreCase)
                    &&!Path.GetFileName(path).Contains(':'),"Укажите расширение выбранного формата.");
                await Task.Run(()=>GisFiles.Save(path,bytes));
                Reply(true);
            }else{
                GisFiles.Require(format is "zip" or "gpkg" && (action=="read"||action=="tables"&&format=="gpkg"));
                var table=message.TryGetProperty("table",out var t)?t.GetString():null;
                var result=await Task.Run(()=>{
                    var bytes=Convert.FromBase64String(data);
                    GisFiles.Require(bytes.Length<=GisFiles.Limit);
                    return action=="tables"?(object)GeoPackage.Tables(bytes):GisFiles.Read(format,bytes,table);
                });
                Reply(result);
            }
        }catch(InvalidDataException e){Reply(null,e.Message);}
        catch(EntryPointNotFoundException){Reply(null,"Обновите Windows для работы с системной SQLite.");}
        catch(Exception){Reply(null,"Проверьте файл, свободное место и доступ к каталогу.");}
        finally{pending=false;}
    }
}
