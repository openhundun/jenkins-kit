import { DialogBackdrop, DialogContent, DialogPositioner, DialogRoot, DialogTitle } from "@ark-ui/solid";
import { X } from "lucide-solid";
import { createMemo, createSignal, For, type JSX, Show, untrack } from "solid-js";
import { Portal } from "solid-js/web";
import { ParamCombobox } from "@/component/param-combobox";
import { ParamSelect } from "@/component/param-select";
import type { PanelConfig } from "@/lib/config";
import type { Build } from "@/lib/history";
import { type JobParamDefinition, JobUtil } from "@/lib/job";

type ParamDialogProps = {
    mode: "rebuild" | "new";
    build: Build | null;
    definitionList: JobParamDefinition[];
    config: PanelConfig;
    jobPath: string;
    onClose: () => void;

    onSubmit: (params: Record<string, string>) => Promise<void>;
};

export function ParamDialog(props: ParamDialogProps): JSX.Element {
    const snapshot = untrack(() => ({
        build: props.build,
        config: props.config,
        definitionList: props.definitionList,
        jobPath: props.jobPath,
        mode: props.mode,
    }));
    const fieldList = createMemo(() => JobUtil.fieldList(snapshot.definitionList, snapshot.mode === "new" ? {} : (snapshot.build?.params ?? {}), snapshot.config, snapshot.jobPath));
    const [editedValueMap, setEditedValueMap] = createSignal<Record<string, string>>({});
    const valueMap = createMemo<Record<string, string>>(() => {
        const editedMap = editedValueMap();
        return Object.fromEntries(fieldList().map(field => [field.name, Object.hasOwn(editedMap, field.name) ? (editedMap[field.name] ?? field.value) : field.value]));
    });
    const [submitting, setSubmitting] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);

    const title = (): string => (snapshot.mode === "rebuild" ? `重建 #${snapshot.build?.number ?? ""}` : "新建构建");

    const setValue = (name: string, value: string): void => {
        setEditedValueMap(previous => ({ ...previous, [name]: value }));
    };

    const submit = async (): Promise<void> => {
        if (submitting()) {
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            await props.onSubmit(valueMap());
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
            setSubmitting(false);
        }
    };

    return (
        <DialogRoot
            lazyMount
            onOpenChange={details => {
                if (!details.open) {
                    props.onClose();
                }
            }}
            open
            unmountOnExit
        >
            <Portal>
                <DialogBackdrop class="fixed inset-0 z-50 bg-[rgb(23_23_23/0.45)]" />
                <DialogPositioner class="pointer-events-none fixed inset-0 z-51 flex items-center justify-center p-4">
                    <DialogContent
                        aria-label={title()}
                        class="pointer-events-auto flex max-h-[min(640px,calc(100vh-32px))] w-[min(720px,100%)] flex-col gap-3 rounded-[10px] bg-white p-4 shadow-[0_24px_48px_rgb(0_0_0/0.18)] outline-none"
                    >
                        <div class="flex shrink-0 items-center justify-between gap-2">
                            <DialogTitle class="m-0 text-[length:var(--fs-title)] leading-5 font-semibold">{title()}</DialogTitle>
                            <button
                                aria-label="关闭"
                                class="inline-flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-md text-(--n600) transition-[background-color,color] duration-150 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                                onClick={props.onClose}
                                type="button"
                            >
                                <X aria-hidden="true" size={14} />
                            </button>
                        </div>
                        <div class="min-h-0 overflow-y-auto">
                            <Show fallback={<p class="text-[length:var(--fs-body)] text-(--n500)">该作业没有可填写的参数，可直接触发。</p>} when={fieldList().length > 0}>
                                <div class="min-h-0 [flex:1] overflow-auto">
                                    <table class="w-full table-fixed border-collapse text-left text-[length:var(--fs-body)] leading-4">
                                        <colgroup>
                                            <col />
                                            <col />
                                            <col />
                                        </colgroup>
                                        <thead>
                                            <tr>
                                                <th class="sticky top-0 z-1 border-b border-(--n200) bg-white py-1.5 pr-2 pl-0 text-left font-medium whitespace-nowrap text-(--n500)">参数</th>
                                                <th class="sticky top-0 z-1 border-b border-(--n200) bg-white py-1.5 pr-2 pl-0 text-left font-medium whitespace-nowrap text-(--n500)">原始值</th>
                                                <th class="sticky top-0 z-1 border-b border-(--n200) bg-white py-1.5 pr-2 pl-0 text-left font-medium whitespace-nowrap text-(--n500)">解析值</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <For each={fieldList()}>
                                                {field => {
                                                    const value = (): string => valueMap()[field.name] ?? "";
                                                    const parsed = createMemo(() => JobUtil.parsedValue(snapshot.config, field.name, value(), snapshot.jobPath));
                                                    const parsedOptionList = createMemo(() => {
                                                        const raw = value();
                                                        const label = parsed();
                                                        if (label.trim() !== "" && !field.parsedOptionList.some(option => option.value === raw)) {
                                                            return [...field.parsedOptionList, { label, value: raw }];
                                                        }
                                                        return field.parsedOptionList;
                                                    });
                                                    return (
                                                        <tr>
                                                            <td class="truncate border-b border-(--n100) py-1.5 pr-2 pl-0 text-left text-(--n600)" title={field.name}>
                                                                {field.name}
                                                            </td>
                                                            <td class="truncate border-b border-(--n100) py-1.5 pr-2 pl-0 text-left font-mono text-(--n600) tabular-nums">
                                                                <Show
                                                                    fallback={
                                                                        <input
                                                                            aria-label={`${field.name} 原始值`}
                                                                            class="mt-0.5 w-full rounded-md border border-(--n300) bg-white px-2 py-1 text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color] duration-150 ease-(--ease) focus:border-(--n500) motion-reduce:duration-[0.01ms]"
                                                                            onInput={event => setValue(field.name, event.currentTarget.value)}
                                                                            type="text"
                                                                            value={value()}
                                                                        />
                                                                    }
                                                                    when={field.type === "select"}
                                                                >
                                                                    <ParamSelect
                                                                        disabled={false}
                                                                        label={`${field.name} 原始值`}
                                                                        onValueChange={selected => setValue(field.name, selected)}
                                                                        optionList={field.optionList}
                                                                        value={value()}
                                                                    />
                                                                </Show>
                                                            </td>
                                                            <td class="border-b border-(--n100) py-1.5 pr-2 pl-0 text-left font-mono text-(--n600) tabular-nums" title={parsed()}>
                                                                <ParamCombobox
                                                                    disabled={parsedOptionList().length === 0}
                                                                    label={`${field.name} 解析值`}
                                                                    onValueChange={selected => setValue(field.name, selected)}
                                                                    optionList={parsedOptionList()}
                                                                    placeholder="搜索解析值"
                                                                    value={value()}
                                                                />
                                                            </td>
                                                        </tr>
                                                    );
                                                }}
                                            </For>
                                        </tbody>
                                    </table>
                                </div>
                            </Show>
                        </div>
                        <div class="flex shrink-0 items-center justify-end gap-2">
                            <Show when={error() !== null}>
                                <span class="mr-auto text-[length:var(--fs-body)] text-(--red)">触发失败：{error()}</span>
                            </Show>
                            <button
                                class="cursor-pointer rounded-md border border-(--n300) bg-transparent px-3 py-1 text-[length:var(--fs-body)] leading-4 text-(--n600) transition-[background-color,border-color] duration-150 ease-(--ease) hover:bg-(--n100) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]"
                                onClick={props.onClose}
                                type="button"
                            >
                                取消
                            </button>
                            <button
                                class="cursor-pointer rounded-md border border-(--n900) bg-(--n900) px-3 py-1 text-[length:var(--fs-body)] leading-4 font-medium text-white transition-[background-color,border-color] duration-150 ease-(--ease) hover:bg-(--n700) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]"
                                disabled={submitting()}
                                onClick={() => void submit()}
                                type="button"
                            >
                                {submitting() ? "提交中…" : "触发构建"}
                            </button>
                        </div>
                    </DialogContent>
                </DialogPositioner>
            </Portal>
        </DialogRoot>
    );
}
