const offset = 8 * 60 * 60_000;
export function localSecond(date = new Date()) {
  return new Date(date.getTime() + offset).toISOString().slice(0, 19);
}
export const defaultSnapshot = () => localSecond(new Date(Date.now() - 7 * 86400000));
export function localInput(date = new Date()) {
  return localSecond(date).slice(0, 16);
}
export function timestamp(local: string) {
  return local.length === 16 ? local + ":00+08:00" : local + "+08:00";
}
export function formatTime(iso: string) {
  return localInput(new Date(iso)).slice(5).replaceAll("-", "/").replace("T", " ");
}
export const today = () => localInput().slice(0, 10);
export function dayCount(from: string, to = today()) {
  return Math.floor((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000);
}
export function shortDate(s: string) {
  return s.slice(5, 10).replace("-", "/");
}
export const currentMonth = () => today().slice(0, 7);
