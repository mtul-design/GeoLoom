from http.server import BaseHTTPRequestHandler,HTTPServer
import subprocess,os,tempfile, pathlib,time
class H(BaseHTTPRequestHandler):
 def do_GET(self):
  name='scene.js' if self.path=='/scene.js' else 'index.html'
  self.send_response(200);self.send_header('Content-Type','application/javascript' if name.endswith('js') else 'text/html');self.end_headers();self.wfile.write(open(name,'rb').read())
 def do_POST(self):
  data=self.rfile.read(min(3000000,int(self.headers['content-length'])))
  if self.path=='/shot':open('preview.jpg','wb').write(data)
  if self.path=='/log':
   print(data.decode(),flush=True)
   with open('forest.jsonl','a',encoding='utf-8') as out:out.write(data.decode()+'\n')
   self.server.runs+=1
  self.send_response(200);self.end_headers()
server=HTTPServer(('127.0.0.1',0),H);server.timeout=1;server.runs=0
subprocess.Popen([os.environ['ProgramFiles(x86)']+r'\Microsoft\Edge\Application\msedge.exe','--user-data-dir='+tempfile.mkdtemp(),'--no-first-run','--start-maximized','--app=http://127.0.0.1:%s/?test'%server.server_port])
end=time.time()+165
while time.time()<end and server.runs<4:server.handle_request()
