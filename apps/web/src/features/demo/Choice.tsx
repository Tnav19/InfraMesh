import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Building2 } from "lucide-react";

type Option = {
  label: string;
  value: string | number;
  hint?: string;
  color?: string;
  disabled?: boolean;
};
type Props = {
  label: string;
  name?: string;
  value?: string | number;
  options: Option[];
  onChange?: (value: string) => void;
  dark?: boolean;
  compact?: boolean;
};

export function Choice({
  label,
  name,
  value,
  options,
  onChange,
  dark,
  compact,
}: Props) {
  const items = options.map((o) => ({ ...o, value: String(o.value) }));
  return (
    <Select<string>
      name={name}
      items={items}
      value={value === undefined ? undefined : String(value)}
      defaultValue={value === undefined ? items[0]?.value : undefined}
      onValueChange={(v) => {
        if (v !== null) onChange?.(v);
      }}
    >
      <SelectTrigger
        aria-label={label}
        className={cn(
          "min-w-0 max-w-full cursor-pointer gap-3 bg-white px-3 shadow-xs transition-colors hover:border-indigo-300 data-[size=default]:h-10 data-popup-open:border-ring data-popup-open:ring-2 data-popup-open:ring-ring/20 [&_svg]:transition-transform data-popup-open:[&_svg]:rotate-180 motion-reduce:[&_svg]:transition-none",
          compact ? "w-fit" : "w-full",
          dark &&
            "data-[size=default]:h-[60px] rounded-xl border-white/10 bg-white/5 text-white shadow-none hover:border-white/20 data-popup-open:border-white/30 [&_svg]:text-indigo-200",
        )}
      >
        {dark && (
          <span>
            <Building2 className="size-8 rounded-lg bg-white/10 p-1.5" />
          </span>
        )}
        <SelectValue className="min-w-0">
          {(v) => (
            <span className="grid truncate text-[13px]">
              {items.find((o) => o.value === v)?.label}
              {dark && (
                <span className="text-[11px] text-slate-300">
                  Demo workspace
                </span>
              )}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        sideOffset={6}
        className={cn(
          "max-h-[min(20rem,var(--available-height))] max-w-[calc(100vw-1.5rem)] rounded-xl p-1.5 shadow-lg transition-[opacity,transform] duration-150 ease-out data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none",
          dark ? "min-w-52" : "min-w-40",
        )}
      >
        {items.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            label={o.label}
            aria-label={o.label}
            disabled={o.disabled}
            className="min-h-10 cursor-pointer rounded-lg py-2 pl-2.5 data-selected:bg-indigo-50 data-selected:text-indigo-800 data-highlighted:bg-indigo-100 [&>span:first-child]:min-w-0"
          >
            {o.color && (
              <span
                className="my-auto size-2 shrink-0 rounded-full"
                style={{ backgroundColor: o.color }}
              />
            )}
            <span className="grid min-w-0 gap-0.5">
              <span className="grid truncate text-[13px]">{o.label}</span>
              {o.hint && (
                <span className="text-xs whitespace-normal text-slate-500">
                  {o.hint}
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
