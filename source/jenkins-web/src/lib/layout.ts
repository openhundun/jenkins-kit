export type StatusTone = "running" | "success" | "failure" | "aborted" | "unknown" | "other";

export type StatusView = {
    text: string;
    tone: StatusTone;
};

export class LayoutUtil {
    static readonly logFollowThreshold = 24;

    private static readonly fullFormatter = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", hour12: false, timeStyle: "medium" });

    private static readonly shortFormatter = new Intl.DateTimeFormat("zh-CN", {
        day: "2-digit",
        hour: "2-digit",
        hour12: false,
        minute: "2-digit",
        month: "2-digit",
    });

    private static readonly dateTimeFormatter = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", hourCycle: "h23", timeStyle: "medium" });

    private static readonly secondFormatter = new Intl.NumberFormat("zh-CN", { notation: "standard", style: "unit", unit: "second" });

    private static readonly minuteFormatter = new Intl.NumberFormat("zh-CN", { notation: "standard", style: "unit", unit: "minute" });

    static statusView(building: boolean | undefined, result: string | null | undefined): StatusView {
        if (building === true) {
            return { text: "进行", tone: "running" };
        }
        switch (result) {
            case "SUCCESS":
                return { text: "成功", tone: "success" };
            case "FAILURE":
                return { text: "失败", tone: "failure" };
            case "ABORTED":
                return { text: "中止", tone: "aborted" };
            case "NOT_BUILT":
                return { text: "未构建", tone: "other" };
            case "UNSTABLE":
                return { text: "不稳定", tone: "other" };
            case null:
            case undefined:
                return { text: "未知", tone: "unknown" };
            default:
                if (result.startsWith("Triggered by ")) {
                    return { text: LayoutUtil.causeText(result), tone: "other" };
                }
                return { text: result, tone: "other" };
        }
    }

    static causeText(shortDescription: string): string {
        return shortDescription.replace(/<[^>]*>/g, "").trim();
    }

    static causeDetail(shortDescription: string): string {
        const match = LayoutUtil.causePattern.exec(shortDescription);
        if (match === null) {
            return LayoutUtil.causeText(shortDescription);
        }
        const label = (match[2] ?? "").trim();
        const url = (match[1] ?? "").trim();
        if (label === "" || url === "") {
            return label === "" ? url : label;
        }
        return `${label} (${url})`;
    }

    private static readonly causePattern = /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i;

    static statusLabel(building: boolean | undefined, result: string | null | undefined): string {
        if (building === true) {
            return "构建中";
        }
        switch (result) {
            case "SUCCESS":
                return "成功";
            case "FAILURE":
                return "失败";
            case "ABORTED":
                return "中止";
            case "NOT_BUILT":
                return "未构建";
            case "UNSTABLE":
                return "不稳定";
            case null:
            case undefined:
                return "未构建";
            default:
                return result;
        }
    }

    static timestamp(timestamp: number | undefined): string {
        return timestamp === undefined ? "-" : LayoutUtil.fullFormatter.format(new Date(timestamp));
    }

    static dateTime(timestamp: number | undefined): string {
        return timestamp === undefined ? "-" : LayoutUtil.dateTimeFormatter.format(new Date(timestamp));
    }

    static shortTimestamp(timestamp: number | undefined): string {
        if (timestamp === undefined) {
            return "-";
        }
        const partMap = new Map(LayoutUtil.shortFormatter.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]));
        const pick = (type: "day" | "hour" | "minute" | "month") => partMap.get(type) ?? "";
        return `${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
    }

    static duration(durationMs: number | undefined): string {
        if (durationMs === undefined) {
            return "-";
        }
        const totalSeconds = Math.round(durationMs / 1000);
        if (totalSeconds < 60) {
            return LayoutUtil.secondFormatter.format(totalSeconds);
        }
        const minutes = Math.floor(totalSeconds / 60);
        const rest = totalSeconds % 60;
        if (rest === 0) {
            return LayoutUtil.minuteFormatter.format(minutes);
        }
        return `${LayoutUtil.minuteFormatter.format(minutes)}${LayoutUtil.secondFormatter.format(rest)}`;
    }
}
