import { createEffect, createMemo, For, type JSX } from "solid-js";

type JsonEditorProps = {
    value: string;
    onInput: (text: string) => void;
};

export function JsonEditor(props: JsonEditorProps): JSX.Element {
    let area: HTMLTextAreaElement | undefined;
    let gutter: HTMLDivElement | undefined;

    const lineNumberList = createMemo(() => {
        const total = props.value === "" ? 1 : props.value.split("\n").length;
        return Array.from({ length: total }, (_, index) => index + 1);
    });

    const syncScroll = (): void => {
        if (area && gutter) {
            gutter.scrollTop = area.scrollTop;
        }
    };

    createEffect(() => {
        const text = props.value;
        if (!area) {
            return;
        }
        if (area.value !== text) {
            area.value = text;
        }
        syncScroll();
    });

    return (
        <div class="flex min-h-[160px] [flex:1] overflow-hidden rounded-md border border-(--n300) bg-white transition-[border-color] duration-150 ease-(--ease) focus-within:border-(--n500) motion-reduce:duration-[0.01ms]">
            <div
                aria-hidden="true"
                class="[flex:0_0_auto] select-none overflow-hidden border-r border-(--n200) bg-(--n50) py-3 pr-2 pl-3 text-right font-mono text-[length:var(--fs-body)] leading-5 text-(--n400)"
                ref={element => (gutter = element)}
            >
                <For each={lineNumberList()}>{line => <div class="h-5">{line}</div>}</For>
            </div>
            <textarea
                aria-label="配置 JSON"
                class="h-full min-h-0 w-auto min-w-0 [flex:1] resize-none overflow-auto rounded-none border-0 bg-transparent p-3 font-mono text-[length:var(--fs-body)] leading-5 whitespace-pre outline-none"
                data-role="config"
                onInput={event => props.onInput(event.currentTarget.value)}
                onScroll={syncScroll}
                ref={element => (area = element)}
                spellcheck={false}
                value={props.value}
                wrap="off"
            />
        </div>
    );
}
