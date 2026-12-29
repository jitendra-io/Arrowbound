import subprocess,sys,json,pathlib
with subprocess.Popen([sys.executable,str(pathlib.Path(__file__).with_name("blender_server.py"))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as server:
    for i,(method,params) in enumerate([("initialize",dict(protocolVersion="2025-06-18",capabilities={},clientInfo=dict(name="check",version="1"))),("notifications/initialized",{}),("tools/list",{}),("tools/call",dict(name="scene_info",arguments={}))]):
        req=dict(jsonrpc="2.0",method=method,params=params)
        if i!=1: req["id"]=i
        print(json.dumps(req),file=server.stdin,flush=True)
        if i!=1: print(json.loads(server.stdout.readline())["result"])
    server.stdin.close()
