import type { z } from "zod";
import type { JenkinsError, JenkinsErrorKind } from "@/api/errors";
import { createJenkinsError, isJenkinsError } from "@/api/errors";
import type { BuildDetailResponse, BuildListResponse, JobDetailResponse, WhoAmIResponse } from "@/api/schema";
import { buildDetailResponseSchema, buildListResponseSchema, jobDetailResponseSchema, jobListResponseSchema, jobParamList, jobParamsResponseSchema, whoAmIResponseSchema } from "@/api/schema";
import { HistoryUtil, type HistoryWindow } from "@/lib/history";
import type { JobParamDefinition, JobSummary } from "@/lib/job";
import { JobUtil } from "@/lib/job";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type JenkinsClientOptions = {
    baseUrl?: string;
    proxyUrl?: string;
    user?: string;
    token?: string;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
};

type RequestOptions = {
    mapStatus?: (status: number) => JenkinsErrorKind | undefined;
    signal?: AbortSignal;
    timeoutMs?: number;
    method?: "GET" | "POST";
    body?: string;
    contentType?: string;
};

type BodyReader<T> = (response: Response) => Promise<T>;

export interface JenkinsClient {
    whoAmI(): Promise<WhoAmIResponse>;
    listJobs(): Promise<JobSummary[]>;
    getJobParams(jobPath: string): Promise<JobParamDefinition[]>;
    triggerBuild(jobPath: string, params: Record<string, string>): Promise<{ queueId: number | null }>;
    jobUrl(jobPath: string): string;
    listBuilds(jobPath: string, limit?: number, options?: { withParameters?: boolean }): Promise<BuildListResponse>;
    getBuild(jobPath: string, number: number, options?: { signal?: AbortSignal }): Promise<BuildDetailResponse>;
    getBuildWindow(jobPath: string, window: HistoryWindow): Promise<NonNullable<JobDetailResponse["allBuilds"]>>;
    getJobDetail(jobPath: string): Promise<{ builds: NonNullable<JobDetailResponse["allBuilds"]>; defs: JobParamDefinition[] }>;
    consoleText(jobPath: string, number: number): Promise<string>;
    progressiveText(jobPath: string, number: number, start?: number, options?: { signal?: AbortSignal }): Promise<{ moreData: boolean; text: string; textSize: number }>;
    streamProgressiveText(
        jobPath: string,
        number: number,
        start: number,
        onChunk: (text: string) => void,
        options?: { signal?: AbortSignal; timeoutMs?: number; decoder?: TextDecoder },
    ): Promise<{ moreData: boolean; textSize: number }>;
}

const jobTreeFields = "name,color,url,_class,lastBuild[number,result,building,timestamp]";
const jobTree = `jobs[${jobTreeFields},jobs[${jobTreeFields},jobs[${jobTreeFields}]]]`;
const jobParamsTree = "property[parameterDefinitions[name,type,defaultParameterValue[value],choices]]";
const buildDetailTree = "number,result,building,timestamp,duration,builtOn,url,actions[causes[userName,shortDescription],parameters[name,value]]";
const buildNodeFields = "number,result,building,timestamp,duration,url,actions[causes[userName,shortDescription],parameters[name,value]]";
const allBuildTimeoutMs = 180000;

export function createJenkinsClient(options: JenkinsClientOptions = {}): JenkinsClient {
    const linkBaseUrl = options.baseUrl ?? "/jenkins/";
    const proxyUrl = options.proxyUrl?.trim() ?? "";
    const baseUrl = normalizeBaseUrl(linkBaseUrl);
    const requestBaseUrl = normalizeBaseUrl(proxyUrl === "" ? linkBaseUrl : proxyUrl);
    const authorization = options.user && options.token ? encodeBasicAuth(options.user, options.token) : null;
    const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    const timeoutMs = options.timeoutMs ?? 15000;

    async function send<T>(path: string, requestOptions: RequestOptions, consume: BodyReader<T>): Promise<T> {
        const headers = new Headers();
        if (authorization !== null) {
            headers.set("Authorization", authorization);
        }
        if (requestOptions.body !== undefined && requestOptions.contentType !== undefined) {
            headers.set("Content-Type", requestOptions.contentType);
        }
        const controller = new AbortController();
        const requestTimeoutMs = requestOptions.timeoutMs ?? timeoutMs;
        const timeoutId = setTimeout(() => controller.abort(new DOMException("请求超时", "TimeoutError")), requestTimeoutMs);
        const forwardAbort = (): void => controller.abort(requestOptions.signal?.reason);
        if (requestOptions.signal !== undefined) {
            if (requestOptions.signal.aborted) {
                forwardAbort();
            } else {
                requestOptions.signal.addEventListener("abort", forwardAbort, { once: true });
            }
        }
        const signal = controller.signal;
        try {
            const aborted = new Promise<never>((_resolve, reject) => {
                if (signal.aborted) {
                    reject(signal.reason);
                    return;
                }
                signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            });
            const response = await Promise.race([
                fetchImpl(requestBaseUrl + path, {
                    body: requestOptions.body,
                    headers,
                    method: requestOptions.method ?? "GET",
                    signal,
                }),
                aborted,
            ]);
            return await consume(response);
        } catch (error) {
            if (requestOptions.signal?.aborted === true) {
                throw error;
            }
            if (isJenkinsError(error)) {
                throw error;
            }
            const name = (error as { name?: unknown } | null | undefined)?.name;
            if (name === "AbortError" || name === "TimeoutError") {
                throw createJenkinsError("timeout", "请求超时", { cause: error });
            }
            if (error instanceof TypeError) {
                throw createJenkinsError("network", "无法连接到 Jenkins", { cause: error });
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
            requestOptions.signal?.removeEventListener("abort", forwardAbort);
        }
    }

    async function requestJson<S extends z.ZodType>(path: string, responseSchema: S, requestOptions: RequestOptions = {}): Promise<z.output<S>> {
        return send(path, requestOptions, async response => {
            if (!response.ok) {
                throw httpError(response, requestOptions.mapStatus);
            }
            let data: unknown;
            try {
                data = JSON.parse(await response.text());
            } catch (error) {
                throw createJenkinsError("parse", "响应不是合法 JSON", { cause: error });
            }
            const parsed = responseSchema.safeParse(data);
            if (!parsed.success) {
                throw createJenkinsError("parse", "响应不符合预期结构", { cause: parsed.error });
            }
            return parsed.data;
        });
    }

    return {
        async consoleText(jobPath: string, number: number) {
            return send(`${jobPathSegments(jobPath)}${number}/consoleText`, {}, async response => {
                if (!response.ok) {
                    throw httpError(response);
                }
                return response.text();
            });
        },
        async getBuild(jobPath: string, number: number, buildOptions: { signal?: AbortSignal } = {}) {
            const query = new URLSearchParams({ tree: buildDetailTree });
            return requestJson(`${jobPathSegments(jobPath)}${number}/api/json?${query}`, buildDetailResponseSchema, { signal: buildOptions.signal });
        },
        async getBuildWindow(jobPath: string, window: HistoryWindow) {
            // builds 只含最新 indexedPageSize 条, 窗口越过它才走 allBuilds, 后者冷态可能等几十秒;
            const indexed = window.end <= HistoryUtil.indexedPageSize;
            const buildField = indexed ? "builds" : "allBuilds";
            const query = new URLSearchParams({ tree: `${buildField}[${buildNodeFields}]{${window.start},${window.end}}` });
            const response = await requestJson(`${jobPathSegments(jobPath)}api/json?${query}`, jobDetailResponseSchema, indexed ? {} : { timeoutMs: allBuildTimeoutMs });
            return response[buildField] ?? [];
        },
        async getJobDetail(jobPath: string) {
            const query = new URLSearchParams({ tree: `builds[${buildNodeFields}]{${HistoryUtil.firstWindow.start},${HistoryUtil.firstWindow.end}},${jobParamsTree}` });
            const response = await requestJson(`${jobPathSegments(jobPath)}api/json?${query}`, jobDetailResponseSchema);
            return { builds: response.builds ?? [], defs: jobParamList(response.property ?? []) };
        },
        async getJobParams(jobPath: string) {
            const query = new URLSearchParams({ tree: jobParamsTree });
            const response = await requestJson(`${jobPathSegments(jobPath)}api/json?${query}`, jobParamsResponseSchema);
            return jobParamList(response.property ?? []);
        },
        jobUrl(jobPath: string) {
            return `${baseUrl}${jobPathSegments(jobPath)}`;
        },
        async listBuilds(jobPath: string, limit = 100, listOptions: { withParameters?: boolean } = {}) {
            const parameters = listOptions.withParameters === true ? ",parameters[name,value]" : "";
            const tree = `builds[number,result,building,timestamp,duration,url,actions[causes[userName,shortDescription]${parameters}]]{0,${limit}}`;
            return requestJson(`${jobPathSegments(jobPath)}api/json?${new URLSearchParams({ tree })}`, buildListResponseSchema);
        },
        async listJobs() {
            const query = new URLSearchParams({ tree: jobTree });
            const response = await requestJson(`api/json?${query}`, jobListResponseSchema);
            return JobUtil.flattenJobList(response.jobs);
        },
        async progressiveText(jobPath: string, number: number, start = 0, textOptions: { signal?: AbortSignal } = {}) {
            const query = new URLSearchParams({ start: String(start) });
            return send(`${jobPathSegments(jobPath)}${number}/logText/progressiveText?${query}`, { signal: textOptions.signal }, async response => {
                if (!response.ok) {
                    throw httpError(response);
                }
                const text = await response.text();
                return { moreData: response.headers.get("x-more-data") === "true", text, textSize: textSizeOf(response) };
            });
        },
        async streamProgressiveText(
            jobPath: string,
            number: number,
            start: number,
            onChunk: (text: string) => void,
            streamOptions: { signal?: AbortSignal; timeoutMs?: number; decoder?: TextDecoder } = {},
        ) {
            const query = new URLSearchParams({ start: String(start) });
            return send(`${jobPathSegments(jobPath)}${number}/logText/progressiveText?${query}`, { signal: streamOptions.signal, timeoutMs: streamOptions.timeoutMs ?? 600000 }, async response => {
                if (!response.ok) {
                    throw httpError(response);
                }
                const result = { moreData: response.headers.get("x-more-data") === "true", textSize: textSizeOf(response) };
                if (response.body === null) {
                    onChunk(await response.text());
                    return result;
                }
                const decoder = streamOptions.decoder ?? new TextDecoder();
                const reader = response.body.getReader();
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) {
                        break;
                    }
                    onChunk(decoder.decode(value, { stream: true }));
                }
                if (streamOptions.decoder === undefined) {
                    const tail = decoder.decode();
                    if (tail !== "") {
                        onChunk(tail);
                    }
                }
                return result;
            });
        },
        async triggerBuild(jobPath: string, params: Record<string, string>) {
            const entries = Object.entries(params).filter(([, value]) => value !== "");
            const endpoint = entries.length > 0 ? "buildWithParameters" : "build";
            return send(
                `${jobPathSegments(jobPath)}${endpoint}`,
                {
                    body: entries.length > 0 ? new URLSearchParams(entries).toString() : undefined,
                    contentType: entries.length > 0 ? "application/x-www-form-urlencoded; charset=UTF-8" : undefined,
                    method: "POST",
                },
                async response => {
                    if (!response.ok && response.status !== 302) {
                        throw httpError(response);
                    }
                    return { queueId: parseQueueId(response.headers.get("Location")) ?? parseQueueId(response.url) };
                },
            );
        },
        async whoAmI() {
            return requestJson("whoAmI/api/json", whoAmIResponseSchema, { mapStatus: status => (status === 500 ? "auth" : undefined) });
        },
    };
}

function normalizeBaseUrl(raw: string): string {
    const trimmed = raw.trim();
    const withTrailing = trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
    if (/^(https?:)?\/\//i.test(withTrailing)) {
        return withTrailing;
    }
    return withTrailing.startsWith("/") ? withTrailing : `/${withTrailing}`;
}

function jobPathSegments(jobPath: string): string {
    return jobPath
        .split("/")
        .filter(segment => segment !== "")
        .map(segment => `job/${encodeURIComponent(segment)}/`)
        .join("");
}

function parseQueueId(location: string | null | undefined): number | null {
    if (location === null || location === undefined) {
        return null;
    }
    const matched = /\/queue\/item\/(\d+)(?:\/|$)/.exec(location);
    if (matched === null) {
        return null;
    }
    const id = Number(matched[1]);
    return Number.isSafeInteger(id) ? id : null;
}

function encodeBasicAuth(user: string, token: string): string {
    const bytes = new TextEncoder().encode(`${user}:${token}`);
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }
    return `Basic ${btoa(binary)}`;
}

function textSizeOf(response: Response): number {
    const raw = response.headers.get("x-text-size");
    if (raw === null) {
        return Number.NaN;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function httpError(response: Response, mapStatus?: (status: number) => JenkinsErrorKind | undefined): JenkinsError {
    const kind = mapStatus?.(response.status) ?? (response.status === 403 ? "forbidden" : "http");
    return createJenkinsError(kind, `Jenkins 返回 HTTP ${response.status}`, { status: response.status });
}
