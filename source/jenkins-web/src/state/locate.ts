import { jenkinsErrorText } from "@/api/errors";
import { buildCauseList, buildParameterList } from "@/api/schema";
import { HistoryUtil } from "@/lib/history";
import { JobUtil } from "@/lib/job";
import { client } from "@/state/config";
import { showNotice } from "@/state/notice";
import { detailBuildList, jobList, pinBuild, pinnedBuildMap, selectedJob, selectJob } from "@/state/ui";

function latestNumberOf(path: string): number | null {
    const job = jobList().find(item => item.path === path);
    return job?.lastBuild?.number ?? null;
}

export function jobByRefPath(path: string): string | null {
    const list = jobList();
    const exact = list.find(job => job.path === path);
    if (exact !== undefined) {
        return exact.path;
    }
    const suffix = list.filter(job => job.path.endsWith(`/${path}`)).sort((left, right) => right.path.length - left.path.length)[0];
    return suffix?.path ?? null;
}

function loadedBuilds(path: string) {
    const current = path === selectedJob() ? detailBuildList() : [];
    return [...current, ...(pinnedBuildMap()[path] ?? [])];
}

async function locateBuild(path: string, number: number | null): Promise<void> {
    if (number === null) {
        selectJob(path, latestNumberOf(path));
        return;
    }
    if (loadedBuilds(path).some(build => build.number === number)) {
        selectJob(path, number);
        return;
    }
    showNotice(`正在获取 ${path} #${number} …`);
    const active = client();
    if (active === null) {
        showNotice("未连接 Jenkins：请先在设置页填写并应用统一配置（url/proxyUrl/user/key）");
        return;
    }
    try {
        const node = await active.getBuild(path, number);
        const found = HistoryUtil.build(node, buildCauseList(node.actions ?? []), buildParameterList(node.actions ?? []));
        pinBuild(path, found);
        selectJob(path, number);
    } catch (error) {
        selectJob(path, latestNumberOf(path));
        showNotice(`作业 ${path} 下未找到构建 #${number}（${jenkinsErrorText(error)}）`);
    }
}

export async function locate(raw: string): Promise<void> {
    const text = raw.trim();
    const ref = JobUtil.parseBuildRef(text);
    if (ref !== null) {
        const path = jobByRefPath(ref.path);
        if (path === null) {
            showNotice(`未在作业树中找到 ${ref.path}（作业列表加载完成后可定位）`);
            return;
        }
        await locateBuild(path, ref.number);
        return;
    }
    if (/^\d+$/.test(text)) {
        const current = selectedJob();
        if (current === null) {
            showNotice("请先在左侧选择一个作业，再按构建号定位");
            return;
        }
        await locateBuild(current, Number(text));
        return;
    }
    if (text === "") {
        return;
    }
    const matches = JobUtil.filter(JobUtil.order(jobList()), text);
    const first = matches[0];
    if (first === undefined) {
        showNotice(`没有匹配 ${text} 的作业`);
        return;
    }
    await locateBuild(first.path, null);
}
