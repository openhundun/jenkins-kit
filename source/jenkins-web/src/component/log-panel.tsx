import { Highlight } from "@ark-ui/solid";
import { createEffect, createMemo, For, type JSX, onMount, Show } from "solid-js";
import { LayoutUtil } from "@/lib/layout";
import { LogUtil } from "@/lib/log";

type HitList = ArrayLike<HTMLElement> & Iterable<HTMLElement>;

type LogPanelProps = {
    text: string | undefined;
    keyword: string;
    error?: string | null;
    registerCycle?: (cycle: () => void) => void;
    sourceKey?: string;
};

export function LogPanel(props: LogPanelProps): JSX.Element {
    let panel: HTMLDivElement | undefined;
    let cursor = 0;
    let following = true;
    let lastKeyword: string | undefined;
    let lastSourceKey: string | undefined;

    const lineList = createMemo(() => {
        const raw = props.text;
        if (raw === undefined) {
            return [];
        }
        const normalized = raw.replace(/\r\n/g, "\n");
        const lineList = normalized.split("\n");
        if (lineList.length > 0 && lineList[lineList.length - 1] === "") {
            lineList.pop();
        }
        return lineList.map(line => LogUtil.sanitize(line));
    });

    const hits = (): HitList => panel?.querySelectorAll<HTMLElement>("[data-log-hit]") ?? [];

    const focusHit = (index: number): void => {
        if (panel === undefined) {
            return;
        }
        const hitList = hits();
        if (hitList.length === 0) {
            return;
        }
        const target = hitList[index % hitList.length];
        for (const node of hitList) {
            node.removeAttribute("data-active");
        }
        if (target === undefined) {
            return;
        }
        target.setAttribute("data-active", "");
        const panelRect = panel.getBoundingClientRect();
        const markRect = target.getBoundingClientRect();
        panel.scrollTop += markRect.top - panelRect.top - panel.clientHeight / 3;
    };

    const trackScroll = (): void => {
        if (panel === undefined) {
            return;
        }
        following = panel.scrollHeight - panel.scrollTop - panel.clientHeight <= LayoutUtil.logFollowThreshold;
    };

    createEffect(() => {
        const keyword = props.keyword;
        const sourceKey = props.sourceKey;
        if (sourceKey !== lastSourceKey) {
            following = true;
            lastKeyword = undefined;
        }
        lastSourceKey = sourceKey;
        if (props.text === undefined) {
            following = true;
        }
        const currentPanel = panel;
        if (currentPanel === undefined) {
            return;
        }
        const keywordChanged = keyword !== lastKeyword;
        lastKeyword = keyword;
        queueMicrotask(() => {
            if (keyword.trim() !== "" && (keywordChanged || following)) {
                cursor = 0;
                if (hits().length > 0) {
                    focusHit(0);
                    return;
                }
            }
            if (!following) {
                return;
            }
            currentPanel.scrollTop = currentPanel.scrollHeight;
            requestAnimationFrame(() => {
                if (following) {
                    currentPanel.scrollTop = currentPanel.scrollHeight;
                }
            });
        });
    });

    onMount(() => {
        props.registerCycle?.(() => {
            if (panel === undefined) {
                return;
            }
            const hitList = hits();
            if (hitList.length === 0) {
                return;
            }
            cursor = (cursor + 1) % hitList.length;
            focusHit(cursor);
        });
    });

    return (
        <div
            class="h-full w-full overflow-auto rounded-md bg-(--log-bg) p-2 font-mono text-[length:var(--fs-log)] leading-[1.45] text-[#d4d4d4] [tab-size:2] [&::-webkit-scrollbar]:size-2.5 [&::-webkit-scrollbar-track]:bg-white/5 [&::-webkit-scrollbar-thumb]:rounded-[5px] [&::-webkit-scrollbar-thumb]:bg-[#39415a] [&::-webkit-scrollbar-thumb:hover]:bg-[#4a5470] [&::-webkit-scrollbar-corner]:bg-transparent"
            id="log-panel"
            onScroll={trackScroll}
            ref={panel}
        >
            <Show when={props.error !== null && props.error !== undefined}>
                <p class="my-2 rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">{props.error}</p>
            </Show>
            <Show when={props.error === null || props.error === undefined}>
                <Show fallback={<p class="my-2 text-[#9ca3af]">正在读取日志…</p>} when={props.text !== undefined}>
                    <Show fallback={<p class="my-2 text-[#9ca3af]">该构建暂无控制台输出。</p>} when={lineList().length > 0}>
                        <For each={lineList()}>
                            {(line, index) => (
                                <div class="whitespace-pre">
                                    <span class="select-none text-[#4b5563]">
                                        {String(index() + 1).padStart(4, " ")}
                                        {"  "}
                                    </span>
                                    <Show fallback={<span>{"\u200b"}</span>} when={line !== ""}>
                                        <For each={LogUtil.ansiTokenList(line)}>
                                            {token => (
                                                <span
                                                    class={token.yellow ? "text-[#fbbf24]" : token.green ? "text-[#4ade80]" : token.red ? "text-[#f87171]" : ""}
                                                    classList={{ "font-semibold": token.bold, "opacity-60": token.dim }}
                                                >
                                                    <Highlight
                                                        class="rounded-[2px] bg-[#fbbf24] text-[#111827] data-active:bg-[#f97316] data-active:text-white"
                                                        data-log-hit=""
                                                        ignoreCase
                                                        matchAll
                                                        query={props.keyword.trim()}
                                                        text={token.text}
                                                    />
                                                </span>
                                            )}
                                        </For>
                                    </Show>
                                </div>
                            )}
                        </For>
                    </Show>
                </Show>
            </Show>
        </div>
    );
}
