import { type ColumnDef, createTable, FlexRender, tableFeatures } from "@tanstack/solid-table";
import { createEffect, createMemo, createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";
import { type Build, HistoryUtil, type ParamSpec } from "@/lib/history";
import { LayoutUtil } from "@/lib/layout";
import { client } from "@/state/config";

export type HistoryTableProps = {
    buildList: Build[];
    jobPath: string;
    selectedNumber: number | null;
    onSelect: (number: number) => void;
    onRebuild: (build: Build) => void;
    onNewBuild: () => void;
    searchKeyword: string;
    loaded: boolean;
    /**
     * 是否还有下一页可取, 出错时父组件传 false, 不自动重试;
     */
    hasNextPage: boolean;
    /**
     * 是否正在取下一页, 首页轮询不算;
     */
    loading: boolean;
    /**
     * 在途的下一页是否已越过索引, Jenkins 冷态可能等几十秒;
     */
    slow: boolean;
    /**
     * 没有下一页时显示在列表下方的说明, 空串不显示;
     */
    endNote: string;
    /**
     * 构建在已加载历史里的序号, 从 1 起;
     */
    ordinalOf: (build: Build) => number;
    onLoadMore: () => boolean;
    paramSpec: ParamSpec;
};

type HistoryTableMeta = Pick<HistoryTableProps, "jobPath" | "onSelect" | "onRebuild" | "onNewBuild" | "paramSpec" | "ordinalOf">;

type HistoryColumnMeta = {
    cellTitle?: (build: Build) => string;
    track: string;
};

const historyTableFeature = tableFeatures({
    columnMeta: {} as HistoryColumnMeta,
    tableMeta: {} as HistoryTableMeta,
});

const rowHeight = 28;

const overscanCount = 6;

const loadMoreThreshold = 200;

const actionButtonClass =
    "inline-flex h-[26px] cursor-pointer items-center justify-center rounded-[5px] border px-2.5 text-[length:var(--fs-body)] leading-4 transition-[background-color,border-color] duration-150 ease-(--ease) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]";

const primaryActionButtonClass = `${actionButtonClass} border-(--n900) bg-(--n900) font-medium text-white hover:bg-(--n700)`;

const secondaryActionButtonClass = `${actionButtonClass} border-(--n300) bg-transparent text-(--n600) hover:bg-(--n100)`;

const historyColumnDefList: ColumnDef<typeof historyTableFeature, Build>[] = [
    {
        cell: props => <span class="tabular-nums text-(--n400)">{props.table.options.meta!.ordinalOf(props.row.original)}</span>,
        header: "序号",
        id: "ordinal",
        meta: { track: "72px" },
    },
    {
        cell: props => {
            const build = props.row.original;
            const meta = props.table.options.meta!;
            const href = createMemo(() => {
                const active = client();
                return active === null ? "#" : `${active.jobUrl(meta.jobPath)}${build.number}/`;
            });
            return (
                <a
                    class="text-(--n600) hover:text-(--n900) hover:underline"
                    href={href()}
                    onClick={event => {
                        event.stopPropagation();
                        if (event.metaKey || event.ctrlKey || event.shiftKey) {
                            return;
                        }
                        event.preventDefault();
                        meta.onSelect(build.number);
                    }}
                    rel="noreferrer"
                    target={href() === "#" ? undefined : "_blank"}
                    title={href() === "#" ? undefined : "在 Jenkins 中打开"}
                >
                    #{build.number}
                </a>
            );
        },
        header: "编号",
        id: "number",
        meta: { track: "84px" },
    },
    {
        cell: props => {
            const status = createMemo(() => LayoutUtil.statusView(props.row.original.building, props.row.original.result));
            return (
                <span
                    class={
                        status().tone === "running"
                            ? "text-(--blue)"
                            : status().tone === "success"
                              ? "text-(--green)"
                              : status().tone === "failure"
                                ? "text-(--red)"
                                : status().tone === "unknown"
                                  ? "text-(--n400)"
                                  : "text-(--n500)"
                    }
                >
                    {status().text}
                </span>
            );
        },
        header: "状态",
        id: "status",
        meta: { track: "96px" },
    },
    {
        cell: props => (props.row.original.causeUserName !== "-" ? props.row.original.causeUserName : props.row.original.causeLabel),
        header: "启动用户",
        id: "cause",
        meta: { cellTitle: build => build.causeTip, track: "minmax(0,18fr)" },
    },
    {
        cell: props => {
            const summary = createMemo(() => HistoryUtil.paramSummary(props.row.original.params, props.table.options.meta!.paramSpec));
            return (
                <Show fallback="-" when={summary().segmentList.length > 0}>
                    <span class="min-w-0 truncate">
                        <For each={summary().segmentList}>
                            {(segment, index) => (
                                <>
                                    <Show when={index() > 0}> · </Show>
                                    <span>{segment.name}=</span>
                                    <span class={segment.parsed ? "text-(--blue)" : undefined}>{segment.label}</span>
                                </>
                            )}
                        </For>
                        <Show when={summary().hiddenKeyList.length > 0}> +{summary().hiddenKeyList.length}</Show>
                    </span>
                </Show>
            );
        },
        header: "参数",
        id: "paramSummary",
        meta: { cellTitle: build => HistoryUtil.paramTitle(build.params), track: "minmax(0,30fr)" },
    },
    {
        cell: props => LayoutUtil.dateTime(props.row.original.timestamp),
        header: "开始时间",
        id: "timestamp",
        meta: { track: "190px" },
    },
    {
        cell: props => LayoutUtil.duration(props.row.original.duration),
        header: "耗时",
        id: "duration",
        meta: { track: "104px" },
    },
    {
        cell: props => (
            <button
                class={secondaryActionButtonClass}
                onClick={event => {
                    event.stopPropagation();
                    props.table.options.meta!.onRebuild(props.row.original);
                }}
                type="button"
            >
                重建
            </button>
        ),
        header: props => (
            <button class={primaryActionButtonClass} onClick={() => props.table.options.meta!.onNewBuild()} type="button">
                构建
            </button>
        ),
        id: "action",
        meta: { track: "104px" },
    },
];

export function HistoryTable(props: HistoryTableProps): JSX.Element {
    let scrollElement: HTMLDivElement | undefined;
    let triggeredLength = -1;
    let triggeredJobPath = "";
    const [viewportHeight, setViewportHeight] = createSignal(0);
    const [scrollTop, setScrollTop] = createSignal(0);
    const [elapsed, setElapsed] = createSignal(0);

    createEffect(() => {
        if (!props.loading || !props.slow) {
            return;
        }
        setElapsed(0);
        const timer = setInterval(() => setElapsed(value => value + 1), 1000);
        onCleanup(() => clearInterval(timer));
    });

    const table = createTable({
        columns: historyColumnDefList,
        get data() {
            return props.buildList;
        },
        features: historyTableFeature,
        meta: props,
    });

    const gridTemplate = createMemo(() => historyColumnDefList.map(column => column.meta?.track ?? "minmax(0,1fr)").join(" "));

    const rowList = createMemo(() => table.getRowModel().rows);

    const totalHeight = createMemo(() => rowList().length * rowHeight);

    const visibleRange = createMemo(() => {
        const total = rowList().length;
        if (total === 0) {
            return { endIndex: -1, startIndex: 0 };
        }
        const height = viewportHeight();
        if (height === 0) {
            return { endIndex: -1, startIndex: 0 };
        }
        const firstVisible = Math.floor(scrollTop() / rowHeight);
        const visibleCount = Math.ceil(height / rowHeight);
        const startIndex = Math.max(0, Math.min(firstVisible, total - 1));
        const endIndex = Math.min(total - 1, firstVisible + visibleCount);
        return {
            endIndex: Math.min(total - 1, endIndex + overscanCount),
            startIndex: Math.max(0, startIndex - overscanCount),
        };
    });

    const visibleRowList = createMemo(() => {
        const range = visibleRange();
        if (range.endIndex < 0) {
            return [];
        }
        return rowList()
            .slice(range.startIndex, range.endIndex + 1)
            .map((row, offset) => ({ index: range.startIndex + offset, row }));
    });

    const maybeLoadMore = (): void => {
        if (props.jobPath !== triggeredJobPath) {
            triggeredJobPath = props.jobPath;
            triggeredLength = -1;
        }
        if (!props.hasNextPage || props.loading || rowList().length === triggeredLength) {
            return;
        }
        if (!props.onLoadMore()) {
            return;
        }
        triggeredLength = rowList().length;
    };

    const refreshViewport = (): void => {
        if (scrollElement === undefined) {
            return;
        }
        setViewportHeight(scrollElement.clientHeight);
        setScrollTop(scrollElement.scrollTop);
    };

    const onScroll = (): void => {
        refreshViewport();
        if (scrollElement === undefined) {
            return;
        }
        if (scrollElement.scrollHeight - scrollElement.scrollTop - scrollElement.clientHeight <= loadMoreThreshold) {
            maybeLoadMore();
        }
    };

    onMount(() => {
        refreshViewport();
        const observer = new ResizeObserver(() => refreshViewport());
        if (scrollElement !== undefined) {
            observer.observe(scrollElement);
        }
        onCleanup(() => observer.disconnect());
    });

    createEffect(() => {
        rowList().length;
        props.hasNextPage;
        props.loading;
        queueMicrotask(() => {
            if (scrollElement === undefined) {
                return;
            }
            if (scrollElement.scrollHeight <= scrollElement.clientHeight + rowHeight) {
                maybeLoadMore();
            }
        });
    });

    const headerCellClass = "flex items-center border-b border-(--n200) bg-white px-4 py-1.5 text-left font-medium whitespace-nowrap text-(--n500)";
    const headerStickyClass = `${headerCellClass} sticky right-0 z-10 justify-center border-l border-(--n200) shadow-[inset_0_-1px_0_var(--n200)]`;
    const bodyCellClass =
        "flex min-w-0 items-center border-b border-(--n100) px-4 whitespace-nowrap text-(--n600) group-data-[selected=false]:group-hover:bg-(--n50) group-data-[selected=true]:bg-(--n100)";
    const bodyTextClass = "min-w-0 overflow-hidden whitespace-nowrap";

    return (
        <div aria-busy={props.loading} class="relative mt-2 flex min-h-0 min-w-0 [flex:1] flex-col overflow-hidden" id="history-table">
            <div class="min-h-0 min-w-0 [flex:1] overflow-auto" onScroll={onScroll} ref={element => (scrollElement = element)}>
                <div class="flex min-h-full w-full min-w-[792px] flex-col">
                    <div class="sticky top-0 z-20 grid shrink-0 text-[length:var(--fs-body)] leading-4" style={{ "grid-template-columns": gridTemplate() }}>
                        <For each={table.getHeaderGroups()[0]?.headers ?? []}>
                            {header => (
                                <div class={header.column.id === "action" ? headerStickyClass : `${headerCellClass} border-r border-(--n100) shadow-[inset_0_-1px_0_var(--n200)]`}>
                                    <FlexRender header={header} />
                                </div>
                            )}
                        </For>
                    </div>
                    <Show
                        fallback={
                            <div class="py-2">
                                <p class="text-[length:var(--fs-body)] text-(--n500)">
                                    {props.searchKeyword.trim() !== "" ? `没有匹配「${props.searchKeyword.trim()}」的构建。` : props.loaded ? "该作业还没有构建记录。" : "正在读取构建记录…"}
                                </p>
                            </div>
                        }
                        when={rowList().length > 0}
                    >
                        <div class="relative shrink-0" style={{ height: `${totalHeight()}px` }}>
                            <For each={visibleRowList()}>
                                {entry => (
                                    <div
                                        class="group absolute inset-x-0 grid cursor-pointer text-[length:var(--fs-body)] leading-4"
                                        data-selected={props.selectedNumber === entry.row.original.number ? "true" : "false"}
                                        onClick={() => props.onSelect(entry.row.original.number)}
                                        onKeyDown={event => {
                                            if (event.key !== "Enter" && event.key !== " ") {
                                                return;
                                            }
                                            event.preventDefault();
                                            props.onSelect(entry.row.original.number);
                                        }}
                                        style={{
                                            "grid-template-columns": gridTemplate(),
                                            height: `${rowHeight}px`,
                                            top: `${entry.index * rowHeight}px`,
                                        }}
                                        tabindex="0"
                                    >
                                        <For each={entry.row.getAllCells()}>
                                            {cell => (
                                                <div
                                                    class={
                                                        cell.column.id === "action"
                                                            ? "sticky right-0 z-1 flex items-center justify-center border-b border-l border-(--n100) border-l-(--n200) bg-white px-4 group-data-[selected=false]:group-hover:bg-(--n50) group-data-[selected=true]:bg-(--n100)"
                                                            : `${bodyCellClass} border-r border-(--n100)`
                                                    }
                                                    title={cell.column.columnDef.meta?.cellTitle?.(entry.row.original)}
                                                >
                                                    <Show fallback={<FlexRender cell={cell} />} when={cell.column.id !== "action"}>
                                                        <span class={bodyTextClass}>
                                                            <FlexRender cell={cell} />
                                                        </span>
                                                    </Show>
                                                </div>
                                            )}
                                        </For>
                                    </div>
                                )}
                            </For>
                        </div>
                    </Show>
                </div>
            </div>
            <Show when={!props.loading && props.endNote !== "" && rowList().length > 0}>
                <p class="shrink-0 py-2 text-center text-[length:var(--fs-body)] text-(--n500)">{props.endNote}</p>
            </Show>
            <Show when={props.loading}>
                <div class="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center pb-3">
                    <div class="flex items-center gap-2 rounded-full border border-(--n200) bg-white px-3 py-1.5 text-[length:var(--fs-body)] text-(--n700) shadow-[0_6px_20px_rgb(0_0_0/0.16)]">
                        <span class="size-3 animate-spin rounded-full border-2 border-(--n300) border-t-(--n700) [animation-duration:700ms]" />
                        {props.slow ? `正在读取更早的构建，已等待 ${elapsed()} 秒` : "正在加载更多…"}
                    </div>
                </div>
            </Show>
        </div>
    );
}
