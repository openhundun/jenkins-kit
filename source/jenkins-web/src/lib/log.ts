import type { CompiledRuleList, FieldParserMap, ParserFieldMap } from "@/lib/config";

export type LogToken = {
    text: string;
    red: boolean;
    green: boolean;
    yellow: boolean;
    bold: boolean;
    dim: boolean;
};

export type LogArtifact = {
    name: string;
    value: string;
};

export class LogUtil {
    private static readonly ansiPattern = /\x1b\[[0-9;]*[A-Za-z]/g;

    private static readonly anchorPattern = /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;

    private static readonly compileCache = new WeakMap<FieldParserMap, CompiledRuleList>();

    static expandAnchor(line: string): string {
        return line.replace(LogUtil.anchorPattern, (_anchor: string, url: string, text: string) => {
            const label = text.trim();
            return label === "" ? url : `${label} (${url})`;
        });
    }

    static sanitize(line: string): string {
        const stripped = line.replace(/\x1b\[8mha:\/\/\/\/[^\x1b]*\x1b\[0m/g, "");
        const segmentList = stripped.split("\r");
        if (segmentList.length === 1) {
            return stripped.replace(/\s+$/u, "");
        }
        let buffer = "";
        for (const segment of segmentList) {
            buffer = segment.length >= buffer.length ? segment : segment + buffer.slice(segment.length);
        }
        return buffer.replace(/\s+$/u, "");
    }

    static ansiTokenList(line: string): LogToken[] {
        const partList = line.split(/\x1b\[(\d+)m/);
        const tokenList: LogToken[] = [];
        let red = false;
        let green = false;
        let yellow = false;
        let bold = false;
        let dim = false;
        for (let index = 0; index < partList.length; index += 1) {
            if (index % 2 === 1) {
                const code = partList[index];
                if (code === "0") {
                    red = false;
                    green = false;
                    yellow = false;
                    bold = false;
                    dim = false;
                } else if (code === "1") {
                    bold = true;
                } else if (code === "2") {
                    dim = true;
                } else if (code === "31") {
                    red = true;
                } else if (code === "32") {
                    green = true;
                } else if (code === "33") {
                    yellow = true;
                } else if (code === "39") {
                    red = false;
                    green = false;
                    yellow = false;
                }
                continue;
            }
            const text = partList[index] ?? "";
            if (text !== "") {
                tokenList.push({ bold, dim, green, red, text, yellow });
            }
        }
        return tokenList;
    }

    static extract(parserMap: ParserFieldMap, text: string | undefined): LogArtifact[] {
        if (text === undefined) {
            return [];
        }
        const lineList = text.replace(/\r\n/g, "\n").split("\n");
        if (lineList.length > 0 && lineList[lineList.length - 1] === "") {
            lineList.pop();
        }
        const fieldRuleList = Object.entries(parserMap).map(([name, field]) => ({ name, ruleList: LogUtil.compile(field) }));
        const seenSet = new Set<string>();
        const artifactList: LogArtifact[] = [];
        for (const rawLine of lineList) {
            const line = LogUtil.sanitize(LogUtil.expandAnchor(rawLine))
                .replace(LogUtil.ansiPattern, "")
                .replace(/<[^>]*>/g, "");
            for (const field of fieldRuleList) {
                for (const [pattern, template] of field.ruleList) {
                    const match = pattern.exec(line);
                    if (match === null) {
                        continue;
                    }
                    if (match[0] === "") {
                        break;
                    }
                    const suffixLength = line.length - match.index - match[0].length;
                    const expanded = line.replace(pattern, template);
                    const value = expanded.slice(match.index, expanded.length - suffixLength);
                    if (value === "") {
                        break;
                    }
                    const key = `${field.name}\u0000${value}`;
                    if (!seenSet.has(key)) {
                        seenSet.add(key);
                        artifactList.push({ name: field.name, value });
                    }
                    break;
                }
            }
        }
        return artifactList;
    }

    private static compile(field: FieldParserMap): CompiledRuleList {
        const cached = LogUtil.compileCache.get(field);
        if (cached !== undefined) {
            return cached;
        }
        const compiledRuleList: CompiledRuleList = Object.entries(field).map(([pattern, template]) => [new RegExp(pattern), template.trim() === "" ? "$&" : template]);
        LogUtil.compileCache.set(field, compiledRuleList);
        return compiledRuleList;
    }
}
