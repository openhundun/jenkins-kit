import { LayoutUtil } from "@/lib/layout";

export type JobBuildRef = {
    number: number;
    result: string | null;
    building: boolean;
    timestamp?: number | undefined;
};

export type BuildCause = {
    userName?: string;
    shortDescription?: string;
};

export type BuildParameterValue = {
    name: string;
    value: string;
};

export type Build = {
    number: number;
    result: string | null;
    building: boolean;
    timestamp?: number | undefined;
    duration?: number | undefined;
    params: Record<string, string>;
    causeUserName: string;
    causeShort: string;
    causeLabel: string;
    causeTip: string;
};

export type ParamSegment = {
    name: string;
    raw: string;
    label: string;
    parsed: boolean;
};

export type ParamSummary = {
    segmentList: ParamSegment[];
    hiddenKeyList: string[];
};

export type ParamSpec = {
    displayFieldList: readonly string[];
    parseLabel: (name: string, raw: string) => string;
};

export type HistoryWindow = {
    start: number;
    end: number;
};

export class HistoryUtil {
    static readonly firstPageSize = 50;
    static readonly indexedPageSize = 100;
    static readonly pageSize = 100;
    static readonly maxDepth = 1000;

    /**
     * 首屏窗口;
     */
    static readonly firstWindow: HistoryWindow = { end: HistoryUtil.firstPageSize, start: 0 };

    static matches(build: Build, keyword: string): boolean {
        const needle = keyword.trim().toLowerCase();
        if (needle === "") {
            return true;
        }
        const text = [String(build.number), build.causeUserName, build.causeShort, build.causeLabel, build.result ?? "", build.building ? "进行" : ""]
            .concat(Object.entries(build.params).map(([key, value]) => `${key}=${value}`))
            .join(" ")
            .toLowerCase();
        return text.includes(needle);
    }

    static paramSummary(params: Record<string, string>, spec: ParamSpec, max = 3): ParamSummary {
        const keyList = Object.keys(params);
        const shownKeyList: string[] = [];
        for (const name of spec.displayFieldList) {
            if (Object.hasOwn(params, name) && !shownKeyList.includes(name)) {
                shownKeyList.push(name);
            }
        }
        if (shownKeyList.length === 0) {
            shownKeyList.push(...keyList.slice(0, max));
        }
        const segmentList: ParamSegment[] = shownKeyList.map(name => {
            const raw = params[name] ?? "";
            const label = spec.parseLabel(name, raw).trim();
            return { label: label === "" ? raw : label, name, parsed: label !== "", raw };
        });
        return {
            hiddenKeyList: keyList.filter(name => !shownKeyList.includes(name)),
            segmentList,
        };
    }

    static paramTitle(params: Record<string, string>): string {
        return Object.keys(params)
            .map(name => `${name}=${params[name]}`)
            .join(" · ");
    }

    /**
     * 取满 previous 窗口后给出下一窗口的范围, 上一窗不满说明历史已到底, 取到 depth 为止;
     *
     * 窗口起点回退 firstPageSize, 吸收两次加载之间作业新增的构建, 重叠部分由 merge 去重;
     */
    static nextWindow(previous: HistoryWindow, previousSize: number, depth: number): HistoryWindow | null {
        if (previousSize < previous.end - previous.start) {
            return null;
        }
        const end = Math.min(previous.end + HistoryUtil.pageSize, depth);
        if (end <= previous.end) {
            return null;
        }
        return { end, start: Math.max(0, previous.end - HistoryUtil.firstPageSize) };
    }

    /**
     * 合并多份构建列表, 同号构建以靠后的列表为准, 结果按构建号降序;
     */
    static merge(...buildList: readonly (readonly Build[])[]): Build[] {
        const buildMap = new Map<number, Build>();
        for (const partialBuildList of buildList) {
            for (const build of partialBuildList) {
                buildMap.set(build.number, build);
            }
        }
        return [...buildMap.values()].sort((left, right) => right.number - left.number);
    }

    static build(
        node: { number: number; result: string | null; building: boolean; timestamp?: number | undefined; duration?: number | undefined },
        causeList: BuildCause[],
        parameterList: BuildParameterValue[],
    ): Build {
        const first = causeList[0];
        const params: Record<string, string> = {};
        for (const parameter of parameterList) {
            params[parameter.name] = parameter.value;
        }
        return {
            building: node.building,
            causeLabel: first?.shortDescription === undefined ? "-" : LayoutUtil.causeText(first.shortDescription),
            causeShort: first?.shortDescription ?? "-",
            causeTip: first?.shortDescription === undefined ? "-" : LayoutUtil.causeDetail(first.shortDescription),
            causeUserName: first?.userName ?? "-",
            duration: node.duration,
            number: node.number,
            params,
            result: node.result,
            timestamp: node.timestamp,
        };
    }
}
