// The full sentence stays in the expanded row. The column only needs to say
// what to fix, so repeated rows can be told apart at a glance.
const short: [RegExp, string][] = [
  [/缺少有效秤重/, "缺秤重"],
  [/部分批次或性別/, "僅部分秤重"],
  [/推估尾數/, "缺推估尾數"],
  [/存量異動/, "存量有異動"],
  [/多個批次|批次不同/, "批次不同"],
  [/非重量餌料/, "餌料非重量"],
  [/沒有實投量|投料紀錄/, "缺投料"],
  [/未增加/, "重量未增加"],
];
export const shortFcrReason = (reason = "") =>
  short.find(([pattern]) => pattern.test(reason))?.[1] ?? "無法計算";
