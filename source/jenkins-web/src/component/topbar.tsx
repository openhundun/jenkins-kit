import { Link, useLocation, useNavigate } from "@tanstack/solid-router";
import { Search, Settings } from "lucide-solid";
import { createEffect, type JSX } from "solid-js";
import { client } from "@/state/config";
import { locate } from "@/state/locate";
import { address, jobList, jobsError, jobsLoading, selectedBuild, selectedJob, setAddress, setJobSearch } from "@/state/ui";

export function Topbar(): JSX.Element {
    const navigate = useNavigate();
    const location = useLocation();
    let input: HTMLInputElement | undefined;

    createEffect(() => {
        const path = selectedJob();
        const number = selectedBuild();
        if (path === null) {
            return;
        }
        if (document.activeElement === input) {
            return;
        }
        const active = client();
        if (active === null) {
            return;
        }
        const base = active.jobUrl(path);
        const withBuild = number === null ? base : `${base}${number}/`;
        let next = withBuild;
        try {
            next = decodeURI(withBuild);
        } catch {}
        setAddress(next);
    });

    const statusTitle = (): string => {
        const active = client();
        if (active === null) {
            return "未连接 Jenkins：请在设置页填写并应用统一配置（url/proxyUrl/user/key）";
        }
        if (jobsError() !== null) {
            return jobsError() ?? "";
        }
        if (jobsLoading()) {
            return "正在读取 Jenkins…";
        }
        return "已连接 Jenkins";
    };

    const submitLocate = (): void => {
        if (location().pathname.startsWith("/settings")) {
            navigate({ to: "/" });
        }
        void locate(address());
    };

    return (
        <header class="flex shrink-0 items-center gap-6 border-b border-(--n200) bg-white px-6 py-3 max-[639px]:flex-wrap max-[639px]:gap-3 max-[639px]:px-4">
            <Link class="m-0 inline-flex items-center gap-2 text-[length:var(--fs-top)] leading-7 font-semibold whitespace-nowrap text-(--n900)" title="返回面板" to="/">
                <span
                    aria-label="数据来源"
                    class={`size-2 shrink-0 rounded-full ${client() === null || jobsError() !== null ? "bg-(--red)" : jobsLoading() ? "bg-(--n300) animate-[source-pulse_1.2s_ease-in-out_infinite]" : "bg-(--green)"}`}
                    id="source-badge"
                    title={statusTitle()}
                />
                jenkins-web
            </Link>
            <div class="flex min-w-0 [flex:1] justify-center">
                <div class="relative w-full max-w-[640px]">
                    <Search aria-hidden="true" class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-(--n400)" size={14} />
                    <input
                        aria-label="定位作业或构建"
                        autocomplete="off"
                        class="w-full rounded-lg border border-(--n200) bg-(--n50) py-[7px] pr-3 pl-8 text-[length:var(--fs-top)] leading-5 text-(--n900) transition-[border-color,background-color] duration-150 ease-(--ease) placeholder:text-(--n400) hover:border-(--n300) focus:border-(--n900) focus:bg-white focus:outline-none motion-reduce:duration-[0.01ms]"
                        data-role="top-search"
                        onInput={event => {
                            const value = event.currentTarget.value;
                            setAddress(value);
                            void jobList();
                            setJobSearch(/^(https?:\/\/|\/)/i.test(value.trim()) ? "" : value);
                        }}
                        onKeyDown={event => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                submitLocate();
                                return;
                            }
                            if (event.key === "Escape") {
                                event.preventDefault();
                                setAddress("");
                                setJobSearch("");
                            }
                        }}
                        placeholder="定位作业或构建"
                        ref={input}
                        spellcheck={false}
                        type="text"
                        value={address()}
                    />
                </div>
            </div>
            <Link
                activeProps={{ class: "data-[status=active]:bg-(--n900) data-[status=active]:text-white data-[status=active]:hover:bg-(--n900) data-[status=active]:hover:text-white" }}
                aria-label="设置"
                class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-(--n600) transition-[background-color,color] duration-150 ease-(--ease) hover:bg-(--n100) hover:text-(--n900) motion-reduce:duration-[0.01ms]"
                data-nav="settings"
                title="设置"
                to="/settings"
            >
                <Settings aria-hidden="true" size={16} />
            </Link>
        </header>
    );
}
