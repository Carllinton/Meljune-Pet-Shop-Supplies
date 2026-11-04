// Compare calendar dates in the shop's timezone; include the entire end date.
export function inDateRange(value, from, to) {
    if (!from && !to) return true;
    if (from && to && from > to) return false;
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return false;
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const part = type => parts.find(p => p.type === type)?.value;
    const key = `${part("year")}-${part("month")}-${part("day")}`;
    return (!from || key >= from) && (!to || key <= to);
}
