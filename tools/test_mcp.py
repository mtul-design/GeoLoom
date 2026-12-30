"""Run with the project's MCP interpreter, or pass its path as the first argument."""
import asyncio
import os
from pathlib import Path
import subprocess
import sys
import time
import statistics


async def exercise():
    from mcp import Client, StdioServerParameters
    root = Path(__file__).resolve().parents[1]
    env = {k: os.environ[k] for k in ('GEOLOOM_TOKEN', 'GEOLOOM_PORT')}
    server = StdioServerParameters(command=sys.executable, args=[str(root/'mcp_server/geoloom_mcp.py')], env=env)
    async with Client(server, read_timeout_seconds=20) as client:
        tools = (await client.list_tools()).tools
        assert len(tools) >= 29
        assert len((await client.list_resources()).resources) == 4
        async def call(tool, **args):
            result = await client.call_tool('geoloom_'+tool, args)
            assert not result.is_error, result.content[0].text[:180]
            return result.structured_content
        durations=[]
        for _ in range(10):
            start=time.perf_counter()
            await call('get_status')
            durations.append((time.perf_counter()-start)*1000)
        print('MCP + loopback status median ms',round(statistics.median(durations),2))
        await call('set_camera', lng=40.69, lat=43.6, zoom=12)
        cam = await call('get_camera')
        assert abs(cam['lat']-43.6) < .001
        point = await call('create_point', points=[[40.69,43.6]], name='MCP QA')
        assert (await call('get_object', id=point['id']))['name']=='MCP QA'
        shot=await client.call_tool('geoloom_get_screenshot',{})
        assert not shot.is_error and shot.content[0].type=='image' and shot.content[0].data.startswith('iVBOR')
        assert (await client.read_resource('geoloom://map/state')).contents
        assert (await client.read_resource('geoloom://docs/api')).contents
        assert (await client.call_tool('geoloom_get_object',{'id':'../camera'})).is_error
        print('MCP stdio + REST + Edge OK',len(tools))


if __name__ == '__main__':
    if sys.argv[1:] == ['--client']:
        asyncio.run(exercise())
    else:
        from test_integrations_live import run_client
        python = sys.argv[1] if len(sys.argv)>1 else sys.executable
        def run(env):
            subprocess.run([python, __file__, '--client'], check=True, timeout=70,
                           env={**os.environ, **{k:str(v) for k,v in env.items() if k!='GEOLOOM_API_TOKEN'}})
        run_client(run)
