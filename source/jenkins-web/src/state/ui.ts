import { batch, createSignal } from "solid-js";
import type { Build } from "@/lib/history";
import type { JobSummary } from "@/lib/job";

export type Tab = "log" | "artifacts";

export const [jobSearch, setJobSearch] = createSignal("");
export const [historySearch, setHistorySearch] = createSignal("");
export const [logSearch, setLogSearch] = createSignal("");

export const [selectedJob, setSelectedJob] = createSignal<string | null>(null);
export const [selectedBuild, setSelectedBuild] = createSignal<number | null>(null);
export const [tab, setTab] = createSignal<Tab>("log");

export const [collapsedMap, setCollapsedMap] = createSignal<Record<string, boolean>>({});
export const [pinnedBuildMap, setPinnedBuildMap] = createSignal<Record<string, Build[]>>({});
export const [jobList, setJobList] = createSignal<JobSummary[]>([]);
export const [detailBuildList, setDetailBuildList] = createSignal<Build[]>([]);
export const [jobsLoading, setJobsLoading] = createSignal(false);
export const [jobsError, setJobsError] = createSignal<string | null>(null);
export const [address, setAddress] = createSignal("");

export type ModalMode = { kind: "rebuild" | "new"; number?: number } | null;
export const [modal, setModal] = createSignal<ModalMode>(null);

export function closeModal(): void {
    setModal(null);
}

export function selectJob(path: string, number: number | null = null): void {
    const jobChanged = selectedJob() !== path;
    if (!jobChanged && selectedBuild() === number) {
        return;
    }
    batch(() => {
        setSelectedBuild(number);
        if (jobChanged) {
            setSelectedJob(path);
            setTab("log");
            setModal(null);
        }
    });
}

export function pinBuild(path: string, build: Build): void {
    setPinnedBuildMap(currentMap => {
        const buildList = currentMap[path] ?? [];
        if (buildList.some(item => item.number === build.number)) {
            return currentMap;
        }
        return { ...currentMap, [path]: [...buildList, build] };
    });
}
