// 소품 GLB 공정 비교 캡처 — 같은 하네스(prop-preview.html)·같은 조명·같은 카메라로 여러 GLB를 렌더한다 (Claude Code 소유).
//   node train/tools/review/prop-compare/capture.cjs --out <dir> <a.glb> [b.glb ...]
// 출력: <dir>/<glb이름>__<샷>.png, <dir>/stats.json (소프트웨어 GL: 외형 확인용. FPS·GPU 성능은 미검증).
// 자체 정적 서버가 저장소 루트와 GLB 파일을 서빙하므로 별도 http 서버가 필요 없다.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../../..');
const args = process.argv.slice(2);
let out = '.'; const glbs = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--out') out = args[++i]; else glbs.push(path.resolve(args[i])); }
if (!glbs.length) { console.error('사용법: capture.cjs --out <dir> <a.glb> [b.glb ...]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

// 모든 GLB에 동일하게 적용되는 샷 목록. 게임 샷은 실제 CameraProfile 근사(FOV 24°, vh는 CAPTURE_SPEC §4).
const SHOTS = [
  ['game_1080_pitch43', 'w=1920&h=1080&pitch=43'],
  ['game_1080_pitch22', 'w=1920&h=1080&pitch=22'],
  ['game_768_pitch43', 'w=1366&h=768&pitch=43'],
  ['game_844x390_pitch43', 'w=844&h=390&pitch=43'],
  ['orbit_front', 'mode=orbit&room=0&w=1280&h=960&az=0&el=10&dist=4.2&fov=30'],
  ['orbit_threequarter', 'mode=orbit&room=0&w=1280&h=960&az=-38&el=22&dist=4.0&fov=30'],
  ['closeup_arm', 'mode=orbit&room=0&w=1280&h=960&az=-35&el=18&dist=1.7&fov=30&tx=0.55&ty=0.5&tz=0.1'],
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file;
  const m = u.match(/^\/glb\/(\d+)\.glb$/);
  if (m) file = glbs[+m[1]];
  else if (u === '/prop-preview.html') file = path.join(__dirname, 'prop-preview.html');
  else file = path.join(ROOT, u);
  if (!file || !path.resolve(file).startsWith(ROOT) && !glbs.includes(file) && file !== path.join(__dirname, 'prop-preview.html')) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(d); });
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // 이전 실행 결과에 병합(같은 --out에 GLB를 나누어 추가할 수 있다).
  const statsPath = path.join(out, 'stats.json');
  const stats = fs.existsSync(statsPath) ? JSON.parse(fs.readFileSync(statsPath, 'utf8')) : {}; let bad = 0;
  for (let gi = 0; gi < glbs.length; gi++) {
    const tag = path.basename(glbs[gi], '.glb');
    for (const [name, qs] of SHOTS) {
      const m = qs.match(/w=(\d+)&h=(\d+)/);
      const page = await browser.newPage({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: 1 });
      const errs = [];
      page.on('console', (x) => { if (x.type() === 'error') errs.push(x.text()); });
      page.on('pageerror', (e) => errs.push(String(e)));
      await page.goto(`${origin}/prop-preview.html?${qs}&glb=/glb/${gi}.glb`);
      await page.waitForFunction('window.__ready||window.__error', null, { timeout: 120000 });
      const err = await page.evaluate('window.__error');
      if (err) { console.log(tag, name, 'ERROR', err); bad++; await page.close(); continue; }
      await page.screenshot({ path: path.join(out, `${tag}__${name}.png`) });
      (stats[tag] ||= {})[name] = { ...(await page.evaluate('window.__stats')), consoleErrors: errs };
      console.log(tag, name, 'ok', errs.length ? `(콘솔 오류 ${errs.length})` : '');
      await page.close();
    }
  }
  fs.writeFileSync(statsPath, JSON.stringify(stats, null, 1));
  await browser.close(); server.close();
  process.exit(bad ? 1 : 0);
})();
