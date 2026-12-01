'use strict';
const COUPON = (() => {
  const code = 'HALLIMHIGHSCHOOL';
  const title = '한림고등학교최고아웃풋';
  const boxName = '전설 장비 선택 상자';
  const boxLevel = 10;
  const choices = (g = GAME.G) => JOBS.of(g).builds;

  function redeem(input) {
    if (input.trim().toUpperCase() !== code) return Promise.resolve('등록할 수 없는 쿠폰 코드예요.');
    return SAVE.commitCoupon(g => {
      if (g.coupon) return '이 저장 슬롯에서 이미 등록한 쿠폰이에요.';
      if (!INV.hasSpace(g)) return '가방에 장비 칸을 한 칸 비운 뒤 다시 등록해 주세요.';
      const job = JOBS.of(g);
      const weapon = GAME.makeItem({ base: job.weapon, rar: 3 });
      weapon.name = job.couponWeapon;
      g.inv.push(weapon);
      g.gold += 10000;
      for (const [key, amount] of Object.entries({ ess: 500, largePotion: 20, upgradeStone: 30 })) {
        g.mats[key] = (g.mats[key] || 0) + amount;
      }
      g.coupon = { redeemedAt: Date.now(), box: true };
      return null;
    });
  }

  function openBox(legend) {
    return SAVE.commitCoupon(g => {
      if (!g.coupon?.box) return '개봉할 선택 상자가 없어요.';
      if (g.lv < boxLevel) return `Lv.${boxLevel}부터 선택 상자를 열 수 있어요.`;
      if (!choices(g).includes(legend)) return '선택할 수 없는 장비예요.';
      if (!INV.hasSpace(g)) return '가방에 장비 칸을 한 칸 비운 뒤 다시 열어 주세요.';
      g.inv.push(GAME.makeItem({ legend }));
      g.coupon = { ...g.coupon, box: false };
      return null;
    });
  }

  const visibleTitle = g => g.coupon && g.settings.showTitle ? title : '';
  return { title, boxName, boxLevel, choices, redeem, openBox, visibleTitle };
})();
