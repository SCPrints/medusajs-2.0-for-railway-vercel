#!/usr/bin/env python3
"""Runs a small node script inside the live backend on DigitalOcean (it replaces `fly ssh console -C "node -"`).

  python3 scripts/do-console.py my-script.js     prints only the lines that start with @@

Needs a signed-in doctl; gives up after 60 s of running. Load packages from the server's own folder:
  const rq = require("module").createRequire("/app/.medusa/server/package.json"); const { Client } = rq("pg")
"""
import pty,os,sys,time,select,base64,re
A='76f23553-18e1-4dd3-a0d1-fa49c8e798a3' # app sc-prints-backend; an id, not a secret
js=base64.b64encode(open(sys.argv[1],'rb').read()).decode()
pid,fd=pty.fork()
if pid==0: os.execvp('doctl',['doctl','apps','console',A,'backend'])
buf=b''
def rd(t,stop=None):
    global buf; e=time.time()+t
    while time.time()<e:
        if select.select([fd],[],[],0.3)[0]:
            try: d=os.read(fd,65536)
            except OSError: return
            if not d: return
            buf+=d
            if stop and re.search(stop,buf): return
rd(25,rb'[#$] ?(\x1b\[[0-9;?]*[a-zA-Z])*$')
os.write(fd,b'stty -echo; cd /app/.medusa/server; rm -f /tmp/j.b64\n'); rd(1.5)
for i in range(0,len(js),900): os.write(fd,b"printf '%s' '"+js[i:i+900].encode()+b"' >> /tmp/j.b64\n"); rd(0.25)
buf=b''; os.write(fd,b'base64 -d /tmp/j.b64 > /tmp/j.js && node /tmp/j.js; rm -f /tmp/j.js /tmp/j.b64; echo ALL-"DONE"\n'); rd(60,rb'ALL-DONE')
t=buf.decode(errors='ignore'); L=[l.strip() for l in t.split('\n') if l.startswith('@@')]
print('\n'.join(L) if L else 'NO RESULT\n'+t[-600:]); os.write(fd,b'exit\n'); os.close(fd)
