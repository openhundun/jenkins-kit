import { For, type JSX, Match, Switch } from "solid-js";
import type { LogArtifact } from "@/lib/log";

type ArtifactPanelProps = {
    artifactList: LogArtifact[];
    loading: boolean;
    error?: string | null;
    configured: boolean;
};

export function ArtifactPanel(props: ArtifactPanelProps): JSX.Element {
    const state = (): "error" | "loading" | "unconfigured" | "empty" | "ready" => {
        if (props.error !== null && props.error !== undefined) {
            return "error";
        }
        if (props.loading) {
            return "loading";
        }
        if (!props.configured) {
            return "unconfigured";
        }
        return props.artifactList.length === 0 ? "empty" : "ready";
    };

    return (
        <Switch>
            <Match when={state() === "error"}>
                <p class="rounded-md bg-(--red-bg) px-3 py-2 text-[length:var(--fs-body)] leading-5 text-(--red-text)">{props.error}</p>
            </Match>
            <Match when={state() === "loading"}>
                <p class="my-2 text-[length:var(--fs-body)] text-(--n500)">正在读取日志…</p>
            </Match>
            <Match when={state() === "unconfigured"}>
                <p class="my-2 text-[length:var(--fs-body)] text-(--n500)">未配置日志解析：请在设置页为当前作业添加 type 为 log 的 parsers 条目。</p>
            </Match>
            <Match when={state() === "empty"}>
                <p class="my-2 text-[length:var(--fs-body)] text-(--n500)">日志中没有匹配 parsers 的制品。</p>
            </Match>
            <Match when={state() === "ready"}>
                <table class="w-full table-auto border-collapse text-left text-[length:var(--fs-body)] leading-4">
                    <thead>
                        <tr>
                            <th class="sticky top-0 z-1 border-b border-(--n200) bg-white px-3 py-1.5 text-left font-medium whitespace-nowrap text-(--n500)">字段</th>
                            <th class="sticky top-0 z-1 w-full border-b border-(--n200) bg-white px-3 py-1.5 text-left font-medium whitespace-nowrap text-(--n500)">制品</th>
                        </tr>
                    </thead>
                    <tbody>
                        <For each={props.artifactList}>
                            {artifact => (
                                <tr>
                                    <td class="border-b border-(--n100) px-3 py-1.5 text-left font-mono whitespace-nowrap text-(--n600) tabular-nums">{artifact.name}</td>
                                    <td class="w-full border-b border-(--n100) px-3 py-1.5 text-left font-mono break-words whitespace-pre-wrap text-(--n600) tabular-nums [overflow-wrap:anywhere]">
                                        {artifact.value}
                                    </td>
                                </tr>
                            )}
                        </For>
                    </tbody>
                </table>
            </Match>
        </Switch>
    );
}
