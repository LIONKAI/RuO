import { weekdayLabels } from "@/lib/services/recurrence";

/** Casillas de días de reparto — las mismas en crear y editar cliente. */
export function WeekdayPicker({ selected = [] }: { selected?: number[] }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {weekdayLabels.map((label, day) => (
                <label key={day} className="flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 px-2 py-1 text-xs has-checked:border-ruo-600 has-checked:bg-ruo-50 has-checked:text-ruo-700">
                    <input type="checkbox" name="weekdays" value={day} defaultChecked={selected.includes(day)} className="accent-ruo-600" />
                    {label}
                </label>
            ))}
        </div>
    );
}
