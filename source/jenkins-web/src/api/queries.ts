import { createInfiniteQuery, createQuery, type InfiniteData, type QueryKey, useQueryClient } from "@tanstack/solid-query";
import type { JenkinsClient } from "@/api/client";
import { buildCauseList, buildParameterList } from "@/api/schema";
import { ConfigUtil } from "@/lib/config";
import type { Build, HistoryWindow } from "@/lib/history";
import { HistoryUtil } from "@/lib/history";
import type { JobDetail } from "@/lib/job";
import { client, config, connectionKey } from "@/state/config";
import { modal, selectedJob } from "@/state/ui";

type ConsoleLogChunk = {
    moreData: boolean;
    text: string;
    textSize: number;
};

const pollIntervalMs = 2000;
const historyPollIntervalMs = 3000;

function toBuildList(nodeList: Awaited<ReturnType<JenkinsClient["getBuildWindow"]>>): Build[] {
    return nodeList.map(node => HistoryUtil.build(node, buildCauseList(node.actions ?? []), buildParameterList(node.actions ?? [])));
}

function toJobDetail(detail: Awaited<ReturnType<JenkinsClient["getJobDetail"]>>): JobDetail {
    return { builds: toBuildList(detail.builds), defs: detail.defs };
}

export function createJobListQuery() {
    return createQuery(() => {
        const active = client();
        const connection = connectionKey();
        return {
            enabled: active !== null,
            gcTime: Infinity,
            queryFn: async () => {
                if (active === null) {
                    return [];
                }
                return active.listJobs();
            },
            queryKey: ["jobs", connection],
            refetchOnMount: false,
            refetchOnReconnect: false,
            refetchOnWindowFocus: false,
            retry: false,
            retryOnMount: false,
            staleTime: Infinity,
        };
    });
}

/**
 * 作业首页的查询选项: 最新 firstPageSize 条构建与参数定义, 有构建在跑时定时重读;
 *
 * 轮询与刷新只碰首页, 更早的页面由 jobOlderOptions 按窗口单独取;
 */
export function jobDetailOptions(active: JenkinsClient | null, connection: string, path: string | null, modalOpen: boolean) {
    return {
        enabled: active !== null && path !== null,
        gcTime: Infinity,
        queryFn: async (): Promise<JobDetail> => {
            if (path === null || active === null) {
                return { builds: [], defs: [] };
            }
            return toJobDetail(await active.getJobDetail(path));
        },
        queryKey: ["detail", connection, path],
        refetchInterval: (query: { state: { data: JobDetail | undefined; fetchStatus: string; status: string } }) => {
            if (modalOpen || query.state.status !== "success" || query.state.fetchStatus !== "idle") {
                return false;
            }
            const data = query.state.data;
            return data !== undefined && data.builds.some(build => build.building) ? historyPollIntervalMs : false;
        },
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: false,
        staleTime: Infinity,
    };
}

export function createJobDetailQuery() {
    return createQuery(() => jobDetailOptions(client(), connectionKey(), selectedJob(), modal() !== null));
}

/**
 * 首页之外更早页面的查询选项: 只在滚动到底或表格没填满时手动取下一窗, 不轮询;
 *
 * 第一窗是索引内的 builds{0,100}, 之后每窗回退 firstPageSize 行吸收新增的构建, 读到 depth 为止;
 */
export function jobOlderOptions(active: JenkinsClient | null, connection: string, path: string | null, depth: number) {
    return {
        enabled: false,
        gcTime: Infinity,
        getNextPageParam: (lastPage: Build[], _allPages: Build[][], lastPageParam: HistoryWindow) => HistoryUtil.nextWindow(lastPageParam, lastPage.length, depth),
        initialPageParam: { end: HistoryUtil.indexedPageSize, start: 0 },
        queryFn: async (context: { pageParam: HistoryWindow }): Promise<Build[]> => {
            if (path === null || active === null) {
                return [];
            }
            return toBuildList(await active.getBuildWindow(path, context.pageParam));
        },
        queryKey: ["older", connection, path],
        refetchOnMount: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
        retry: false,
        retryOnMount: false,
        staleTime: Infinity,
    };
}

export function createJobOlderQuery() {
    return createInfiniteQuery<Build[], Error, InfiniteData<Build[], HistoryWindow>, QueryKey, HistoryWindow>(() =>
        jobOlderOptions(client(), connectionKey(), selectedJob(), ConfigUtil.historyDepth(config(), selectedJob() ?? "")),
    );
}

export function createConsoleQuery(build: () => Build | null) {
    const queryClient = useQueryClient();
    return createQuery(() => {
        const active = client();
        const connection = connectionKey();
        const path = selectedJob();
        const target = build();
        const enabled = active !== null && path !== null && target !== null;
        return {
            enabled,
            gcTime: Infinity,
            queryFn: async (context): Promise<ConsoleLogChunk> => {
                if (active === null || path === null || target === null) {
                    return { moreData: false, text: "", textSize: 0 };
                }
                const previous = context.client.getQueryData<ConsoleLogChunk>(context.queryKey);
                const start = previous !== undefined && Number.isFinite(previous.textSize) ? previous.textSize : 0;
                const chunk = await active.progressiveText(path, target.number, start, { signal: context.signal });
                if (Number.isFinite(chunk.textSize) && (start === 0 || chunk.textSize >= start)) {
                    return {
                        moreData: chunk.moreData,
                        text: start > 0 && previous !== undefined ? previous.text + chunk.text : chunk.text,
                        textSize: chunk.textSize,
                    };
                }
                const full = start === 0 ? chunk : await active.progressiveText(path, target.number, 0, { signal: context.signal });
                if (Number.isFinite(full.textSize)) {
                    return { moreData: full.moreData, text: full.text, textSize: full.textSize };
                }
                const detail = await active.getBuild(path, target.number, { signal: context.signal });
                if (detail.building) {
                    return { moreData: true, text: full.text, textSize: Number.NaN };
                }
                const finalChunk = await active.progressiveText(path, target.number, 0, { signal: context.signal });
                return {
                    moreData: false,
                    text: finalChunk.text,
                    textSize: Number.isFinite(finalChunk.textSize) ? finalChunk.textSize : Number.NaN,
                };
            },
            queryKey: ["console", connection, path, target?.number],
            refetchInterval: (query: { state: { status: string; fetchStatus: string }; queryKey: readonly unknown[] }) => {
                if (query.state.status === "error" || query.state.fetchStatus === "fetching") {
                    return false;
                }
                const data = queryClient.getQueryData<ConsoleLogChunk>(query.queryKey);
                return data !== undefined && data.moreData ? pollIntervalMs : false;
            },
            refetchOnMount: false,
            refetchOnReconnect: false,
            refetchOnWindowFocus: false,
            retryOnMount: false,
            select: (data: ConsoleLogChunk): string => data.text,
            staleTime: Infinity,
        };
    });
}
