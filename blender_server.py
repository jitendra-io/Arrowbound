import sys,json,subprocess

def scene_info():
    expr="import bpy,json;print('RESULT='+json.dumps([bpy.app.version_string,bpy.context.scene.name,list(bpy.context.scene.objects.keys())]))"
    out=subprocess.check_output([r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe","-b","--python-expr",expr],text=True,timeout=30)
    return next(x[7:] for x in out.splitlines() if x.startswith("RESULT="))

def handle(req):
    method=req["method"]
    if method=="initialize":
        return dict(protocolVersion="2025-06-18",capabilities={"tools":{}},serverInfo=dict(name="Blender",version="1.0"))
    if method=="ping": return {}
    if method=="tools/list":
        return {"tools":[dict(name="scene_info",description="Read the Blender startup scene in background mode",inputSchema={"type":"object","properties":{}})]}
    if method=="tools/call" and req["params"]["name"]=="scene_info":
        return {"content":[dict(type="text",text=scene_info())]}
    raise KeyError(method)

for line in sys.stdin:
    reply=dict(jsonrpc="2.0",id=None)
    try:
        req=json.loads(line)
        if "id" not in req: continue
        reply["id"]=req["id"]
        reply["result"]=handle(req)
    except KeyError as e: reply["error"]=dict(code=-32601,message=str(e))
    except Exception as e: reply["error"]=dict(code=-32603,message=str(e))
    print(json.dumps(reply),flush=True)
