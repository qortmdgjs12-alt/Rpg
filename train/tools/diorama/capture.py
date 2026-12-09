#!/usr/bin/env python3
"""Night Express WP-4 — 스토리 객차 단면 디오라마 같은 프레이밍 캡처·검증 실행기.

사용법 (저장소 루트):
  python3 train/tools/diorama/capture.py [--out train/screenshots/story-diorama] [--origin http://127.0.0.1:3000]

참고:
- --origin을 생략하면 임시 로컬 정적 서버(127.0.0.1, 임시 포트)를 자동으로 띄우고 종료 시 정리한다.
- SwiftShader 소프트웨어 렌더 측정값은 구도·시각·드로콜·라이트 확인용이며 실GPU 성능이 아니다("미검증(소프트웨어 렌더)").
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

HIDE_HUD_CSS = '.hud, #touch-stick { visibility: hidden !important; }'

CHROME_CANDIDATES = [
    os.environ.get('TRAIN_CHROMIUM_EXECUTABLE'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
]


def find_chrome() -> str | None:
    for c in CHROME_CANDIDATES:
        if c and Path(c).exists():
            return c
    return None


def wait_server(origin: str, timeout: float = 10.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(origin + '/train/version.json', timeout=1.0) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.15)
    raise RuntimeError(f'Local server did not respond at {origin}')


def run_capture(origin: str, out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    exe = find_chrome()

    report: dict = {
        'note': '소프트웨어 렌더(SwiftShader) — 구도·시각·라이트·드로콜·P1 확인용. FPS/성능은 미검증(소프트웨어 렌더).',
        'beforeAfter': [],
        'pitchCandidates': [],
        'matrix': [],
        'featureChecks': {},
        'errors': [],
        'webglWarnings': [],
    }

    with sync_playwright() as p:
        launch_kwargs = {
            'args': ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
        }
        if exe:
            launch_kwargs['executable_path'] = exe
        browser = p.chromium.launch(**launch_kwargs)

        def inspect_url(url: str, vp: dict, shot_file: str | None = None, hide_hud: bool = True, extra_js: str | None = None) -> dict:
            page = browser.new_page(viewport=vp, device_scale_factor=1)
            page_errors: list[str] = []
            webgl_warns: list[str] = []
            page.on('pageerror', lambda e: page_errors.append(str(e)[:240]))
            page.on('requestfailed', lambda req: page_errors.append(f'REQFAIL {req.url}'))
            page.on('response', lambda res: page_errors.append(f'HTTP {res.status} {res.url}') if res.status >= 400 else None)

            def on_console(msg):
                txt = msg.text[:240]
                if msg.type == 'error':
                    page_errors.append(txt)
                elif msg.type == 'warning' and ('webgl' in txt.lower() or 'three.webgl' in txt.lower() or 'shader' in txt.lower()):
                    webgl_warns.append(txt)

            page.on('console', on_console)
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function('() => !!window.NightExpress && !!window.__trainCapture', timeout=45000)

            extra_result = None
            if extra_js:
                extra_result = page.evaluate(extra_js)

            # 1 프레임 대기 후 메트릭·캡처 수집
            page.evaluate('() => new Promise(r => requestAnimationFrame(() => r()))')
            data = page.evaluate('''() => {
                const m = window.NightExpress.metrics();
                const s = window.NightExpress.snapshot();
                const c = window.__trainCapture;
                const d = window.NightExpress.diorama;
                const heroPct = c.viewport.h > 0 ? +(c.heroScreenBox.h / c.viewport.h).toFixed(4) : 0;
                return {
                    metrics: m,
                    snapshot: {
                        look: s.look,
                        diorama: s.diorama,
                        preset: s.preset,
                        pitch: s.pitch,
                        projection: s.projection,
                        carId: s.carId,
                        tier: s.tier,
                        realtimeLights: s.realtimeLights,
                        velvetPatchedCount: s.velvetPatchedCount,
                    },
                    capture: {
                        camera: c.camera,
                        viewport: c.viewport,
                        heroScreenBox: c.heroScreenBox,
                        heroPct,
                        dioramaPose: c.dioramaPose ?? null,
                        p1: c.p1 ?? null,
                    },
                    dioramaStats: d ? d.stats() : null,
                };
            }''')

            if shot_file:
                shot_path = out_dir / shot_file
                canvas = page.locator('#viewport canvas')
                if hide_hud:
                    canvas.screenshot(path=str(shot_path), style=HIDE_HUD_CSS)
                else:
                    page.screenshot(path=str(shot_path))

            page.close()
            if page_errors:
                report['errors'].extend([f'{url}: {e}' for e in page_errors])
            if webgl_warns:
                report['webglWarnings'].extend([f'{url}: {w}' for w in webgl_warns])
            return {
                'url': url,
                'viewport': [vp['width'], vp['height']],
                'file': shot_file,
                'errors': page_errors,
                'webglWarnings': webgl_warns,
                'extra': extra_result,
                **data,
            }

        # ---------------------------------------------------------------------
        # 1) Before (?look=1) vs After (?look=1&diorama=1) — 1366x768, low/mid/high
        # ---------------------------------------------------------------------
        vp_pc = {'width': 1366, 'height': 768}
        for preset in ('low', 'mid', 'high'):
            before = inspect_url(
                f'{origin}/train/?look=1&q={preset}&capture=F1&proj=persp&pitch=38',
                vp_pc,
                shot_file=f'before-look-pc-{preset}.png' if preset == 'mid' else None,
            )
            after = inspect_url(
                f'{origin}/train/?look=1&diorama=1&q={preset}&capture=F1&pitch=38',
                vp_pc,
                shot_file=f'after-diorama-pc-1366x768-p38-{preset}.png',
            )
            report['beforeAfter'].append({'preset': preset, 'before': before, 'after': after})
            print(
                f"[before/after {preset}] draws {before['metrics']['drawCalls']} -> {after['metrics']['drawCalls']} | "
                f"tris {before['metrics']['triangles']} -> {after['metrics']['triangles']} | "
                f"tex {before['metrics']['textures']} -> {after['metrics']['textures']} | "
                f"lights {before['metrics']['lights']} -> {after['metrics']['lights']} | "
                f"heroPct {after['capture']['heroPct']:.4f} | p1={after['capture']['p1']['pass']}"
            )

        # ---------------------------------------------------------------------
        # 2) 카메라 후보값 비교: 38° / 40° / 43° 같은 프레이밍 (주인공 13%, 1366x768, mid)
        # ---------------------------------------------------------------------
        for pitch in (38, 40, 43):
            res = inspect_url(
                f'{origin}/train/?look=1&diorama=1&q=mid&capture=F1&pitch={pitch}',
                vp_pc,
                shot_file=f'pitch-p{pitch}-pc-1366x768-mid.png',
            )
            report['pitchCandidates'].append(res)
            print(
                f"[pitch {pitch}deg] heroPct={res['capture']['heroPct']:.4f} "
                f"vh={res['capture']['camera']['vh']} draws={res['metrics']['drawCalls']} "
                f"p1_excess={res['capture']['p1']['screenExcessAreaPx']}px"
            )

        # ---------------------------------------------------------------------
        # 3) 기능 검증: 서/동 이웃 객차·연결부(F5, F6), roof_panel 토글 on/off, getPose(), 전투객차 미적용
        # ---------------------------------------------------------------------
        west_view = inspect_url(
            f'{origin}/train/?look=1&diorama=1&q=mid&capture=F5&pitch=38',
            vp_pc,
            shot_file='diorama-west-neighbor-F5-p38-mid.png',
        )
        east_view = inspect_url(
            f'{origin}/train/?look=1&diorama=1&q=mid&capture=F6&t=5.5&pitch=38',
            vp_pc,
            shot_file='diorama-east-neighbor-F6-p38-mid.png',
        )
        roof_off = inspect_url(
            f'{origin}/train/?look=1&diorama=1&q=mid&capture=F1&pitch=38',
            vp_pc,
            shot_file='diorama-roof-panel-off-p38-mid.png',
            extra_js='''() => {
                const d = window.NightExpress.diorama;
                const beforeVis = d.isRoofPanelVisible();
                d.setRoofPanelVisible(false);
                // 리사이즈 이벤트로 즉시 재렌더 트리거(고정 캡처 모드)
                const sel = document.querySelector('#quality');
                sel.dispatchEvent(new Event('change'));
                return { beforeVis, afterVis: d.isRoofPanelVisible(), pose: d.getPose() };
            }''',
        )
        combat_check = inspect_url(
            f'{origin}/train/?look=1&diorama=1&cam=combat&q=mid&capture=F1',
            vp_pc,
        )
        default_check = inspect_url(
            f'{origin}/train/?q=mid&capture=F1',
            vp_pc,
        )
        report['featureChecks'] = {
            'westNeighborF5': west_view,
            'eastNeighborF6': east_view,
            'roofPanelOff': roof_off,
            'combatCarExcludesDiorama': {
                'carId': combat_check['snapshot']['carId'],
                'tier': combat_check['snapshot']['tier'],
                'dioramaActive': combat_check['dioramaStats'] is not None,
                'errors': combat_check['errors'],
            },
            'defaultUnchanged': {
                'diorama': default_check['snapshot']['diorama'],
                'look': default_check['snapshot']['look'],
                'proj': default_check['capture']['camera']['proj'],
                'pitchDeg': default_check['capture']['camera']['pitchDeg'],
                'vh': default_check['capture']['camera']['vh'],
                'errors': default_check['errors'],
            },
        }
        print(
            f"[features] roofPanel toggle: {roof_off['extra']['beforeVis']} -> {roof_off['extra']['afterVis']} | "
            f"combatCarExcludesDiorama={not report['featureChecks']['combatCarExcludesDiorama']['dioramaActive']}"
        )

        # ---------------------------------------------------------------------
        # 4) 해상도 4종 × 품질 3종 매트릭스 (PC 1366x768, FHD 1920x1080, 모바일 390x844, 844x390)
        # ---------------------------------------------------------------------
        viewports = [
            ('pc-1366x768', {'width': 1366, 'height': 768}),
            ('fhd-1920x1080', {'width': 1920, 'height': 1080}),
            ('mobile-portrait-390x844', {'width': 390, 'height': 844}),
            ('mobile-land-844x390', {'width': 844, 'height': 390}),
        ]
        for tag, vp in viewports:
            for preset in ('low', 'mid', 'high'):
                save_shot = f'matrix-{tag}-{preset}.png' if (preset == 'mid' or tag in ('fhd-1920x1080', 'mobile-land-844x390')) else None
                res = inspect_url(
                    f'{origin}/train/?look=1&diorama=1&q={preset}&capture=F1&pitch=38',
                    vp,
                    shot_file=save_shot,
                )
                report['matrix'].append({'tag': tag, 'preset': preset, **res})
                print(
                    f"[matrix {tag:23s} {preset:4s}] draws={res['metrics']['drawCalls']:2d} "
                    f"tris={res['metrics']['triangles']:6d} lights={res['metrics']['lights']} "
                    f"snow={res['dioramaStats']['snowflakeCount']:3d} ts={res['dioramaStats']['tiltShiftEnabled']} "
                    f"heroPct={res['capture']['heroPct']:.4f} p1={res['capture']['p1']['pass']} "
                    f"errs={len(res['errors'])}"
                )

        browser.close()

    (out_dir / 'measurements.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description='WP-4 스토리 디오라마 캡처·검증 스크립트')
    ap.add_argument('--out', type=Path, default=Path('train/screenshots/story-diorama'))
    ap.add_argument('--origin', type=str, default=None)
    args = ap.parse_args()

    srv = None
    origin = args.origin
    if not origin:
        port = 3014
        srv = subprocess.Popen(
            [sys.executable, '-u', '-m', 'http.server', str(port), '--bind', '127.0.0.1'],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        origin = f'http://127.0.0.1:{port}'
        wait_server(origin)

    try:
        report = run_capture(origin, args.out)
        print(f"\nSaved measurements to {args.out / 'measurements.json'}")
        print(f"Total errors: {len(report['errors'])}, WebGL warnings: {len(report['webglWarnings'])}")
        if report['errors'] or report['webglWarnings']:
            for e in report['errors']:
                print('ERROR:', e)
            for w in report['webglWarnings']:
                print('WEBGL_WARN:', w)
            sys.exit(1)
    finally:
        if srv is not None:
            srv.terminate()
            srv.wait()


if __name__ == '__main__':
    main()
