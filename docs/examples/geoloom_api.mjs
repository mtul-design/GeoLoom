// Node.js 24. Read-only unless --fly is passed. Keep the token out of command arguments.
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const token = process.env.GEOLOOM_API_TOKEN;
if (!token) throw Error('Set GEOLOOM_API_TOKEN');
function call(path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port: Number(process.env.GEOLOOM_PORT ?? 8765),
      path: '/api/v1/' + path, method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45000),
    }, async res => {
      try {
        res.setEncoding('utf8');
        let data = '';
        for await (const chunk of res) data += chunk;
        const result = JSON.parse(data);
        if (res.statusCode !== 200) throw Error(res.statusCode + ' ' + result.error.code);
        resolve(result);
      } catch (error) { reject(error); }
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

console.log(await call('status'));
if (process.argv.includes('--fly')) {
  await call('camera/fly-to', {lng: 40.6932, lat: 43.6391, height: 3000, pitch: 40, duration: 10000});
  for (let i = 0; i < 50 && (await call('camera')).moving; i++) await sleep(250);
}
console.log(await call('camera'));
console.log(await call('cache/stats'));
