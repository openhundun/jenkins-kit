import { ChevronDown } from "lucide-solid";
import { createEffect, createMemo, createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";
import type { ParamOption } from "@/lib/job";

type ParamComboboxProps = {
    optionList: ParamOption[];
    value: string;
    onValueChange: (value: string) => void;
    label: string;
    disabled: boolean;
    placeholder: string;
};

type PanelPosition = {
    left: number;
    maxHeight: number;
    top: number;
    width: number;
};

export function ParamCombobox(props: ParamComboboxProps): JSX.Element {
    let triggerElement: HTMLButtonElement | undefined;
    let panelElement: HTMLDivElement | undefined;
    let searchElement: HTMLInputElement | undefined;
    let listElement: HTMLDivElement | undefined;
    let placeFrame = 0;

    const [open, setOpen] = createSignal(false);
    const [mountNode, setMountNode] = createSignal<Node | undefined>(undefined);
    const [keyword, setKeyword] = createSignal("");
    const [highlightIndex, setHighlightIndex] = createSignal(0);
    const [position, setPosition] = createSignal<PanelPosition>({ left: 0, maxHeight: 240, top: 0, width: 0 });

    const selectedItem = createMemo(() => props.optionList.find(option => option.value === props.value));

    const viewOptionList = createMemo(() => {
        const needle = keyword().trim().toLowerCase();
        if (needle === "") {
            return props.optionList;
        }
        return props.optionList.filter(option => option.label.toLowerCase().includes(needle) || option.value.toLowerCase().includes(needle));
    });

    const place = (): void => {
        if (triggerElement === undefined) {
            return;
        }
        const rect = triggerElement.getBoundingClientRect();
        const below = window.innerHeight - rect.bottom - 8;
        const above = rect.top - 8;
        const showAbove = below < 160 && above > below;
        const maxHeight = Math.min(240, Math.max(showAbove ? above : below, 96));
        setPosition({
            left: rect.left,
            maxHeight,
            top: showAbove ? rect.top - maxHeight - 2 : rect.bottom + 2,
            width: rect.width,
        });
    };

    const schedulePlace = (): void => {
        if (!open() || placeFrame !== 0) {
            return;
        }
        placeFrame = requestAnimationFrame(() => {
            placeFrame = 0;
            place();
        });
    };

    const openPanel = (): void => {
        if (props.disabled) {
            return;
        }
        setMountNode(triggerElement?.closest('[data-scope="dialog"][data-part="content"]') ?? document.body);
        setKeyword("");
        setHighlightIndex(0);
        setOpen(true);
    };

    const closePanel = (): void => {
        const active = document.activeElement;
        setOpen(false);
        setKeyword("");
        if (active instanceof HTMLElement && panelElement?.contains(active) === true) {
            triggerElement?.focus();
        }
    };

    const choose = (value: string): void => {
        props.onValueChange(value);
        closePanel();
        triggerElement?.focus();
    };

    createEffect(() => {
        if (!open()) {
            return;
        }
        place();
        const focusFrame = requestAnimationFrame(() => searchElement?.focus());
        onCleanup(() => cancelAnimationFrame(focusFrame));
    });

    const scrollToHighlightedItem = (): void => {
        const index = highlightIndex();
        if (viewOptionList()[index] === undefined || listElement === undefined) {
            return;
        }
        const item = listElement.querySelectorAll<HTMLElement>("[role=option]")[index];
        if (item === undefined) {
            return;
        }
        const listRect = listElement.getBoundingClientRect();
        const itemRect = item.getBoundingClientRect();
        if (itemRect.top < listRect.top) {
            listElement.scrollTop -= listRect.top - itemRect.top;
            return;
        }
        if (itemRect.bottom > listRect.bottom) {
            listElement.scrollTop += itemRect.bottom - listRect.bottom;
        }
    };

    const onDocumentPointerDown = (event: PointerEvent): void => {
        if (!open()) {
            return;
        }
        const target = event.target;
        if (!(target instanceof Node)) {
            return;
        }
        if (panelElement?.contains(target) === true || triggerElement?.contains(target) === true) {
            return;
        }
        closePanel();
    };

    onMount(() => {
        document.addEventListener("pointerdown", onDocumentPointerDown, true);
        window.addEventListener("resize", schedulePlace);
        window.addEventListener("scroll", schedulePlace, true);
        onCleanup(() => {
            document.removeEventListener("pointerdown", onDocumentPointerDown, true);
            window.removeEventListener("resize", schedulePlace);
            window.removeEventListener("scroll", schedulePlace, true);
            cancelAnimationFrame(placeFrame);
        });
    });

    const onSearchKeyDown = (event: KeyboardEvent): void => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const total = viewOptionList().length;
            if (total === 0) {
                return;
            }
            const delta = event.key === "ArrowDown" ? 1 : -1;
            setHighlightIndex(index => (index + delta + total) % total);
            queueMicrotask(scrollToHighlightedItem);
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            const option = viewOptionList()[highlightIndex()];
            if (option !== undefined) {
                choose(option.value);
            }
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closePanel();
            triggerElement?.focus();
        }
    };

    return (
        <div class="relative w-full min-w-0">
            <button
                aria-expanded={open()}
                aria-haspopup="listbox"
                aria-label={props.label}
                class="mt-0.5 flex min-h-[26px] w-full cursor-pointer items-center justify-between gap-1 rounded-md border border-(--n300) bg-white px-2 py-1 text-left text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color] duration-150 ease-(--ease) focus:border-(--n500) disabled:cursor-default disabled:bg-(--n50) disabled:text-(--n400) motion-reduce:duration-[0.01ms]"
                disabled={props.disabled}
                onClick={() => (open() ? closePanel() : openPanel())}
                ref={element => (triggerElement = element)}
                title={selectedItem()?.value}
                type="button"
            >
                <span class="min-w-0 truncate">{selectedItem()?.label ?? ""}</span>
                <ChevronDown aria-hidden="true" class="shrink-0 text-(--n400)" size={12} />
            </button>
            <Show when={open()}>
                <Portal mount={mountNode()}>
                    <div
                        class="fixed z-[70] flex flex-col overflow-hidden rounded-md border border-(--n200) bg-white p-1 font-mono text-[length:var(--fs-body)] leading-[18px] shadow-[0_8px_24px_rgb(0_0_0/0.16)]"
                        ref={element => (panelElement = element)}
                        style={{
                            left: `${position().left}px`,
                            "max-height": `${position().maxHeight}px`,
                            top: `${position().top}px`,
                            width: `${position().width}px`,
                        }}
                    >
                        <input
                            aria-label={`${props.label} 搜索`}
                            autocomplete="off"
                            class="mb-1 w-full shrink-0 rounded-sm border border-(--n300) bg-white px-2 py-1 text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color] duration-150 ease-(--ease) focus:border-(--n500) placeholder:text-(--n400) motion-reduce:duration-[0.01ms]"
                            onInput={event => {
                                setKeyword(event.currentTarget.value);
                                setHighlightIndex(0);
                                if (listElement !== undefined) {
                                    listElement.scrollTop = 0;
                                }
                            }}
                            onKeyDown={onSearchKeyDown}
                            placeholder={props.placeholder}
                            ref={element => (searchElement = element)}
                            spellcheck={false}
                            type="text"
                            value={keyword()}
                        />
                        <div class="min-h-0 [flex:1] overflow-y-auto" ref={element => (listElement = element)} role="listbox">
                            <Show fallback={<p class="px-2 py-1 text-(--n500)">没有匹配的选项。</p>} when={viewOptionList().length > 0}>
                                <For each={viewOptionList()}>
                                    {(option, index) => (
                                        <button
                                            aria-selected={option.value === props.value}
                                            class="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 py-1 text-left text-(--n900) data-[highlighted]:bg-(--n100) data-[selected=true]:font-semibold"
                                            data-highlighted={index() === highlightIndex() ? "" : undefined}
                                            data-selected={option.value === props.value ? "true" : "false"}
                                            onClick={() => choose(option.value)}
                                            onPointerEnter={() => setHighlightIndex(index())}
                                            role="option"
                                            type="button"
                                        >
                                            <span class="min-w-0 truncate">{option.label}</span>
                                            <Show when={option.label !== option.value}>
                                                <span class="ml-auto shrink-0 truncate text-(--n400)">{option.value}</span>
                                            </Show>
                                        </button>
                                    )}
                                </For>
                            </Show>
                        </div>
                    </div>
                </Portal>
            </Show>
        </div>
    );
}
