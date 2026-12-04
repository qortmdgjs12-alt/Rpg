// Uses temporary Chromium contexts. Production/browser profiles are never opened.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const origin = process.env.ORIGIN || 'http://127.0.0.1:3000';
const jobs = ['hanma', 'ironblood', 'arca', 'heukyeong'];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const profile = await browser.newContext({ viewport: { width: 844, height: 530 } });
    const page = await profile.newPage();
    await page.addInitScript(ids => {
      if (sessionStorage.villageSaveSeed) return;
      sessionStorage.villageSaveSeed = '1';
      const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
      write('hd2dDemo.v1', { job: 'hanma', settings: { preset: 'low', shake: false }, bench: [{ series: 'legacy' }] });
      write('hd2dDemo.v4.sound', { mute: true, introSeen: true });
      ids.forEach((job, i) => write('hd2dDemo.v4.' + job, {
        version: 1, job, lv: 6 + i, exp: 60 + i, gold: 250 + i,
        tg: 20, hp: null, map: 'town', position: null, inv: [], eq: {}, uid: 0,
        mats: { potion: 4 + i }, quests: { m1: { st: 'active', n: i } }, track: 'm1',
        boss: { fenriKills: i }, loot: [], stats: { kills: i, deaths: 0 }, settings: {}, ultUntil: 0,
      }));
      write('pxrpg3.save', { v: 3, job: 'hanma', lv: 11, gold: 210 });
      write('pxrpg3.dev', { v: 3, job: 'hanma', lv: 24, gold: 902, dev: true });
      write('pxrpg2', { v: 2, gold: 175, lv: 8, inv: { '작은 물약': 6 } });
    }, jobs);
    await page.goto(origin + '/hd2d/?job=hanma');
    await page.waitForFunction(() => window.HD2D?.world?.map?.id === 'town' && HD2D.progress?.character?.job === 'hanma' && !HD2D.busy, null, { timeout: 120000 });
    assert.deepEqual(await page.evaluate(() => [HD2D.save.settings.shake, HD2D.save.bench[0]?.series]), [false, 'legacy']);
    const pick = c => [c.lv, c.exp, c.gold, c.quests.m1.n, c.mats.potion, c.boss.fenriKills];
    for (const [i, job] of jobs.entries()) {
      const slot = await page.evaluate(async id => {
        await HD2D.setJob(id, 'resume');
        HD2D.progress.checkpoint(true);
        return HD2D.progress.character;
      }, job);
      assert.deepEqual(pick(slot), [6 + i, 60 + i, 250 + i, i, 4 + i, i], job);
    }
    await page.reload();
    await page.waitForFunction(() => window.HD2D?.world?.map?.id === 'town' && HD2D.progress?.character?.job === 'hanma' && !HD2D.busy, null, { timeout: 120000 });
    const data = await page.evaluate(ids => {
      const read = key => JSON.parse(localStorage.getItem(key));
      return {
        active: HD2D.progress.character,
        slots: ids.map(id => read('hd2dDemo.v4.' + id)), migrated: read('hd2dDemo.v4'),
        legacy: read('hd2dDemo.v1'), separate: ['pxrpg3.save', 'pxrpg3.dev', 'pxrpg2'].map(key => read(key).gold),
      };
    }, jobs);
    assert.deepEqual(pick(data.active), [6,60,250,0,4,0]);
    assert.deepEqual(data.slots.map(pick), jobs.map((_, i) => [6 + i, 60 + i, 250 + i, i, 4 + i, i]));
    assert.equal(data.migrated.settings.shake, false);
    assert.equal(data.legacy.bench[0].series, 'legacy');
    assert.deepEqual(data.separate, [210,902,175]);
    await page.goto(origin + '/');
    const main = await page.evaluate(() => {
      SAVE.select('hanma');
      SAVE.setDev(false);
      const normal = SAVE.load();
      SAVE.setDev(true);
      const dev = SAVE.load();
      localStorage.removeItem('pxrpg3.dev');
      const noDevMigration = SAVE.load() === null;
      localStorage.setItem('pxrpg3.dev', JSON.stringify(dev));
      SAVE.setDev(false);
      localStorage.removeItem('pxrpg3.save');
      const legacy = SAVE.load();
      return [normal.lv, dev.lv, noDevMigration, legacy.lv, legacy.gold, legacy.mats.potion,
        legacy.flags.migratedFrom, JSON.parse(localStorage.getItem('pxrpg3.dev')).gold];
    });
    // pxrpg2's documented migration carries gold and potions; it starts a level 1 slot.
    assert.deepEqual(main, [11,24,true,1,205,9,2,902]);
    await profile.close();
    console.log('Save: all four HD-2D slots, legacy preferences, main/dev isolation and pxrpg2 gold/potions passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
