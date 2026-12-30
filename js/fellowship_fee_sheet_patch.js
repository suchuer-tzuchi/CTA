// 聯誼金收款表連動補丁（供 group_collection_sheet.js 呼叫）
// 使用方式：在網頁預覽／列印 PDF 與匯出 Excel 的合計列，改呼叫 window.CTA.getEffectiveFellowshipFee(year)
(function attachFellowshipFeeHelperToSheet() {
  if (!window.CTA || typeof window.CTA.getEffectiveFellowshipFee !== 'function') return;
  window.CTA.getGroupCollectionFellowshipFee = function (year) {
    return window.CTA.getEffectiveFellowshipFee(year);
  };
})();
