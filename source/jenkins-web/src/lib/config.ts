import { z } from "zod";
import { HistoryUtil } from "@/lib/history";

export type FieldParserMap = Record<string, string>;
export type ParserFieldMap = Record<string, FieldParserMap>;
export type CompiledRuleList = Array<[RegExp, string]>;
export type ConfigIssue = { path: string; message: string };
export type PanelConfig = z.infer<typeof schema>;
export type ParserEntry = z.infer<typeof entrySchema>;
export type LoadResult = { ok: true; config: PanelConfig } | { ok: false; issueList: ConfigIssue[] };

function captureInfoOf(pattern: string): { count: number; names: readonly string[] } | null {
    try {
        new RegExp(pattern);
        const match = new RegExp(`(?:${pattern})|`).exec("");
        return match === null ? null : { count: match.length - 1, names: Object.keys(match.groups ?? {}) };
    } catch {
        return null;
    }
}

function templateReferenceMessage(count: number, names: readonly string[], template: string): string | null {
    for (let index = 0; index < template.length; index += 1) {
        if (template[index] !== "$") {
            continue;
        }
        const next = template[index + 1];
        if (next === undefined) {
            break;
        }
        if (next === "$" || next === "&" || next === "`" || next === "'") {
            index += 1;
            continue;
        }
        if (next === "<") {
            const close = template.indexOf(">", index + 2);
            if (close === -1) {
                continue;
            }
            const name = template.slice(index + 2, close);
            if (!names.includes(name)) {
                return `模板引用了不存在的命名捕获组 $<${name}>`;
            }
            index = close;
            continue;
        }
        if (next < "0" || next > "9") {
            continue;
        }
        const first = Number(next);
        const second = template[index + 2];
        if (second !== undefined && second >= "0" && second <= "9") {
            const twoDigit = first * 10 + Number(second);
            if (twoDigit === 0) {
                index += 1;
                continue;
            }
            if (twoDigit <= count) {
                index += 2;
                continue;
            }
            if (first !== 0 && first <= count) {
                index += 1;
                continue;
            }
            return `模板引用了不存在的捕获组 $${next}${second}`;
        }
        if (first === 0) {
            continue;
        }
        if (first > count) {
            return `模板引用了不存在的捕获组 $${next}`;
        }
        index += 1;
    }
    return null;
}

const fieldParserSchema = z.record(z.string(), z.string()).superRefine((field, ctx) => {
    for (const [pattern, template] of Object.entries(field)) {
        const info = captureInfoOf(pattern);
        if (info === null) {
            ctx.addIssue({ code: "custom", message: `解析式「${pattern}」必须是可编译的合法正则表达式` });
            continue;
        }
        const message = templateReferenceMessage(info.count, info.names, template);
        if (message !== null) {
            ctx.addIssue({ code: "custom", message: `解析式「${pattern}」${message}` });
        }
    }
});

const jobPathSchema = z
    .string()
    .refine(value => value !== "" && !value.startsWith("/") && !value.endsWith("/") && !value.includes("//"), { message: "job 必须是非空的规范逻辑路径：不能以 / 开头或结尾，不能包含连续的 /" });

export const entrySchema = z
    .strictObject({
        display: z.number().int().positive().optional(),
        field: z.string().min(1, { message: "field 不能为空" }),
        job: jobPathSchema,
        mapping: fieldParserSchema,
        type: z.enum(["parameter", "log"]),
    })
    .superRefine((entry, ctx) => {
        if (entry.display !== undefined && entry.type !== "parameter") {
            ctx.addIssue({ code: "custom", message: "display 只对 type 为 parameter 的条目有效", path: ["display"] });
        }
    });

export const schema = z
    .strictObject({
        historyDepthByJob: z.record(z.string(), z.number().int().min(HistoryUtil.indexedPageSize).max(HistoryUtil.maxDepth)).default({}),
        key: z.string().default(""),
        parsers: z.array(entrySchema).default([]),
        proxyUrl: z.string().default(""),
        url: z.string().default(""),
        user: z.string().default(""),
    })
    .superRefine((config, ctx) => {
        const seenIndexMap = new Map<string, number>();
        const displayIndexMap = new Map<string, number>();
        config.parsers.forEach((entry, index) => {
            const identity = JSON.stringify([entry.job, entry.type, entry.field]);
            const first = seenIndexMap.get(identity);
            if (first !== undefined) {
                ctx.addIssue({
                    code: "custom",
                    message: `parsers[${index}] 与 parsers[${first}] 重复：job「${entry.job}」、type「${entry.type}」、field「${entry.field}」`,
                    path: ["parsers", index],
                });
                return;
            }
            seenIndexMap.set(identity, index);
            if (entry.display === undefined) {
                return;
            }
            const displayIdentity = JSON.stringify([entry.job, entry.display]);
            const displayFirst = displayIndexMap.get(displayIdentity);
            if (displayFirst !== undefined) {
                ctx.addIssue({
                    code: "custom",
                    message: `parsers[${index}] 的 display ${entry.display} 与 parsers[${displayFirst}] 冲突：job「${entry.job}」下 display 必须唯一`,
                    path: ["parsers", index, "display"],
                });
                return;
            }
            displayIndexMap.set(displayIdentity, index);
        });
        for (const jobPath of Object.keys(config.historyDepthByJob)) {
            if (!jobPathSchema.safeParse(jobPath).success) {
                ctx.addIssue({
                    code: "custom",
                    message: `historyDepthByJob 的键「${jobPath}」必须是规范的作业逻辑路径：不能以 / 开头或结尾，不能包含连续的 /`,
                    path: ["historyDepthByJob", jobPath],
                });
            }
        }
    });

export class ConfigUtil {
    static readonly entrySchema = entrySchema;
    static readonly schema = schema;

    private static readonly compileCache = new WeakMap<FieldParserMap, CompiledRuleList>();

    static compile(field: FieldParserMap): CompiledRuleList {
        const cached = ConfigUtil.compileCache.get(field);
        if (cached !== undefined) {
            return cached;
        }
        const compiledRuleList: CompiledRuleList = Object.entries(field)
            .filter(([, template]) => template.trim() !== "")
            .map(([pattern, template]) => [new RegExp(pattern), template]);
        ConfigUtil.compileCache.set(field, compiledRuleList);
        return compiledRuleList;
    }

    static parse(field: FieldParserMap, raw: string): string {
        if (raw === "") {
            return "";
        }
        for (const [pattern, template] of ConfigUtil.compile(field)) {
            if (pattern.test(raw)) {
                return raw.replace(pattern, template);
            }
        }
        return "";
    }

    static parserMap(config: PanelConfig, jobPath: string, type: ParserEntry["type"]): ParserFieldMap {
        const parserFieldMap: ParserFieldMap = {};
        for (const entry of config.parsers) {
            if (entry.job === jobPath && entry.type === type) {
                parserFieldMap[entry.field] = entry.mapping;
            }
        }
        return parserFieldMap;
    }

    /**
     * 作业的历史读取深度, 未配置时取 HistoryUtil.maxDepth;
     */
    static historyDepth(config: PanelConfig, jobPath: string): number {
        const depth = config.historyDepthByJob[jobPath];
        return typeof depth === "number" ? depth : HistoryUtil.maxDepth;
    }

    static displayFieldList(config: PanelConfig, jobPath: string): string[] {
        return config.parsers
            .filter(entry => entry.job === jobPath && entry.type === "parameter" && entry.display !== undefined)
            .sort((left, right) => (left.display ?? 0) - (right.display ?? 0))
            .map(entry => entry.field);
    }

    static warningList(config: PanelConfig): ConfigIssue[] {
        const warningResultList: ConfigIssue[] = [];
        config.parsers.forEach((entry, index) => {
            if (entry.type !== "parameter") {
                return;
            }
            for (const pattern of Object.keys(entry.mapping)) {
                if (!pattern.startsWith("^") || !pattern.endsWith("$")) {
                    warningResultList.push({ message: `参数解析式「${pattern}」（字段 ${entry.field}）未完整锚定，可能匹配过宽`, path: `parsers.${index}.mapping` });
                }
            }
        });
        return warningResultList;
    }

    static load(text: string): LoadResult {
        let doc: unknown;
        try {
            doc = JSON.parse(text);
        } catch (error) {
            return { issueList: [{ message: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`, path: "" }], ok: false };
        }
        const parsed = schema.safeParse(doc);
        if (parsed.success) {
            return { config: parsed.data, ok: true };
        }
        const issueList: ConfigIssue[] = [];
        for (const issue of parsed.error.issues) {
            const path = issue.path.length > 0 ? issue.path.map(String).join(".") : "";
            if (issue.code === "unrecognized_keys" && "keys" in issue && Array.isArray(issue.keys)) {
                issueList.push({ message: `存在未识别的字段：${issue.keys.join("、")}`, path });
                continue;
            }
            issueList.push({ message: issue.message, path });
        }
        return { issueList, ok: false };
    }

    static validateText(text: string): ConfigIssue[] {
        if (text.trim() === "") {
            return [{ message: "配置为空", path: "(根节点)" }];
        }
        const result = ConfigUtil.load(text);
        if (!result.ok) {
            return result.issueList;
        }
        return result.config.url.trim() === "" ? [{ message: "url 为空：面板将处于未连接状态", path: "url" }] : [];
    }

    static count(config: PanelConfig): { parameter: number; log: number } {
        let parameter = 0;
        let log = 0;
        for (const entry of config.parsers) {
            if (entry.type === "parameter") {
                parameter += 1;
            } else {
                log += 1;
            }
        }
        return { log, parameter };
    }

    static format(text: string): string {
        const parsed: unknown = JSON.parse(text);
        return JSON.stringify(parsed, null, 2);
    }
}
