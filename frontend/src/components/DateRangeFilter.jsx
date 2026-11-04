const SHOP_TIME_ZONE = "Asia/Manila";

// Use the shop's calendar date, not the device's local date.
function getShopToday() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: SHOP_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());

    const value = (type) => parts.find((part) => part.type === type)?.value;
    return `${value("year")}-${value("month")}-${value("day")}`;
}

// Move by calendar days without browser-timezone or daylight-saving shifts.
function shiftDate(dateKey, days) {
    const [year, month, day] = dateKey.split("-").map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day + days));
    return utcDate.toISOString().slice(0, 10);
}

function formatDate(dateKey) {
    if (!dateKey) return "";

    const date = new Date(`${dateKey}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return dateKey;

    return new Intl.DateTimeFormat("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
    }).format(date);
}

function describePeriod(from, to) {
    if (!from && !to) return "All recorded sales";
    if (from && to && from === to) return formatDate(from);
    if (from && to) return `${formatDate(from)} – ${formatDate(to)}`;
    if (from) return `From ${formatDate(from)} onward`;
    return `Through ${formatDate(to)}`;
}

export default function DateRangeFilter({ from, to, onChange }) {
    const today = getShopToday();
    const presets = [
        { id: "all", label: "All time", from: "", to: "" },
        { id: "today", label: "Today", from: today, to: today },
        {
            id: "week",
            label: "Last 7 days",
            from: shiftDate(today, -6),
            to: today,
        },
        {
            id: "month30",
            label: "Last 30 days",
            from: shiftDate(today, -29),
            to: today,
        },
        {
            id: "thisMonth",
            label: "This month",
            from: `${today.slice(0, 7)}-01`,
            to: today,
        },
    ];

    // A manually entered range becomes "Custom range" unless it matches a preset.
    const selectedPreset = presets.find(
        (preset) => preset.from === from && preset.to === to
    );
    const invalidRange = Boolean(from && to && from > to);
    const isAllTime = !from && !to;

    return (
        <section
            className="card reports-date-filter no-print"
            aria-labelledby="reports-date-filter-title"
        >
            <div className="reports-date-filter__header">
                <div className="reports-date-filter__heading">
                    <span className="reports-date-filter__icon" aria-hidden="true">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <rect x="3" y="5" width="18" height="16" rx="2" />
                            <path d="M7 3v4M17 3v4M3 10h18" />
                            <path d="m9 15 2 2 4-4" />
                        </svg>
                    </span>
                    <div>
                        <h2 id="reports-date-filter-title">Reporting period</h2>
                        <p>Choose a quick option or enter your own dates.</p>
                    </div>
                </div>
                <span className="reports-date-filter__type">
                    {selectedPreset ? selectedPreset.label : "Custom range"}
                </span>
            </div>

            <div className="reports-date-filter__body">
                <div>
                    <p className="reports-date-filter__label">Quick select</p>
                    <div
                        className="reports-date-filter__presets"
                        role="group"
                        aria-label="Quick reporting periods"
                    >
                        {presets.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                className={`reports-date-filter__preset${
                                    selectedPreset?.id === preset.id ? " is-active" : ""
                                }`}
                                aria-pressed={selectedPreset?.id === preset.id}
                                onClick={() =>
                                    onChange({ from: preset.from, to: preset.to })
                                }
                            >
                                {preset.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="reports-date-filter__custom">
                    <div className="reports-date-filter__custom-head">
                        <p className="reports-date-filter__label">Custom date range</p>
                        <span>Leave either date blank for an open-ended range.</span>
                    </div>
                    <div className="reports-date-filter__fields">
                        <label className="reports-date-filter__field" htmlFor="reports-date-from">
                            <span>Start date</span>
                            <input
                                id="reports-date-from"
                                className="form-control reports-date-filter__input"
                                type="date"
                                value={from}
                                max={to || undefined}
                                aria-invalid={invalidRange}
                                onChange={(event) =>
                                    onChange({ from: event.target.value, to })
                                }
                            />
                        </label>
                        <span className="reports-date-filter__between" aria-hidden="true">
                            to
                        </span>
                        <label className="reports-date-filter__field" htmlFor="reports-date-to">
                            <span>End date</span>
                            <input
                                id="reports-date-to"
                                className="form-control reports-date-filter__input"
                                type="date"
                                value={to}
                                min={from || undefined}
                                aria-invalid={invalidRange}
                                onChange={(event) =>
                                    onChange({ from, to: event.target.value })
                                }
                            />
                        </label>
                        <button
                            type="button"
                            className="reports-date-filter__reset"
                            onClick={() => onChange({ from: "", to: "" })}
                            disabled={isAllTime}
                        >
                            Reset dates
                        </button>
                    </div>
                    {invalidRange && (
                        <p className="reports-date-filter__error" role="alert">
                            The start date cannot be later than the end date.
                        </p>
                    )}
                </div>

                <div className="reports-date-filter__summary" role="status" aria-live="polite">
                    <div>
                        <span className="reports-date-filter__summary-label">
                            {isAllTime ? "Sales period" : "Selected period"}
                        </span>
                        <strong>
                            {invalidRange ? "Please correct the date range" : describePeriod(from, to)}
                        </strong>
                    </div>
                    <p>
                        {isAllTime
                            ? "Stock movements show the last 30 days by default."
                            : "This date range applies to sales and stock movements."}{" "}
                        Product quantities are current stock, not historical balances.
                    </p>
                </div>
            </div>
        </section>
    );
}
