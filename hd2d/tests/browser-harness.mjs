import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const pause = () => new Promise(r => setTimeout(r,100));
async function until(check) {
  for (let i=0;i<100;i++) {
    const result = await check();
    if (result) return result;
    await pause();
  }
  throw Error('Timed out waiting for browser readiness');
}

export async function withBrowser(body) {
  const profile = await mkdtemp(join(tmpdir(), 'hd2d-browser-'));
  const browser = spawn(process.env.CHROMIUM || 'chromium', ['--headless','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'], {stdio:'ignore'});
  let ws;
  try {
    const port = await until(async () => (await readFile(profile+'/DevToolsActivePort','utf8').catch(()=> '')).split('\n')[0]);
    const [page] = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {ws.onopen=resolve; ws.onerror=reject;});
    const pending = new Map(), errors = [];
    let id = 0;
    ws.onmessage = ({data}) => {
      const msg = JSON.parse(data);
      if (msg.id) pending.get(msg.id)?.(msg);
      if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
    };
    const send = (method,params={}) => new Promise((resolve,reject)=>{
      const current = ++id;
      pending.set(current, ({error,result})=>{pending.delete(current); error ? reject(error) : resolve(result);});
      ws.send(JSON.stringify({id:current,method,params}));
    });
    const run = async expression => {
      const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const mobile = async (width,height) => send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await send('Runtime.enable'); await send('Page.enable'); await mobile(844,390);
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await body({ send, run, mobile, errors, ws });
  } finally {
    ws?.close();
    const exited = browser.exitCode === null && browser.signalCode === null
      ? new Promise(resolve => browser.once('exit', resolve)) : Promise.resolve();
    browser.kill();
    await exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
