import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger, TabContent, TabList, TabsRoot, TabTrigger } from "@ark-ui/solid";
import { Link } from "@tanstack/solid-router";
import { ChevronRight, RefreshCw } from "lucide-solid";
import { batch, createEffect, createMemo, createSignal, For, type JSX, on, Show } from "solid-js";
import { jenkinsErrorText } from "@/api/errors";
import { createConsoleQuery, createJobDetailQuery, createJobListQuery, createJobOlderQuery } from "@/api/queries";
import { ArtifactPanel } from "@/component/artifact-panel";
import { HistoryTable } from "@/component/history-table";
import { LogPanel } from "@/component/log-panel";
import { ParamDialog } from "@/component/param-dialog";
import { ConfigUtil, type PanelConfig } from "@/lib/config";
import { type Build, HistoryUtil, type ParamSpec } from "@/lib/history";
import { type JobParamDefinition, type JobSummary, JobUtil } from "@/lib/job";
import { LayoutUtil } from "@/lib/layout";
import { LogUtil } from "@/lib/log";
import { applied, client, config } from "@/state/config";
import { showNotice } from "@/state/notice";
import {
    closeModal,
    collapsedMap,
    historySearch,
    jobList,
    jobSearch,
    jobsError,
    jobsLoading,
    logSearch,
    type ModalMode,
    modal,
    pinnedBuildMap,
    selectedBuild,
    selectedJob,
    selectJob,
    setCollapsedMap,
    setDetailBuildList,
    setHistorySearch,
    setJobList,
    setJobSearch,
    setJobsError,
    setJobsLoading,
    setLogSearch,
    setModal,
    setTab,
    tab,
} from "@/state/ui";

export default function DashboardPage(): JSX.Element {
    const jobsQuery = createJobListQuery();
    const detailQuery = createJobDetailQuery();
    const olderQuery = createJobOlderQuery();
    let cycleLog: (() => void) | undefined;

    const job = createMemo<JobSummary | null>(() => jobList().find(item => item.path === selectedJob()) ?? null);

    const detail = createMemo(() => (detailQuery.isSuccess ? detailQuery.data : undefined));

    const olderPageList = createMemo(() => olderQuery.data?.pages ?? []);
    const loadedBuildList = createMemo<Build[]>(() => HistoryUtil.merge(...olderPageList(), detail()?.builds ?? []));
    const buildList = createMemo<Build[]>(() => HistoryUtil.merge(loadedBuildList(), pinnedBuildMap()[selectedJob() ?? ""] ?? []));
    const ordinalMap = createMemo(() => new Map(buildList().map((build, index) => [build.number, index + 1])));

    const build = createMemo<Build | null>(() => buildList().find(item => item.number === selectedBuild()) ?? null);

    const consoleQuery = createConsoleQuery(build);
    const consoleText = createMemo(() => (consoleQuery.isSuccess ? consoleQuery.data : undefined));
    const logParserMap = createMemo(() => ConfigUtil.parserMap(config(), selectedJob() ?? "", "log"));
    const paramSpec = createMemo<ParamSpec>(() => {
        const jobPath = selectedJob() ?? "";
        const current = config();
        const parserFieldMap = ConfigUtil.parserMap(current, jobPath, "parameter");
        return {
            displayFieldList: ConfigUtil.displayFieldList(current, jobPath),
            parseLabel: (name, raw) => {
                const field = parserFieldMap[name];
                return field === undefined ? "" : ConfigUtil.parse(field, raw);
            },
        };
    });
    const artifactList = createMemo(() => LogUtil.extract(logParserMap(), consoleText()));
    const logConfigured = createMemo(() => Object.values(logParserMap()).some(field => Object.keys(field).length > 0));

    createEffect(() => {
        setJobsLoading(jobsQuery.isLoading);
        const error = jobsQuery.error;
        setJobsError(error === null || error === undefined ? null : jenkinsErrorText(error));
        const responseJobList = jobsQuery.isSuccess ? jobsQuery.data : undefined;
        if (responseJobList !== undefined) {
            setJobList(responseJobList);
        } else if (jobsQuery.isLoading) {
            setJobList([]);
        }
    });

    createEffect(() => {
        setDetailBuildList(detail()?.builds ?? []);
    });

    createEffect(
        on(
            () => client(),
            () => {
                setJobList([]);
                setJobsError(null);
            },
            { defer: true },
        ),
    );

    createEffect(() => {
        const orderedJobList = JobUtil.order(jobList());
        if (orderedJobList.length === 0) {
            return;
        }
        const current = selectedJob();
        if (current !== null && orderedJobList.some(item => item.path === current)) {
            return;
        }
        const path = orderedJobList[0]?.path;
        if (path === undefined) {
            return;
        }
        const latest = orderedJobList.find(item => item.path === path)?.lastBuild?.number;
        selectJob(path, latest ?? null);
    });

    createEffect(() => {
        const path = selectedJob();
        const currentBuildList = buildList();
        if (path === null || currentBuildList.length === 0) {
            return;
        }
        const current = selectedBuild();
        if (current === null || !currentBuildList.some(item => item.number === current)) {
            selectJob(path, currentBuildList[0]?.number ?? null);
        }
    });

    const canLoadMore = (): boolean => {
        const data = detail();
        if (data === undefined || olderQuery.isFetchNextPageError) {
            return false;
        }
        return olderQuery.data === undefined ? data.builds.length >= HistoryUtil.firstPageSize : olderQuery.hasNextPage;
    };

    const loadMoreHistory = (): boolean => {
        if (!canLoadMore() || olderQuery.isFetching) {
            return false;
        }
        void olderQuery.fetchNextPage();
        return true;
    };

    const olderSlow = createMemo(() => {
        if (!olderQuery.isFetchingNextPage) {
            return false;
        }
        const lastWindow = olderQuery.data?.pageParams.at(-1);
        return lastWindow !== undefined && lastWindow.end >= HistoryUtil.indexedPageSize;
    });

    const endNote = createMemo(() => {
        if (detail() === undefined || olderQuery.hasNextPage || olderQuery.isFetchingNextPage) {
            return "";
        }
        const lastWindow = olderQuery.data?.pageParams.at(-1);
        const lastPage = olderQuery.data?.pages.at(-1);
        if (lastWindow === undefined || lastPage === undefined || lastPage.length < lastWindow.end - lastWindow.start) {
            return "";
        }
        const depth = ConfigUtil.historyDepth(config(), selectedJob() ?? "");
        return depth <= HistoryUtil.indexedPageSize ? `仅显示最新 ${HistoryUtil.indexedPageSize} 条，更早的构建请用上方定位框` : `已显示最新 ${loadedBuildList().length} 条`;
    });
    const orderedJobList = createMemo(() => JobUtil.order(jobList()));
    const filteredJobList = createMemo(() => JobUtil.filter(orderedJobList(), jobSearch()));
    const jobGroup = createMemo(() => JobUtil.group(filteredJobList()));
    const keywordSearch = createMemo(() => jobSearch().trim() !== "");

    const visibleBuildList = createMemo(() => {
        const keyword = historySearch().trim().toLowerCase();
        return keyword === "" ? buildList() : buildList().filter(item => HistoryUtil.matches(item, keyword));
    });

    const setFolderOpen = (folder: string, open: boolean): void => {
        if (keywordSearch()) {
            return;
        }
        setCollapsedMap(currentMap => {
            const nextMap = { ...currentMap };
            if (open) {
                delete nextMap[folder];
            } else {
                nextMap[folder] = true;
            }
            return nextMap;
        });
    };

    const refreshJobs = (): void => {
        void jobsQuery.refetch();
    };

    const [historyRefreshing, setHistoryRefreshing] = createSignal(false);
    const refreshHistory = async (): Promise<void> => {
        setHistoryRefreshing(true);
        try {
            const result = await detailQuery.refetch({ cancelRefetch: false });
            if (result.error !== null && result.error !== undefined) {
                showNotice(`刷新历史失败：${jenkinsErrorText(result.error)}`);
            } else {
                showNotice("历史已更新");
            }
        } catch (error) {
            showNotice(`刷新历史失败：${jenkinsErrorText(error)}`);
        } finally {
            setHistoryRefreshing(false);
        }
    };

    const refreshLog = (): void => {
        void consoleQuery.refetch();
    };

    const openRebuild = (target: Build): void => {
        batch(() => {
            selectJob(selectedJob() ?? "", target.number);
            setModal({ kind: "rebuild", number: target.number });
        });
    };

    const openNewBuild = (): void => {
        setModal({ kind: "new" });
    };

    const submitBuild = async (params: Record<string, string>): Promise<void> => {
        const currentJob = job();
        if (currentJob === null) {
            throw new Error("未选择作业");
        }
        const active = client();
        if (active === null) {
            throw new Error("未连接 Jenkins：请先在设置页填写并应用统一配置（url/proxyUrl/user/key）");
        }
        try {
            const result = await active.triggerBuild(currentJob.path, params);
            closeModal();
            setTab("log");
            showNotice(`已进入构建队列${result.queueId === null ? "" : ` #${result.queueId}`}`);
        } catch (error) {
            throw new Error(jenkinsErrorText(error));
        }
    };

    return (
        <div class="flex h-full min-h-0 flex-col max-[1023px]:h-auto">
            <Show when={client() === null || jobsError() !== null}>
                <div class="grid gap-1.5 rounded-md border border-(--n200) bg-white px-3 py-2.5 text-[length:var(--fs-body)] leading-5 text-(--n600)">
                    <strong class="font-semibold text-(--n900)">无法读取 Jenkins</strong>
                    <span>{client() === null ? "未连接 Jenkins：请在设置页填写并应用统一配置（url/proxyUrl/user/key）" : (jobsError() ?? "")}</span>
                    <div class="flex flex-wrap gap-2">
                        <button
                            class="cursor-pointer rounded-md border border-(--n300) bg-transparent px-3 py-1 text-[length:var(--fs-body)] leading-4 text-(--n600) transition-[background-color,border-color] duration-150 ease-(--ease) hover:bg-(--n100) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]"
                            onClick={() => void jobsQuery.refetch()}
                            type="button"
                        >
                            重试
                        </button>
                        <Link class="cursor-pointer border-0 bg-transparent p-0 text-(--n900) underline underline-offset-2" to="/settings">
                            检查连接设置
                        </Link>
                    </div>
                </div>
            </Show>
            <div class="grid min-h-0 [flex:1] grid-cols-[minmax(220px,1fr)_minmax(0,4fr)] grid-rows-[minmax(0,1fr)] gap-4 max-[1023px]:h-auto max-[1023px]:grid-cols-1">
                <aside class="flex min-h-0 flex-col gap-2 rounded-lg border border-(--n200) bg-white px-3 pt-2 pb-3 max-[1023px]:max-h-none">
                    <div class="flex items-center gap-2">
                        <div class="flex shrink-0 gap-1 border-b border-(--n200) text-[length:var(--fs-body)]" role="tablist">
                            <span class="-mb-px border-0 border-b-2 border-b-(--n900) bg-transparent px-3 py-1.5 leading-4 font-medium text-(--n900) transition-[color] duration-150 ease-(--ease) motion-reduce:duration-[0.01ms]">
                                作业
                            </span>
                        </div>
                        <span class="shrink-0 text-[length:var(--fs-body)] text-(--n400)">{orderedJobList().length}</span>
                        <input
                            aria-label="搜索作业"
                            class="ml-auto w-[132px] min-w-[88px] rounded-md border border-(--n200) bg-(--n50) px-2 py-1 text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color,background-color] duration-150 ease-(--ease) placeholder:text-(--n400) focus:border-(--n400) focus:bg-white motion-reduce:duration-[0.01ms]"
                            data-role="job-search"
                            onInput={event => setJobSearch(event.currentTarget.value)}
                            placeholder="搜索作业"
                            type="search"
                            value={jobSearch()}
                        />
                        <button
                            aria-label="刷新作业列表"
                            class="inline-flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-md text-(--n600) transition-[background-color,color] duration-150 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                            onClick={refreshJobs}
                            title="刷新作业列表"
                            type="button"
                        >
                            <RefreshCw aria-hidden="true" size={14} />
                        </button>
                    </div>
                    <div class="flex min-h-0 [flex:1] flex-col gap-1 overflow-y-auto max-[1023px]:max-h-80" id="job-list">
                        <For each={jobGroup().rootList}>{item => <JobRow job={item} nested={false} subFolder="" />}</For>
                        <For each={jobGroup().folderList}>
                            {([folder, folderJobList]) => {
                                const open = (): boolean => keywordSearch() || collapsedMap()[folder] !== true;
                                return (
                                    <CollapsibleRoot class="flex flex-col gap-1" lazyMount onOpenChange={details => setFolderOpen(folder, details.open)} open={open()} unmountOnExit>
                                        <CollapsibleTrigger class="group/folder flex w-full cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 py-[5px] text-left text-[length:var(--fs-body)] leading-[18px] font-semibold text-(--n600) transition-[background-color] duration-120 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) motion-reduce:duration-[0.01ms]">
                                            <ChevronRight
                                                aria-hidden="true"
                                                class="shrink-0 transition-transform duration-150 ease-(--ease) data-open:rotate-90 motion-reduce:duration-[0.01ms]"
                                                data-open={open() ? "" : undefined}
                                                size={12}
                                                strokeWidth={1.5}
                                            />
                                            <span class="min-w-0 truncate">{folder}</span>
                                            <span class="ml-auto shrink-0 rounded-[999px] bg-(--n100) px-[7px] py-0 text-[length:var(--fs-body)] leading-4 font-medium text-(--n400) group-hover/folder:text-(--n600)">
                                                {folderJobList.length}
                                            </span>
                                        </CollapsibleTrigger>
                                        <CollapsibleContent class="ml-[13px] flex flex-col gap-1 border-l border-(--n200) pl-1.5 [&[hidden]]:hidden">
                                            <For each={folderJobList}>{item => <JobRow job={item} nested subFolder={JobUtil.splitPath(item.path).folder.split("/").slice(1).join("/")} />}</For>
                                        </CollapsibleContent>
                                    </CollapsibleRoot>
                                );
                            }}
                        </For>
                        <Show when={filteredJobList().length === 0}>
                            <p class="px-2 py-0 text-[length:var(--fs-body)] leading-4 text-(--n500)">没有匹配的作业。</p>
                        </Show>
                    </div>
                    <Show when={!applied()}>
                        <p class="text-[length:var(--fs-body)] leading-4 text-(--n500)">请在设置页填写并应用配置</p>
                    </Show>
                </aside>
                <Show
                    fallback={
                        <div class="flex min-h-0 min-w-0 flex-col gap-3">
                            <p class="py-2 text-[length:var(--fs-body)] text-(--n500)">{jobsLoading() ? "正在读取作业…" : "Jenkins 上没有可访问的作业。"}</p>
                        </div>
                    }
                    when={job() !== null}
                >
                    <div class="flex min-h-0 min-w-0 flex-col gap-3">
                        <section class="flex min-h-0 [flex:1] flex-col overflow-hidden rounded-lg border border-(--n200) bg-white px-4 pt-2.5 pb-4 max-[1023px]:min-h-80 max-[1023px]:flex-none">
                            <div class="flex min-w-0 shrink-0 items-center gap-2">
                                <div class="flex shrink-0 gap-1 border-b border-(--n200) text-[length:var(--fs-body)]" role="tablist">
                                    <span class="-mb-px border-0 border-b-2 border-b-(--n900) bg-transparent px-3 py-1.5 leading-4 font-medium text-(--n900) transition-[color] duration-150 ease-(--ease) motion-reduce:duration-[0.01ms]">
                                        历史
                                    </span>
                                </div>
                                <input
                                    aria-label="搜索构建历史"
                                    class="ml-auto w-[132px] min-w-[88px] rounded-md border border-(--n200) bg-(--n50) px-2 py-1 text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color,background-color] duration-150 ease-(--ease) placeholder:text-(--n400) focus:border-(--n400) focus:bg-white motion-reduce:duration-[0.01ms]"
                                    data-role="history-search"
                                    onInput={event => setHistorySearch(event.currentTarget.value)}
                                    placeholder="搜索历史"
                                    type="search"
                                    value={historySearch()}
                                />
                                <button
                                    aria-busy={historyRefreshing()}
                                    aria-label="刷新构建记录"
                                    class="inline-flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-md text-(--n600) transition-[background-color,color] duration-150 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]"
                                    disabled={historyRefreshing()}
                                    onClick={() => void refreshHistory()}
                                    title="刷新构建记录"
                                    type="button"
                                >
                                    <RefreshCw aria-hidden="true" class={historyRefreshing() ? "animate-spin motion-reduce:animate-none" : undefined} size={14} />
                                </button>
                                <Show when={detailQuery.error !== null && detailQuery.error !== undefined}>
                                    <span class="truncate text-[length:var(--fs-body)] text-(--n500)">{jenkinsErrorText(detailQuery.error)}</span>
                                </Show>
                                <Show when={olderQuery.isFetchNextPageError && olderQuery.error !== null}>
                                    <span class="truncate text-[length:var(--fs-body)] text-(--n500)">{jenkinsErrorText(olderQuery.error)}</span>
                                    <button
                                        class="shrink-0 cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-0.5 text-[length:var(--fs-body)] text-(--n900) underline underline-offset-2 hover:bg-(--n100) motion-reduce:duration-[0.01ms]"
                                        onClick={() => void olderQuery.fetchNextPage()}
                                        type="button"
                                    >
                                        重试
                                    </button>
                                </Show>
                            </div>
                            <HistoryTable
                                buildList={visibleBuildList()}
                                endNote={endNote()}
                                hasNextPage={canLoadMore()}
                                jobPath={job()?.path ?? ""}
                                loaded={detail() !== undefined}
                                loading={olderQuery.isFetchingNextPage}
                                onLoadMore={loadMoreHistory}
                                onNewBuild={openNewBuild}
                                onRebuild={openRebuild}
                                onSelect={number => selectJob(selectedJob() ?? "", number)}
                                ordinalOf={build => ordinalMap().get(build.number) ?? 0}
                                paramSpec={paramSpec()}
                                searchKeyword={historySearch().trim()}
                                selectedNumber={selectedBuild()}
                                slow={olderSlow()}
                            />
                        </section>
                        <TabsRoot
                            class="flex min-h-0 [flex:1] flex-col overflow-hidden rounded-lg border border-(--n200) bg-white px-4 pt-2.5 pb-4 max-[1023px]:min-h-[460px] max-[1023px]:flex-none"
                            lazyMount
                            onValueChange={details => {
                                if (details.value === "log" || details.value === "artifacts") {
                                    setTab(details.value);
                                }
                            }}
                            unmountOnExit
                            value={tab()}
                        >
                            <Show fallback={<p class="text-[length:var(--fs-body)] text-(--n500)">在历史表中选择一次构建，查看日志与制品。</p>} when={build() !== null}>
                                <div class="flex min-w-0 shrink-0 items-center gap-2">
                                    <TabList class="flex shrink-0 gap-1 border-b border-(--n200) text-[length:var(--fs-body)]">
                                        <TabTrigger
                                            class="-mb-px cursor-pointer border-0 border-b-2 border-b-transparent bg-transparent px-3 py-1.5 leading-4 text-(--n500) transition-[color] duration-150 ease-(--ease) hover:text-(--n800) data-selected:border-b-(--n900) data-selected:font-medium data-selected:text-(--n900) data-selected:hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                                            value="log"
                                        >
                                            日志
                                        </TabTrigger>
                                        <TabTrigger
                                            class="-mb-px cursor-pointer border-0 border-b-2 border-b-transparent bg-transparent px-3 py-1.5 leading-4 text-(--n500) transition-[color] duration-150 ease-(--ease) hover:text-(--n800) data-selected:border-b-(--n900) data-selected:font-medium data-selected:text-(--n900) data-selected:hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                                            value="artifacts"
                                        >
                                            制品（{artifactList().length}）
                                        </TabTrigger>
                                    </TabList>
                                    <Show when={tab() === "log"}>
                                        <input
                                            aria-label="搜索日志"
                                            class="ml-auto w-[132px] min-w-[88px] rounded-md border border-(--n200) bg-(--n50) px-2 py-1 text-[length:var(--fs-body)] leading-4 outline-none transition-[border-color,background-color] duration-150 ease-(--ease) placeholder:text-(--n400) focus:border-(--n400) focus:bg-white motion-reduce:duration-[0.01ms]"
                                            data-role="log-search"
                                            onInput={event => setLogSearch(event.currentTarget.value)}
                                            onKeyDown={event => {
                                                if (event.key === "Enter") {
                                                    event.preventDefault();
                                                    cycleLog?.();
                                                    return;
                                                }
                                                if (event.key === "Escape") {
                                                    event.preventDefault();
                                                    setLogSearch("");
                                                }
                                            }}
                                            placeholder="搜索日志"
                                            type="search"
                                            value={logSearch()}
                                        />
                                    </Show>
                                    <button
                                        aria-label={tab() === "log" ? "刷新日志" : "刷新制品"}
                                        class="inline-flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-md text-(--n600) transition-[background-color,color] duration-150 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                                        onClick={refreshLog}
                                        title={tab() === "log" ? "刷新日志" : "刷新制品"}
                                        type="button"
                                    >
                                        <RefreshCw aria-hidden="true" size={14} />
                                    </button>
                                </div>
                                <div class="mt-0 flex min-h-0 [flex:1] flex-col">
                                    <TabContent class="flex min-h-0 [flex:1] flex-col overflow-hidden pt-2 [&[hidden]]:hidden" value="log">
                                        <LogPanel
                                            error={consoleQuery.error === null || consoleQuery.error === undefined ? null : jenkinsErrorText(consoleQuery.error)}
                                            keyword={logSearch()}
                                            registerCycle={cycle => (cycleLog = cycle)}
                                            sourceKey={JSON.stringify([selectedJob(), selectedBuild()])}
                                            text={consoleText()}
                                        />
                                    </TabContent>
                                    <TabContent class="block min-h-0 [flex:1] overflow-auto pt-2 [&[hidden]]:hidden" value="artifacts">
                                        <ArtifactPanel
                                            artifactList={artifactList()}
                                            configured={logConfigured()}
                                            error={consoleQuery.error === null || consoleQuery.error === undefined ? null : jenkinsErrorText(consoleQuery.error)}
                                            loading={consoleQuery.isLoading}
                                        />
                                    </TabContent>
                                </div>
                            </Show>
                        </TabsRoot>
                    </div>
                </Show>
            </div>
            <Show when={modal() !== null}>
                <ModalHost buildList={buildList()} config={config()} definitionList={detail()?.defs ?? []} jobPath={selectedJob() ?? ""} mode={modal()!} onClose={closeModal} onSubmit={submitBuild} />
            </Show>
        </div>
    );
}

function ModalHost(props: {
    mode: NonNullable<ModalMode>;
    buildList: Build[];
    definitionList: JobParamDefinition[];
    config: PanelConfig;
    jobPath: string;
    onClose: () => void;
    onSubmit: (params: Record<string, string>) => Promise<void>;
}): JSX.Element {
    const current = props.mode;
    const target = current.kind === "new" ? null : (props.buildList.find(item => item.number === current.number) ?? null);
    return <ParamDialog build={target} config={props.config} definitionList={props.definitionList} jobPath={props.jobPath} mode={current.kind} onClose={props.onClose} onSubmit={props.onSubmit} />;
}

function JobRow(props: { job: JobSummary; nested: boolean; subFolder: string }): JSX.Element {
    const latest = (): JobSummary["lastBuild"] => props.job.lastBuild;
    const status = createMemo(() => (latest() === undefined || latest() === null ? { text: "未知", tone: "unknown" as const } : LayoutUtil.statusView(latest()?.building, latest()?.result)));
    return (
        <button
            aria-current={selectedJob() === props.job.path ? "true" : undefined}
            class="group flex w-full cursor-pointer items-start gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-(--n900) transition-[background-color] duration-120 ease-(--ease) hover:bg-(--n100) aria-[current=true]:bg-(--n900) aria-[current=true]:text-white aria-[current=true]:hover:bg-(--n900) data-nested:pl-1 motion-reduce:duration-[0.01ms]"
            data-nested={props.nested ? "" : undefined}
            onClick={() => selectJob(props.job.path, latest()?.number ?? null)}
            title={`${props.job.path} · ${latest() === undefined || latest() === null ? "未构建" : LayoutUtil.statusLabel(latest()?.building, latest()?.result)}`}
            type="button"
        >
            <span
                aria-hidden="true"
                class="mt-1.5 block size-2 shrink-0 rounded-full bg-current motion-reduce:animate-none"
                classList={{
                    "animate-[source-pulse_2s_cubic-bezier(0.4,0,0.6,1)_infinite]": latest()?.building === true,
                    "text-(--blue)": status().tone === "running",
                    "text-(--green)": status().tone === "success",
                    "text-(--n400)": status().tone === "unknown",
                    "text-(--n500)": status().tone === "aborted" || status().tone === "other",
                    "text-(--red)": status().tone === "failure",
                }}
            />
            <span class="min-w-0 [flex:1]">
                <span class="block truncate text-[length:var(--fs-title)] leading-5">{props.job.name}</span>
                <Show when={props.subFolder !== ""}>
                    <span class="block truncate text-[length:var(--fs-body)] leading-4 text-(--n400) group-aria-[current=true]:text-(--n300)">{props.subFolder}/</span>
                </Show>
                <Show
                    fallback={<span class="block truncate text-[length:var(--fs-body)] leading-4 text-(--n400) group-aria-[current=true]:text-(--n300)">从未构建</span>}
                    when={latest() !== undefined && latest() !== null}
                >
                    <span class="block truncate text-[length:var(--fs-body)] leading-4 text-(--n400) group-aria-[current=true]:text-(--n300)">
                        <span class="font-mono tabular-nums">#{latest()?.number}</span>{" "}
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
                        </span>{" "}
                        · {LayoutUtil.shortTimestamp(latest()?.timestamp)}
                    </span>
                </Show>
            </span>
        </button>
    );
}
