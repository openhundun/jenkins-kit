import type { FieldParserMap, PanelConfig, ParserFieldMap } from "@/lib/config";
import { ConfigUtil } from "@/lib/config";
import type { Build, JobBuildRef } from "@/lib/history";

export type JobSummary = {
    name: string;
    path: string;
    color?: string | undefined;
    url?: string | undefined;
    lastBuild?: JobBuildRef | null | undefined;
};

export type JobParamDefinition = {
    name: string;
    type: string;
    default?: string | undefined;
    choices?: string[] | undefined;
};

export type JobDetail = {
    builds: Build[];
    defs: JobParamDefinition[];
};

export type JobGroupMap = {
    rootList: JobSummary[];
    folderList: Array<[string, JobSummary[]]>;
};

export type PathParts = {
    folder: string;
    leaf: string;
};

export type BuildRef = {
    path: string;
    number: number | null;
};

export type ParamOption = {
    label: string;
    value: string;
};

export type ParamField = {
    name: string;
    type: "select" | "input";
    optionList: ParamOption[];
    parsed: string;
    parsedOptionList: ParamOption[];
    value: string;
};

type JobTreeNode = {
    name: string;
    color?: string | undefined;
    url?: string | undefined;
    jobs?: JobTreeNode[] | undefined;
    lastBuild?: JobBuildRef | null | undefined;
};

export class JobUtil {
    private static readonly regexMeta = /[\\^$.*+?()[\]{}|]/u;

    static order(jobList: JobSummary[]): JobSummary[] {
        return jobList.slice().sort((left, right) => left.path.localeCompare(right.path, "zh-CN"));
    }

    static filter(jobList: JobSummary[], keyword: string): JobSummary[] {
        const needle = keyword.trim().toLowerCase();
        if (needle === "") {
            return jobList;
        }
        return jobList.filter(job => job.name.toLowerCase().includes(needle) || job.path.toLowerCase().includes(needle));
    }

    static group(jobList: JobSummary[]): JobGroupMap {
        const rootList: JobSummary[] = [];
        const groupMap = new Map<string, JobSummary[]>();
        for (const job of jobList) {
            const pathParts = JobUtil.splitPath(job.path);
            if (pathParts.folder === "") {
                rootList.push(job);
                continue;
            }
            const top = pathParts.folder.split("/")[0] ?? "";
            const bucketList = groupMap.get(top) ?? [];
            bucketList.push(job);
            groupMap.set(top, bucketList);
        }
        return { folderList: [...groupMap.entries()], rootList };
    }

    static splitPath(path: string): PathParts {
        const index = path.lastIndexOf("/");
        return index === -1 ? { folder: "", leaf: path } : { folder: path.slice(0, index), leaf: path.slice(index + 1) };
    }

    static parseBuildRef(raw: string): BuildRef | null {
        const text = raw.trim();
        if (text === "" || !/^(https?:\/\/|\/)/i.test(text)) {
            return null;
        }
        let path = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
        path = path.replace(/^[^/?#]+/, "");
        path = path.split("?")[0]?.split("#")[0] ?? "";
        const segmentList = path
            .split("/")
            .filter(Boolean)
            .map(part => {
                try {
                    return decodeURIComponent(part);
                } catch {
                    return part;
                }
            });
        const nameList: string[] = [];
        let number: number | null = null;
        for (let index = 0; index < segmentList.length; index += 1) {
            if (segmentList[index] === "job" && index + 1 < segmentList.length) {
                nameList.push(segmentList[index + 1] ?? "");
                const follow = segmentList[index + 2];
                if (follow !== undefined && /^\d+$/.test(follow)) {
                    number = Number(follow);
                }
                index += 1;
            }
        }
        return nameList.length === 0 ? null : { number, path: nameList.join("/") };
    }

    static flattenJobList(nodeList: readonly JobTreeNode[]): JobSummary[] {
        const summaryList: JobSummary[] = [];
        const walk = (currentNodeList: readonly JobTreeNode[], prefix: string): void => {
            for (const node of currentNodeList) {
                const path = prefix === "" ? node.name : `${prefix}/${node.name}`;
                if (node.jobs !== undefined) {
                    walk(node.jobs, path);
                    continue;
                }
                const summary: JobSummary = { color: node.color, name: node.name, path, url: node.url };
                if (node.lastBuild !== undefined && node.lastBuild !== null) {
                    summary.lastBuild = node.lastBuild;
                }
                summaryList.push(summary);
            }
        };
        walk(nodeList, "");
        return summaryList;
    }

    static parsedValue(config: PanelConfig, name: string, raw: string, jobPath: string): string {
        return JobUtil.labelOf(ConfigUtil.parserMap(config, jobPath, "parameter")[name], raw);
    }

    static parsedOptionList(config: PanelConfig, name: string, rawValueList: readonly string[], jobPath: string): ParamOption[] {
        return JobUtil.optionListOf(ConfigUtil.parserMap(config, jobPath, "parameter")[name], rawValueList);
    }

    static fieldList(defs: JobParamDefinition[], current: Record<string, string>, config: PanelConfig, jobPath: string): ParamField[] {
        const parserFieldMap: ParserFieldMap = ConfigUtil.parserMap(config, jobPath, "parameter");
        const nameList: string[] = [];
        for (const def of defs) {
            if (!nameList.includes(def.name)) {
                nameList.push(def.name);
            }
        }
        for (const name of Object.keys(current)) {
            if (!nameList.includes(name)) {
                nameList.push(name);
            }
        }
        const definitionByNameMap = new Map(defs.map(def => [def.name, def]));
        return nameList.map(name => {
            const def = definitionByNameMap.get(name);
            let optionList: ParamOption[] = [];
            if (def?.type === "BooleanParameterDefinition") {
                optionList = [
                    { label: "true", value: "true" },
                    { label: "false", value: "false" },
                ];
            } else if (def?.choices !== undefined) {
                optionList = Array.from(new Set(def.choices), choice => ({ label: choice, value: choice }));
            }
            const rawValue = Object.hasOwn(current, name) ? current[name] : (def?.default ?? "");
            const value = String(rawValue);
            const type = def?.type === "BooleanParameterDefinition" || def?.choices !== undefined ? "select" : "input";
            if (type === "select" && value !== "" && !optionList.some(option => option.value === value)) {
                optionList.unshift({ label: value, value });
            }
            const field = parserFieldMap[name];
            const rawValueList = type === "select" ? optionList.map(option => option.value) : [...JobUtil.literalParserValueList(field), def?.default ?? "", value];
            return {
                name,
                optionList,
                parsed: JobUtil.labelOf(field, value),
                parsedOptionList: JobUtil.optionListOf(field, rawValueList),
                type,
                value,
            };
        });
    }

    private static labelOf(field: FieldParserMap | undefined, raw: string): string {
        return field === undefined ? "" : ConfigUtil.parse(field, raw);
    }

    private static optionListOf(field: FieldParserMap | undefined, rawValueList: readonly string[]): ParamOption[] {
        const optionList: ParamOption[] = [];
        for (const value of new Set(rawValueList)) {
            const label = JobUtil.labelOf(field, value);
            if (label.trim() !== "") {
                optionList.push({ label, value });
            }
        }
        return optionList.sort((left, right) => left.label.localeCompare(right.label, "zh-CN", { numeric: true, sensitivity: "base" }));
    }

    private static literalParserValueList(field: FieldParserMap | undefined): string[] {
        const valueList: string[] = [];
        for (const [pattern, template] of Object.entries(field ?? {})) {
            if (template.trim() === "") {
                continue;
            }
            const value = pattern.startsWith("^") && pattern.endsWith("$") ? pattern.slice(1, -1) : pattern;
            if (value !== "" && !JobUtil.regexMeta.test(value) && !value.includes("\\")) {
                valueList.push(value);
            }
        }
        return valueList;
    }
}
