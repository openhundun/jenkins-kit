import { createSignal, For, type JSX, Show } from "solid-js";
import { createJenkinsClient } from "@/api/client";
import { jenkinsErrorText } from "@/api/errors";
import { JsonEditor } from "@/component/json-editor";
import { type ConfigIssue, ConfigUtil } from "@/lib/config";
import { applyConfig, config, configText, defaultText, setConfigText, validateConfig } from "@/state/config";

const actionButtonClass =
    "cursor-pointer rounded-md border border-(--n300) bg-transparent px-4 py-2 text-[length:var(--fs-body)] leading-5 text-(--n600) transition-[background-color,border-color] duration-150 ease-(--ease) hover:bg-(--n100) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]";

const primaryButtonClass =
    "cursor-pointer rounded-md border border-(--n900) bg-(--n900) px-4 py-2 text-[length:var(--fs-body)] leading-5 font-medium text-white transition-[background-color,border-color] duration-150 ease-(--ease) hover:bg-(--n700) disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:duration-[0.01ms]";

type TestState = {
    status: "idle" | "loading" | "ok" | "error";
    name?: string;
    count?: number | null;
    message?: string;
};

type CheckState = {
    status: "idle" | "ok" | "error";
    summary?: string;
    issueList?: ConfigIssue[];
};

export default function SettingPage(): JSX.Element {
    const [test, setTest] = createSignal<TestState>({ status: "idle" });
    const [check, setCheck] = createSignal<CheckState>({ status: "idle" });
    const [formatError, setFormatError] = createSignal("");

    const formatText = (text: string): string => {
        try {
            return ConfigUtil.format(text);
        } catch (error) {
            setFormatError(`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
            return text;
        }
    };

    const update = (value: string): void => {
        setConfigText(value);
        setFormatError("");
        setCheck({ status: "idle" });
    };

    const beautify = (): void => {
        const text = configText();
        if (text.trim() === "") {
            setFormatError("配置为空，无法美化");
            return;
        }
        setFormatError("");
        update(formatText(text));
    };

    const initialText = configText();
    if (initialText.trim() !== "") {
        setConfigText(formatText(initialText));
    }

    const runTest = async (): Promise<void> => {
        setTest({ status: "loading" });
        try {
            const result = ConfigUtil.load(configText());
            if (!result.ok) {
                setTest({ message: result.issueList.map(issue => `${issue.path === "" ? "(根节点)" : issue.path}: ${issue.message}`).join("；"), status: "error" });
                return;
            }
            if (result.config.url.trim() === "") {
                setTest({ message: "未连接 Jenkins：配置中 url 为空", status: "error" });
                return;
            }
            const testClient = createJenkinsClient({
                baseUrl: result.config.url,
                proxyUrl: result.config.proxyUrl,
                token: result.config.key,
                user: result.config.user,
            });
            const me = await testClient.whoAmI();
            const jobList = await testClient.listJobs();
            setTest({ count: jobList.length, name: me.name, status: "ok" });
        } catch (error) {
            setTest({ message: jenkinsErrorText(error), status: "error" });
        }
    };

    const apply = (): void => {
        const saved = applyConfig();
        if (!saved) {
            setCheck({ issueList: validateConfig(configText()), status: "error" });
            return;
        }
        const loaded = ConfigUtil.load(configText());
        const counts = loaded.ok ? ConfigUtil.count(loaded.config) : null;
        setCheck({
            issueList: ConfigUtil.warningList(config()),
            status: "ok",
            summary: counts === null ? "应用成功" : `应用成功：${counts.parameter} 条参数解析 / ${counts.log} 条日志解析`,
        });
    };

    const reset = (): void => {
        setConfigText(configText());
        void defaultText().then(text => {
            if (text === "") {
                setCheck({ issueList: [{ message: "未提供有效启动配置，请填写 JSON 后应用", path: "(根节点)" }], status: "error" });
                return;
            }
            setConfigText(formatText(text));
            setFormatError("");
            setCheck({ status: "idle" });
        });
    };

    return (
        <div class="mx-auto flex h-full min-h-0 max-w-[768px] flex-col gap-6">
            <section class="flex min-h-0 [flex:1] flex-col rounded-xl border border-(--n200) bg-white p-6 shadow-[0_1px_2px_rgb(0_0_0/0.05)]">
                <h2 class="m-0 text-[length:var(--fs-title)] leading-6 font-semibold">配置</h2>
                <div class="mt-4 flex min-h-0 [flex:1] flex-col gap-4">
                    <JsonEditor onInput={update} value={configText()} />
                    <div class="flex flex-wrap items-center gap-2">
                        <button class={actionButtonClass} onClick={beautify} type="button">
                            美化
                        </button>
                        <button class={actionButtonClass} disabled={test().status === "loading"} onClick={() => void runTest()} type="button">
                            {test().status === "loading" ? "测试中" : "测试"}
                        </button>
                        <button class={primaryButtonClass} onClick={apply} type="button">
                            保存
                        </button>
                        <button class={actionButtonClass} onClick={reset} type="button">
                            重置
                        </button>
                    </div>
                    <Show when={test().status !== "idle" || check().status !== "idle" || formatError() !== ""}>
                        <div class="grid max-h-60 min-h-0 [flex:0_1_auto] gap-3 overflow-auto">
                            <Show when={formatError() !== ""}>
                                <p class="rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">{formatError()}</p>
                            </Show>
                            <Show when={test().status === "ok"}>
                                <div class="grid gap-1 rounded-md bg-(--emerald-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--emerald-text)">
                                    <p>连接成功，当前用户 {test().name}</p>
                                    <Show when={test().count !== null && test().count !== undefined}>
                                        <p>可访问 {test().count} 个作业</p>
                                    </Show>
                                </div>
                            </Show>
                            <Show when={test().status === "error"}>
                                <p class="rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">{test().message}</p>
                            </Show>
                            <Show when={check().status === "ok"}>
                                <p class="grid gap-1 rounded-md bg-(--emerald-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--emerald-text)">{check().summary}</p>
                            </Show>
                            <Show when={check().status === "ok" && (check().issueList ?? []).length > 0}>
                                <ul class="m-0 grid list-none gap-1 rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">
                                    <li class="font-medium">体检警告（{(check().issueList ?? []).length} 条）：</li>
                                    <For each={check().issueList ?? []}>
                                        {issue => (
                                            <li class="font-mono text-[length:var(--fs-body)] leading-5">
                                                {issue.path === "" ? "(根节点)" : issue.path}: {issue.message}
                                            </li>
                                        )}
                                    </For>
                                </ul>
                            </Show>
                            <Show when={check().status === "error"}>
                                <div class="grid gap-1">
                                    <ul class="m-0 grid list-none gap-1 rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">
                                        <li class="font-medium">校验未通过（{(check().issueList ?? []).length} 条问题）：</li>
                                        <For each={check().issueList ?? []}>
                                            {issue => (
                                                <li class="font-mono text-[length:var(--fs-body)] leading-5">
                                                    {issue.path === "" ? "(根节点)" : issue.path}: {issue.message}
                                                </li>
                                            )}
                                        </For>
                                    </ul>
                                    <p class="text-[length:var(--fs-body)] text-(--n500)">修正后点「应用」；不想配置时点「清空」即断开连接并按 Jenkins 原样展示。</p>
                                </div>
                            </Show>
                        </div>
                    </Show>
                </div>
            </section>
        </div>
    );
}
