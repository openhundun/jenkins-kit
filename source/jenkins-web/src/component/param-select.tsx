import { createListCollection, SelectClearTrigger, SelectContent, SelectItem, SelectItemText, SelectList, SelectPositioner, SelectRoot, SelectTrigger, SelectValueText } from "@ark-ui/solid";
import { ChevronDown, X } from "lucide-solid";
import { createMemo, For, type JSX, Show } from "solid-js";
import type { ParamOption } from "@/lib/job";

type ParamSelectProps = {
    optionList: ParamOption[];
    value: string;
    onValueChange: (value: string) => void;
    label: string;
    disabled: boolean;
    clearable?: boolean;
};

export function ParamSelect(props: ParamSelectProps): JSX.Element {
    const collection = createMemo(() => createListCollection({ items: props.optionList }));
    const selectedValueList = createMemo((): string[] => (props.optionList.some(option => option.value === props.value) ? [props.value] : []));

    return (
        <SelectRoot
            class="relative w-full min-w-0"
            collection={collection()}
            disabled={props.disabled}
            onValueChange={details => props.onValueChange(details.value[0] ?? "")}
            positioning={{ fitViewport: true, sameWidth: true, strategy: "fixed" }}
            value={selectedValueList()}
        >
            <SelectTrigger
                aria-label={props.label}
                class="mt-0.5 flex min-h-[26px] w-full cursor-pointer items-center justify-between gap-1 rounded-md border border-(--n300) bg-white px-2 py-1 text-left text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color] duration-150 ease-(--ease) focus:border-(--n500) disabled:cursor-default disabled:bg-(--n50) disabled:text-(--n400) [&:has(~[data-part=clear-trigger]:not([hidden]))]:pr-10 motion-reduce:duration-[0.01ms]"
            >
                <SelectValueText class="min-w-0 truncate" placeholder="" />
                <ChevronDown aria-hidden="true" class="shrink-0 text-(--n400)" size={12} />
            </SelectTrigger>
            <Show when={props.clearable}>
                <SelectClearTrigger
                    aria-label={`${props.label} 清空`}
                    class="absolute top-1/2 right-[22px] inline-flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 text-(--n500) hover:bg-(--n100) hover:text-(--n900) disabled:cursor-default disabled:opacity-50 [&[hidden]]:hidden"
                >
                    <X aria-hidden="true" size={12} />
                </SelectClearTrigger>
            </Show>
            <SelectPositioner>
                <SelectContent class="z-60 max-h-[min(240px,var(--available-height))] overflow-y-auto rounded-md border border-(--n200) bg-white p-1 font-mono text-[length:var(--fs-body)] leading-[18px] shadow-[0_8px_24px_rgb(0_0_0/0.16)] outline-none [&[hidden]]:hidden">
                    <SelectList>
                        <For each={props.optionList}>
                            {option => (
                                <SelectItem
                                    class="cursor-pointer truncate rounded-sm px-2 py-1 data-highlighted:bg-(--n100) data-[state=checked]:font-semibold data-[state=checked]:text-(--n900) data-disabled:cursor-not-allowed data-disabled:opacity-50"
                                    item={option}
                                >
                                    <SelectItemText>{option.label}</SelectItemText>
                                </SelectItem>
                            )}
                        </For>
                    </SelectList>
                </SelectContent>
            </SelectPositioner>
        </SelectRoot>
    );
}
