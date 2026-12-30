// 全站聯誼金連動補丁（供 searchincome.js 呼叫）
// 使用方式：在 searchincome.js 取得每月聯誼金金額處，改呼叫 window.CTA.getEffectiveFellowshipFee(year)
(function attachFellowshipFeeHelperToSearchIncome() {
  if (!window.CTA || typeof window.CTA.getEffectiveFellowshipFee !== 'function') return;
  window.CTA.getSearchIncomeFellowshipFee = function (year) {
    return window.CTA.getEffectiveFellowshipFee(year);
  };
})();
